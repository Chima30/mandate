import type { xdr } from "@stellar/stellar-sdk";

export interface DecodedMandateError {
  code: number | null;
  reason: string;
  raw: string;
}

const ERROR_CODE_MAP: Record<number, string> = {
  // Mandate Policy 39XX errors
  3901: "Per-tx limit exceeded",
  3902: "Rolling 24h cap reached",
  3903: "Recipient not whitelisted",
  3904: "Agent key revoked or policy expired",
  3905: "Unauthorized function (only token transfer allowed)",
  3906: "Invalid policy configuration",
  3950: "Unauthorized registry caller",
  3951: "Cell already registered",
  3952: "Cell not found",

  // OpenZeppelin SmartAccount 30XX errors
  3000: "Agent key revoked",
  3001: "Agent key expired",
  3002: "Agent key revoked",
  3003: "Unauthorized context for agent rule",
  3004: "External signature verification failed",
  3005: "No valid signers provided",
  3016: "Unauthorized signer for this treasury cell",
};

export function decodeMandateError(
  rawError: string,
  events?: xdr.DiagnosticEvent[]
): DecodedMandateError {
  // 1. Inspect Soroban DiagnosticEvents for the exact inner contract error code (e.g., 3901, 3903, 3000)
  if (events && events.length > 0) {
    for (const ev of events) {
      if (ev.event.body.type === "v0") {
        for (const topic of ev.event.body.v0.topics) {
          if (topic.type === "scvError" && topic.error.type === "sceContract") {
            const code = Number(topic.error.contractCode);
            return {
              code,
              reason: ERROR_CODE_MAP[code] || `Contract error #${code}`,
              raw: rawError,
            };
          }
        }
      }
    }
  }

  // 2. Fallback to parsing text error logs
  const matches = [...rawError.matchAll(/Error\(Contract,\s*#(\d+)\)/g)];
  if (matches.length > 0) {
    const lastCode = Number(matches[matches.length - 1][1]);
    const mapped = ERROR_CODE_MAP[lastCode];
    if (mapped) {
      return { code: lastCode, reason: mapped, raw: rawError };
    }
    return {
      code: lastCode,
      reason: `Contract error #${lastCode}`,
      raw: rawError,
    };
  }

  if (/ContextRuleNotFound/i.test(rawError)) {
    return { code: 3000, reason: "Agent key revoked", raw: rawError };
  }
  if (/expired/i.test(rawError)) {
    return { code: 3904, reason: "Agent key expired", raw: rawError };
  }

  const firstLine = rawError.split("\n")[0]?.trim() || "Transaction rejected on-chain";
  return { code: null, reason: firstLine, raw: rawError };
}
