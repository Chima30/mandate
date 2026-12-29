import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  Address,
  BASE_FEE,
  Contract,
  Networks,
  StrKey,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  xdr,
} from "@stellar/stellar-sdk";
import { getPublicWebConfig } from "@/lib/stellar";

const FACTORY_ID =
  process.env.MANDATE_FACTORY_ID?.trim() ||
  "CDD63Z2FN7JYC5G2P762EBOV3SSVEGRFZNMN2VXXCRHUL7DXELC3VQUI";

function makeExternalSigner(verifierId: string, ed25519PublicKey: string): xdr.ScVal {
  const rawPub = StrKey.decodeEd25519PublicKey(ed25519PublicKey);
  return xdr.ScVal.scvVec([
    xdr.ScVal.scvSymbol("External"),
    new Address(verifierId).toScVal(),
    xdr.ScVal.scvBytes(rawPub),
  ]);
}

function slugSymbol(input: string): string {
  const clean = input
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 12);
  const suffix = crypto.randomBytes(2).toString("hex");
  return `${clean || "cell"}_${suffix}`.slice(0, 18);
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      ownerAddress?: string;
      operatorAddress?: string;
      supplierAddress?: string;
      cellName?: string;
      maxPerTxUsdc?: number;
      maxPerPeriodUsdc?: number;
      expiryDays?: number;
    };

    const ownerAddress = body.ownerAddress?.trim() || "";
    const operatorAddress = body.operatorAddress?.trim() || "";
    const supplierAddress = body.supplierAddress?.trim() || "";
    const cellName = body.cellName?.trim() || "";
    const maxPerTxUsdc = Number(body.maxPerTxUsdc);
    const maxPerPeriodUsdc = Number(body.maxPerPeriodUsdc);
    const expiryDays = Number(body.expiryDays);

    if (!StrKey.isValidEd25519PublicKey(ownerAddress)) {
      return NextResponse.json({ error: "Connected owner address is not a valid Stellar public key." }, { status: 400 });
    }
    if (!StrKey.isValidEd25519PublicKey(operatorAddress)) {
      return NextResponse.json({ error: "Operator public key must be a valid Stellar G... address." }, { status: 400 });
    }
    if (!StrKey.isValidEd25519PublicKey(supplierAddress)) {
      return NextResponse.json({ error: "Approved supplier must be a valid Stellar G... address." }, { status: 400 });
    }
    if (cellName.length < 2 || cellName.length > 48) {
      return NextResponse.json({ error: "Cell name must be between 2 and 48 characters." }, { status: 400 });
    }
    if (!Number.isFinite(maxPerTxUsdc) || maxPerTxUsdc <= 0) {
      return NextResponse.json({ error: "Per-payment cap must be greater than 0." }, { status: 400 });
    }
    if (!Number.isFinite(maxPerPeriodUsdc) || maxPerPeriodUsdc < maxPerTxUsdc) {
      return NextResponse.json(
        { error: "24-hour cap must be greater than or equal to the per-payment cap." },
        { status: 400 }
      );
    }
    if (!Number.isFinite(expiryDays) || expiryDays < 1 || expiryDays > 365) {
      return NextResponse.json({ error: "Expiry must be between 1 and 365 days in the future." }, { status: 400 });
    }

    const cfg = getPublicWebConfig();
    const server = new rpc.Server(cfg.rpcUrl);

    let source;
    try {
      source = await server.getAccount(ownerAddress);
    } catch {
      return NextResponse.json(
        {
          error:
            "Your connected Freighter address is not funded on Stellar Testnet yet. Fund it with Friendbot first.",
        },
        { status: 400 }
      );
    }

    const latest = await server.getLatestLedger();
    const validForLedgers = Math.round(expiryDays * 17280);
    const validUntil = latest.sequence + validForLedgers;
    const maxPerTxStroops = BigInt(Math.round(maxPerTxUsdc * 10_000_000));
    const maxPerPeriodStroops = BigInt(Math.round(maxPerPeriodUsdc * 10_000_000));
    const cellId = slugSymbol(cellName);
    const salt = crypto.randomBytes(32);

    const policyParams = xdr.ScVal.scvMap([
      new xdr.ScMapEntry({
        key: xdr.ScVal.scvSymbol("allowed_recipients"),
        val: xdr.ScVal.scvVec([new Address(supplierAddress).toScVal()]),
      }),
      new xdr.ScMapEntry({
        key: xdr.ScVal.scvSymbol("max_per_period"),
        val: nativeToScVal(maxPerPeriodStroops, { type: "i128" }),
      }),
      new xdr.ScMapEntry({
        key: xdr.ScVal.scvSymbol("max_per_tx"),
        val: nativeToScVal(maxPerTxStroops, { type: "i128" }),
      }),
      new xdr.ScMapEntry({
        key: xdr.ScVal.scvSymbol("period_ledgers"),
        val: nativeToScVal(17280, { type: "u32" }),
      }),
      new xdr.ScMapEntry({
        key: xdr.ScVal.scvSymbol("valid_until"),
        val: nativeToScVal(validUntil, { type: "u32" }),
      }),
    ]);

    const contract = new Contract(FACTORY_ID);
    const tx = new TransactionBuilder(source, {
      fee: BASE_FEE,
      networkPassphrase: Networks.TESTNET,
    })
      .addOperation(
        contract.call(
          "deploy_cell",
          new Address(ownerAddress).toScVal(),
          xdr.ScVal.scvSymbol("owner"),
          xdr.ScVal.scvSymbol(cellId),
          nativeToScVal(cellName, { type: "string" }),
          nativeToScVal(salt, { type: "bytes" }),
          makeExternalSigner(cfg.verifierId, ownerAddress),
          makeExternalSigner(cfg.verifierId, operatorAddress),
          new Address(cfg.tokenId).toScVal(),
          new Address(cfg.policyId).toScVal(),
          policyParams,
          nativeToScVal(validForLedgers, { type: "u32" }),
          nativeToScVal(1, { type: "u32" })
        )
      )
      .setTimeout(180)
      .build();

    const sim = await server.simulateTransaction(tx);
    if (rpc.Api.isSimulationError(sim)) {
      return NextResponse.json(
        { error: "Unable to simulate cell deployment on Stellar Testnet. Ensure your wallet has Testnet XLM." },
        { status: 400 }
      );
    }

    const assembled = rpc.assembleTransaction(tx, sim).build();
    return NextResponse.json({
      xdr: assembled.toXDR(),
      networkPassphrase: Networks.TESTNET,
      factoryId: FACTORY_ID,
      cellId,
      validUntil,
      summary: {
        cellName,
        ownerAddress,
        operatorAddress,
        supplierAddress,
        maxPerTxUsdc,
        maxPerPeriodUsdc,
        expiryDays,
        validUntil,
        network: "Stellar Testnet",
      },
    });
  } catch {
    return NextResponse.json(
      { error: "Could not prepare treasury cell transaction. Please check inputs and try again." },
      { status: 500 }
    );
  }
}
