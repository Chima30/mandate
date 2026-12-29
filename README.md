# Mandate

## The problem

A company keeps money in a Stellar wallet to pay suppliers. Someone in finance has to make those payments every week.

That creates a simple risk: the person who can pay a supplier can also pay the wrong person.

An attacker does not always need to hack the wallet. They can send a fake invoice that looks like it came from a real supplier, with one detail changed: the wallet address. They can copy a supplier’s name, use a lookalike address, compromise the finance officer’s key, or trick the officer into approving a payment that looks normal.

If the finance officer signs it, the money moves. The payment was authorised, but it went to the wrong place.

The usual choices are not great. Give the finance officer full wallet access and trust that nothing goes wrong. Or keep every payment with the owner, which slows the business down and means the owner key is used all the time.

Mandate is built for the middle ground: let people make approved payments without giving them control of the treasury.

## What Mandate does

Mandate lets the owner decide the payment rules before payment day.

The owner chooses:

- who can be paid;
- how much can be paid at once;
- how much can be paid in a rolling 24-hour period;
- when the permission expires;
- which operator can make the payment;
- and when to switch that operator off.

Those rules are stored in Soroban smart contracts on Stellar. The operator gets a limited key. That key can pay an approved supplier within the rules. It cannot quietly change the supplier address, raise the limit, approve another spender, edit the mandate, or spend from another department’s treasury cell.

So if a fake invoice arrives with a changed address, the payment is blocked before funds move. If the invoice amount is inflated above the cap, it is blocked. If an operator tries to use the Supplier Payments key on the Contractor Payroll cell, it is blocked.

The point is not to stop every scam. The point is narrower and more practical: a fooled or compromised operator should not be able to divert company money outside rules the owner already approved.

Mandate does not invent spending caps or whitelists. It packages them for supplier payouts on Stellar and binds the operator to an approved invoice, so a fooled or compromised operator cannot quietly change the address, inflate the amount, reuse the invoice, or spend from another treasury cell.

**Other tools limit who can spend. Mandate limits what payment can exist.**

## A simple example

A business approves one supplier wallet for weekly payments. The finance officer can pay that supplier up to a set amount each day.

One morning, a new invoice arrives. It looks like the supplier’s invoice, but the wallet address has been changed.

With a normal wallet, the finance officer might pay it and only discover the problem later.

With Mandate, Soroban checks the address against the approved supplier list first. The changed address is not approved, so the payment stops. The balance does not move.

The real supplier can still be paid. The fake one cannot.

## Treasury cells

Mandate also separates money by purpose.

Supplier Payments and Contractor Payroll are different treasury cells. Each cell has its own smart-account contract, balance, operator and approved payees. A key for one cell should not work on the other.

This matters because one mistake or one stolen operator key should not expose every payout budget in the company.

## Try the demo

- **Live demo:** https://web-five-lovat-ppreq5pigu.vercel.app/
- **Treasury Cells:** https://web-five-lovat-ppreq5pigu.vercel.app/passport
- **Repo:** https://github.com/Chima30/mandate

No wallet connection is needed for the judge demo. It runs on Stellar testnet with Mock USDC, not real money.

What to check:

1. The verified historical receipts show one legitimate supplier payout settled and one changed-address invoice blocked.
2. Try the changed-address invoice. It should block with preflight error `#3903` and leave the balance unchanged.
3. Open [Treasury Cells](https://web-five-lovat-ppreq5pigu.vercel.app/passport) and confirm Supplier Payments and Contractor Payroll are separate contracts.
4. Open the transaction evidence links and confirm they resolve on Stellar testnet.

![Mandate — Pre-Committed Payouts Dashboard](./docs/dashboard-preview.png)

## How to run

### Clone and install

```bash
git clone https://github.com/Chima30/mandate.git
cd mandate
npm install
```

### One-command zero-key demo (Stellar Testnet)

No private keys, no browser wallet, and no Rust compilation required:

```bash
npm run demo
```

`npm run demo` generates fresh ephemeral Owner, Operator, and Supplier keypairs in memory, funds them via Stellar Testnet Friendbot, instantiates a clean `MockUsdc` + `MandateAccount` from our uploaded Testnet WASM hashes, mints `20 Mock USDC (testnet)`, and verifies all 6 end-to-end steps: legitimate payout, `#3901` inflated invoice, `#3903` non-whitelisted recipient, Owner Kill Switch (`#3000`), and Owner unrestricted withdrawal.

### Run the web dashboard locally

```bash
cp .env.example .env          # No private secrets committed; optional Testnet keys or `npm run deploy`
npm run dev                   # Open http://localhost:3000 (and /passport for Treasury Cells)
```

### Run all checks and tests

```bash
cd contracts && cargo test    # 13 Soroban contract unit tests
npm run test:security         # Owner auth, 401 enforcement, replay & duplicate-invoice tests
npm run test:evidence         # Validates every 64-char evidence tx hash against Horizon Testnet
npm run typecheck             # TypeScript checks for agent + web
npm run build:web             # Next.js production build
```

## What is built

- **Soroban smart contracts (`/contracts`):**
  - `MandateAccount` built on OpenZeppelin `stellar-accounts v0.8.0` with unrestricted Owner `Rule #0` and scoped Operator rules (`CallContract(token)`).
  - `MandatePolicy` enforcing transfer-only authority (`#3905`), verified supplier whitelist (`#3903`), per-payment cap (`#3901`), rolling 24-hour (`17,280`-ledger) cap (`#3902`), expiry (`#3904` / `#3000`), and explicit storage TTL extensions.
  - `Ed25519Verifier` verifying `v0.8.0` `AuthDigestPreimage` (`preimage-v1`) signatures.
  - `MandateFactory` and `MandateRegistry` for deploying and indexing isolated multi-cell treasuries.
  - `Mock USDC (testnet)` SEP-41 token (7 decimals) for repeatable Testnet testing.
- **TypeScript client & zero-key CLI demo (`/agent`):** Ephemeral keypair generation, Friendbot funding, contract instantiation, and full 6-step judge verification (`npm run demo`).
- **Live proof web app (`/web`):**
  - Homepage (`/`) with signed mandate instrument, forked settlement/block route, verified historical receipts, live verdict ledger, 9 attack scenes, **Invoice-bound mandate** (6 scenes: approved invoice, changed address, duplicate invoice, inflated amount, new supplier pending delay, wrong cell + Mandate Passport receipt), optional Freighter owner wallet connection, and locked-by-default authenticated Owner Admin controls.
  - **Honest enforcement boundary:** Recipient whitelist (`#3903`), per-payment cap (`#3901`), rolling 24h cap (`#3902`), transfer-only authority (`#3905`), expiry (`#3904` / `#3000`), and cross-cell isolation (`#3016`) are enforced **on-chain by Soroban**. Invoice commitment hash, single-use nonce replay lock, and the 30s demo supplier-change delay are enforced in the **server-side pre-execution mandate gate** for this hackathon build (Soroban contract extension planned).
  - Treasury Cells page (`/passport`) reading live `MandateRegistry::list_cells()` data, contract addresses, balances, and cross-cell isolation proof directly from Stellar Testnet.
  - Optional Procurement Agent using custom x402-style HTTP 402 endpoints with replay and duplicate-invoice protection.

## Contract IDs

All contracts and WASM artifacts are deployed on **Stellar Testnet**:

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

## Transaction evidence

Blocked attacks are **preflight/simulation diagnostics** stopped by Soroban `__check_auth` before submission, so no funds move and no settled transaction hash exists. Only confirmed ledger settlements display transaction hashes below:

| Action | Status | Stellar Testnet Transaction Hash |
| :--- | :--- | :--- |
| Dashboard — Legitimate Supplier Payout (`0.5 Mock USDC`, Latest Verified) | Settled | [`3cd40fc2…ef2959`](https://stellar.expert/explorer/testnet/tx/3cd40fc23163a9d40d24e2a75bec2182c7b2249049714f505effadef76ef2959) |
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

> **Public Cell Proof Page:** Open [`/passport`](https://web-five-lovat-ppreq5pigu.vercel.app/passport) to inspect live `MandateRegistry::list_cells()` data, contract addresses, WASM hashes, and cross-cell isolation directly from Stellar Testnet.

## Tests

- **Soroban Contract Tests (`13 tests`):** `cd contracts && cargo test`
  - `11` tests in `mandate-account` (legitimate transfer succeeds; per-tx cap `#3901`; rolling 24h cap `#3902` & rollover; non-whitelisted `#3903`; lookalike `#3903`; expired mandate; revoked operator + Owner withdraw; unauthorized `approve` `#3905`; multi-agent independent caps; isolated multi-cell boundary & independent kill switch) + `2` tests in `mandate-registry` (cell registration/listing & unauthorized caller `#3950`).
- **Security & Replay Tests:** `npm run test:security`
  - Proves HMAC-signed owner session verification rejects tampered/expired tokens, unauthenticated owner mutation routes return `401 Unauthorized` (when `TEST_BASE_URL` is set), and payment-proof replay & duplicate invoice IDs are rejected.
- **Settlement Verification Tests:** `node --test web/tests/settlement.test.mjs`
  - Proves simulation success alone never marks a payout `SETTLED` and hash truncation never mutates the 64-char explorer `href` or copied value.
- **Invoice-Bound Mandate & Pending-Supplier Tests:** `node --test web/tests/invoice-mandate.test.mjs`
  - Proves approved invoice passes, while changed supplier address, inflated amount, duplicate invoice replay, pending supplier under supplier-change delay, wrong treasury cell, and expired mandate are all blocked with clear error codes.
- **Evidence Hash Audit:** `npm run test:evidence` (or `AUDIT_LIVE_URL=https://web-five-lovat-ppreq5pigu.vercel.app npm run test:evidence`)
  - Extracts every transaction hash from source, `README.md`, `SUBMISSION.md`, and live HTML, validates 64-char lowercase hex, rejects placeholder patterns, and verifies `HTTP 200` + `successful=true` on Horizon Testnet.
- **Typecheck & Production Build:** `npm run typecheck && npm run build:web`

## Honest limits

- **Owner key residual risk:** Owner `Rule #0` is unrestricted and remains the catastrophic single-key risk. The owner key should stay cold. If the owner key is compromised or the owner is socially engineered into whitelisting an attacker, Mandate cannot save the treasury.
- **Whitelist enforcement vs. identity verification:** Mandate enforces a pre-committed verified-payee list on-chain; it does not verify real-world supplier identity by itself.
- **Caps bound loss, not eliminate it:** A rogue operator can still cause loss up to its per-tx and rolling caps to whitelisted recipients before revocation.
- **Mock USDC (testnet) only:** The demo uses a deployed SEP-41 `Mock USDC (testnet)` token whose minting is controlled by the deployer admin key—it is **not Circle USDC** and **not mainnet-ready**.
- **Public amounts today:** Sender, recipient, amount, and timing are public on Stellar Testnet. Confidential amounts (Mandate Veil) are roadmap, not live.
- **Custom x402-style flow:** The optional Procurement Agent endpoints use a custom **x402-style** HTTP 402 header/proof verification flow rather than a third-party x402 facilitator.
- **Unaudited contracts & no compliance claims:** Contracts have not undergone an independent third-party security audit. Mandate makes no fraud-proof, BEC-proof, sanctions-screening, KYT, or compliance-ready claims.

## Roadmap

1. Threshold (M-of-N) owner approval (`Rule #0` multisig)
2. Whitelist-change timelock (delay before newly added suppliers become payable)
3. Mandate Veil confidential payout amounts (once `stellar-confidential v0.8.0` circuit & SDK parity lands)
4. Out-of-band supplier address attestation & KYB hooks
5. Human approval escalation queue for invoices exceeding per-tx caps
6. Real-time alerting, ERP accounting exports, and signed audit receipts
7. Independent security audit and Stellar Mainnet deployment with Circle USDC SAC

---

## Technical reference

### Architecture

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

How enforcement works on-chain:
1. **Pre-Commit On-Chain:** The Owner deploys a `MandateAccount` (OpenZeppelin `stellar-accounts v0.8.0`) with unrestricted Owner `Rule #0` and one or more scoped Operator rules (`CallContract(token)`) governed by `MandatePolicy`.
2. **Execute Inside Bounds:** Operators sign `v0.8.0` `AuthDigestPreimage` (`preimage-v1`) payloads for SEP-41 `transfer()` calls. Inside `__check_auth`, `MandatePolicy.enforce()` checks:
   - Invoked function is strictly `transfer` (`#3905` blocks `approve` or admin calls).
   - Mandate is active and not expired (`valid_until`, `#3904` / `#3000`).
   - Recipient is in the pre-committed verified supplier whitelist (`#3903`).
   - Amount is within `max_per_tx` (`#3901`).
   - Cumulative spend over the rolling `17,280`-ledger (~24h) window is within `max_per_period` (`#3902`), evicting expired entries automatically.
3. **Instant Kill Switch:** If an operator key is compromised or suspected rogue, the Owner revokes that operator's context rule in one transaction while retaining unrestricted `Rule #0` custody and withdrawal access.

### Attack scenes and error codes

All 9 judge verification scenes are runnable in the dashboard and backed by Soroban unit tests:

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
| 9 | **Independent operators** (cross-rule escalation) | **Blocked in simulation** | `#3004` / `#3016` + unit test `test_multiple_scoped_agents_enforce_independent_limits` | **No** |

*Blocked attacks are explicitly labelled as **on-chain simulation diagnostics** (Soroban `__check_auth` reverts before submission; no funds move). Only confirmed ledger settlements display transaction hashes.*

### Security model

- **Server-Side Owner Authentication:** All owner mutation & withdrawal routes (`/api/owner/mandate`, `/api/owner/policy`, `/api/owner/withdraw`, `/api/demo/revoke`) require a server-verified HMAC-SHA256 `HttpOnly` session cookie (`/api/owner/session`) or `Authorization: Bearer <OWNER_ADMIN_TOKEN>`. Unauthenticated requests fail with `401 Unauthorized`. Public deployments can also set `DISABLE_PUBLIC_OWNER_MUTATIONS=true`.
- **Rate Limiting:** Sliding-window per-IP rate limiting protects owner, operator, and x402-style routes.
- **Replay & Duplicate-Invoice Protection:** Payment proofs are bound to invoice IDs, persisted to prevent proof reuse (`402`) and duplicate invoice payment (`409`), and rejected if older than 10 minutes.
- **Zero Secret Leakage:** No private keys are committed in `.env.example`, returned in API responses, or exposed to the browser.
- **Explicit TTL Management:** All contracts extend persistent and instance storage TTLs on state updates so Testnet contracts do not expire mid-demo.

### Threat model

- **Primary Threat:** Authorised-payment diversion in stablecoin payout operations—a valid operator key signs the wrong payment due to BEC supplier impersonation, address poisoning, stolen operator key, poisoned signing UI substituting `approve`/admin calls, or rogue operator inflation/drain.
- **Blast Radius Bound:** Even a fully compromised operator key can only invoke `transfer()` on one configured token, only to pre-committed supplier addresses, up to `max_per_tx` per transfer and `max_per_period` per 24h window, until `valid_until` or Owner Kill Switch revocation.

### Dated evidence and caveats

- **TRM Labs (2025 Crypto Crime / Hack Report):** Infrastructure attacks targeting keys, credentials, privileged access, and signing front-ends accounted for **$2.2 billion**—**76%** of stolen crypto value in 2025.
- **FBI IC3 (2025 Internet Crime Report):** **$3.05 billion** in reported Business Email Compromise (BEC) losses across **24,768 complaints** in 2025.
- **Association for Financial Professionals (AFP, 2025 Payments Fraud & Control Survey):** **74%** of surveyed US organisations reported being targeted or affected by BEC in 2025.
- **Address Poisoning Empirical Research:** **270 million** poisoning attempts and at least **$83.8 million** in confirmed stablecoin losses during the studied period.

> **Mandatory caveats:** Business email compromise occurs predominantly in fiat rails today, and **$3.05 billion is NOT Mandate's market size or TAM**. Statistics from different methodologies must not be added together. The thesis is **migration risk**: as supplier and partner payouts move onto stablecoin rails, payment diversion becomes instant and chargeback-free—making pre-committed on-chain payout bounds essential.

### Innovation and differentiation

Mandate builds on **OpenZeppelin Stellar Contracts** (`stellar-accounts v0.8.0`) and does not claim to have invented spending caps, whitelists, or smart accounts—OpenZeppelin documents capped smart-account patterns. Mandate's contribution is **pre-committed payout authority** across isolated treasury cells that converges five real payout attack paths onto one on-chain policy wall:

| Alternative | Why Mandate Is Different |
| :--- | :--- |
| **Multisig (e.g., 2-of-3)** | Controls *how many* keys sign, not *what* each key may pay, to whom, or how much. |
| **App-level allowlists** | Enforced in web2 databases; bypassed immediately if an operator signing key is stolen. |
| **Invoice / AP tools** | Record invoices and approvals off-chain; do not enforce payout authority on-chain. |
| **Generic escrow** | Holds funds for bilateral milestones; does not govern ongoing delegated treasury payouts. |
| **Institutional custody engines** | Powerful, but enterprise-priced, vendor-mediated, and not Stellar-native mid-market tooling. |
| **AI agent guardrail vaults** | Similar primitives applied to a weaker, crowded AI-overspend wedge rather than real payout diversion. |

### Market and business model

- **Buyer:** Head of Finance, Treasury lead, or Operations lead.
- **Target Organisations:** Remittance platforms, payroll platforms, marketplaces, crypto-native SMBs, fintechs below institutional custody scale, and DAO operations teams holding an operating USDC float on Stellar.
- **Business Model:**
  - SaaS subscription per organisation / smart-account treasury.
  - Per-operator mandate seat pricing.
  - Payout-volume tiers above free/starter float thresholds.
  - Paid add-ons: supplier address verification/attestation, real-time anomaly alerting, accounting/ERP exports, and human approval-escalation workflows.
  - Partner distribution through Stellar disbursement, payroll, and marketplace platforms.

### Expansion templates (same contracts, zero redeploy)

1. **Supplier & partner payouts** *(primary wedge)*
2. **Contractor payroll**
3. **Aid and grant disbursement**
4. **DAO operations committees**

### Mandate Veil roadmap & Spike 0 findings

We benchmarked OpenZeppelin's confidential token stack (`stellar-confidential = "0.8.0"`, published Oct 2026) alongside `stellar-confidential-token-sdk@0.1.9` (published Aug 2026) before integrating confidential amounts:

- **What works today:** Client-side UltraHonk proving runs cleanly in Node.js via `@aztec/bb.js` (`proveRegister`: 2.31s, `proveTransfer`: 5.81s, 14,592-byte proofs).
- **Verified SDK / Crate Mismatch (Kill Criterion Honored):** `stellar-confidential 0.8.0` requires `r_tilde_aud_s` in `TransferPayload`, `WithdrawPayload`, `SetSpenderPayload`, and `SpenderTransferPayload`, whereas the latest published npm prover SDK (`0.1.9`) bundles pre-0.8.0 circuits without `r_tilde_aud_s` and without `set_spender` / `spender_transfer` circuits.
- **Positioning vs. Gloam:** *Gloam makes payments private. Mandate Veil makes organisational payouts private, bounded, and accountable.* Gloam hides more transaction metadata today; Mandate enforces pre-committed recipient whitelists, per-tx/rolling caps, transfer-only authority, isolated multi-cell treasuries, and instant kill switches on-chain today, with confidential amounts (`stellar-confidential v0.8.0`) queued once v0.8.0 Noir circuit artifacts and TypeScript witness builders align.

## License

MIT License — see [LICENSE](./LICENSE).
