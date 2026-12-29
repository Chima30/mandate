import { NextRequest, NextResponse } from "next/server";
import { rpc } from "@stellar/stellar-sdk";
import { getPublicWebConfig } from "@/lib/stellar";
import { buildVerifiedExplorerUrl, isValidStellarTxHash } from "@/lib/settlement";

export async function GET(req: NextRequest) {
  const hash = req.nextUrl.searchParams.get("hash")?.trim().toLowerCase() || "";
  if (!isValidStellarTxHash(hash)) {
    return NextResponse.json({ error: "Invalid 64-character transaction hash." }, { status: 400 });
  }

  const cfg = getPublicWebConfig();
  const server = new rpc.Server(cfg.rpcUrl);

  try {
    const rpcRes = await server.getTransaction(hash);
    if (rpcRes.status === rpc.Api.GetTransactionStatus.SUCCESS) {
      return NextResponse.json({
        status: "SUCCESS",
        confirmed: true,
        txHash: hash,
        ledger: rpcRes.ledger,
        explorerUrl: buildVerifiedExplorerUrl(hash),
      });
    }
    if (rpcRes.status === rpc.Api.GetTransactionStatus.FAILED) {
      return NextResponse.json({
        status: "FAILED",
        confirmed: false,
        txHash: hash,
        ledger: rpcRes.ledger,
        explorerUrl: buildVerifiedExplorerUrl(hash),
      });
    }
  } catch {
    // Fallback to Horizon Testnet
  }

  try {
    const hRes = await fetch(`https://horizon-testnet.stellar.org/transactions/${hash}`, {
      cache: "no-store",
    });
    if (hRes.ok) {
      const data = (await hRes.json()) as { successful?: boolean; ledger?: number };
      return NextResponse.json({
        status: data.successful ? "SUCCESS" : "FAILED",
        confirmed: Boolean(data.successful),
        txHash: hash,
        ledger: data.ledger ?? null,
        explorerUrl: buildVerifiedExplorerUrl(hash),
      });
    }
  } catch {
    // ignore
  }

  return NextResponse.json({
    status: "NOT_FOUND",
    confirmed: false,
    txHash: hash,
    explorerUrl: buildVerifiedExplorerUrl(hash),
  });
}
