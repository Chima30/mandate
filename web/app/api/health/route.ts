import { NextResponse } from "next/server";
import { Account, BASE_FEE, Contract, Keypair, TransactionBuilder, rpc, scValToNative } from "@stellar/stellar-sdk";
import {
  DEGRADED_PAYOUT_MESSAGE,
  getPublicWebConfig,
  getReadOnlyStatus,
  isPayoutServiceConfigured,
} from "@/lib/stellar";

const REGISTRY_ID =
  process.env.MANDATE_REGISTRY_ID?.trim() ||
  "CBHS44KEM5W3Y6UTIM4JEHJJ6XHYXPELYHJCKOO2SLGWCN3D5EFNDFYD";

export async function GET() {
  const cfg = getPublicWebConfig();
  const serviceConfigured = isPayoutServiceConfigured();

  let rpcHealthy = false;
  let currentLedger: number | null = null;
  let feePayerFunded = false;
  let feePayerBalanceXlm: string | null = null;
  let mandateActive = false;
  let mandateStatus: string = "Unknown";
  let mandateRuleId: number | null = null;
  let cellsCount = 0;

  try {
    const server = new rpc.Server(cfg.rpcUrl);
    const latest = await server.getLatestLedger();
    currentLedger = latest.sequence;
    rpcHealthy = true;

    // 1. Check live mandate status (read-only)
    try {
      const st = await getReadOnlyStatus();
      mandateStatus = st.agentStatus;
      mandateRuleId = st.agentRuleId;
      mandateActive = st.agentStatus === "Active";
    } catch {
      mandateStatus = "Unavailable";
    }

    // 2. Check MandateRegistry cell count (read-only)
    try {
      const dummy = Keypair.random();
      const tx = new TransactionBuilder(new Account(dummy.publicKey(), "0"), {
        fee: BASE_FEE,
        networkPassphrase: cfg.networkPassphrase,
      })
        .addOperation(new Contract(REGISTRY_ID).call("cell_count"))
        .setTimeout(20)
        .build();
      const sim = await server.simulateTransaction(tx);
      if (!rpc.Api.isSimulationError(sim) && sim.result?.retval) {
        cellsCount = Number(scValToNative(sim.result.retval));
      }
    } catch {
      cellsCount = 0;
    }

    // 3. Check fee payer Testnet XLM balance (server-side only, never expose secret)
    if (serviceConfigured && process.env.FEE_PAYER_SECRET?.trim()) {
      try {
        const pub = Keypair.fromSecret(process.env.FEE_PAYER_SECRET.trim()).publicKey();
        const res = await fetch(`https://horizon-testnet.stellar.org/accounts/${pub}`, {
          cache: "no-store",
        });
        if (res.ok) {
          const acct = (await res.json()) as {
            balances?: Array<{ asset_type: string; balance: string }>;
          };
          const native = acct.balances?.find((b) => b.asset_type === "native");
          if (native) {
            feePayerBalanceXlm = Number.parseFloat(native.balance).toFixed(2);
            feePayerFunded = Number.parseFloat(native.balance) >= 5;
          }
        }
      } catch {
        feePayerFunded = false;
      }
    }
  } catch {
    rpcHealthy = false;
  }

  const payoutServiceAvailable = rpcHealthy && serviceConfigured && feePayerFunded;

  return NextResponse.json({
    ok: rpcHealthy,
    network: "Stellar Testnet",
    asset: "Mock USDC",
    currentLedger,
    payoutServiceAvailable,
    status: payoutServiceAvailable ? "ready" : "degraded",
    message: payoutServiceAvailable
      ? "Ready"
      : !rpcHealthy
        ? "Stellar Testnet RPC is temporarily unreachable. You can still inspect the treasury cells."
        : DEGRADED_PAYOUT_MESSAGE,
    checks: {
      service: { ok: serviceConfigured, label: serviceConfigured ? "Configured" : "Not configured" },
      rpc: { ok: rpcHealthy, currentLedger },
      feePayer: {
        ok: feePayerFunded,
        balanceXlm: feePayerBalanceXlm,
      },
      mandate: {
        ok: mandateActive,
        status: mandateStatus,
        ruleId: mandateRuleId,
      },
      cells: {
        ok: cellsCount >= 2,
        count: cellsCount,
      },
    },
  });
}
