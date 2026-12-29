# DoraHacks Submission Copy — Mandate

## Title
**Mandate — Pre-Committed Payouts**

## One-Line Pitch
Mandate lets organisations delegate stablecoin payouts without delegating treasury control, so a compromised or fooled operator cannot divert funds to an unverified recipient.

## Problem & Dated Evidence
In stablecoin payout operations, a valid operator key can still sign the wrong payment—via supplier BEC ("updated wallet address" invoices), address poisoning (lookalike addresses copied from history), stolen operator keys, poisoned signing interfaces substituting `approve()` for `transfer()`, or rogue operator drain.
- **TRM Labs (2025):** Infrastructure attacks on keys, credentials, privileged access, and signing front-ends drove **$2.2B** (76% of stolen crypto value in 2025).
- **FBI IC3 (2025):** **$3.05B** in reported BEC losses across 24,768 complaints in 2025 *(predominantly fiat today; cited as migration risk, not Mandate's TAM)*.
- **AFP (2025):** **74%** of surveyed US organisations reported BEC impact in 2025.
- **Address Poisoning Research:** **270M** attempts and at least **$83.8M** in confirmed stablecoin losses during the studied period.

## Buyer & Workflow
- **Buyer:** Head of Finance, Treasury lead, or Operations lead at remittance platforms, payroll platforms, marketplaces, crypto-native SMBs, fintechs below institutional custody scale, and DAO ops teams holding an operating USDC float on Stellar.
- **Workflow:** The Treasury Owner (`Rule #0`) pre-commits verified supplier addresses, token contract, per-tx cap, rolling 24h cap, expiry ledger, and transfer-only authority on-chain. Scoped operators (`Finance Officer`, `Procurement Agent`) can execute routine payouts inside those rules—and nothing else.

## How Mandate Works & Innovation
Built on **OpenZeppelin Stellar Smart Accounts (`stellar-accounts v0.8.0`)** and **Soroban SDK `v28.0.0`**, Mandate converges five attack paths onto one on-chain policy wall (`MandatePolicy`, `39XX` error codes):
- **Pre-committed payout authority** committed on-chain before any invoice arrives.
- **Transfer-only operator authority** (`#3905` blocks `approve`, upgrades, or rule edits).
- **Multiple independent operator mandates** on one smart account (segregation of duties).
- **Instant Kill Switch** revoking any compromised operator while Owner `Rule #0` retains custody.

## Verification & Proof (Stellar Testnet)
- **Zero-Key Judge Demo:** `npm install && npm run demo` (no private keys, no wallet, no Rust required)
- **MandateAccount WASM (`v0.8.0`):** `b79807f5552ffd8be331cf97d563a046446670d2f4d59e6bdfe4d5e13d7df9f4`
- **Shared Verifier:** `CCEG52BGU6M3D5MU3DJ2TXGJLUCT2WLK677FRXCXKUAQSPOLAYNWLHCP`
- **Shared Policy:** `CAQUD533DKC5WIZT6QZGGS4M5O4YYBMEGWVUMKCFQFLUJ4WII5ZUCNEH`
- **Dashboard Smart Account:** `CDFSDKZUGQJNRYOXYJZ5ZF3XE62OTIAHHFTWLLY4ASUEFULZJIQ726SM`
- **Dashboard Mock USDC (testnet):** `CBJGUWG4WVA7P7HDI7KVHRTDEHD67UBZ6CZMPI2XQGFNLG5CJ4JE6KA2`
- **Verified Testnet Txs:** Legitimate payout (`1c578a60…5eefd8`), Kill Switch (`7d55e928…3fa77b`), Ephemeral Demo Payout (`e35d5545…157ee6`), Ephemeral Owner Withdraw (`aac83123…62f779`).
- **Tests:** 10 Soroban contract unit tests (`cargo test`) + Node security/replay/auth tests (`npm run test:security`).

## Honest Limitations & Roadmap
- Owner `Rule #0` is unrestricted (residual risk if compromised or deceived into whitelisting an attacker).
- Mandate enforces a verified-payee list on-chain; it does not verify real-world supplier identity by itself.
- Uses `Mock USDC (testnet)` (deployer-minted, not Circle USDC) and custom `x402-style` endpoints; contracts are unaudited and not mainnet-ready.
- **Roadmap:** Threshold owner multisig, whitelist-change timelock, supplier attestation, approval escalation queue, alerting, ERP exports, security audit, and Mainnet Circle USDC SAC.
- **Expansion Templates:** Supplier & partner payouts → Contractor payroll → Aid & grant disbursement → DAO operations committees.
