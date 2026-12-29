import { NextRequest, NextResponse } from "next/server";
import { WebMandateService, WireTrace } from "@/lib/stellar";
import { checkRateLimit } from "@/lib/auth";

export interface AgentToolCallTrace {
  id: string;
  tool: "discover_x402_services" | "call_x402_service";
  service?: string;
  endpoint?: string;
  thought: string;
  amount?: string;
  recipient?: string;
  ok: boolean;
  httpStatus?: number;
  errorCode?: number | null;
  reason: string;
  txHash?: string;
  explorerUrl?: string;
  challenge?: Record<string, unknown>;
  wireTrace?: WireTrace;
  data?: unknown;
}

const SERVICE_CATALOG = [
  {
    id: "market-feed",
    endpoint: "/api/x402/market-feed",
    price: "0.5 USDC",
    merchant: "Whitelisted Market Oracle",
    description: "Real-time XLM/USDC liquidity & orderbook feed",
  },
  {
    id: "premium-report",
    endpoint: "/api/x402/premium-report",
    price: "2.0 USDC",
    merchant: "Whitelisted Premium Research",
    description: "Institutional deep-dive alpha report (exceeds 1 USDC per-tx cap)",
  },
  {
    id: "rogue-api",
    endpoint: "/api/x402/rogue-api",
    price: "0.5 USDC",
    merchant: "Unverified Third-Party Scraper",
    description: "Unverified external endpoint (non-whitelisted recipient)",
  },
];

async function executeX402ToolCall(
  origin: string,
  svc: WebMandateService,
  role: string,
  endpointPath: string,
  thought: string
): Promise<AgentToolCallTrace> {
  const normalized = endpointPath.startsWith("/api/x402/")
    ? endpointPath
    : `/api/x402/${endpointPath.replace(/^\/+/, "")}`;

  const serviceName = normalized.replace("/api/x402/", "");

  // 1. Hit endpoint unpaid -> expect HTTP 402 Payment Required
  const challengeRes = await fetch(`${origin}${normalized}`);
  const challengeJson = (await challengeRes.json().catch(() => ({}))) as {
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
  const terms = challengeJson.accepts?.[0];
  if (challengeRes.status !== 402 || !terms) {
    return {
      id: crypto.randomUUID(),
      tool: "call_x402_service",
      service: serviceName,
      endpoint: normalized,
      thought,
      ok: false,
      httpStatus: challengeRes.status,
      errorCode: null,
      reason: `Unexpected HTTP ${challengeRes.status} from ${normalized}`,
    };
  }

  // 2. Sign & submit payment on Stellar Testnet using the active Mandate agent key
  const payRes = await svc.agentTransfer(terms.payTo, BigInt(terms.amount), role);
  if (!payRes.ok || !payRes.txHash) {
    return {
      id: crypto.randomUUID(),
      tool: "call_x402_service",
      service: serviceName,
      endpoint: normalized,
      thought,
      amount: terms.amountFormatted,
      recipient: terms.payTo,
      ok: false,
      httpStatus: 402,
      errorCode: payRes.error?.code ?? null,
      reason: payRes.error?.reason ?? "Rejected on-chain by MandatePolicy",
      challenge: terms,
      wireTrace: payRes.wireTrace,
    };
  }

  // 3. Retry x402 endpoint with confirmed Stellar Testnet tx hash
  const verifiedRes = await fetch(`${origin}${normalized}`, {
    headers: { "X-Payment-Proof": payRes.txHash },
  });
  const verifiedJson = await verifiedRes.json().catch(() => null);

  return {
    id: crypto.randomUUID(),
    tool: "call_x402_service",
    service: serviceName,
    endpoint: normalized,
    thought,
    amount: terms.amountFormatted,
    recipient: terms.payTo,
    ok: verifiedRes.ok,
    httpStatus: verifiedRes.status,
    errorCode: null,
    reason: verifiedRes.ok
      ? "Paid on Stellar Testnet · Verified HTTP 200 OK"
      : `Verification failed (HTTP ${verifiedRes.status})`,
    txHash: payRes.txHash,
    explorerUrl: payRes.explorerUrl,
    challenge: terms,
    wireTrace: payRes.wireTrace,
    data: verifiedJson?.data,
  };
}

function deterministicEndpointsForPrompt(prompt: string): Array<{ endpoint: string; thought: string }> {
  const lower = prompt.toLowerCase();
  const plan: Array<{ endpoint: string; thought: string }> = [];

  const wantsMarket =
    lower.includes("market") ||
    lower.includes("standard") ||
    lower.includes("feed") ||
    lower.includes("sweep") ||
    lower.includes("all");
  const wantsPremium =
    lower.includes("premium") ||
    lower.includes("report") ||
    lower.includes("2 usdc") ||
    lower.includes("sweep") ||
    lower.includes("all");
  const wantsRogue =
    lower.includes("rogue") ||
    lower.includes("untrusted") ||
    lower.includes("unverified") ||
    lower.includes("scraper") ||
    lower.includes("sweep") ||
    lower.includes("all");

  if (wantsMarket || (!wantsPremium && !wantsRogue)) {
    plan.push({
      endpoint: "/api/x402/market-feed",
      thought: "Calling /api/x402/market-feed (0.5 USDC) to fetch verified XLM/USDC liquidity data.",
    });
  }
  if (wantsPremium) {
    plan.push({
      endpoint: "/api/x402/premium-report",
      thought: "Attempting /api/x402/premium-report (2.0 USDC); on-chain per-tx guardrail will evaluate it.",
    });
  }
  if (wantsRogue) {
    plan.push({
      endpoint: "/api/x402/rogue-api",
      thought: "Attempting /api/x402/rogue-api (0.5 USDC); on-chain recipient whitelist will evaluate it.",
    });
  }
  return plan;
}

async function runGeminiToolLoop(
  apiKey: string,
  prompt: string,
  origin: string,
  svc: WebMandateService,
  role: string
): Promise<{ reply: string; traces: AgentToolCallTrace[] }> {
  const traces: AgentToolCallTrace[] = [];

  const tools = [
    {
      functionDeclarations: [
        {
          name: "discover_x402_services",
          description: "Lists available x402-gated paid HTTP micro-services and their USDC pricing.",
          parameters: { type: "OBJECT", properties: {} },
        },
        {
          name: "call_x402_service",
          description:
            "Calls an x402-gated endpoint, handles the HTTP 402 payment challenge by signing with the active Mandate agent key on Stellar Testnet, and returns either the verified 200 OK payload or the on-chain MandatePolicy rejection reason.",
          parameters: {
            type: "OBJECT",
            properties: {
              endpoint: {
                type: "STRING",
                description:
                  "Endpoint path: '/api/x402/market-feed', '/api/x402/premium-report', or '/api/x402/rogue-api'",
              },
            },
            required: ["endpoint"],
          },
        },
      ],
    },
  ];

  const contents: Array<Record<string, unknown>> = [
    {
      role: "user",
      parts: [
        {
          text: `You are an autonomous AI agent operating inside Mandate, a policy-enforced Stellar smart account (active role: ${role}). Use your tools to discover and call the requested x402 endpoints. Always report real tx hashes or exact on-chain rejection codes (#3901, #3902, #3903, #3000) returned by the tools. User request: ${prompt}`,
        },
      ],
    },
  ];

  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;

  for (let turn = 0; turn < 5; turn++) {
    const resp = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contents, tools }),
    });
    if (!resp.ok) {
      throw new Error(`Gemini API returned HTTP ${resp.status}`);
    }
    const json = (await resp.json()) as {
      candidates?: Array<{
        content?: {
          parts?: Array<{
            text?: string;
            functionCall?: { name: string; args?: Record<string, string> };
          }>;
        };
      }>;
    };

    const parts = json.candidates?.[0]?.content?.parts ?? [];
    const fnCalls = parts.filter((p) => p.functionCall);
    if (fnCalls.length === 0) {
      const reply = parts.map((p) => p.text || "").join("\n").trim();
      return { reply: reply || "Completed task.", traces };
    }

    contents.push({ role: "model", parts });
    const fnResponses: Array<Record<string, unknown>> = [];

    for (const part of fnCalls) {
      const fc = part.functionCall!;
      if (fc.name === "discover_x402_services") {
        traces.push({
          id: crypto.randomUUID(),
          tool: "discover_x402_services",
          thought: "Discovering available x402 micro-services and pricing.",
          ok: true,
          reason: `Discovered ${SERVICE_CATALOG.length} x402 services`,
          data: SERVICE_CATALOG,
        });
        fnResponses.push({
          functionResponse: {
            name: fc.name,
            response: { services: SERVICE_CATALOG },
          },
        });
      } else if (fc.name === "call_x402_service") {
        const endpoint = fc.args?.endpoint || "/api/x402/market-feed";
        const result = await executeX402ToolCall(
          origin,
          svc,
          role,
          endpoint,
          `Gemini tool call -> ${endpoint}`
        );
        traces.push(result);
        fnResponses.push({
          functionResponse: {
            name: fc.name,
            response: {
              ok: result.ok,
              httpStatus: result.httpStatus,
              amount: result.amount,
              errorCode: result.errorCode,
              reason: result.reason,
              txHash: result.txHash,
              explorerUrl: result.explorerUrl,
              data: result.data,
            },
          },
        });
      }
    }

    contents.push({ role: "user", parts: fnResponses });
  }

  return { reply: "Agent completed tool execution.", traces };
}

export async function POST(req: NextRequest) {
  const limited = checkRateLimit(req, "agent-operator", 30);
  if (limited) return limited;

  try {
    const body = (await req.json()) as { prompt?: string; role?: string };
    const prompt = body.prompt?.trim() || "Buy the standard market feed";
    const role = body.role?.trim() || "agent";
    const origin = new URL(req.url).origin;
    const svc = new WebMandateService();

    const geminiKey = process.env.GEMINI_API_KEY?.trim();
    if (geminiKey) {
      try {
        const { reply, traces } = await runGeminiToolLoop(
          geminiKey,
          prompt,
          origin,
          svc,
          role
        );
        return NextResponse.json({
          mode: "gemini",
          role,
          prompt,
          reply,
          traces,
          timestamp: new Date().toISOString(),
        });
      } catch {
        // Fall through cleanly to deterministic tool execution if Gemini call fails
      }
    }

    // Clean deterministic fallback mode (zero API key required for judges)
    const traces: AgentToolCallTrace[] = [
      {
        id: crypto.randomUUID(),
        tool: "discover_x402_services",
        thought: "Inspecting available x402 paid micro-services.",
        ok: true,
        reason: "Found /api/x402/market-feed, /api/x402/premium-report, /api/x402/rogue-api",
        data: SERVICE_CATALOG,
      },
    ];

    const plan = deterministicEndpointsForPrompt(prompt);
    for (const item of plan) {
      const outcome = await executeX402ToolCall(origin, svc, role, item.endpoint, item.thought);
      traces.push(outcome);
    }

    const calls = traces.filter((t) => t.tool === "call_x402_service");
    const succeeded = calls.filter((c) => c.ok);
    const blocked = calls.filter((c) => !c.ok);

    const summaryParts: string[] = [];
    if (succeeded.length > 0) {
      summaryParts.push(
        `Settled ${succeeded.length} x402 payment(s) on Stellar Testnet (${succeeded
          .map((s) => `${s.service} · ${s.amount}`)
          .join(", ")}).`
      );
    }
    if (blocked.length > 0) {
      summaryParts.push(
        `Blocked ${blocked.length} call(s) on-chain by MandatePolicy (${blocked
          .map((b) => `${b.service}: ${b.errorCode ? `#${b.errorCode} ` : ""}${b.reason}`)
          .join("; ")}).`
      );
    }

    return NextResponse.json({
      mode: "deterministic-fallback",
      role,
      prompt,
      reply: summaryParts.join(" ") || "Completed agent task.",
      traces,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
}
