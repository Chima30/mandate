import { NextRequest, NextResponse } from "next/server";
import { AgentRole, WebMandateService, usdcToStroops } from "@/lib/stellar";
import { checkRateLimit, requireOwnerAuth } from "@/lib/auth";

export async function POST(req: NextRequest) {
  const limited = checkRateLimit(req, "owner-policy", 20);
  if (limited) return limited;

  const authError = requireOwnerAuth(req);
  if (authError) return authError;

  try {
    const body = (await req.json()) as {
      role?: AgentRole;
      maxPerTxUsdc: number;
      maxPerPeriodUsdc: number;
      periodLedgers?: number;
      allowedRecipients?: string[];
      validForDays?: number;
    };

    const maxPerTxStroops = usdcToStroops(body.maxPerTxUsdc);
    const maxPerPeriodStroops = usdcToStroops(body.maxPerPeriodUsdc);
    if (maxPerTxStroops > maxPerPeriodStroops) {
      return NextResponse.json(
        { error: "Max per-tx cannot exceed rolling 24h cap" },
        { status: 400 }
      );
    }

    const svc = new WebMandateService();
    const recipients =
      body.allowedRecipients && body.allowedRecipients.length > 0
        ? body.allowedRecipients.map((s) => s.trim()).filter(Boolean)
        : [svc.cfg.merchantAddress];

    const validForLedgers = Math.max(1, Math.round((body.validForDays ?? 30) * 17_280));
    const res = await svc.installOrUpdateAgentRule({
      role: body.role ?? "agent",
      maxPerTxStroops,
      maxPerPeriodStroops,
      periodLedgers: body.periodLedgers ?? 17_280,
      allowedRecipients: recipients,
      validForLedgers,
    });

    return NextResponse.json({
      ok: res.ok,
      role: body.role ?? "agent",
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
