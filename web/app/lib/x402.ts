import fs from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { Address, rpc, scValToNative, xdr } from "@stellar/stellar-sdk";
import { formatUsdc, getWebConfig, stellarExpertTxUrl } from "./stellar";
import { checkRateLimit } from "./auth";

interface ProofStoreData {
  consumedProofs: Record<string, { invoiceId: string; redeemedAt: number }>;
  paidInvoices: Record<string, { txHash: string; paidAt: number }>;
}

const PROOF_STORE_PATH = path.resolve(process.cwd(), ".mandate-proof-store.json");
const PROOF_MAX_AGE_MS = 10 * 60 * 1000; // 10 minutes

const memoryStore: ProofStoreData = {
  consumedProofs: {},
  paidInvoices: {},
};

function loadStore(): ProofStoreData {
  try {
    if (fs.existsSync(PROOF_STORE_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(PROOF_STORE_PATH, "utf8")) as ProofStoreData;
      return {
        consumedProofs: { ...parsed.consumedProofs, ...memoryStore.consumedProofs },
        paidInvoices: { ...parsed.paidInvoices, ...memoryStore.paidInvoices },
      };
    }
  } catch {
    // Fallback to in-memory store on read-only serverless filesystems
  }
  return memoryStore;
}

function saveStore(data: ProofStoreData) {
  memoryStore.consumedProofs = data.consumedProofs;
  memoryStore.paidInvoices = data.paidInvoices;
  try {
    fs.writeFileSync(PROOF_STORE_PATH, JSON.stringify(data, null, 2), "utf8");
  } catch {
    // Ignore on read-only filesystems (e.g. Vercel)
  }
}

export interface X402EndpointConfig {
  id: string;
  amountStroops: bigint;
  useUntrustedMerchant?: boolean;
  description: string;
  payload: Record<string, unknown>;
}

/**
 * Custom x402-style HTTP 402 Payment Required handler with real on-chain
 * Stellar Testnet transaction verification via Soroban RPC, plus:
 *  - Consumed payment-proof replay rejection
 *  - Duplicate invoice-ID rejection
 *  - Expired proof rejection (> 10 min old)
 */
export async function handleX402Request(
  req: NextRequest,
  spec: X402EndpointConfig
): Promise<NextResponse> {
  const limited = checkRateLimit(req, "x402-style", 60);
  if (limited) return limited;

  const cfg = getWebConfig();
  const payTo = spec.useUntrustedMerchant
    ? cfg.untrustedMerchantAddress
    : cfg.merchantAddress;

  const { searchParams } = new URL(req.url);
  const invoiceId =
    req.headers.get("x-invoice-id")?.trim() ||
    searchParams.get("invoiceId")?.trim() ||
    `${spec.id}-${Date.now()}`;

  const requirement = {
    protocol: "x402-style",
    scheme: "exact",
    network: "stellar:testnet",
    asset: cfg.tokenId,
    assetLabel: "Mock USDC (testnet)",
    payTo,
    amount: spec.amountStroops.toString(),
    amountFormatted: formatUsdc(spec.amountStroops),
    invoiceId,
    description: spec.description,
    service: spec.id,
  };

  const store = loadStore();

  // Duplicate invoice-ID protection (if an explicit invoiceId was already settled)
  if (
    (req.headers.get("x-invoice-id") || searchParams.get("invoiceId")) &&
    store.paidInvoices[invoiceId]
  ) {
    return NextResponse.json(
      {
        error: `Duplicate invoice payment blocked: invoice ${invoiceId} was already paid in tx ${store.paidInvoices[invoiceId].txHash}.`,
        code: "DUPLICATE_INVOICE",
        existingTxHash: store.paidInvoices[invoiceId].txHash,
      },
      { status: 409 }
    );
  }

  const proofHash = req.headers.get("x-payment-proof")?.trim();
  if (!proofHash) {
    return NextResponse.json(
      {
        protocol: "x402-style",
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

  if (store.consumedProofs[proofHash]) {
    return NextResponse.json(
      {
        error: `Payment proof replay blocked: transaction ${proofHash} was already redeemed for invoice ${store.consumedProofs[proofHash].invoiceId}.`,
        code: "REPLAY_PROOF",
      },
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

    // Reject expired proofs (closed more than 10 minutes ago)
    if (tx.createdAt) {
      const createdMs = Number(tx.createdAt) * 1000;
      if (Number.isFinite(createdMs) && Date.now() - createdMs > PROOF_MAX_AGE_MS) {
        return NextResponse.json(
          { error: "Payment proof expired (older than 10 minutes).", code: "EXPIRED_PROOF" },
          { status: 402 }
        );
      }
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
      BigInt(amt) < spec.amountStroops
    ) {
      return NextResponse.json(
        { error: "On-chain payment does not match invoice terms" },
        { status: 402 }
      );
    }

    store.consumedProofs[proofHash] = { invoiceId, redeemedAt: Date.now() };
    store.paidInvoices[invoiceId] = { txHash: proofHash, paidAt: Date.now() };
    saveStore(store);

    return NextResponse.json({
      status: "ok",
      protocol: "x402-style",
      service: spec.id,
      invoiceId,
      verifiedOnChain: true,
      txHash: proofHash,
      explorerUrl: stellarExpertTxUrl(proofHash),
      data: {
        ...spec.payload,
        timestamp: new Date().toISOString(),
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
