import test from "node:test";
import assert from "node:assert/strict";
import {
  CHANGED_SUPPLIER_WALLET,
  PAYROLL_CELL_ID,
  SUPPLIER_CELL_ID,
  VERIFIED_SUPPLIER_WALLET,
  evaluateInvoiceMandate,
  getDemoInvoiceMandate,
  getPendingSupplierChange,
} from "../app/lib/invoice-mandate.ts";

test("approved invoice mandate passes all checks when unspent and active", () => {
  const mandate = { ...getDemoInvoiceMandate(), status: "approved" };
  const result = evaluateInvoiceMandate(mandate, {
    invoiceId: mandate.invoiceId,
    invoiceHash: mandate.invoiceHash,
    supplierWallet: VERIFIED_SUPPLIER_WALLET,
    amountStroops: 5_000_000n,
    treasuryCellContract: SUPPLIER_CELL_ID,
    operator: mandate.operator,
    executedNonces: new Set(),
    pendingSupplierWallets: new Set(),
  });
  assert.equal(result.allowed, true);
  assert.equal(result.blockingCode, null);
});

test("changed supplier address is blocked with INV_SUPPLIER_MISMATCH / #3903", () => {
  const mandate = { ...getDemoInvoiceMandate(), status: "approved" };
  const result = evaluateInvoiceMandate(mandate, {
    invoiceId: mandate.invoiceId,
    invoiceHash: mandate.invoiceHash,
    supplierWallet: CHANGED_SUPPLIER_WALLET,
    amountStroops: 5_000_000n,
    treasuryCellContract: SUPPLIER_CELL_ID,
    operator: mandate.operator,
  });
  assert.equal(result.allowed, false);
  assert.equal(result.blockingCode, "INV_SUPPLIER_MISMATCH / #3903");
});

test("inflated invoice amount is blocked with INV_AMOUNT_EXCEEDED / #3901", () => {
  const mandate = { ...getDemoInvoiceMandate(), status: "approved" };
  const result = evaluateInvoiceMandate(mandate, {
    invoiceId: mandate.invoiceId,
    invoiceHash: mandate.invoiceHash,
    supplierWallet: VERIFIED_SUPPLIER_WALLET,
    amountStroops: 20_000_000n,
    treasuryCellContract: SUPPLIER_CELL_ID,
    operator: mandate.operator,
  });
  assert.equal(result.allowed, false);
  assert.equal(result.blockingCode, "INV_AMOUNT_EXCEEDED / #3901");
});

test("duplicate invoice replay is blocked with INV_DUPLICATE_REPLAY", () => {
  const mandate = { ...getDemoInvoiceMandate(), status: "executed" };
  const result = evaluateInvoiceMandate(mandate, {
    invoiceId: mandate.invoiceId,
    invoiceHash: mandate.invoiceHash,
    supplierWallet: VERIFIED_SUPPLIER_WALLET,
    amountStroops: 5_000_000n,
    treasuryCellContract: SUPPLIER_CELL_ID,
    operator: mandate.operator,
    executedNonces: new Set([mandate.nonce]),
  });
  assert.equal(result.allowed, false);
  assert.equal(result.blockingCode, "INV_DUPLICATE_REPLAY");
});

test("pending supplier under supplier-change delay is blocked with INV_SUPPLIER_PENDING", () => {
  const mandate = { ...getDemoInvoiceMandate(), status: "approved" };
  const pending = getPendingSupplierChange();
  const result = evaluateInvoiceMandate(mandate, {
    invoiceId: mandate.invoiceId,
    invoiceHash: mandate.invoiceHash,
    supplierWallet: pending.wallet,
    amountStroops: 5_000_000n,
    treasuryCellContract: SUPPLIER_CELL_ID,
    operator: mandate.operator,
    pendingSupplierWallets: new Set([pending.wallet]),
  });
  assert.equal(result.allowed, false);
  assert.equal(result.blockingCode, "INV_SUPPLIER_PENDING");
});

test("wrong treasury cell is blocked with INV_WRONG_CELL / #3016", () => {
  const mandate = { ...getDemoInvoiceMandate(), status: "approved" };
  const result = evaluateInvoiceMandate(mandate, {
    invoiceId: mandate.invoiceId,
    invoiceHash: mandate.invoiceHash,
    supplierWallet: VERIFIED_SUPPLIER_WALLET,
    amountStroops: 5_000_000n,
    treasuryCellContract: PAYROLL_CELL_ID,
    operator: mandate.operator,
  });
  assert.equal(result.allowed, false);
  assert.equal(result.blockingCode, "INV_WRONG_CELL / #3016");
});

test("expired invoice mandate is blocked with INV_EXPIRED / #3904", () => {
  const mandate = {
    ...getDemoInvoiceMandate(),
    status: "approved",
    expiry: "2024-12-31T00:00:00Z",
  };
  const result = evaluateInvoiceMandate(mandate, {
    invoiceId: mandate.invoiceId,
    invoiceHash: mandate.invoiceHash,
    supplierWallet: VERIFIED_SUPPLIER_WALLET,
    amountStroops: 5_000_000n,
    treasuryCellContract: SUPPLIER_CELL_ID,
    operator: mandate.operator,
    nowMs: Date.parse("2026-12-29T00:00:00Z"),
  });
  assert.equal(result.allowed, false);
  assert.equal(result.blockingCode, "INV_EXPIRED / #3904");
});
