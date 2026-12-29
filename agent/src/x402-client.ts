import { MandateClient } from "./mandate-client.js";
import { DecodedMandateError } from "./errors.js";

export interface X402PaymentRequirement {
  scheme: string;
  network: string;
  asset: string;
  payTo: string;
  amount: string;
  amountFormatted: string;
  description: string;
}

export interface X402CallResult {
  paid: boolean;
  httpStatus: number;
  challenge?: X402PaymentRequirement;
  txHash?: string;
  explorerUrl?: string;
  payload?: unknown;
  error?: DecodedMandateError;
}

export class X402AgentClient {
  constructor(private readonly mandate: MandateClient) {}

  async fetchPaidResource(url: string, explicitRuleId?: number): Promise<X402CallResult> {
    // 1. Initial unpaid request -> expect HTTP 402 Payment Required
    const firstRes = await fetch(url);
    if (firstRes.status !== 402) {
      return {
        paid: firstRes.ok,
        httpStatus: firstRes.status,
        payload: await firstRes.json().catch(() => null),
      };
    }

    const body = (await firstRes.json()) as {
      x402Version?: number;
      accepts?: X402PaymentRequirement[];
      payment?: X402PaymentRequirement;
    };

    const challenge = body.accepts?.[0] ?? body.payment;
    if (!challenge) {
      return {
        paid: false,
        httpStatus: 402,
        error: {
          code: null,
          reason: "Malformed 402 challenge payload",
          raw: JSON.stringify(body),
        },
      };
    }

    // 2. Attempt on-chain payment via Mandate smart account (agent signer + MandatePolicy)
    const payRes = await this.mandate.transferAsAgent(
      challenge.payTo,
      BigInt(challenge.amount),
      explicitRuleId
    );

    if (!payRes.ok || !payRes.txHash) {
      return {
        paid: false,
        httpStatus: 402,
        challenge,
        error: payRes.error ?? {
          code: null,
          reason: "Payment rejected on-chain",
          raw: "Unknown failure",
        },
      };
    }

    // 3. Retry the gated endpoint with the confirmed Stellar Testnet tx hash proof
    const secondRes = await fetch(url, {
      headers: {
        "X-Payment-Proof": payRes.txHash,
      },
    });

    const payload = await secondRes.json().catch(() => null);
    return {
      paid: secondRes.ok,
      httpStatus: secondRes.status,
      challenge,
      txHash: payRes.txHash,
      explorerUrl: payRes.explorerUrl,
      payload,
    };
  }
}
