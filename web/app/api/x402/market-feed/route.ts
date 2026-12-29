import { NextRequest } from "next/server";
import { handleX402Request } from "@/lib/x402";

export async function GET(req: NextRequest) {
  return handleX402Request(req, {
    id: "market-feed",
    amountStroops: 5_000_000n, // 0.5 USDC
    description: "Real-time XLM/USDC liquidity & orderbook market feed (0.5 USDC)",
    payload: {
      pair: "XLM/USDC",
      midPrice: "0.4182",
      spreadBps: 4,
      depth2PctUsd: "$1,420,000",
      signal: "Liquidity healthy across Stellar DEX & Soroswap",
      provider: "Mandate Verified Market Oracle",
    },
  });
}
