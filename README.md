# 1. Mandate — Pre-Committed Payouts

> **2. Tagline:** A compromised or fooled operator can no longer divert the treasury.

**What Mandate does:** Mandate lets an organisation delegate stablecoin payouts without delegating treasury control. The owner pre-commits on-chain who may be paid, in which token, up to what amount, how often, and until when. Finance staff, payout systems, and automated procurement agents receive scoped Ed25519 keys that can only execute `transfer()` inside those Stellar Soroban rules.

**Who it is for:** Heads of Finance, Treasury leads, and Operations leads at businesses holding an operating stablecoin float on Stellar (remittance platforms, payroll platforms, marketplaces, crypto-native SMBs, fintechs below institutional custody scale, and DAO ops teams).

- **3. Live Demo:** Local dashboard via `npm run dev` (`http://localhost:3000`); deployable directly to Vercel (`/web`). *(Replace with your live Vercel URL upon deployment.)*
- **4. Public Repository:** Open-source under MIT License (`LICENSE`). *(Replace with your public GitHub URL upon push.)*
- **Verified Stellar Testnet Contracts:** `MandateAccount` [`CDFSDK…Q726SM`](https://stellar.expert/explorer/testnet/contract/CDFSDKZUGQJNRYOXYJZ5ZF3XE62OTIAHHFTWLLY4ASUEFULZJIQ726SM) · `MandatePolicy` [`CAQUD5…CNEH`](https://stellar.expert/explorer/testnet/contract/CAQUD533DKC5WIZT6QZGGS4M5O4YYBMEGWVUMKCFQFLUJ4WII5ZUCNEH) · `Ed25519Verifier` [`CCEG52…WLHCP`](https://stellar.expert/explorer/testnet/contract/CCEG52BGU6M3D5MU3DJ2TXGJLUCT2WLK677FRXCXKUAQSPOLAYNWLHCP) · `Mock USDC (testnet)` [`CBJGUW…6KA2`](https://stellar.expert/explorer/testnet/contract/CBJGUWG4WVA7P7HDI7KVHRTDEHD67UBZ6CZMPI2XQGFNLG5CJ4JE6KA2).
- **One-Command Judge Verification (Zero Private Keys):**
  ```bash
  npm install && npm run demo
  ```

![Mandate — Pre-Committed Payouts Dashboard](./docs/dashboard-preview.png)

---

## 5. Problem: Authorised-Payment Diversion

In stablecoin payout operations, **a valid operator key can still sign the wrong payment** because the operator was compromised, impersonated, deceived, or rogue:
- A criminal imitates a supplier and sends a fake "updated wallet address" invoice (Business Email Compromise).
- A finance operator copies a lookalike address from transaction history (address poisoning).
- An operator signing key is stolen and used to pay the attacker.
- A poisoned signing interface silently substitutes `approve()`, an upgrade, or ownership takeover for a routine `transfer()`.
- A rogue operator inflates an invoice or drains the operating float through repeated small payouts.

### Dated Evidence (with Mandatory Caveats)
- **TRM Labs (2025 Crypto Crime / Hack Report):** Infrastructure attacks targeting keys, credentials, privileged access, and signing front-ends accounted for **$2.2 billion**—**76%** of stolen crypto value in 2025.
- **FBI IC3 (2025 Internet Crime Report):** **$3.05 billion** in reported Business Email Compromise (BEC) losses across **24,768 complaints** in 2025.
- **Association for Financial Professionals (AFP, 2025 Payments Fraud & Control Survey):** **74%** of surveyed US organisations reported being targeted or affected by BEC in 2025.
- **Address Poisoning Empirical Research:** **270 million** poisoning attempts and at least **$83.8 million** in confirmed stablecoin losses during the studied period.

> **Mandatory caveats:** Business email compromise occurs predominantly in fiat rails today, and **$3.05 billion is NOT Mandate's market size or TAM**. Statistics from different methodologies must not be added together. The thesis is **migration risk**: as supplier and partner payouts move onto stablecoin rails, payment diversion becomes instant and chargeback-free—making pre-committed on-chain payout bounds essential.

---

## 6. Buyer and Workflow

- **Buyer:** Head of Finance, Treasury lead, or Operations lead.
- **Primary Wedge:** Supplier and partner payouts for organisations holding an operating USDC float on Stellar.
- **Treasury Owner (`Rule #0`):** Founder, CFO, or governance body holding the cold owner key. Pre-commits verified supplier addresses, token contract, per-tx cap, rolling 24h cap, expiry ledger, and transfer-only rules.
- **Scoped Operators (`Rule #1+`):** Accounts-payable clerks (`Finance Officer`), payout systems, or an automated `Procurement Agent`. Each operator receives an isolated Ed25519 key that can only invoke `transfer()` within its own pre-committed rules.

---

## 7. How Mandate Works

1. **Pre-Commit On-Chain:** The Owner deploys a `MandateAccount` (OpenZeppelin `stellar-accounts v0.8.0`) with unrestricted Owner `Rule #0` and one or more scoped Operator rules (`CallContract(token)`) governed by `MandatePolicy`.
2. **Execute Inside Bounds:** Operators sign `v0.8.0` `AuthDigestPreimage` (`preimage-v1`) payloads for SEP-41 `transfer()` calls. Inside `__check_auth`, `MandatePolicy.enforce()` checks:
   - Invoked function is strictly `transfer` (`#3905` blocks `approve` or admin calls).
   - Mandate is active and not expired (`valid_until`, `#3904` / `#3000`).
   - Recipient is in the pre-committed verified supplier whitelist (`#3903`).
   - Amount is within `max_per_tx` (`#3901`).
   - Cumulative spend over the rolling `17,280`-ledger (~24h) window is within `max_per_period` (`#3902`), evicting expired entries automatically.
3. **Instant Kill Switch:** If an operator key is compromised or suspected rogue, the Owner revokes that operator's context rule in one transaction while retaining unrestricted `Rule #0` custody.

---

## 8. Attack Scenes and Results

All 9 judge verification scenes are runnable directly in the dashboard (`http://localhost:3000`) and backed by Soroban unit tests:

| # | Scene | Expected Outcome | On-Chain Error / Evidence | Funds Moved? |
| :- | :--- | :--- | :--- | :--- |
| 1 | **Legitimate supplier payment** (`0.5 Mock USDC`) | **Settled on-chain** | Real Stellar Testnet tx hash + balance change | Yes |
| 2 | **Fake changed-address invoice (BEC)** | **Blocked in simulation** | `#3903` (`Recipient not whitelisted`) | **No** |
| 3 | **Lookalike address (address poisoning)** | **Blocked in simulation** | `#3903` (`Recipient not whitelisted`) | **No** |
| 4 | **Inflated invoice** (`2.0` vs `1.0` cap) | **Blocked in simulation** | `#3901` (`Per-tx limit exceeded`) | **No** |
| 5 | **Rolling-cap drain** (repeated `1.0` payouts) | **Blocked once 24h cap reached** | `#3902` (`Rolling 24h cap reached`) | **No** (once capped) |
| 6 | **Payload substitution (`approve`)** | **Blocked in simulation** | `#3905` (`Unauthorized function`) | **No** |
| 7 | **Expired / retired mandate** | **Blocked in simulation** | `#3000` / `#3904` + unit test `test_expired_agent_key_fails` | **No** |
| 8 | **Kill switch** (revoke + retry + owner withdraw) | **Operator blocked; Owner succeeds** | `#3000` (`Agent key revoked`) + real Owner tx | **No** (operator) / Yes (owner) |
| 9 | **Independent operators** (cross-rule escalation) | **Blocked in simulation** | `#3004` + unit test `test_multiple_scoped_agents_enforce_independent_limits` | **No** |

*Blocked attacks are explicitly labelled as **on-chain simulation diagnostics** (Soroban `__check_auth` reverts before submission; no funds move). Only confirmed ledger settlements display transaction hashes.*

---

## 9. Contract IDs and WASM Hashes (Stellar Testnet)

| Artifact | Stellar Testnet ID / SHA-256 WASM Hash | Explorer |
| :--- | :--- | :--- |
| **MandateAccount WASM (`v0.8.0`)** | `b79807f5552ffd8be331cf97d563a046446670d2f4d59e6bdfe4d5e13d7df9f4` | Uploaded on Testnet |
| **Mock USDC WASM (SEP-41, 7 dec)** | `4cee82f521794159fa8a054e2800fe64e7b2547bc025fd44079d8e014fe6f3b6` | Uploaded on Testnet |
| **MandateRegistry WASM** | `e867b833fce1f9f67799a200e94bb7c92f347d6d503af29117976ae3fd03f279` | Uploaded on Testnet |
| **MandateFactory WASM** | `8080bacd3b51194ec436d8eff5becb0caf8769a9d5f76ac3411d4d81c268e89e` | Uploaded on Testnet |
| **Ed25519Verifier (Shared)** | `CCEG52BGU6M3D5MU3DJ2TXGJLUCT2WLK677FRXCXKUAQSPOLAYNWLHCP` | [Stellar Expert](https://stellar.expert/explorer/testnet/contract/CCEG52BGU6M3D5MU3DJ2TXGJLUCT2WLK677FRXCXKUAQSPOLAYNWLHCP) |
| **MandatePolicy (Shared)** | `CAQUD533DKC5WIZT6QZGGS4M5O4YYBMEGWVUMKCFQFLUJ4WII5ZUCNEH` | [Stellar Expert](https://stellar.expert/explorer/testnet/contract/CAQUD533DKC5WIZT6QZGGS4M5O4YYBMEGWVUMKCFQFLUJ4WII5ZUCNEH) |
| **MandateRegistry (Multi-Cell)** | `CBHS44KEM5W3Y6UTIM4JEHJJ6XHYXPELYHJCKOO2SLGWCN3D5EFNDFYD` | [Stellar Expert](https://stellar.expert/explorer/testnet/contract/CBHS44KEM5W3Y6UTIM4JEHJJ6XHYXPELYHJCKOO2SLGWCN3D5EFNDFYD) |
| **MandateFactory (Cell Deployer)** | `CDD63Z2FN7JYC5G2P762EBOV3SSVEGRFZNMN2VXXCRHUL7DXELC3VQUI` | [Stellar Expert](https://stellar.expert/explorer/testnet/contract/CDD63Z2FN7JYC5G2P762EBOV3SSVEGRFZNMN2VXXCRHUL7DXELC3VQUI) |
| **Cell A — Supplier Payments Cell** | `CDFSDKZUGQJNRYOXYJZ5ZF3XE62OTIAHHFTWLLY4ASUEFULZJIQ726SM` | [Stellar Expert](https://stellar.expert/explorer/testnet/contract/CDFSDKZUGQJNRYOXYJZ5ZF3XE62OTIAHHFTWLLY4ASUEFULZJIQ726SM) |
| **Cell B — Contractor Payroll Cell** | `CABBAQ5QDJ7MOKJFXF3FC4CALC3YLBL7LNQDLGU73424P5MKLQX5UFVB` | [Stellar Expert](https://stellar.expert/explorer/testnet/contract/CABBAQ5QDJ7MOKJFXF3FC4CALC3YLBL7LNQDLGU73424P5MKLQX5UFVB) |
| **Dashboard Mock USDC (testnet)** | `CBJGUWG4WVA7P7HDI7KVHRTDEHD67UBZ6CZMPI2XQGFNLG5CJ4JE6KA2` | [Stellar Expert](https://stellar.expert/explorer/testnet/contract/CBJGUWG4WVA7P7HDI7KVHRTDEHD67UBZ6CZMPI2XQGFNLG5CJ4JE6KA2) |

---

## 10. Transaction Evidence Table (Stellar Testnet)

| Action | Status | Stellar Testnet Transaction Hash |
| :--- | :--- | :--- |
| Cell A (Supplier Payments) Smart Account Deployment | Settled | [`c4669a70…a4eb7`](https://stellar.expert/explorer/testnet/tx/c4669a705c15b3fa81ddaee2b24be35011f5faec56cc30a520a52d6ba37a4eb7) |
| MandateRegistry — Authorize MandateFactory (`set_factory`) | Settled | [`098eb5e2…5a4c96`](https://stellar.expert/explorer/testnet/tx/098eb5e2842cf093944126ea59aa21aa42b2fbbd97b7bb245c695290335a4c96) |
| MandateRegistry — Register Cell A (`acme/supplier`) | Settled | [`63a72542…a59bc`](https://stellar.expert/explorer/testnet/tx/63a725425455ecd3cebe4a49e160eaca8317eccf6b6b58f969a630902a5a59bc) |
| MandateFactory — Deploy & Register Cell B (`acme/payroll`) | Settled | [`2d74891b…c44c83`](https://stellar.expert/explorer/testnet/tx/2d74891bf8643c86f01f0e483e8f3e81c72be48b72c4a5ddae6b8f80e7c44c83) |
| Cell B — Fund Contractor Payroll Cell (`250 Mock USDC`) | Settled | [`39330664…59c69f`](https://stellar.expert/explorer/testnet/tx/3933066453e6d97db14a2dd3b37318720ac55841bc5b90384adb62a56a59c69f) |
| Cell B — Contractor Payout (`0.5 Mock USDC`) | Settled | [`8deac8c6…1f4bc`](https://stellar.expert/explorer/testnet/tx/8deac8c633110a6a1f4459e2525a9cde544944236614107c10bde46d59a1f4bc) |
| Ephemeral Judge Demo — Legitimate Supplier Payout (`0.5 Mock USDC`) | Settled | [`e35d5545…157ee6`](https://stellar.expert/explorer/testnet/tx/e35d5545c8fc181080e9ed2fea78bcf51c3e300a8e987cf83baeeddc8c157ee6) |
| Ephemeral Judge Demo — Owner Kill Switch | Settled | [`c8a5c76a…6aa5eb`](https://stellar.expert/explorer/testnet/tx/c8a5c76a4981756c27c9e9dc876788fdeadc64cf683cfab2da144d623e6aa5eb) |
| Ephemeral Judge Demo — Owner Unrestricted Withdraw (`19.5 Mock USDC`) | Settled | [`aac83123…62f779`](https://stellar.expert/explorer/testnet/tx/aac83123c0479568ceb00a4295bf8acaddcf9194c35de4e549a1f32c3062f779) |
| Dashboard — Legitimate Supplier Payout (`0.5 Mock USDC`) | Settled | [`1c578a60…5eefd8`](https://stellar.expert/explorer/testnet/tx/1c578a60985fb8127b6f23a0ae555cc1b4b9931c250d9a55cae91686545eefd8) |
| Dashboard — Legitimate Supplier Payout (`0.5 Mock USDC`, Scene 01) | Settled | [`9479463a…3594c`](https://stellar.expert/explorer/testnet/tx/9479463aa504095dd384d1530b57ca180faa5d246ae1dd939cd9af928663594c) |
| Dashboard — Owner Kill Switch (Revoked Rule #3) | Settled | [`7d55e928…3fa77b`](https://stellar.expert/explorer/testnet/tx/7d55e9283a84afeb5cef3af9ffe0f9956c19569cee653ffe6c1b61df283fa77b) |

> **Public Cell Proof Page:** Open `/passport` in the web app to inspect live `MandateRegistry::list_cells()` data, contract addresses, WASM hashes, auditor IDs, and honest limitations directly from Stellar Testnet.

---

## 10b. Mandate Veil Roadmap & Honest Spike 0 Findings

We benchmarked OpenZeppelin's confidential token stack (`stellar-confidential = "0.8.0"`, published Oct 2026) alongside `stellar-confidential-token-sdk@0.1.9` (published Aug 2026) before integrating confidential amounts:

- **What works today:** Client-side UltraHonk proving runs cleanly in Node.js via `@aztec/bb.js` (`proveRegister`: 2.31s, `proveTransfer`: 5.81s, 14,592-byte proofs).
- **Verified SDK / Crate Mismatch (Kill Criterion Honored):** `stellar-confidential 0.8.0` requires `r_tilde_aud_s` in `TransferPayload`, `WithdrawPayload`, `SetSpenderPayload`, and `SpenderTransferPayload`, whereas the latest published npm prover SDK (`0.1.9`) bundles pre-0.8.0 circuits without `r_tilde_aud_s` and without `set_spender` / `spender_transfer` circuits.
- **Positioning vs. Gloam:** *Gloam makes payments private. Mandate Veil makes organisational payouts private, bounded, and accountable.* Gloam hides more transaction metadata today; Mandate enforces pre-committed recipient whitelists, per-tx/rolling caps, transfer-only authority, isolated multi-cell treasuries, and instant kill switches on-chain today, with confidential amounts (`stellar-confidential v0.8.0`) queued once v0.8.0 Noir circuit artifacts and TypeScript witness builders align.

---

## 11. Zero-Key Judge Demo

No private keys, no browser wallet, and no Rust compilation required:

```bash
npm install
npm run demo
```

`npm run demo` generates fresh ephemeral Owner, Operator, and Supplier keypairs in memory, funds them via Stellar Testnet Friendbot, instantiates a clean `MockUsdc` + `MandateAccount` from our uploaded Testnet WASM hashes, mints `20 Mock USDC (testnet)`, and verifies all 6 end-to-end steps (legitimate payout, `#3901` inflated invoice, `#3903` non-whitelisted recipient, Owner Kill Switch `#3000`, and Owner unrestricted withdrawal).

---

## 12. Local Setup

```bash
git clone <repo-url>
cd mandate
npm install
cp .env.example .env          # Optional: add Testnet demo keys for `/web` or run `npm run deploy`
npm run dev                   # Open http://localhost:3000
```

---

## 13. Tests

- **Soroban Contract Tests (`13 tests`):** `cd contracts && cargo test`
  - `11` tests in `mandate-account` (legitimate transfer succeeds; per-tx cap `#3901`; rolling 24h cap `#3902` & rollover; non-whitelisted `#3903`; lookalike `#3903`; expired mandate; revoked operator + Owner withdraw; unauthorized `approve` `#3905`; multi-agent independent caps; isolated multi-cell boundary & independent kill switch) + `2` tests in `mandate-registry` (cell registration/listing & unauthorized caller `#3950`).
- **Security & Replay Tests:** `npm run test:security`
  - Proves HMAC-signed owner session verification rejects tampered/expired tokens, unauthenticated owner mutation routes return `401 Unauthorized` (when `TEST_BASE_URL` is set), and payment-proof replay & duplicate invoice IDs are rejected.
- **Typecheck & Production Build:** `npm run typecheck && npm run build:web`

---

## 14. Architecture Diagram

```text
+-----------------------------------+        Operator Signs v0.8.0        +-----------------------------------+
| Payout Operations & Owner UI      |        AuthDigestPreimage           | MandateAccount (OZ v0.8.0)        |
|  • Left: 9 Verification Scenes    | ----------------------------------> |  • Rule #0: Unrestricted Owner    |
|  • Right: Auth'd Owner Controls   |                                     |  • Rule #1: Finance Officer       |
+-----------------------------------+                                     |  • Rule #2: Procurement Agent     |
                 |                                                        +-----------------------------------+
                 | HMAC-signed Owner Session                                                |
                 v                                                                          | __check_auth()
+-----------------------------------+                                                       v
| Next.js Server APIs (Rate-Limited)|                                     +-----------------------------------+
|  • /api/payout/scene (9 scenes)   |                                     | MandatePolicy (39XX + TTLs)       |
|  • /api/owner/* (401 w/o session) |                                     |  • #3901 Per-tx cap               |
|  • /api/x402/* (x402-style +      |                                     |  • #3902 Rolling 24h cap          |
|    replay/duplicate-invoice guard)|                                     |  • #3903 Verified supplier list   |
+-----------------------------------+                                     |  • #3904 Expiry / Revocation      |
                                                                          |  • #3905 transfer()-only guard    |
                                                                          +-----------------------------------+
```

---

## 15. Security Model
- **Server-Side Owner Authentication:** All owner mutation & withdrawal routes (`/api/owner/mandate`, `/api/owner/policy`, `/api/owner/withdraw`, `/api/demo/revoke`) require a server-verified HMAC-SHA256 `HttpOnly` session cookie (`/api/owner/session`) or `Authorization: Bearer <OWNER_ADMIN_TOKEN>`. Unauthenticated requests fail with `401 Unauthorized`. Public deployments can also set `DISABLE_PUBLIC_OWNER_MUTATIONS=true`.
- **Rate Limiting:** Sliding-window per-IP rate limiting protects owner, operator, and x402-style routes.
- **Replay & Duplicate-Invoice Protection:** Payment proofs are bound to invoice IDs, persisted to prevent proof reuse (`402`) and duplicate invoice payment (`409`), and rejected if older than 10 minutes.
- **Zero Secret Leakage:** No private keys are committed in `.env.example`, returned in API responses, or exposed to the browser.
- **Explicit TTL Management:** All contracts extend persistent and instance storage TTLs on state updates so Testnet contracts do not expire mid-demo.

---

## 16. Threat Model
- **Primary Threat:** Treasury operator or signer compromise (BEC supplier impersonation, address poisoning, stolen operator key, poisoned signing UI substituting `approve`/admin calls, or rogue operator inflation/drain).
- **Blast Radius Bound:** Even a fully compromised operator key can only invoke `transfer()` on one configured token, only to pre-committed supplier addresses, up to `max_per_tx` per transfer and `max_per_period` per 24h window, until `valid_until` or Owner Kill Switch revocation.

---

## 17. Innovation and Differentiation

Mandate does not claim to have invented spending caps, whitelists, or smart accounts—OpenZeppelin documents capped smart-account patterns. Mandate's innovation is **pre-committed payout authority** that converges five real payout attack paths onto one on-chain policy wall:

| Alternative | Why Mandate Is Different |
| :--- | :--- |
| **Multisig (e.g., 2-of-3)** | Controls *how many* keys sign, not *what* each key may pay, to whom, or how much. |
| **App-level allowlists** | Enforced in web2 databases; bypassed immediately if an operator signing key is stolen. |
| **Invoice / AP tools** | Record invoices and approvals off-chain; do not enforce payout authority on-chain. |
| **Generic escrow** | Holds funds for bilateral milestones; does not govern ongoing delegated treasury payouts. |
| **Institutional custody engines** | Powerful, but enterprise-priced, vendor-mediated, and not Stellar-native mid-market tooling. |
| **AI agent guardrail vaults** | Similar primitives applied to a weaker, crowded AI-overspend wedge rather than real payout diversion. |

---

## 18. Market and Business Model
- **Target Organisations:** Remittance platforms, payroll platforms, marketplaces, crypto-native SMBs, fintechs below institutional custody scale, and DAO operations teams holding an operating USDC float on Stellar.
- **Business Model:**
  - SaaS subscription per organisation / smart-account treasury.
  - Per-operator mandate seat pricing.
  - Payout-volume tiers above free/starter float thresholds.
  - Paid add-ons: supplier address verification/attestation, real-time anomaly alerting, accounting/ERP exports, and human approval-escalation workflows.
  - Partner distribution through Stellar disbursement, payroll, and marketplace platforms.

---

## 19. Expansion Templates (Same Contracts, Zero Redeploy)
1. **Supplier & partner payouts** *(primary wedge)*
2. **Contractor payroll**
3. **Aid and grant disbursement**
4. **DAO operations committees**

---

## 20. Honest Limitations
- **Owner key residual risk:** Owner `Rule #0` is unrestricted and remains the catastrophic single-key risk. If the owner key is compromised or the owner is socially engineered into whitelisting an attacker, Mandate cannot save the treasury.
- **Whitelist enforcement vs. identity verification:** Mandate enforces a pre-committed verified-payee list on-chain; it does not verify real-world supplier identity by itself.
- **Caps bound loss, not eliminate it:** A rogue operator can still cause loss up to its per-tx and rolling caps to whitelisted recipients before revocation.
- **Mock USDC (testnet) only:** The demo uses a deployed SEP-41 `Mock USDC (testnet)` token whose minting is controlled by the deployer admin key—it is **not Circle USDC** and **not mainnet-ready**.
- **Custom x402-style flow:** The optional Procurement Agent endpoints use a custom **x402-style** HTTP 402 header/proof verification flow rather than a third-party x402 facilitator.
- **Unaudited contracts & no compliance claims:** Contracts have not undergone an independent third-party security audit. Mandate makes no fraud-proof, BEC-proof, sanctions-screening, KYT, or compliance-ready claims.

---

## 21. Roadmap
1. Threshold (M-of-N) owner approval (`Rule #0` multisig)
2. Whitelist-change timelock (delay before newly added suppliers become payable)
3. Out-of-band supplier address attestation & KYB hooks
4. Human approval escalation queue for invoices exceeding per-tx caps
5. Real-time alerting, ERP accounting exports, and signed audit receipts
6. Independent security audit and Stellar Mainnet deployment with Circle USDC SAC

---

## 22. License
MIT License — see [LICENSE](./LICENSE).
