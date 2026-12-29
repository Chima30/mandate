import { NextRequest } from "next/server";
import { handleX402Request } from "@/lib/x402";

export async function GET(req: NextRequest) {
  return handleX402Request(req, {
    id: "premium-report",
    amountStroops: 20_000_000n, // 2.0 USDC (exceeds default 1 USDC per-tx cap -> #3901)
    description: "Institutional deep-dive alpha & cross-venue orderflow report (2.0 USDC)",
    payload: {
      reportId: "INST-2026-Q4",
      summary: "Institutional cross-venue liquidity and whale flow analysis",
      provider: "Mandate Premium Research Desk",
    },
  });
}
