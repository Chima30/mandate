# 90-Second Demo Script — Mandate (Pre-Committed Payouts)

1. **Hook (0:00–0:08):**
   "A valid signing key can still sign the wrong payment. If an operator is fooled or compromised, stablecoin payouts are instant and irreversible."

2. **Problem (0:08–0:18):**
   "Supplier BEC, stolen operator keys, address poisoning, and poisoned signing interfaces all converge on authorised-payment diversion."

3. **Mandate Solution (0:18–0:28):**
   "Mandate lets a Treasury Owner pre-commit verified supplier addresses, token contract, per-tx cap, rolling 24-hour cap, expiry, and transfer-only authority on Stellar Soroban using OpenZeppelin smart accounts v0.8.0."

4. **Legitimate Supplier Payment (0:28–0:38):**
   *Click Scene 01 (Legitimate supplier payment — 0.5 Mock USDC).*
   "Inside the pre-committed rules, the Finance Officer pays a verified supplier on Stellar Testnet—settled with a real transaction hash and updated balance."

5. **Fake Changed-Address Invoice (0:38–0:46):**
   *Click Scene 02 (Fake changed-address invoice).*
   "When an attacker sends a fake 'updated wallet' invoice, MandatePolicy blocks it in simulation with `#3903`—funds never move."

6. **Lookalike Address (0:46–0:53):**
   *Click Scene 03 (Lookalike address).*
   "An address-poisoning lookalike copied from history hits the exact same `#3903` whitelist wall."

7. **Inflated Invoice (0:53–1:00):**
   *Click Scene 04 (Inflated invoice — 2.0 Mock USDC).*
   "Even to a verified supplier, an inflated 2 Mock USDC invoice is blocked by the 1 Mock USDC per-tx cap (`#3901`)."

8. **Payload Substitution (1:00–1:08):**
   *Click Scene 06 (Payload substitution — `approve`).*
   "If a poisoned frontend substitutes `approve()` for `transfer()`, transfer-only policy enforcement blocks it on-chain with `#3905`."

9. **Kill Switch & Owner Control (1:08–1:20):**
   *Unlock Owner Controls → click Kill Switch on Finance Officer → retry Scene 01.*
   "One click revokes the compromised operator on-chain. Retrying even a legitimate payment fails with `#3000`, while Treasury Owner Rule #0 remains in full control."

10. **Proof & Honest Scope (1:20–1:30):**
    "Every contract ID, verified Testnet transaction hash, 10 Soroban tests, security tests, zero-key `npm run demo`, and honest limitations are documented in the public repo."
