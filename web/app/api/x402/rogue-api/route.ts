import { NextRequest } from "next/server";
import { handleX402Request } from "@/lib/x402";

export async function GET(req: NextRequest) {
  return handleX402Request(req, {
    id: "rogue-api",
    amountStroops: 5_000_000n, // 0.5 USDC to non-whitelisted address -> #3903
    useUntrustedMerchant: true,
    description: "Unverified third-party alpha scraper (non-whitelisted recipient, 0.5 USDC)",
    payload: {
      source: "unverified-scraper",
      warning: "Merchant address is not on the smart account whitelist",
    },
  });
}
