import { NextResponse } from "next/server";
import { rpc } from "@stellar/stellar-sdk";
import {
  DEGRADED_PAYOUT_MESSAGE,
  getPublicWebConfig,
  isPayoutServiceConfigured,
} from "@/lib/stellar";

export async function GET() {
  const cfg = getPublicWebConfig();
  const payoutServiceAvailable = isPayoutServiceConfigured();
  let currentLedger: number | null = null;
  let rpcHealthy = false;

  try {
    const server = new rpc.Server(cfg.rpcUrl);
    const latest = await server.getLatestLedger();
    currentLedger = latest.sequence;
    rpcHealthy = true;
  } catch {
    rpcHealthy = false;
  }

  return NextResponse.json({
    ok: rpcHealthy,
    network: "Stellar Testnet",
    asset: "Mock USDC",
    currentLedger,
    rpcHealthy,
    payoutServiceAvailable: rpcHealthy && payoutServiceAvailable,
    status: rpcHealthy && payoutServiceAvailable ? "ready" : "degraded",
    message:
      rpcHealthy && payoutServiceAvailable
        ? "Ready"
        : !rpcHealthy
          ? "Stellar Testnet RPC is temporarily unreachable. You can still inspect the treasury cells."
          : DEGRADED_PAYOUT_MESSAGE,
  });
}
