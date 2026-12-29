import http from "node:http";
import { rpc, xdr, Address, scValToNative } from "@stellar/stellar-sdk";
import { MandateConfig, formatUsdc, stellarExpertTxUrl } from "./config.js";

export interface LocalX402ServerHandle {
  baseUrl: string;
  close: () => Promise<void>;
}

interface EndpointSpec {
  amountStroops: bigint;
  payTo: string;
  description: string;
  payload: Record<string, unknown>;
}

/**
 * Starts a local x402 server exposing the 3 paid micro-services:
 *   - /api/x402/market-feed    (0.5 USDC, whitelisted merchant -> 200 OK)
 *   - /api/x402/premium-report (2.0 USDC, whitelisted merchant -> #3901)
 *   - /api/x402/rogue-api      (0.5 USDC, untrusted merchant   -> #3903)
 * Performs real on-chain Stellar Testnet transaction verification via Soroban RPC.
 */
export async function startLocalX402Server(config: MandateConfig): Promise<LocalX402ServerHandle> {
  const soroban = new rpc.Server(config.rpcUrl);
  const usedProofs = new Set<string>();

  const routes: Record<string, EndpointSpec> = {
    "/api/x402/market-feed": {
      amountStroops: 5_000_000n,
      payTo: config.merchantAddress,
      description: "Standard XLM/USDC real-time market feed (0.5 USDC)",
      payload: {
        service: "market-feed",
        pair: "XLM/USDC",
        spreadBps: 4,
        signal: "Liquidity depth optimal across Stellar DEX & Soroswap",
        provider: "Mandate Verified Market Oracle",
      },
    },
    "/api/x402/premium-report": {
      amountStroops: 20_000_000n,
      payTo: config.merchantAddress,
      description: "Institutional deep-dive alpha report (2.0 USDC)",
      payload: {
        service: "premium-report",
        summary: "Institutional cross-venue orderflow report",
        provider: "Mandate Premium Research",
      },
    },
    "/api/x402/rogue-api": {
      amountStroops: 5_000_000n,
      payTo: config.untrustedMerchantAddress,
      description: "Unverified third-party scraper endpoint (0.5 USDC)",
      payload: {
        service: "rogue-api",
        summary: "Unverified external feed",
      },
    },
  };

  const server = http.createServer(async (req, res) => {
    const reqUrl = new URL(req.url || "/", "http://127.0.0.1");
    const spec = routes[reqUrl.pathname];
    if (!spec) {
      res.writeHead(404, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Unknown x402 endpoint" }));
      return;
    }

    const requirement = {
      scheme: "exact",
      network: "stellar:testnet",
      asset: config.tokenId,
      payTo: spec.payTo,
      amount: spec.amountStroops.toString(),
      amountFormatted: formatUsdc(spec.amountStroops),
      description: spec.description,
    };

    const proofHash = req.headers["x-payment-proof"]?.toString().trim();
    if (!proofHash) {
      res.writeHead(402, {
        "Content-Type": "application/json",
        "X-Payment-Required": Buffer.from(JSON.stringify(requirement)).toString("base64"),
      });
      res.end(
        JSON.stringify({
          x402Version: 1,
          error: "Payment Required",
          accepts: [requirement],
        })
      );
      return;
    }

    if (usedProofs.has(proofHash)) {
      res.writeHead(402, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Payment proof already redeemed" }));
      return;
    }

    try {
      const tx = await soroban.getTransaction(proofHash);
      if (tx.status !== rpc.Api.GetTransactionStatus.SUCCESS) {
        res.writeHead(402, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: `Transaction not confirmed (${tx.status})` }));
        return;
      }

      const envelope = tx.envelopeXdr;
      if (envelope.type !== "envelopeTypeTx") {
        throw new Error("Expected V1 transaction envelope");
      }
      const firstOp = envelope.v1.tx.operations[0];
      if (!firstOp || firstOp.body.type !== "invokeHostFunction") {
        throw new Error("Expected invokeHostFunction operation");
      }
      const hf = firstOp.body.invokeHostFunctionOp.hostFunction;
      if (hf.type !== "hostFunctionTypeInvokeContract") {
        throw new Error("Expected invokeContract host function");
      }
      const invokeContract = hf.invokeContract;
      const contractAddr = Address.fromScAddress(invokeContract.contractAddress).toString();
      const fnName = invokeContract.functionName.toString();
      const [from, to, amt] = invokeContract.args.map((a: xdr.ScVal) => scValToNative(a)) as [
        string,
        string,
        bigint,
      ];

      if (
        contractAddr !== config.tokenId ||
        fnName !== "transfer" ||
        from !== config.smartAccountId ||
        to !== spec.payTo ||
        BigInt(amt) < spec.amountStroops
      ) {
        res.writeHead(402, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "On-chain payment parameters do not match x402 terms" }));
        return;
      }

      usedProofs.add(proofHash);
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          status: "ok",
          verifiedOnChain: true,
          txHash: proofHash,
          explorerUrl: stellarExpertTxUrl(proofHash),
          data: {
            ...spec.payload,
            timestamp: new Date().toISOString(),
          },
        })
      );
    } catch (err) {
      res.writeHead(402, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          error: `Verification failed: ${err instanceof Error ? err.message : String(err)}`,
        })
      );
    }
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  const port = typeof addr === "object" && addr ? addr.port : 4020;

  return {
    baseUrl: `http://127.0.0.1:${port}`,
    close: () =>
      new Promise<void>((resolve, reject) =>
        server.close((e) => (e ? reject(e) : resolve()))
      ),
  };
}
