import { NextRequest, NextResponse } from "next/server";
import { Address, rpc, scValToNative, xdr } from "@stellar/stellar-sdk";
import { formatUsdc, getWebConfig, stellarExpertTxUrl } from "@/lib/stellar";

const usedProofs = new Set<string>();

export async function GET(req: NextRequest) {
  const cfg = getWebConfig();
  const { searchParams } = new URL(req.url);
  const tier = searchParams.get("tier") || "standard";
  const merchantParam = searchParams.get("merchant") || "trusted";

  const amountStroops = tier === "premium" ? 20_000_000n : 5_000_000n;
  const payTo =
    merchantParam === "untrusted" ? cfg.untrustedMerchantAddress : cfg.merchantAddress;

  const requirement = {
    scheme: "exact",
    network: "stellar:testnet",
    asset: cfg.tokenId,
    payTo,
    amount: amountStroops.toString(),
    amountFormatted: formatUsdc(amountStroops),
    description:
      merchantParam === "untrusted"
        ? "Untrusted third-party data endpoint (not whitelisted)"
        : tier === "premium"
          ? "Premium market intelligence feed (2.0 USDC)"
          : "Standard AI market data feed (0.5 USDC)",
  };

  const proofHash = req.headers.get("x-payment-proof")?.trim();
  if (!proofHash) {
    return NextResponse.json(
      {
        x402Version: 1,
        error: "Payment Required",
        accepts: [requirement],
      },
      {
        status: 402,
        headers: {
          "X-Payment-Required": Buffer.from(JSON.stringify(requirement)).toString("base64"),
        },
      }
    );
  }

  if (usedProofs.has(proofHash)) {
    return NextResponse.json(
      { error: "Payment proof already redeemed" },
      { status: 402 }
    );
  }

  try {
    const server = new rpc.Server(cfg.rpcUrl);
    const tx = await server.getTransaction(proofHash);
    if (tx.status !== rpc.Api.GetTransactionStatus.SUCCESS) {
      return NextResponse.json(
        { error: `Transaction not confirmed on Stellar Testnet (${tx.status})` },
        { status: 402 }
      );
    }

    if (tx.envelopeXdr.type !== "envelopeTypeTx") {
      return NextResponse.json({ error: "Expected V1 transaction envelope" }, { status: 402 });
    }
    const firstOp = tx.envelopeXdr.v1.tx.operations[0];
    if (!firstOp || firstOp.body.type !== "invokeHostFunction") {
      return NextResponse.json({ error: "Expected invokeHostFunction operation" }, { status: 402 });
    }
    const hf = firstOp.body.invokeHostFunctionOp.hostFunction;
    if (hf.type !== "hostFunctionTypeInvokeContract") {
      return NextResponse.json({ error: "Expected invokeContract host function" }, { status: 402 });
    }
    const invokeOp = hf.invokeContract;

    const contractId = Address.fromScAddress(invokeOp.contractAddress).toString();
    const fnName = invokeOp.functionName.toString();
    const [from, to, amt] = invokeOp.args.map((a: xdr.ScVal) => scValToNative(a)) as [
      string,
      string,
      bigint,
    ];

    if (
      contractId !== cfg.tokenId ||
      fnName !== "transfer" ||
      from !== cfg.smartAccountId ||
      to !== payTo ||
      BigInt(amt) < amountStroops
    ) {
      return NextResponse.json(
        { error: "On-chain payment does not match x402 terms" },
        { status: 402 }
      );
    }

    usedProofs.add(proofHash);
    return NextResponse.json({
      status: "ok",
      tier,
      verifiedOnChain: true,
      txHash: proofHash,
      explorerUrl: stellarExpertTxUrl(proofHash),
      data: {
        signal: "XLM/USDC orderbook spread 0.04% — liquidity healthy",
        timestamp: new Date().toISOString(),
        provider: "Mandate Verified x402 Oracle",
      },
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: `On-chain verification failed: ${err instanceof Error ? err.message : String(err)}`,
      },
      { status: 402 }
    );
  }
}
