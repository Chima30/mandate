import crypto from "node:crypto";

export type InvoiceMandateStatus = "approved" | "executed" | "expired" | "revoked";
export type SupplierApprovalStatus = "active" | "pending";
export type EnforcementLayer = "soroban-onchain" | "server-pre-execution";

export interface InvoiceMandate {
  invoiceId: string;
  invoiceHash: string;
  supplierName: string;
  approvedSupplierWallet: string;
  maxAmount: string; // human USDC e.g. "0.50"
  maxAmountStroops: string;
  token: string;
  tokenContract: string;
  treasuryCell: string;
  treasuryCellContract: string;
  operator: string;
  expiry: string;
  expiryLedger: number;
  nonce: number;
  status: InvoiceMandateStatus;
}

export interface PendingSupplierChange {
  id: string;
  supplierName: string;
  wallet: string;
  status: SupplierApprovalStatus;
  delaySeconds: number;
  delayLabel: string;
  requestedAt: string;
  activatesAt: string;
  requiresApprover: string;
}

export interface MandateCheckResult {
  id: string;
  label: string;
  passed: boolean;
  layer: EnforcementLayer;
  code?: string;
  detail: string;
}

export interface MandatePassportReceipt {
  scene: InvoiceSceneId;
  title: string;
  invoiceId: string;
  invoiceHash: string;
  supplierName: string;
  supplierWallet: string;
  amount: string;
  treasuryCell: string;
  operator: string;
  verdict: "SETTLED" | "BLOCKED";
  checks: MandateCheckResult[];
  txHash: string | null;
  explorerUrl: string | null;
  ledger: number | null;
  preflightError: string | null;
  errorCode: string | null;
  balanceBefore: string;
  balanceAfter: string;
  balanceChanged: boolean;
  enforcementNote: string;
  timestamp: string;
}

export type InvoiceSceneId =
  | "approved-invoice"
  | "changed-address"
  | "duplicate-invoice"
  | "inflated-amount"
  | "new-supplier-pending"
  | "wrong-cell";

export const SUPPLIER_CELL_ID =
  "CDFSDKZUGQJNRYOXYJZ5ZF3XE62OTIAHHFTWLLY4ASUEFULZJIQ726SM";
export const PAYROLL_CELL_ID =
  "CABBAQ5QDJ7MOKJFXF3FC4CALC3YLBL7LNQDLGU73424P5MKLQX5UFVB";
export const MOCK_USDC_ID =
  "CBJGUWG4WVA7P7HDI7KVHRTDEHD67UBZ6CZMPI2XQGFNLG5CJ4JE6KA2";
export const VERIFIED_SUPPLIER_WALLET =
  "GDMDLQKLR7RZEA7MUTUPJQNKZ6RS4VQZ5EBT3PJP5KLFET4W5CUQMTFX";
export const CHANGED_SUPPLIER_WALLET =
  "GCWFYTRHDUB72E2YFOPXEVLNBD2OOIRXHQBBWJWJI4FGQ5PGUEYFYKYH";
export const VERIFIED_INVOICE_SETTLED_HASH =
  "3cd40fc23163a9d40d24e2a75bec2182c7b2249049714f505effadef76ef2959";
export const VERIFIED_INVOICE_SETTLED_LEDGER = 6509881;

export function computeInvoiceHash(input: {
  invoiceId: string;
  supplierName: string;
  approvedSupplierWallet: string;
  maxAmountStroops: string;
  tokenContract: string;
  treasuryCellContract: string;
  operator: string;
  expiryLedger: number;
  nonce: number;
}): string {
  const canonical = JSON.stringify({
    invoiceId: input.invoiceId,
    supplierName: input.supplierName,
    approvedSupplierWallet: input.approvedSupplierWallet,
    maxAmountStroops: input.maxAmountStroops,
    tokenContract: input.tokenContract,
    treasuryCellContract: input.treasuryCellContract,
    operator: input.operator,
    expiryLedger: input.expiryLedger,
    nonce: input.nonce,
  });
  return crypto.createHash("sha256").update(canonical).digest("hex");
}

export function getDemoInvoiceMandate(): InvoiceMandate {
  const base = {
    invoiceId: "INV-2026-041",
    supplierName: "Verified Supplier",
    approvedSupplierWallet: VERIFIED_SUPPLIER_WALLET,
    maxAmountStroops: "5000000",
    tokenContract: MOCK_USDC_ID,
    treasuryCellContract: SUPPLIER_CELL_ID,
    operator: "Finance Officer",
    expiryLedger: 6600000,
    nonce: 41,
  };
  return {
    ...base,
    invoiceHash: computeInvoiceHash(base),
    maxAmount: "0.50",
    token: "Mock USDC (testnet)",
    treasuryCell: "Supplier Payments",
    expiry: "2027-01-15T00:00:00Z",
    status: "executed",
  };
}

export function getPendingSupplierChange(nowMs = Date.now()): PendingSupplierChange {
  const delaySeconds = 30;
  return {
    id: "SUP-CHG-009",
    supplierName: "Pending Supplier Wallet (Unactivated)",
    wallet: CHANGED_SUPPLIER_WALLET,
    status: "pending",
    delaySeconds,
    delayLabel: "30s demo delay (production: 24–72h + owner / second approver)",
    requestedAt: new Date(nowMs - 5_000).toISOString(),
    activatesAt: new Date(nowMs + 25_000).toISOString(),
    requiresApprover: "Treasury Owner / Second Approver",
  };
}

export interface InvoiceExecutionAttempt {
  invoiceId: string;
  invoiceHash: string;
  supplierWallet: string;
  amountStroops: bigint;
  treasuryCellContract: string;
  operator: string;
  nowMs?: number;
  executedNonces?: Set<number>;
  pendingSupplierWallets?: Set<string>;
}

export function evaluateInvoiceMandate(
  mandate: InvoiceMandate,
  attempt: InvoiceExecutionAttempt
): {
  allowed: boolean;
  blockingCode: string | null;
  blockingReason: string | null;
  checks: MandateCheckResult[];
} {
  const checks: MandateCheckResult[] = [];
  const nowMs = attempt.nowMs ?? Date.now();
  const expiryMs = Date.parse(mandate.expiry);
  const maxStroops = BigInt(mandate.maxAmountStroops);

  const isPendingSupplier = attempt.pendingSupplierWallets?.has(attempt.supplierWallet) ?? false;
  checks.push({
    id: "supplier-active",
    label: "Supplier activation status",
    passed: !isPendingSupplier,
    layer: "server-pre-execution",
    code: isPendingSupplier ? "INV_SUPPLIER_PENDING" : undefined,
    detail: isPendingSupplier
      ? "Supplier wallet is pending activation (supplier-change delay active; requires owner/second approver)"
      : "Supplier wallet is active and cleared for payout",
  });

  const walletMatches = attempt.supplierWallet === mandate.approvedSupplierWallet;
  checks.push({
    id: "supplier-wallet",
    label: "Supplier wallet matches invoice mandate",
    passed: walletMatches,
    layer: "soroban-onchain",
    code: walletMatches ? undefined : "INV_SUPPLIER_MISMATCH / #3903",
    detail: walletMatches
      ? `Matches approved supplier ${mandate.approvedSupplierWallet.slice(0, 6)}…${mandate.approvedSupplierWallet.slice(-6)}`
      : `Attempted ${attempt.supplierWallet.slice(0, 6)}…${attempt.supplierWallet.slice(-6)} does not match approved supplier`,
  });

  const amountValid = attempt.amountStroops > 0n && attempt.amountStroops <= maxStroops;
  checks.push({
    id: "amount-cap",
    label: "Amount within approved invoice max",
    passed: amountValid,
    layer: "soroban-onchain",
    code: amountValid ? undefined : "INV_AMOUNT_EXCEEDED / #3901",
    detail: amountValid
      ? `Requested ${(Number(attempt.amountStroops) / 1e7).toFixed(2)} Mock USDC <= ${mandate.maxAmount} Mock USDC invoice max`
      : `Requested ${(Number(attempt.amountStroops) / 1e7).toFixed(2)} Mock USDC exceeds approved invoice max (${mandate.maxAmount} Mock USDC)`,
  });

  const hashMatches = attempt.invoiceHash === mandate.invoiceHash;
  checks.push({
    id: "invoice-hash",
    label: "Invoice commitment hash matches",
    passed: hashMatches,
    layer: "server-pre-execution",
    code: hashMatches ? undefined : "INV_HASH_MISMATCH",
    detail: hashMatches
      ? `SHA-256 commitment ${mandate.invoiceHash.slice(0, 10)}… verified`
      : "Invoice payload hash does not match owner-approved commitment",
  });

  const cellMatches = attempt.treasuryCellContract === mandate.treasuryCellContract;
  checks.push({
    id: "treasury-cell",
    label: "Treasury cell matches mandate",
    passed: cellMatches,
    layer: "soroban-onchain",
    code: cellMatches ? undefined : "INV_WRONG_CELL / #3016",
    detail: cellMatches
      ? `Bound to ${mandate.treasuryCell} (${mandate.treasuryCellContract.slice(0, 6)}…${mandate.treasuryCellContract.slice(-4)})`
      : `Attempted against wrong cell (${attempt.treasuryCellContract.slice(0, 6)}…${attempt.treasuryCellContract.slice(-4)}); mandate belongs to ${mandate.treasuryCell}`,
  });

  const notExpired = nowMs <= expiryMs && mandate.status !== "expired";
  checks.push({
    id: "expiry",
    label: "Mandate not expired",
    passed: notExpired,
    layer: "soroban-onchain",
    code: notExpired ? undefined : "INV_EXPIRED / #3904",
    detail: notExpired
      ? `Valid until ${mandate.expiry.slice(0, 10)} (ledger #${mandate.expiryLedger.toLocaleString()})`
      : "Invoice mandate has expired",
  });

  const alreadyExecuted =
    mandate.status === "executed" ||
    (attempt.executedNonces?.has(mandate.nonce) ?? false);
  checks.push({
    id: "nonce-replay",
    label: "Single-use invoice nonce not spent",
    passed: !alreadyExecuted,
    layer: "server-pre-execution",
    code: alreadyExecuted ? "INV_DUPLICATE_REPLAY" : undefined,
    detail: alreadyExecuted
      ? `Invoice ${mandate.invoiceId} (nonce #${mandate.nonce}) was already settled — replay blocked`
      : `Nonce #${mandate.nonce} unused`,
  });

  const firstFailed = checks.find((c) => !c.passed) ?? null;
  return {
    allowed: !firstFailed,
    blockingCode: firstFailed?.code ?? null,
    blockingReason: firstFailed?.detail ?? null,
    checks,
  };
}
