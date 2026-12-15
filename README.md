# Memecoin Graveyard 🪦

**Every wallet has a graveyard.** Paste any Solana wallet or token address (nothing to connect) and Memecoin Graveyard finds the tokens in it that have flatlined. Each one gets an onchain **autopsy**: when it was born, when it peaked, when the liquidity left, how many holders walked away and what most likely killed it. Then you can bury it properly by minting a **tombstone NFT** on Solana.

Built for the **Long Tail** hackathon by Superteam × CoinGecko (track: Analytics, Data & Media).

**Live:** https://memecoin-graveyard.pages.dev · **Example autopsy:** [a memecoin that lived 1h 20m](https://memecoin-graveyard.pages.dev/?token=3GP5xgK7cdSeWkgmcAh4vomARuDYoWi89saU3AKZnhKm)

> Memecoin Graveyard only looks back at onchain history. It does not predict prices and nothing in it is financial advice.

## Screenshots

| Wallet graveyard | Autopsy |
|---|---|
| ![Graveyard of a real Solana wallet: 7 dead, 5 in the ICU](docs/screenshots/1-graveyard.png) | ![Autopsy: cause of death, liquidity removed by the developer wallet](docs/screenshots/2-autopsy.png) |
| **Minute candles to the time of death** | **Tombstone NFT on Solana** |
| ![81 minute candles from CoinGecko onchain OHLCV, with peak and death flags](docs/screenshots/3-candles.png) | ![Bury it: mint the death certificate as a Metaplex Core NFT, or download the PNG](docs/screenshots/4-tombstone.png) |

All numbers in these screenshots are real CoinGecko API onchain data.

## How it works

1. **Scan** – every token the wallet holds *or has ever traded* (most traders sell out, so holdings alone miss most of the bodies). Dead = under $1K of liquidity left or under $10 traded in 24h; ICU = under $10K or under $500.
2. **Autopsy** – for a token, the app pulls its pools, price history, holder history, top holders and liquidity removals, then works out:
   - **Born**: first pool creation
   - **Peak**: highest price (candles under $25 volume are ignored so dust trades can't fake a peak)
   - **Time of death**: the largest single liquidity removal if there was one, else the first close 90% below the peak, else the last real trade
   - **Cause of death** (data readings, not accusations): *Liquidity removed*, *Sudden crash*, *Holder exodus*, *Concentrated supply* (pool/program accounts excluded), *Slow bleed*, *No pulse*
3. **Bury** – mint the death certificate as a Metaplex Core asset. Its metadata and SVG image are encoded at mint time, so the certificate stays frozen.

## How Coingecko API is used

All calls are made server-side (Cloudflare Pages Functions) so the API key never reaches the browser. Data is attributed in the UI wherever it appears.

| Purpose | Endpoint |
|---|---|
| Tokens the wallet holds now | `GET /onchain/wallets/{address}/balances?networks=solana&token_type=non_native` |
| Every token the wallet ever traded, with money in / out | `GET /onchain/wallets/{address}/pnl?networks=solana` |
| Liquidity left + 24h volume for up to 30 tokens per call (dead / ICU / alive) | `GET /onchain/networks/solana/tokens/multi/{addresses}?include_inactive_source=true` |
| Resolve an address as token or wallet | `GET /onchain/networks/solana/tokens/{address}` |
| Token identity, pools, last trade (incl. inactive tokens) | `GET /onchain/networks/solana/tokens/{address}?include=top_pools&include_inactive_source=true` |
| Price history: peak, crash, time of death (best of top 3 pools + token-level; minute candles for short lives) | `GET /onchain/networks/solana/pools/{pool}/ohlcv/{day\|hour\|minute}`, `GET /onchain/networks/solana/tokens/{address}/ohlcv/{timeframe}` |
| GT Score, developer wallet, mint/freeze authority, logo for the tombstone | `GET /onchain/networks/solana/tokens/{address}/info` |
| Holder count over time (exodus) | `GET /onchain/networks/solana/tokens/{address}/holders_chart?days=max` |
| Supply concentration (pool accounts excluded) | `GET /onchain/networks/solana/tokens/{address}/top_holders` |
| Liquidity removals: who signed, when, how much (PumpSwap, Meteora DAMM v2) | `GET /onchain/networks/solana/pools/{pool}/liquidity_events?kind=remove` |

Every autopsy page has an "Under the hood" panel listing the endpoints it used and what each one contributed. Token and pool links go to GeckoTerminal / CoinGecko.

Code: [`functions/_lib/autopsy.ts`](functions/_lib/autopsy.ts), [`functions/api/graveyard.ts`](functions/api/graveyard.ts).

## How Solana is used

- **Onchain data**: every token, pool, holder and liquidity event analysed is a Solana onchain object.
- **Wallet connection**: Solana Wallet Adapter (Wallet Standard: Phantom, Solflare, Backpack…) to scan the connected wallet.
- **Transaction**: the tombstone is minted as a **Metaplex Core** asset on Solana mainnet, signed by the user's wallet ([`src/mint.ts`](src/mint.ts)).
- RPC calls go through a small allow-listed proxy ([`functions/api/rpc.ts`](functions/api/rpc.ts)).

## Run it yourself

Requirements: Node 20+, a CoinGecko API key (Analyst plan or higher, for wallet balances, holders and liquidity events), a Cloudflare account.

```bash
npm install
cp .dev.vars.example .dev.vars    # put your key in .dev.vars (git-ignored)
npm run preview                   # builds and serves app + functions on http://localhost:8788
```

Deploy to Cloudflare Pages:

```bash
npx wrangler login
npx wrangler pages secret put COINGECKO_API_KEY --project-name memecoin-graveyard
npm run deploy
```

Optional env: `SOLANA_RPC_URL` for a dedicated RPC (defaults to public mainnet).

## Project structure

```
functions/            Cloudflare Pages Functions (server)
  _lib/cg.ts          CoinGecko client (key stays server-side)
  _lib/autopsy.ts     autopsy engine
  _lib/tomb.ts        death certificate encoding + tombstone SVG
  api/graveyard.ts    GET /api/graveyard?wallet=
  api/autopsy.ts      GET /api/autopsy?token=
  api/meta.ts         NFT metadata
  api/tomb.ts         NFT image (SVG)
  api/rpc.ts          Solana RPC proxy
src/                  React app (Vite)
```

## What an autopsy shows

- **The story in numbers**: launch (or first recorded) market cap → peak → now, with the % move and how long each leg took
- **Candlestick chart** in market cap or price, with volume, hover details, and the peak / liquidity-pulled / death moments marked
- **Timeline** born → peaked → died → today, with the time between each
- **Cause of death** + other findings, an auto-written **obituary**, and a **forensics** card (GeckoTerminal Score, mint/freeze authority, developer wallet, who signed the biggest liquidity removal)
- **Under the hood**: the exact CoinGecko endpoints used and what each one contributed
- **Tombstone NFT** (Metaplex Core on Solana): a granite headstone with the token's logo in the portrait medallion, frozen at mint time

## Credits

- UI components adapted from [ekmas/neobrutalism-components](https://github.com/ekmas/neobrutalism-components) (MIT)
- Mint celebration: [canvas-confetti](https://github.com/catdad/canvas-confetti) (ISC)
- Solana: [Wallet Adapter](https://github.com/anza-xyz/wallet-adapter), [Metaplex Core / Umi](https://github.com/metaplex-foundation)

## Data attribution

Market and onchain data provided by the [CoinGecko API](https://www.coingecko.com/en/api).
