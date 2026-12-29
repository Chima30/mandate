import { NextRequest, NextResponse } from "next/server";
import { Address, Networks, TransactionBuilder, rpc } from "@stellar/stellar-sdk";
import { getPublicWebConfig, stellarExpertContractUrl, stellarExpertTxUrl } from "@/lib/stellar";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { signedXdr?: string };
    const signedXdr = body.signedXdr?.trim();
    if (!signedXdr) {
      return NextResponse.json({ error: "Missing signed transaction XDR." }, { status: 400 });
    }

    const cfg = getPublicWebConfig();
    const server = new rpc.Server(cfg.rpcUrl);
    const tx = TransactionBuilder.fromXDR(signedXdr, Networks.TESTNET);

    const sent = await server.sendTransaction(tx);
    if (sent.status === "ERROR") {
      return NextResponse.json(
        { error: "Stellar Testnet rejected the signed transaction." },
        { status: 400 }
      );
    }

    for (let i = 0; i < 35; i++) {
      await new Promise((r) => setTimeout(r, 1500));
      const res = await server.getTransaction(sent.hash);
      if (res.status === "SUCCESS") {
        let cellContractId: string | null = null;
        if (res.returnValue) {
          try {
            cellContractId = Address.fromScVal(res.returnValue).toString();
          } catch {
            cellContractId = null;
          }
        }
        return NextResponse.json({
          ok: true,
          txHash: sent.hash,
          txExplorerUrl: stellarExpertTxUrl(sent.hash),
          cellContractId,
          cellExplorerUrl: cellContractId ? stellarExpertContractUrl(cellContractId) : null,
        });
      }
      if (res.status === "FAILED") {
        return NextResponse.json(
          { error: "Transaction failed on Stellar Testnet.", txHash: sent.hash },
          { status: 400 }
        );
      }
    }

    return NextResponse.json(
      { error: "Timed out waiting for Stellar Testnet confirmation.", txHash: sent.hash },
      { status: 504 }
    );
  } catch {
    return NextResponse.json(
      { error: "Could not submit signed transaction to Stellar Testnet." },
      { status: 500 }
    );
  }
}
