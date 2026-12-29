import { NextRequest, NextResponse } from "next/server";
import { WebMandateService, formatUsdc, usdcToStroops } from "@/lib/stellar";
import { checkRateLimit, requireOwnerAuth } from "@/lib/auth";

export async function POST(req: NextRequest) {
  const limited = checkRateLimit(req, "owner-withdraw", 15);
  if (limited) return limited;

  const authError = requireOwnerAuth(req);
  if (authError) return authError;

  try {
    const body = (await req.json()) as { to?: string; amountUsdc: number };
    const amountStroops = usdcToStroops(body.amountUsdc);

    const svc = new WebMandateService();
    const destination = body.to?.trim() || svc.owner.publicKey();
    const res = await svc.withdrawAsOwner(destination, amountStroops);

    return NextResponse.json({
      ok: res.ok,
      to: destination,
      amount: formatUsdc(amountStroops),
      txHash: res.txHash,
      explorerUrl: res.explorerUrl,
      wireTrace: res.wireTrace,
      error: res.error,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
}
