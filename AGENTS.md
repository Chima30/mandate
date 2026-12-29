# AGENTS.md — Mandate (Pre-Committed Payouts)

## Project Summary
**Mandate — Pre-Committed Payouts** is a Stellar Soroban smart-account platform (`stellar-accounts v0.8.0`, `soroban-sdk v28.0.0`) preventing authorised-payment diversion in stablecoin payout operations.

## Exact Judge & Developer Commands
- **Install dependencies:** `npm install`
- **Zero-key ephemeral Stellar Testnet judge demo (no private keys, no Rust):** `npm run demo`
- **Run Payout Operations & Treasury Owner dashboard:** `npm run dev` (serves `http://localhost:3000`)
- **Run all 10 Soroban contract unit tests:** `cd contracts && cargo test`
- **Run TypeScript typechecks (agent + web):** `npm run typecheck`
- **Run security & replay tests:** `npm run test:security` (set `TEST_BASE_URL=http://localhost:3000` for live HTTP 401 checks)
- **Build production Next.js bundle:** `npm run build:web`

## Error Codes (`39XX` / `30XX`)
- `3901` — Per-tx limit exceeded
- `3902` — Rolling 24h cap reached
- `3903` — Recipient not whitelisted (blocks BEC changed-address & address poisoning)
- `3904` — Policy expired or revoked
- `3905` — Unauthorized function (blocks `approve` and non-`transfer` payload substitution)
- `3906` — Invalid policy configuration
- `3000` — OpenZeppelin `ContextRuleNotFound` (operator revoked via Kill Switch)
- `3004` — External signature verification failed (blocks cross-operator rule escalation)
