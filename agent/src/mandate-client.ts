import {
  Address,
  BASE_FEE,
  Keypair,
  Operation,
  TransactionBuilder,
  hash,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";
import { MandateConfig, stellarExpertTxUrl } from "./config.js";
import { DecodedMandateError, decodeMandateError } from "./errors.js";

export interface PolicyStateView {
  maxPerTx: bigint;
  maxPerPeriod: bigint;
  periodLedgers: number;
  spentInWindow: bigint;
  remainingInWindow: bigint;
  allowedRecipients: string[];
  validUntil: number | null;
  revoked: boolean;
  isExpired: boolean;
}

export interface MandateAccountStatus {
  smartAccountId: string;
  tokenId: string;
  policyId: string;
  balanceStroops: bigint;
  currentLedger: number;
  ownerRuleActive: boolean;
  agentRuleId: number | null;
  agentStatus: "Active" | "Revoked" | "Expired";
  policy: PolicyStateView | null;
}

export interface TxResult {
  ok: boolean;
  txHash?: string;
  explorerUrl?: string;
  error?: DecodedMandateError;
  returnValue?: unknown;
}

export class MandateClient {
  public readonly server: rpc.Server;
  public readonly feePayer: Keypair;
  public readonly owner: Keypair;
  public readonly agent: Keypair;

  constructor(public readonly config: MandateConfig) {
    this.server = new rpc.Server(config.rpcUrl);
    this.feePayer = Keypair.fromSecret(config.feePayerSecret);
    this.owner = Keypair.fromSecret(config.ownerSecret);
    this.agent = Keypair.fromSecret(config.agentSecret);
  }

  private async buildTx(op: xdr.Operation) {
    const sourceAccount = await this.server.getAccount(this.feePayer.publicKey());
    return new TransactionBuilder(sourceAccount, {
      fee: BASE_FEE,
      networkPassphrase: this.config.networkPassphrase,
    })
      .addOperation(op)
      .setTimeout(120)
      .build();
  }

  private async simulateWithRetry(tx: ReturnType<TransactionBuilder["build"]>) {
    for (let attempt = 1; attempt <= 5; attempt++) {
      try {
        return await this.server.simulateTransaction(tx);
      } catch (err: unknown) {
        const msg = typeof err === "object" && err !== null ? JSON.stringify(err) : String(err);
        if (msg.includes("preflight queue full") && attempt < 5) {
          await new Promise((r) => setTimeout(r, 2000 * attempt));
          continue;
        }
        throw err;
      }
    }
    return this.server.simulateTransaction(tx);
  }

  private externalSignerScVal(kp: Keypair): xdr.ScVal {
    return xdr.ScVal.scvVec([
      xdr.ScVal.scvSymbol("External"),
      new Address(this.config.verifierId).toScVal(),
      xdr.ScVal.scvBytes(kp.rawPublicKey()),
    ]);
  }

  /**
   * Builds, signs (using OpenZeppelin stellar-accounts v0.8.0 AuthDigestPreimage),
   * simulates, submits, and polls a contract invocation authorized by the Mandate smart account.
   */
  private async invokeWithSmartAccountAuth(
    contractId: string,
    fnName: string,
    args: xdr.ScVal[],
    signerKp: Keypair,
    ruleId: number
  ): Promise<TxResult> {
    const makeOp = (auth?: xdr.SorobanAuthorizationEntry[]) =>
      Operation.invokeContractFunction({
        contract: contractId,
        function: fnName,
        args,
        ...(auth ? { auth } : {}),
      });

    // 1. Recording simulation to capture the smart account's authorization entry
    const sim1 = await this.simulateWithRetry(await this.buildTx(makeOp()));
    if (rpc.Api.isSimulationError(sim1)) {
      return { ok: false, error: decodeMandateError(sim1.error) };
    }

    const authEntries = sim1.result?.auth ?? [];
    const entry = authEntries.find((a) => {
      if (a.credentials.type === "sorobanCredentialsAddress") {
        return (
          Address.fromScAddress(a.credentials.address.address).toString() ===
          this.config.smartAccountId
        );
      }
      if (a.credentials.type === "sorobanCredentialsAddressV2") {
        return (
          Address.fromScAddress(a.credentials.addressV2.address).toString() ===
          this.config.smartAccountId
        );
      }
      return false;
    });
    if (
      !entry ||
      (entry.credentials.type !== "sorobanCredentialsAddress" &&
        entry.credentials.type !== "sorobanCredentialsAddressV2")
    ) {
      return {
        ok: false,
        error: {
          code: null,
          reason: "Smart account authorization entry not found in simulation",
          raw: "Missing smart account auth entry",
        },
      };
    }

    const isV2 = entry.credentials.type === "sorobanCredentialsAddressV2";
    const creds = isV2
      ? entry.credentials.addressV2
      : entry.credentials.address;
    const latestLedger = (await this.server.getLatestLedger()).sequence;
    const expirationLedger = latestLedger + 100;

    // 2. Compute OpenZeppelin stellar-accounts v0.8.0 AuthDigestPreimage (preimage-v1)
    const signaturePayload = hash(
      (isV2
        ? xdr.HashIdPreimage.envelopeTypeSorobanAuthorizationWithAddress(
            new xdr.HashIdPreimageSorobanAuthorizationWithAddress({
              networkId: hash(Buffer.from(this.config.networkPassphrase)),
              nonce: creds.nonce,
              signatureExpirationLedger: expirationLedger,
              address: creds.address,
              invocation: entry.rootInvocation,
            })
          )
        : xdr.HashIdPreimage.envelopeTypeSorobanAuthorization(
            new xdr.HashIdPreimageSorobanAuthorization({
              networkId: hash(Buffer.from(this.config.networkPassphrase)),
              nonce: creds.nonce,
              signatureExpirationLedger: expirationLedger,
              invocation: entry.rootInvocation,
            })
          )
      ).toXDR()
    );

    const ruleIdsScVal = xdr.ScVal.scvVec([xdr.ScVal.scvU32(ruleId)]);
    const preimage = xdr.ScVal.scvMap([
      new xdr.ScMapEntry({
        key: xdr.ScVal.scvSymbol("account"),
        val: new Address(this.config.smartAccountId).toScVal(),
      }),
      new xdr.ScMapEntry({
        key: xdr.ScVal.scvSymbol("context_rule_ids"),
        val: ruleIdsScVal,
      }),
      new xdr.ScMapEntry({
        key: xdr.ScVal.scvSymbol("signature_payload"),
        val: xdr.ScVal.scvBytes(signaturePayload),
      }),
    ]);

    const digest = hash(preimage.toXDR());

    // Cross-verify computed digest against on-chain `auth_digest` view
    const digestSim = await this.simulateWithRetry(
      await this.buildTx(
        Operation.invokeContractFunction({
          contract: this.config.smartAccountId,
          function: "auth_digest",
          args: [preimage],
        })
      )
    );
    if (
      !rpc.Api.isSimulationError(digestSim) &&
      digestSim.result?.retval
    ) {
      const onChainDigest = Buffer.from(
        scValToNative(digestSim.result.retval) as Uint8Array
      );
      if (!onChainDigest.equals(digest)) {
        return {
          ok: false,
          error: {
            code: null,
            reason: "AuthDigestPreimage mismatch (v0.8.0 alignment check failed)",
            raw: "Computed digest did not match on-chain auth_digest()",
          },
        };
      }
    }

    // 3. Build AuthPayload { context_rule_ids, signers: { External(verifier, pubkey) => sig } }
    const signerScVal = this.externalSignerScVal(signerKp);
    const sigBytes = signerKp.sign(digest);
    const signedCreds = new xdr.SorobanAddressCredentials({
      address: creds.address,
      nonce: creds.nonce,
      signatureExpirationLedger: expirationLedger,
      signature: xdr.ScVal.scvMap([
        new xdr.ScMapEntry({
          key: xdr.ScVal.scvSymbol("context_rule_ids"),
          val: ruleIdsScVal,
        }),
        new xdr.ScMapEntry({
          key: xdr.ScVal.scvSymbol("signers"),
          val: xdr.ScVal.scvMap([
            new xdr.ScMapEntry({
              key: signerScVal,
              val: xdr.ScVal.scvBytes(sigBytes),
            }),
          ]),
        }),
      ]),
    });
    const signedEntry = new xdr.SorobanAuthorizationEntry({
      credentials: isV2
        ? xdr.SorobanCredentials.sorobanCredentialsAddressV2(signedCreds)
        : xdr.SorobanCredentials.sorobanCredentialsAddress(signedCreds),
      rootInvocation: entry.rootInvocation,
    });

    // 4. Simulate signed transaction (executes __check_auth + MandatePolicy.enforce)
    const signedTx = await this.buildTx(makeOp([signedEntry]));
    const sim2 = await this.simulateWithRetry(signedTx);
    if (rpc.Api.isSimulationError(sim2)) {
      return { ok: false, error: decodeMandateError(sim2.error, sim2.events) };
    }

    // 5. Assemble, sign with fee payer, submit, and poll
    const prepared = rpc.assembleTransaction(signedTx, sim2).build();
    prepared.sign(this.feePayer);

    const sent = await this.server.sendTransaction(prepared);
    if (sent.status === "ERROR") {
      return {
        ok: false,
        error: decodeMandateError(JSON.stringify(sent.errorResult ?? sent)),
      };
    }

    const result = await this.server.pollTransaction(sent.hash, { attempts: 30 });
    if (result.status !== rpc.Api.GetTransactionStatus.SUCCESS) {
      return {
        ok: false,
        txHash: sent.hash,
        explorerUrl: stellarExpertTxUrl(sent.hash),
        error: decodeMandateError(`Transaction ${result.status}`),
      };
    }

    return {
      ok: true,
      txHash: sent.hash,
      explorerUrl: stellarExpertTxUrl(sent.hash),
      returnValue: result.returnValue ? scValToNative(result.returnValue) : undefined,
    };
  }

  /**
   * Finds the highest active "agent" context rule ID on the smart account.
   */
  public async findActiveAgentRuleId(): Promise<number | null> {
    const count = await this.readView<number>(
      this.config.smartAccountId,
      "get_context_rules_count",
      []
    );
    if (!count || count <= 1) return null;

    // Scan from newest rule down to 1 so re-armed agent rules are picked up cleanly
    for (let id = Math.min(count + 10, 50); id >= 1; id--) {
      try {
        const rule = await this.readView<{ id: number; name: string }>(
          this.config.smartAccountId,
          "get_context_rule",
          [xdr.ScVal.scvU32(id)]
        );
        if (rule && rule.name === "agent") {
          return Number(rule.id);
        }
      } catch {
        // Rule ID may have been removed; continue scanning
      }
    }
    return null;
  }

  private async readView<T>(contractId: string, fnName: string, args: xdr.ScVal[]): Promise<T> {
    const sim = await this.simulateWithRetry(
      await this.buildTx(
        Operation.invokeContractFunction({
          contract: contractId,
          function: fnName,
          args,
        })
      )
    );
    if (rpc.Api.isSimulationError(sim) || !sim.result?.retval) {
      throw new Error(rpc.Api.isSimulationError(sim) ? sim.error : `Empty result for ${fnName}`);
    }
    return scValToNative(sim.result.retval) as T;
  }

  public async getTokenBalance(address: string): Promise<bigint> {
    const bal = await this.readView<bigint>(this.config.tokenId, "balance", [
      new Address(address).toScVal(),
    ]);
    return BigInt(bal);
  }

  public async getStatus(): Promise<MandateAccountStatus> {
    const latestLedger = (await this.server.getLatestLedger()).sequence;
    const balanceStroops = await this.getTokenBalance(this.config.smartAccountId);

    let ownerRuleActive = false;
    try {
      const ownerRule = await this.readView<{ id: number }>(
        this.config.smartAccountId,
        "get_context_rule",
        [xdr.ScVal.scvU32(0)]
      );
      ownerRuleActive = ownerRule !== null;
    } catch {
      ownerRuleActive = false;
    }

    const agentRuleId = await this.findActiveAgentRuleId();
    if (agentRuleId === null) {
      return {
        smartAccountId: this.config.smartAccountId,
        tokenId: this.config.tokenId,
        policyId: this.config.policyId,
        balanceStroops,
        currentLedger: latestLedger,
        ownerRuleActive,
        agentRuleId: null,
        agentStatus: "Revoked",
        policy: null,
      };
    }

    let policy: PolicyStateView | null = null;
    let agentStatus: "Active" | "Revoked" | "Expired" = "Active";
    try {
      const raw = await this.readView<Record<string, unknown>>(
        this.config.policyId,
        "get_policy_state",
        [new Address(this.config.smartAccountId).toScVal(), xdr.ScVal.scvU32(agentRuleId)]
      );
      policy = {
        maxPerTx: BigInt(raw.max_per_tx as bigint | number | string),
        maxPerPeriod: BigInt(raw.max_per_period as bigint | number | string),
        periodLedgers: Number(raw.period_ledgers),
        spentInWindow: BigInt(raw.spent_in_window as bigint | number | string),
        remainingInWindow: BigInt(raw.remaining_in_window as bigint | number | string),
        allowedRecipients: (raw.allowed_recipients as string[]) ?? [],
        validUntil: raw.valid_until != null ? Number(raw.valid_until) : null,
        revoked: Boolean(raw.revoked),
        isExpired: Boolean(raw.is_expired),
      };
      if (policy.revoked) agentStatus = "Revoked";
      else if (policy.isExpired) agentStatus = "Expired";
    } catch {
      agentStatus = "Revoked";
    }

    return {
      smartAccountId: this.config.smartAccountId,
      tokenId: this.config.tokenId,
      policyId: this.config.policyId,
      balanceStroops,
      currentLedger: latestLedger,
      ownerRuleActive,
      agentRuleId,
      agentStatus,
      policy,
    };
  }

  public async transferAsAgent(
    toAddress: string,
    amountStroops: bigint,
    explicitRuleId?: number
  ): Promise<TxResult> {
    const ruleId = explicitRuleId ?? (await this.findActiveAgentRuleId()) ?? 1;
    return this.invokeWithSmartAccountAuth(
      this.config.tokenId,
      "transfer",
      [
        new Address(this.config.smartAccountId).toScVal(),
        new Address(toAddress).toScVal(),
        nativeToScVal(amountStroops, { type: "i128" }),
      ],
      this.agent,
      ruleId
    );
  }

  public async withdrawAsOwner(toAddress: string, amountStroops: bigint): Promise<TxResult> {
    return this.invokeWithSmartAccountAuth(
      this.config.tokenId,
      "transfer",
      [
        new Address(this.config.smartAccountId).toScVal(),
        new Address(toAddress).toScVal(),
        nativeToScVal(amountStroops, { type: "i128" }),
      ],
      this.owner,
      0
    );
  }

  public async revokeAgent(explicitRuleId?: number): Promise<TxResult> {
    const ruleId = explicitRuleId ?? (await this.findActiveAgentRuleId());
    if (ruleId === null) {
      return {
        ok: false,
        error: { code: 3000, reason: "Agent key is already revoked", raw: "No active agent rule" },
      };
    }
    return this.invokeWithSmartAccountAuth(
      this.config.smartAccountId,
      "remove_context_rule",
      [xdr.ScVal.scvU32(ruleId)],
      this.owner,
      0
    );
  }

  /**
   * Owner re-installs a fresh scoped agent context rule with the Mandate policy.
   * Keeps the demo and dashboard cleanly repeatable across multiple runs.
   */
  public async reEnableAgent(validForLedgers = 17_280 * 30): Promise<TxResult> {
    const latestLedger = (await this.server.getLatestLedger()).sequence;
    const validUntil = latestLedger + validForLedgers;

    const contextTypeScVal = xdr.ScVal.scvVec([
      xdr.ScVal.scvSymbol("CallContract"),
      new Address(this.config.tokenId).toScVal(),
    ]);

    const policyParamsScVal = xdr.ScVal.scvMap([
      new xdr.ScMapEntry({
        key: xdr.ScVal.scvSymbol("allowed_recipients"),
        val: xdr.ScVal.scvVec([new Address(this.config.merchantAddress).toScVal()]),
      }),
      new xdr.ScMapEntry({
        key: xdr.ScVal.scvSymbol("max_per_period"),
        val: nativeToScVal(this.config.maxPerPeriodStroops, { type: "i128" }),
      }),
      new xdr.ScMapEntry({
        key: xdr.ScVal.scvSymbol("max_per_tx"),
        val: nativeToScVal(this.config.maxPerTxStroops, { type: "i128" }),
      }),
      new xdr.ScMapEntry({
        key: xdr.ScVal.scvSymbol("period_ledgers"),
        val: xdr.ScVal.scvU32(this.config.periodLedgers),
      }),
      new xdr.ScMapEntry({
        key: xdr.ScVal.scvSymbol("valid_until"),
        val: xdr.ScVal.scvU32(validUntil),
      }),
    ]);

    const policiesMap = xdr.ScVal.scvMap([
      new xdr.ScMapEntry({
        key: new Address(this.config.policyId).toScVal(),
        val: policyParamsScVal,
      }),
    ]);

    return this.invokeWithSmartAccountAuth(
      this.config.smartAccountId,
      "add_context_rule",
      [
        contextTypeScVal,
        xdr.ScVal.scvString("agent"),
        xdr.ScVal.scvU32(validUntil),
        xdr.ScVal.scvVec([this.externalSignerScVal(this.agent)]),
        policiesMap,
      ],
      this.owner,
      0
    );
  }
}
