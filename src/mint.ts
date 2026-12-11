import { createUmi } from "@metaplex-foundation/umi-bundle-defaults";
import { walletAdapterIdentity } from "@metaplex-foundation/umi-signer-wallet-adapters";
import { create, mplCore } from "@metaplex-foundation/mpl-core";
import { generateSigner } from "@metaplex-foundation/umi";
import { base58 } from "@metaplex-foundation/umi/serializers";
import type { WalletContextState } from "@solana/wallet-adapter-react";
import { encodeCert, type Cert } from "../functions/_lib/tomb";

/** Mints a Metaplex Core asset whose metadata/image are the frozen death certificate. */
const DIRECT_RPC = "https://solana-rpc.publicnode.com";

/** Our /api/rpc proxy first; if the upstream blocks it, talk to a public RPC straight from the browser. */
async function pickRpc(): Promise<string> {
  const probe = (url: string) =>
    fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getLatestBlockhash", params: [{ commitment: "confirmed" }] }) })
      .then((r) => r.json() as Promise<any>).then((j) => !!j?.result?.value?.blockhash).catch(() => false);
  const proxy = `${window.location.origin}/api/rpc`;
  if (await probe(proxy)) return proxy;
  if (await probe(DIRECT_RPC)) return DIRECT_RPC;
  throw new Error("Solana RPC is unreachable right now. Please try again in a minute.");
}

export async function mintTombstone(wallet: WalletContextState, cert: Cert): Promise<{ signature: string; asset: string }> {
  const rpc = await pickRpc();
  const umi = createUmi(rpc).use(mplCore()).use(walletAdapterIdentity(wallet));
  const asset = generateSigner(umi);
  const uri = `${window.location.origin}/api/meta?d=${encodeCert(cert)}`;
  const name = `RIP $${cert.s}`.slice(0, 32);

  // send() only; we confirm by polling (our RPC proxy has no websocket).
  const sig = await create(umi, { asset, name, uri }).send(umi);
  const signature = base58.deserialize(sig)[0];

  for (let i = 0; i < 40; i++) {
    await new Promise((r) => setTimeout(r, 1500));
    const r = await fetch(rpc, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getSignatureStatuses", params: [[signature], { searchTransactionHistory: false }] }),
    }).then((x) => x.json() as Promise<any>);
    const st = r?.result?.value?.[0];
    if (st?.err) throw new Error("Transaction failed onchain");
    if (st?.confirmationStatus === "confirmed" || st?.confirmationStatus === "finalized") {
      const a = asset.publicKey.toString();
      // Count it on /stats (the server re-reads the asset onchain before counting).
      fetch("/api/mintlog", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ asset: a }) }).catch(() => undefined);
      return { signature, asset: a };
    }
  }
  throw new Error(`Not confirmed yet. Check the transaction: ${signature}`);
}
