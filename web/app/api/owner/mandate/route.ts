import { NextRequest, NextResponse } from "next/server";
import { WebMandateService, usdcToStroops } from "@/lib/stellar";
import { checkRateLimit, requireOwnerAuth } from "@/lib/auth";

export async function POST(req: NextRequest) {
  const limited = checkRateLimit(req, "owner-mandate", 20);
  if (limited) return limited;

  const authError = requireOwnerAuth(req);
  if (authError) return authError;

  try {
    const body = (await req.json()) as {
      action: "create" | "revoke" | "reenable" | "freeze-all" | "reset-demo";
      role?: string;
      maxPerTxUsdc?: number;
      maxPerPeriodUsdc?: number;
      validForHours?: number;
      allowedRecipients?: string[];
    };

    const svc = new WebMandateService();

    if (body.action === "freeze-all") {
      const results = await svc.freezeAllAgents();
      return NextResponse.json({
        ok: results.every((r) => r.ok),
        action: "freeze-all",
        results,
        txHash: results[0]?.txHash,
        explorerUrl: results[0]?.explorerUrl,
        timestamp: new Date().toISOString(),
      });
    }

    if (body.action === "reset-demo") {
      // Restore default Finance Officer ("agent": 1 / 5 Mock USDC) and Procurement Agent ("research-agent": 0.5 / 2 Mock USDC)
      const r1 = await svc.installOrUpdateAgentRule({
        role: "agent",
        maxPerTxStroops: 10_000_000n,
        maxPerPeriodStroops: 50_000_000n,
        validForLedgers: 17_280 * 30,
      });
      const r2 = await svc.installOrUpdateAgentRule({
        role: "research-agent",
        maxPerTxStroops: 5_000_000n,
        maxPerPeriodStroops: 20_000_000n,
        validForLedgers: 17_280 * 30,
      });
      return NextResponse.json({
        ok: r1.ok && r2.ok,
        action: "reset-demo",
        txHash: r1.txHash,
        explorerUrl: r1.explorerUrl,
        timestamp: new Date().toISOString(),
      });
    }

    const role = (body.role || "agent").trim().toLowerCase().replace(/[^a-z0-9-_]/g, "-");

    if (body.action === "revoke") {
      const res = await svc.revokeAgent(role);
      return NextResponse.json({
        ok: res.ok,
        action: "revoke",
        role,
        txHash: res.txHash,
        explorerUrl: res.explorerUrl,
        wireTrace: res.wireTrace,
        error: res.error,
        timestamp: new Date().toISOString(),
      });
    }

    const maxPerTxStroops =
      body.maxPerTxUsdc !== undefined ? usdcToStroops(body.maxPerTxUsdc) : undefined;
    const maxPerPeriodStroops =
      body.maxPerPeriodUsdc !== undefined ? usdcToStroops(body.maxPerPeriodUsdc) : undefined;

    if (maxPerTxStroops && maxPerPeriodStroops && maxPerTxStroops > maxPerPeriodStroops) {
      return NextResponse.json(
        { error: "Max per-tx cannot exceed rolling 24h cap" },
        { status: 400 }
      );
    }

    const validForLedgers = body.validForHours
      ? Math.max(100, Math.round((body.validForHours / 24) * 17_280))
      : 17_280 * 30;

    const recipients =
      body.allowedRecipients && body.allowedRecipients.length > 0
        ? body.allowedRecipients.map((s) => s.trim()).filter(Boolean)
        : undefined;

    const res = await svc.installOrUpdateAgentRule({
      role,
      maxPerTxStroops,
      maxPerPeriodStroops,
      allowedRecipients: recipients,
      validForLedgers,
    });

    return NextResponse.json({
      ok: res.ok,
      action: body.action,
      role,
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
