import { NextRequest, NextResponse } from "next/server";
import { AgentRole, WebMandateService } from "@/lib/stellar";
import { checkRateLimit, requireOwnerAuth } from "@/lib/auth";

export async function POST(req: NextRequest) {
  const limited = checkRateLimit(req, "demo-revoke", 20);
  if (limited) return limited;

  const authError = requireOwnerAuth(req);
  if (authError) return authError;

  try {
    const body = (await req.json().catch(() => ({}))) as {
      action?: "revoke" | "reenable" | "freeze-all";
      role?: AgentRole;
    };
    const action = body.action || "revoke";
    const role: AgentRole = body.role || "agent";
    const svc = new WebMandateService();

    if (action === "freeze-all") {
      const results = await svc.freezeAllAgents();
      return NextResponse.json({
        ok: results.every((r) => r.ok),
        action,
        results,
        txHash: results[0]?.txHash,
        explorerUrl: results[0]?.explorerUrl,
        timestamp: new Date().toISOString(),
      });
    }

    const res =
      action === "reenable" ? await svc.reEnableAgent(role) : await svc.revokeAgent(role);
    return NextResponse.json({
      ok: res.ok,
      action,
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
