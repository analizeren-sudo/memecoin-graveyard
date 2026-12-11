import { createUmi } from "@metaplex-foundation/umi-bundle-defaults";
import { walletAdapterIdentity } from "@metaplex-foundation/umi-signer-wallet-adapters";
import { create, mplCore } from "@metaplex-foundation/mpl-core";
import { generateSigner } from "@metaplex-foundation/umi";
import { base58 } from "@metaplex-foundation/umi/serializers";
import type { WalletContextState } from "@solana/wallet-adapter-react";
import { encodeCert, type Cert } from "../functions/_lib/tomb";

/** Mints a Metaplex Core asset whose metadata/image are the frozen death certificate. */
export async function mintTombstone(wallet: WalletContextState, cert: Cert): Promise<{ signature: string; asset: string }> {
  const rpc = `${window.location.origin}/api/rpc`;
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
    if (st?.confirmationStatus === "confirmed" || st?.confirmationStatus === "finalized") return { signature, asset: asset.publicKey.toString() };
  }
  throw new Error(`Not confirmed yet. Check the transaction: ${signature}`);
}
