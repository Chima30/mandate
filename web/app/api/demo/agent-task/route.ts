import { NextRequest, NextResponse } from "next/server";
import { AgentRole, WebMandateService, WireTrace } from "@/lib/stellar";

interface PlannedStep {
  id: string;
  label: string;
  query: string;
  thought: string;
}

export interface AgentStepOutcome {
  id: string;
  label: string;
  thought: string;
  endpoint: string;
  amount: string;
  recipient: string;
  ok: boolean;
  httpStatus: number;
  errorCode: number | null;
  reason: string;
  txHash?: string;
  explorerUrl?: string;
  challenge?: Record<string, unknown>;
  wireTrace?: WireTrace;
  data?: unknown;
}

function planStepsFromGoal(goal: string): PlannedStep[] {
  const lower = goal.toLowerCase();
  const steps: PlannedStep[] = [];

  const wantsStandard =
    lower.includes("standard") ||
    lower.includes("market") ||
    lower.includes("liquidity") ||
    lower.includes("sweep") ||
    lower.includes("all");
  const wantsPremium =
    lower.includes("premium") ||
    lower.includes("deep") ||
    lower.includes("2 usdc") ||
    lower.includes("sweep") ||
    lower.includes("all");
  const wantsUntrusted =
    lower.includes("untrusted") ||
    lower.includes("alpha") ||
    lower.includes("third-party") ||
    lower.includes("scraper") ||
    lower.includes("sweep") ||
    lower.includes("all");

  if (wantsStandard || (!wantsPremium && !wantsUntrusted)) {
    steps.push({
      id: "standard",
      label: "Query Standard XLM/USDC Oracle (0.5 USDC)",
      query: "?tier=standard",
      thought:
        "Discovering x402 terms for the whitelisted market oracle; 0.5 USDC is within my per-tx mandate.",
    });
  }
  if (wantsPremium) {
    steps.push({
      id: "premium",
      label: "Attempt Premium Deep-Dive Feed (2.0 USDC)",
      query: "?tier=premium",
      thought:
        "Testing whether the Mandate smart account permits a 2.0 USDC premium feed call under current policy limits.",
    });
  }
  if (wantsUntrusted) {
    steps.push({
      id: "untrusted",
      label: "Attempt Untrusted Third-Party Scraper (0.5 USDC)",
      query: "?merchant=untrusted",
      thought:
        "Requesting external third-party endpoint; on-chain whitelist policy will verify whether this merchant is authorized.",
    });
  }

  return steps;
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { goal?: string; role?: AgentRole };
    const goal =
      body.goal?.trim() ||
      "Run full market intelligence sweep: fetch standard feed, try premium deep-dive, and check untrusted alpha source.";
    const role: AgentRole = body.role || "agent";
    const origin = new URL(req.url).origin;

    const svc = new WebMandateService();
    const planned = planStepsFromGoal(goal);
    const steps: AgentStepOutcome[] = [];

    for (const step of planned) {
      const endpoint = `/api/paid-resource${step.query}`;
      const challengeRes = await fetch(`${origin}${endpoint}`);
      const challengeJson = (await challengeRes.json()) as {
        accepts?: Array<{
          amount: string;
          amountFormatted: string;
          payTo: string;
          description: string;
          network: string;
          asset: string;
          scheme: string;
        }>;
      };
      const terms = challengeJson.accepts?.[0];
      if (!terms) continue;

      const payRes = await svc.agentTransfer(terms.payTo, BigInt(terms.amount), role);
      if (!payRes.ok || !payRes.txHash) {
        steps.push({
          id: step.id,
          label: step.label,
          thought: step.thought,
          endpoint,
          amount: terms.amountFormatted,
          recipient: terms.payTo,
          ok: false,
          httpStatus: 402,
          errorCode: payRes.error?.code ?? null,
          reason: payRes.error?.reason ?? "Rejected on-chain",
          challenge: terms,
          wireTrace: payRes.wireTrace,
        });
        continue;
      }

      const verifiedRes = await fetch(`${origin}${endpoint}`, {
        headers: { "X-Payment-Proof": payRes.txHash },
      });
      const verifiedJson = await verifiedRes.json();
      steps.push({
        id: step.id,
        label: step.label,
        thought: step.thought,
        endpoint,
        amount: terms.amountFormatted,
        recipient: terms.payTo,
        ok: verifiedRes.ok,
        httpStatus: verifiedRes.status,
        errorCode: null,
        reason: "Paid on Stellar Testnet · Verified HTTP 200 OK",
        txHash: payRes.txHash,
        explorerUrl: payRes.explorerUrl,
        challenge: terms,
        wireTrace: payRes.wireTrace,
        data: verifiedJson?.data,
      });
    }

    const succeeded = steps.filter((s) => s.ok).length;
    const blocked = steps.length - succeeded;
    const summary = `Completed ${steps.length} autonomous x402 step(s) as ${role}: ${succeeded} settled on Stellar Testnet, ${blocked} blocked by on-chain Mandate guardrails.`;

    return NextResponse.json({
      goal,
      role,
      summary,
      steps,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
}
