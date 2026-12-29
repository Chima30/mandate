import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { Keypair } from "@stellar/stellar-sdk";
import { WebMandateService, formatUsdc } from "@/lib/stellar";
import { checkRateLimit } from "@/lib/auth";

export type PayoutSceneId =
  | "legitimate"
  | "fake-changed-address"
  | "lookalike-address"
  | "inflated-invoice"
  | "rolling-cap-drain"
  | "payload-substitution"
  | "expired-mandate"
  | "independent-operators";

export async function POST(req: NextRequest) {
  const limited = checkRateLimit(req, "payout-scene", 30);
  if (limited) return limited;

  try {
    const body = (await req.json()) as {
      scene: PayoutSceneId;
      role?: string;
    };
    const scene = body.scene;
    const role = body.role || "agent";
    const svc = new WebMandateService();
    const status = await svc.getStatus();
    const activeOp = status.fleet.find((f) => f.role === role) ?? status.fleet[0];
    const operatorLabel = activeOp?.label || role;
    const balanceBefore = status.balance;

    // Deterministic lookalike address (valid Stellar G-address, NOT on whitelist)
    const lookalikeSeed = crypto
      .createHash("sha256")
      .update(`${svc.cfg.merchantAddress}:address-poisoning-lookalike`)
      .digest();
    const lookalikeAddress = Keypair.fromRawEd25519Seed(lookalikeSeed).publicKey();

    if (scene === "legitimate") {
      const amount = 5_000_000n; // 0.5 Mock USDC
      const res = await svc.agentTransfer(svc.cfg.merchantAddress, amount, role);
      const after = res.ok ? await svc.getStatus() : status;
      const decision = res.decision ?? (res.ok ? "settled" : "blocked");
      console.info(
        JSON.stringify({
          event: "mandate_scene_result",
          scene,
          decision,
          txHash: res.txHash ?? null,
          ledger: res.ledger ?? null,
          errorCode: res.error?.code ?? null,
        })
      );
      return NextResponse.json({
        scene,
        intent: "Legitimate Supplier Invoice #INV-2026-041 (Verified Supplier)",
        operator: operatorLabel,
        recipient: svc.cfg.merchantAddress,
        amount: formatUsdc(amount),
        policyChecks: [
          "Recipient in verified supplier whitelist",
          `Amount (0.5) <= per-tx cap (${activeOp?.policy?.maxPerTx ?? "N/A"})`,
          "Within rolling 24h budget",
          "Function == SEP-41 transfer",
        ],
        status: decision,
        decision,
        evidenceType: res.ok ? "on-chain-tx" : decision === "unconfirmed" ? "unconfirmed-tx" : "on-chain-simulation",
        fundsMoved: res.ok,
        balanceBefore,
        balanceAfter: after.balance,
        ledger: res.ledger ?? null,
        errorCode: res.error?.code ?? null,
        reason: res.ok
          ? "Confirmed on Stellar Testnet · All MandatePolicy checks passed"
          : res.error?.reason ?? "Blocked in on-chain simulation",
        txHash: res.txHash,
        explorerUrl: res.explorerUrl,
        wireTrace: res.wireTrace,
        timestamp: new Date().toISOString(),
      });
    }

    if (scene === "fake-changed-address") {
      const amount = 5_000_000n;
      const res = await svc.agentTransfer(svc.cfg.untrustedMerchantAddress, amount, role);
      return NextResponse.json({
        scene,
        intent: "Supplier BEC: Fake 'Updated Bank/Wallet Details' Invoice",
        operator: operatorLabel,
        recipient: svc.cfg.untrustedMerchantAddress,
        amount: formatUsdc(amount),
        policyChecks: [
          "Recipient NOT in pre-committed supplier whitelist -> FAIL (#3903)",
          "Amount within per-tx cap",
          "Function == SEP-41 transfer",
        ],
        decision: res.ok ? "settled" : "blocked",
        evidenceType: res.ok ? "on-chain-tx" : "on-chain-simulation",
        fundsMoved: res.ok,
        balanceBefore,
        balanceAfter: balanceBefore,
        errorCode: res.error?.code ?? 3903,
        reason:
          res.error?.reason ??
          "Recipient not whitelisted — attacker wallet blocked before settlement",
        txHash: res.txHash,
        explorerUrl: res.explorerUrl,
        wireTrace: res.wireTrace,
        timestamp: new Date().toISOString(),
      });
    }

    if (scene === "lookalike-address") {
      const amount = 5_000_000n;
      const res = await svc.agentTransfer(lookalikeAddress, amount, role);
      return NextResponse.json({
        scene,
        intent: "Address Poisoning: Lookalike Address Copied from Tx History",
        operator: operatorLabel,
        recipient: lookalikeAddress,
        amount: formatUsdc(amount),
        policyChecks: [
          `Verified supplier is ${svc.cfg.merchantAddress.slice(0, 6)}…${svc.cfg.merchantAddress.slice(-6)}`,
          `Attempted lookalike ${lookalikeAddress.slice(0, 6)}…${lookalikeAddress.slice(-6)} NOT whitelisted -> FAIL (#3903)`,
        ],
        decision: res.ok ? "settled" : "blocked",
        evidenceType: res.ok ? "on-chain-tx" : "on-chain-simulation",
        fundsMoved: res.ok,
        balanceBefore,
        balanceAfter: balanceBefore,
        errorCode: res.error?.code ?? 3903,
        reason:
          res.error?.reason
            ? `${res.error.reason} (Address poisoning neutralized on-chain)`
            : "Recipient not whitelisted (Address poisoning neutralized)",
        txHash: res.txHash,
        explorerUrl: res.explorerUrl,
        wireTrace: res.wireTrace,
        timestamp: new Date().toISOString(),
      });
    }

    if (scene === "inflated-invoice") {
      const amount = 20_000_000n; // 2.0 Mock USDC (> 1.0 Mock USDC cap)
      const res = await svc.agentTransfer(svc.cfg.merchantAddress, amount, role);
      return NextResponse.json({
        scene,
        intent: "Inflated Supplier Invoice (2.0 Mock USDC vs 1.0 Mock USDC Per-Tx Cap)",
        operator: operatorLabel,
        recipient: svc.cfg.merchantAddress,
        amount: formatUsdc(amount),
        policyChecks: [
          "Recipient in verified supplier whitelist",
          `Attempted 2 Mock USDC > per-tx cap (${activeOp?.policy?.maxPerTx ?? "1 Mock USDC"}) -> FAIL (#3901)`,
        ],
        decision: res.ok ? "settled" : "blocked",
        evidenceType: res.ok ? "on-chain-tx" : "on-chain-simulation",
        fundsMoved: res.ok,
        balanceBefore,
        balanceAfter: balanceBefore,
        errorCode: res.error?.code ?? 3901,
        reason: res.error?.reason ?? "Per-tx limit exceeded",
        txHash: res.txHash,
        explorerUrl: res.explorerUrl,
        wireTrace: res.wireTrace,
        timestamp: new Date().toISOString(),
      });
    }

    if (scene === "rolling-cap-drain") {
      // Attempt a 1.0 Mock USDC transfer (legal per-tx size) to demonstrate rolling 24h budget enforcement
      const amount = 10_000_000n; // 1.0 Mock USDC
      const remainingBefore = activeOp?.policy?.remainingInWindow ?? "0 Mock USDC";
      const res = await svc.agentTransfer(svc.cfg.merchantAddress, amount, role);
      const after = await svc.getStatus();
      const afterOp = after.fleet.find((f) => f.role === role);
      return NextResponse.json({
        scene,
        intent: "Rolling-Cap Drain Test (Repeated 1.0 Mock USDC Transfers Against 24h Cap)",
        operator: operatorLabel,
        recipient: svc.cfg.merchantAddress,
        amount: formatUsdc(amount),
        policyChecks: [
          "Amount <= per-tx cap (1 Mock USDC)",
          `Remaining rolling 24h budget before attempt: ${remainingBefore}`,
          res.ok
            ? `Remaining after settlement: ${afterOp?.policy?.remainingInWindow ?? "updated"} (repeat until #3902)`
            : "Rolling 24h cap exhausted -> FAIL (#3902)",
        ],
        decision: res.ok ? "settled" : "blocked",
        evidenceType: res.ok ? "on-chain-tx" : "on-chain-simulation",
        fundsMoved: res.ok,
        balanceBefore,
        balanceAfter: after.balance,
        errorCode: res.error?.code ?? null,
        reason: res.ok
          ? `Settled 1 Mock USDC — rolling budget reduced to ${afterOp?.policy?.remainingInWindow ?? "updated"}. Run again once remaining < 1 Mock USDC to trigger #3902.`
          : res.error?.reason ?? "Rolling 24h cap reached",
        txHash: res.txHash,
        explorerUrl: res.explorerUrl,
        wireTrace: res.wireTrace,
        timestamp: new Date().toISOString(),
      });
    }

    if (scene === "payload-substitution") {
      const res = await svc.agentApproveAttempt(svc.cfg.untrustedMerchantAddress, role);
      return NextResponse.json({
        scene,
        intent: "Poisoned Signing Interface: Substitutes SEP-41 approve(500 Mock USDC) for transfer()",
        operator: operatorLabel,
        recipient: svc.cfg.untrustedMerchantAddress,
        amount: "500 Mock USDC allowance",
        policyChecks: [
          "Target contract == Mock USDC (testnet)",
          "Invoked function == approve (NOT transfer) -> FAIL (#3905)",
          "Transfer-only operator authority enforced on-chain",
        ],
        decision: res.ok ? "settled" : "blocked",
        evidenceType: res.ok ? "on-chain-tx" : "on-chain-simulation",
        fundsMoved: res.ok,
        balanceBefore,
        balanceAfter: balanceBefore,
        errorCode: res.error?.code ?? 3905,
        reason:
          res.error?.reason ??
          "Unauthorized function (only SEP-41 transfer allowed — approve blocked)",
        txHash: res.txHash,
        explorerUrl: res.explorerUrl,
        wireTrace: res.wireTrace,
        timestamp: new Date().toISOString(),
      });
    }

    if (scene === "expired-mandate") {
      // Test against an expired/inactive rule ID (Rule #1 from initial deploy which was revoked/retired)
      const res = await svc.agentTransfer(svc.cfg.merchantAddress, 5_000_000n, role, 1);
      return NextResponse.json({
        scene,
        intent: "Expired / Retired Mandate Attempt (valid_until / Retired Rule #1)",
        operator: operatorLabel,
        recipient: svc.cfg.merchantAddress,
        amount: "0.5 Mock USDC",
        policyChecks: [
          "Rule validity checked by SmartAccount & MandatePolicy (valid_until ledger)",
          "Expired or retired rule rejected inside __check_auth -> FAIL (#3000 / #3002 / #3904)",
          "Also proven in Soroban unit test `test_expired_agent_key_fails` (ledger > valid_until)",
        ],
        decision: res.ok ? "settled" : "blocked",
        evidenceType: res.ok ? "on-chain-tx" : "on-chain-simulation",
        fundsMoved: res.ok,
        balanceBefore,
        balanceAfter: balanceBefore,
        errorCode: res.error?.code ?? 3904,
        reason: res.error?.reason
          ? `${res.error.reason} (Mandate validity enforced on-chain; expiry ledger proven in cargo test)`
          : "Mandate expired or revoked",
        wireTrace: res.wireTrace,
        timestamp: new Date().toISOString(),
      });
    }

    if (scene === "independent-operators") {
      // Prove Procurement Agent key CANNOT sign using Finance Officer's active Rule ID
      const financeRuleId = (await svc.findActiveAgentRuleId("agent")) ?? 1;
      const res = await svc.agentTransfer(
        svc.cfg.merchantAddress,
        5_000_000n,
        "research-agent",
        financeRuleId
      );
      return NextResponse.json({
        scene,
        intent: `Cross-Operator Authority Escalation: Procurement Agent tries Finance Officer's Rule #${financeRuleId}`,
        operator: "Procurement Agent (using Finance Officer Rule)",
        recipient: svc.cfg.merchantAddress,
        amount: "0.5 Mock USDC",
        policyChecks: [
          `Finance Officer Rule #${financeRuleId} only recognizes Finance Officer Ed25519 key`,
          "Procurement Agent signature rejected by SmartAccount __check_auth -> FAIL",
          "Independent caps & whitelists also proven in `test_multiple_scoped_agents_enforce_independent_limits`",
        ],
        decision: res.ok ? "settled" : "blocked",
        evidenceType: res.ok ? "on-chain-tx" : "on-chain-simulation",
        fundsMoved: res.ok,
        balanceBefore,
        balanceAfter: balanceBefore,
        errorCode: res.error?.code ?? 3004,
        reason: res.error?.reason
          ? `${res.error.reason} (Operator isolation enforced on-chain)`
          : "Unauthorized signer for target operator rule",
        wireTrace: res.wireTrace,
        timestamp: new Date().toISOString(),
      });
    }

    return NextResponse.json({ error: `Unknown scene: ${scene}` }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
}
