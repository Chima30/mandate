import { NextRequest, NextResponse } from "next/server";
import { AgentRole, WebMandateService } from "@/lib/stellar";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      scenario?: "standard" | "premium" | "untrusted";
      role?: AgentRole;
    };
    const scenario = body.scenario || "standard";
    const role: AgentRole = body.role || "agent";
    const origin = new URL(req.url).origin;

    const query =
      scenario === "premium"
        ? "?tier=premium"
        : scenario === "untrusted"
          ? "?merchant=untrusted"
          : "?tier=standard";

    // 1. Hit real x402 endpoint -> receive HTTP 402 Payment Required
    const challengeRes = await fetch(`${origin}/api/paid-resource${query}`);
    const challengeJson = (await challengeRes.json()) as {
      accepts?: Array<{
        scheme: string;
        network: string;
        asset: string;
        amount: string;
        amountFormatted: string;
        payTo: string;
        description: string;
      }>;
    };
    const reqTerms = challengeJson.accepts?.[0];
    if (challengeRes.status !== 402 || !reqTerms) {
      return NextResponse.json(
        { error: "Expected 402 challenge from x402 endpoint" },
        { status: 500 }
      );
    }

    // 2. Execute transfer via Mandate smart account as selected Agent role
    const svc = new WebMandateService();
    const payRes = await svc.agentTransfer(reqTerms.payTo, BigInt(reqTerms.amount), role);

    if (!payRes.ok || !payRes.txHash) {
      return NextResponse.json({
        ok: false,
        role,
        scenario,
        amount: reqTerms.amountFormatted,
        recipient: reqTerms.payTo,
        httpStatus: 402,
        errorCode: payRes.error?.code ?? null,
        reason: payRes.error?.reason ?? "Rejected on-chain",
        challenge: reqTerms,
        wireTrace: payRes.wireTrace,
        timestamp: new Date().toISOString(),
      });
    }

    // 3. Retry x402 endpoint with confirmed Stellar Testnet tx hash
    const verifiedRes = await fetch(`${origin}/api/paid-resource${query}`, {
      headers: { "X-Payment-Proof": payRes.txHash },
    });
    const verifiedJson = await verifiedRes.json();

    return NextResponse.json({
      ok: verifiedRes.ok,
      role,
      scenario,
      amount: reqTerms.amountFormatted,
      recipient: reqTerms.payTo,
      httpStatus: verifiedRes.status,
      txHash: payRes.txHash,
      explorerUrl: payRes.explorerUrl,
      challenge: reqTerms,
      wireTrace: payRes.wireTrace,
      payload: verifiedJson,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
}
