# Mandate — Pre-Committed Payouts

**One-line description:**
A compromised or fooled operator can no longer divert the treasury: Mandate locks approved suppliers, caps, expiry and transfer-only authority into Soroban before an operator can request payment.

---

## Links
- **Live Demo:** https://web-five-lovat-ppreq5pigu.vercel.app/
- **Treasury Cells (Isolation Proof):** https://web-five-lovat-ppreq5pigu.vercel.app/passport
- **Public Repository:** https://github.com/Chima30/mandate

---

## Problem & Architecture
Mandate is a pre-committed payout system for organisations holding operating stablecoin floats on Stellar.

Supplier payment diversion happens when a valid operator key signs the wrong payment: a fake changed-address invoice, address-poisoning lookalike, stolen operator key, rogue employee or poisoned signing interface. Multisig alone does not solve this when signers approve a payload they cannot verify.

Mandate moves payout authority into Soroban before payment day. The treasury owner creates isolated treasury cells for departments or programmes, approves recipients, sets per-payment and rolling caps, sets expiry, restricts operators to transfer-only actions and keeps an instant kill switch. Operators can pay approved suppliers, but cannot redirect funds to a new address, inflate an invoice beyond cap, approve a token spender, edit the mandate or spend from another department’s cell.

Mandate uses OpenZeppelin Stellar Smart Accounts `v0.8.0`, Soroban policy contracts, a factory and registry for isolated cells, and `Mock USDC (testnet)`. Confidential payout amounts through Mandate Veil are roadmap, not claimed as live.

---

## Contract IDs (Stellar Testnet)
- **Supplier Payments Cell:** `CDFSDKZUGQJNRYOXYJZ5ZF3XE62OTIAHHFTWLLY4ASUEFULZJIQ726SM`
- **Contractor Payroll Cell:** `CABBAQ5QDJ7MOKJFXF3FC4CALC3YLBL7LNQDLGU73424P5MKLQX5UFVB`
- **MandatePolicy:** `CAQUD533DKC5WIZT6QZGGS4M5O4YYBMEGWVUMKCFQFLUJ4WII5ZUCNEH`
- **Ed25519Verifier:** `CCEG52BGU6M3D5MU3DJ2TXGJLUCT2WLK677FRXCXKUAQSPOLAYNWLHCP`
- **Mock USDC (testnet):** `CBJGUWG4WVA7P7HDI7KVHRTDEHD67UBZ6CZMPI2XQGFNLG5CJ4JE6KA2`
- **MandateFactory:** `CDD63Z2FN7JYC5G2P762EBOV3SSVEGRFZNMN2VXXCRHUL7DXELC3VQUI`
- **MandateRegistry:** `CBHS44KEM5W3Y6UTIM4JEHJJ6XHYXPELYHJCKOO2SLGWCN3D5EFNDFYD`

---

## Transaction Evidence (Stellar Testnet)
- **Legitimate supplier payout (0.50 Mock USDC, Ledger #6,509,881):** [`3cd40fc23163a9d40d24e2a75bec2182c7b2249049714f505effadef76ef2959`](https://stellar.expert/explorer/testnet/tx/3cd40fc23163a9d40d24e2a75bec2182c7b2249049714f505effadef76ef2959)
- **Changed-address block:** Soroban preflight rejection (`Error(Contract, #3903)` — recipient not on pre-committed supplier whitelist; balance unchanged, no settled transaction hash because funds never moved)
- **Contractor Payroll cell created:** [`2d74891bf8643c86f01f0e483e8f3e81c72be48b72c4a5ddae6b8f80e7c44c83`](https://stellar.expert/explorer/testnet/tx/2d74891bf8643c86f01f0e483e8f3e81c72be48b72c4a5ddae6b8f80e7c44c83)
- **Contractor Payroll cell funded (250 Mock USDC):** [`3933066453e6d97db14a2dd3b37318720ac55841bc5b90384adb62a56a59c69f`](https://stellar.expert/explorer/testnet/tx/3933066453e6d97db14a2dd3b37318720ac55841bc5b90384adb62a56a59c69f)
- **Contractor payout settled (0.50 Mock USDC):** [`8deac8c633110a6a1f4459e2525a9cde544944236614107c10bde46d59a1f4bc`](https://stellar.expert/explorer/testnet/tx/8deac8c633110a6a1f4459e2525a9cde544944236614107c10bde46d59a1f4bc)
- **Cross-cell rejection:** Soroban preflight rejection (`Error(Contract, #3016)` — Supplier Payments operator blocked on Contractor Payroll cell; no settled transaction hash)

---

## Honest Limitations
- Stellar Testnet only; uses `Mock USDC (testnet)`, not Circle USDC.
- Sender, recipient, amount and timing are public on the ledger.
- Confidential payout amounts (Mandate Veil) are roadmap pending upstream `stellar-confidential v0.8.0` TypeScript prover alignment.
- Owner key compromise remains catastrophic; the owner key should stay cold.
- Mandate does not verify supplier identity by itself.
- Contracts are not audited and not mainnet-ready.
- Local paid invoice routes are `x402-style` (not a full external facilitator).

---

## Zero-Key Judge Demo
```bash
git clone https://github.com/Chima30/mandate.git
cd mandate
npm install
npm run demo
```
