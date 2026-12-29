export type FinalSettlementDecision = "settled" | "blocked" | "unconfirmed";

export interface SettlementInput {
  submissionStatus: "PENDING" | "DUPLICATE" | "TRY_AGAIN_LATER" | "ERROR" | "SIMULATED_ONLY";
  finalRpcStatus?: "SUCCESS" | "FAILED" | "NOT_FOUND";
  txHash?: string | null;
  ledger?: number | null;
  errorReason?: string | null;
}

export interface SettlementVerdict {
  ok: boolean;
  decision: FinalSettlementDecision;
  txHash?: string;
  explorerUrl?: string;
  ledger?: number;
  reason: string;
}

const HEX_64 = /^[0-9a-f]{64}$/i;

export function isValidStellarTxHash(hash: string | undefined | null): hash is string {
  return typeof hash === "string" && HEX_64.test(hash.trim());
}

export function buildVerifiedExplorerUrl(hash: string): string {
  const clean = hash.trim().toLowerCase();
  if (!isValidStellarTxHash(clean)) {
    throw new Error("Invalid 64-character Stellar transaction hash");
  }
  return `https://stellar.expert/explorer/testnet/tx/${clean}`;
}

/**
 * Formats a 64-char hash for visual display ONLY.
 * Never pass the return value of this function to an href, copy buffer, or API call.
 */
export function formatDisplayHash(hash: string | undefined | null): string {
  if (!hash) return "—";
  const clean = hash.trim();
  if (clean.length <= 16) return clean;
  return `${clean.slice(0, 6)}...${clean.slice(-6)}`;
}

/**
 * Strict settlement state machine:
 * - Simulation alone NEVER produces "settled".
 * - Submission ERROR / DUPLICATE / TRY_AGAIN_LATER NEVER produces "settled".
 * - Poll NOT_FOUND produces "unconfirmed" (never "settled").
 * - Only PENDING + finalRpcStatus === "SUCCESS" + valid 64-char hex hash produces "settled".
 */
export function evaluateSettlement(input: SettlementInput): SettlementVerdict {
  if (input.submissionStatus === "SIMULATED_ONLY") {
    return {
      ok: false,
      decision: "blocked",
      reason: input.errorReason || "Simulated only — transaction was not submitted to Stellar.",
    };
  }

  if (input.submissionStatus === "ERROR") {
    return {
      ok: false,
      decision: "blocked",
      reason: input.errorReason || "Stellar Testnet RPC rejected the transaction submission.",
    };
  }

  if (input.submissionStatus === "TRY_AGAIN_LATER") {
    return {
      ok: false,
      decision: "unconfirmed",
      reason: "Stellar Testnet RPC is busy (TRY_AGAIN_LATER). Please retry.",
    };
  }

  if (input.submissionStatus === "DUPLICATE") {
    return {
      ok: false,
      decision: "unconfirmed",
      txHash: isValidStellarTxHash(input.txHash) ? input.txHash.toLowerCase() : undefined,
      reason: "Duplicate transaction submission detected. Check ledger status before retrying.",
    };
  }

  const validHash = isValidStellarTxHash(input.txHash) ? input.txHash.trim().toLowerCase() : null;

  if (input.finalRpcStatus === "SUCCESS" && validHash) {
    return {
      ok: true,
      decision: "settled",
      txHash: validHash,
      explorerUrl: buildVerifiedExplorerUrl(validHash),
      ledger: input.ledger ?? undefined,
      reason: "Confirmed on Stellar Testnet.",
    };
  }

  if (input.finalRpcStatus === "FAILED") {
    return {
      ok: false,
      decision: "blocked",
      txHash: validHash ?? undefined,
      explorerUrl: validHash ? buildVerifiedExplorerUrl(validHash) : undefined,
      reason: input.errorReason || "Transaction failed on Stellar Testnet.",
    };
  }

  return {
    ok: false,
    decision: "unconfirmed",
    txHash: validHash ?? undefined,
    explorerUrl: validHash ? buildVerifiedExplorerUrl(validHash) : undefined,
    reason: "Submission not confirmed within polling window. Check transaction status before retrying.",
  };
}
