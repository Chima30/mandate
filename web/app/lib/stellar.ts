import path from "node:path";
import {
  evaluateSettlement,
  isValidStellarTxHash,
  type FinalSettlementDecision,
} from "./settlement";
import crypto from "node:crypto";
import dotenv from "dotenv";
import {
  Account,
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

// Load root .env so Next.js API routes share the exact deployed testnet config
dotenv.config({ path: path.resolve(process.cwd(), "..", ".env") });
dotenv.config({ path: path.resolve(process.cwd(), "..", ".env.example") });

export const STROOPS_PER_USDC = 10_000_000n;

export type AgentRole = string;

export function formatUsdc(stroops: bigint): string {
  const negative = stroops < 0n;
  const abs = negative ? -stroops : stroops;
  const whole = abs / STROOPS_PER_USDC;
  const frac = (abs % STROOPS_PER_USDC).toString().padStart(7, "0").replace(/0+$/, "");
  return `${negative ? "-" : ""}${whole}${frac ? "." + frac : ""} Mock USDC`;
}

export function usdcToStroops(usdc: number | string): bigint {
  const num = typeof usdc === "string" ? Number.parseFloat(usdc) : usdc;
  if (!Number.isFinite(num) || num <= 0) {
    throw new Error("Amount must be a positive number");
  }
  return BigInt(Math.round(num * 10_000_000));
}

export function stellarExpertTxUrl(txHash: string): string {
  return `https://stellar.expert/explorer/testnet/tx/${txHash}`;
}

export function stellarExpertContractUrl(contractId: string): string {
  return `https://stellar.expert/explorer/testnet/contract/${contractId}`;
}

export interface WebMandateConfig {
  rpcUrl: string;
  networkPassphrase: string;
  smartAccountId: string;
  policyId: string;
  verifierId: string;
  tokenId: string;
  merchantAddress: string;
  untrustedMerchantAddress: string;
  feePayerSecret: string;
  ownerSecret: string;
  agentSecret: string;
  maxPerTxStroops: bigint;
  maxPerPeriodStroops: bigint;
  periodLedgers: number;
}

export const PUBLIC_TESTNET_DEFAULTS = {
  rpcUrl: "https://soroban-testnet.stellar.org",
  networkPassphrase: "Test SDF Network ; September 2015",
  smartAccountId: "CDFSDKZUGQJNRYOXYJZ5ZF3XE62OTIAHHFTWLLY4ASUEFULZJIQ726SM",
  policyId: "CAQUD533DKC5WIZT6QZGGS4M5O4YYBMEGWVUMKCFQFLUJ4WII5ZUCNEH",
  verifierId: "CCEG52BGU6M3D5MU3DJ2TXGJLUCT2WLK677FRXCXKUAQSPOLAYNWLHCP",
  tokenId: "CBJGUWG4WVA7P7HDI7KVHRTDEHD67UBZ6CZMPI2XQGFNLG5CJ4JE6KA2",
  merchantAddress: "GDMDLQKLR7RZEA7MUTUPJQNKZ6RS4VQZ5EBT3PJP5KLFET4W5CUQMTFX",
  untrustedMerchantAddress: "GCWFYTRHDUB72E2YFOPXEVLNBD2OOIRXHQBBWJWJI4FGQ5PGUEYFYKYH",
};

export const DEGRADED_PAYOUT_MESSAGE =
  "Live payout service unavailable. You can still inspect the treasury cells.";

export function getPublicWebConfig() {
  return {
    rpcUrl: process.env.STELLAR_RPC_URL?.trim() || PUBLIC_TESTNET_DEFAULTS.rpcUrl,
    networkPassphrase:
      process.env.STELLAR_NETWORK_PASSPHRASE?.trim() || PUBLIC_TESTNET_DEFAULTS.networkPassphrase,
    smartAccountId:
      process.env.MANDATE_ACCOUNT_ID?.trim() || PUBLIC_TESTNET_DEFAULTS.smartAccountId,
    policyId: process.env.MANDATE_POLICY_ID?.trim() || PUBLIC_TESTNET_DEFAULTS.policyId,
    verifierId: process.env.ED25519_VERIFIER_ID?.trim() || PUBLIC_TESTNET_DEFAULTS.verifierId,
    tokenId: process.env.MOCK_USDC_ID?.trim() || PUBLIC_TESTNET_DEFAULTS.tokenId,
    merchantAddress:
      process.env.MERCHANT_ADDRESS?.trim() || PUBLIC_TESTNET_DEFAULTS.merchantAddress,
    untrustedMerchantAddress:
      process.env.UNTRUSTED_MERCHANT_ADDRESS?.trim() ||
      PUBLIC_TESTNET_DEFAULTS.untrustedMerchantAddress,
    maxPerTxStroops: BigInt(process.env.MANDATE_MAX_PER_TX || "10000000"),
    maxPerPeriodStroops: BigInt(process.env.MANDATE_MAX_PER_PERIOD || "50000000"),
    periodLedgers: Number(process.env.MANDATE_PERIOD_LEDGERS || "17280"),
  };
}

export function isPayoutServiceConfigured(): boolean {
  return Boolean(
    process.env.FEE_PAYER_SECRET?.trim() &&
      process.env.OWNER_SECRET?.trim() &&
      process.env.AGENT_SECRET?.trim()
  );
}

export function sanitizePublicError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err || "");
  if (
    /missing env var|FEE_PAYER_SECRET|OWNER_SECRET|AGENT_SECRET|PAYROLL_OPERATOR_SECRET|OWNER_ADMIN_TOKEN|OWNER_SESSION_SECRET|GEMINI_API_KEY/i.test(
      msg
    )
  ) {
    return DEGRADED_PAYOUT_MESSAGE;
  }
  if (/ECONNREFUSED|fetch failed|network|timeout|preflight queue full/i.test(msg)) {
    return "Stellar Testnet RPC is temporarily busy. Please try again in a moment.";
  }
  return msg.split("\n")[0]?.slice(0, 180) || "Unable to complete request.";
}

export function getWebConfig(): WebMandateConfig {
  const pub = getPublicWebConfig();
  const reqSecret = (k: string) => {
    const v = process.env[k]?.trim();
    if (!v) throw new Error(DEGRADED_PAYOUT_MESSAGE);
    return v;
  };
  return {
    ...pub,
    feePayerSecret: reqSecret("FEE_PAYER_SECRET"),
    ownerSecret: reqSecret("OWNER_SECRET"),
    agentSecret: reqSecret("AGENT_SECRET"),
  };
}

export async function getReadOnlyStatus() {
  const cfg = getPublicWebConfig();
  const server = new rpc.Server(cfg.rpcUrl);
  const dummy = Keypair.random();
  const readOnly = async <T>(contractId: string, fnName: string, args: xdr.ScVal[]): Promise<T> => {
    const tx = new TransactionBuilder(new Account(dummy.publicKey(), "0"), {
      fee: BASE_FEE,
      networkPassphrase: cfg.networkPassphrase,
    })
      .addOperation(
        Operation.invokeContractFunction({ contract: contractId, function: fnName, args })
      )
      .setTimeout(30)
      .build();
    const sim = await server.simulateTransaction(tx);
    if (rpc.Api.isSimulationError(sim) || !sim.result?.retval) {
      throw new Error(`Read failed for ${fnName}`);
    }
    return scValToNative(sim.result.retval) as T;
  };

  const [latest, balRaw] = await Promise.all([
    server.getLatestLedger(),
    readOnly<bigint>(cfg.tokenId, "balance", [new Address(cfg.smartAccountId).toScVal()]).catch(
      () => 0n
    ),
  ]);
  const currentLedger = latest.sequence;

  let activeRuleId: number | null = null;
  let policy: AgentPolicySummary | null = null;
  let agentStatus: "Active" | "Revoked" | "Expired" = "Revoked";

  try {
    const count = await readOnly<number>(cfg.smartAccountId, "get_context_rules_count", []);
    if (count && count > 1) {
      let preferredId: number | null = null;
      let fallbackId: number | null = null;
      for (let id = Math.min(count + 15, 50); id >= 1; id--) {
        try {
          const rule = await readOnly<{ id: number; name?: string }>(
            cfg.smartAccountId,
            "get_context_rule",
            [xdr.ScVal.scvU32(id)]
          );
          if (rule?.name === "agent") {
            preferredId = Number(rule.id);
            break;
          }
          if (fallbackId === null && rule?.name && rule.name !== "owner") {
            fallbackId = Number(rule.id);
          }
        } catch {
          // removed rule id
        }
      }
      activeRuleId = preferredId ?? fallbackId;
    }

    if (activeRuleId !== null) {
      const st = await readOnly<Record<string, unknown>>(cfg.policyId, "get_policy_state", [
        new Address(cfg.smartAccountId).toScVal(),
        xdr.ScVal.scvU32(activeRuleId),
      ]);
      const maxPerTx = BigInt(st.max_per_tx as bigint | number | string);
      const maxPer = BigInt(st.max_per_period as bigint | number | string);
      const spent = BigInt(st.spent_in_window as bigint | number | string);
      const remaining = BigInt(st.remaining_in_window as bigint | number | string);
      const validUntil = st.valid_until != null ? Number(st.valid_until) : null;
      const isExpired = Boolean(st.is_expired);
      const revoked = Boolean(st.revoked);
      agentStatus = revoked ? "Revoked" : isExpired ? "Expired" : "Active";
      policy = {
        maxPerTx: formatUsdc(maxPerTx),
        maxPerTxUsdc: Number(maxPerTx) / 10_000_000,
        maxPerPeriod: formatUsdc(maxPer),
        maxPerPeriodUsdc: Number(maxPer) / 10_000_000,
        periodLedgers: Number(st.period_ledgers),
        spentInWindow: formatUsdc(spent),
        remainingInWindow: formatUsdc(remaining),
        spentStroops: spent.toString(),
        maxPeriodStroops: maxPer.toString(),
        allowedRecipients: ((st.allowed_recipients as string[]) || []).map(String),
        validUntil,
        revoked,
        isExpired,
      };
    }
  } catch {
    // Keep safe degraded defaults if rule lookup fails
  }

  return {
    smartAccountId: cfg.smartAccountId,
    smartAccountExplorerUrl: stellarExpertContractUrl(cfg.smartAccountId),
    policyId: cfg.policyId,
    tokenId: cfg.tokenId,
    merchantAddress: cfg.merchantAddress,
    untrustedMerchantAddress: cfg.untrustedMerchantAddress,
    balance: formatUsdc(BigInt(balRaw)),
    currentLedger,
    ownerActive: true,
    ownerPublicKey: "",
    agentPublicKey: "",
    agentRuleId: activeRuleId,
    agentStatus,
    policy,
    fleet: [],
    payoutServiceAvailable: false,
    serviceMessage: DEGRADED_PAYOUT_MESSAGE,
  };
}

const ERROR_CODE_MAP: Record<number, string> = {
  3901: "Per-tx limit exceeded",
  3902: "Rolling 24h cap reached",
  3903: "Recipient not whitelisted",
  3904: "Agent key revoked or policy expired",
  3905: "Unauthorized function (only token transfer allowed)",
  3906: "Invalid policy configuration",
  3000: "Agent key revoked",
  3001: "Agent key expired",
  3002: "Agent key revoked",
  3003: "Unauthorized context for agent rule",
  3004: "External signature verification failed",
};

export function decodeContractError(
  raw: string,
  events?: xdr.DiagnosticEvent[]
): { code: number | null; reason: string } {
  if (events && events.length > 0) {
    for (const ev of events) {
      if (ev.event.body.type === "v0") {
        for (const topic of ev.event.body.v0.topics) {
          if (topic.type === "scvError" && topic.error.type === "sceContract") {
            const code = Number(topic.error.contractCode);
            return {
              code,
              reason: ERROR_CODE_MAP[code] || `Contract error #${code}`,
            };
          }
        }
      }
    }
  }
  const matches = [...raw.matchAll(/Error\(Contract,\s*#(\d+)\)/g)];
  if (matches.length > 0) {
    const code = Number(matches[matches.length - 1][1]);
    return {
      code,
      reason: ERROR_CODE_MAP[code] || `Contract error #${code}`,
    };
  }
  if (/ContextRuleNotFound/i.test(raw)) return { code: 3000, reason: "Agent key revoked" };
  return { code: null, reason: raw.split("\n")[0]?.trim() || "Rejected on-chain" };
}

export interface WireTrace {
  scheme: "preimage-v1 (stellar-accounts v0.8.0)";
  credentialType: string;
  ruleId: number;
  contractId: string;
  fnName: string;
  expirationLedger: number;
  digestHex: string;
}

export interface AgentPolicySummary {
  maxPerTx: string;
  maxPerTxUsdc: number;
  maxPerPeriod: string;
  maxPerPeriodUsdc: number;
  periodLedgers: number;
  spentInWindow: string;
  remainingInWindow: string;
  spentStroops: string;
  maxPeriodStroops: string;
  allowedRecipients: string[];
  validUntil: number | null;
  revoked: boolean;
  isExpired: boolean;
}

export interface FleetAgentView {
  role: AgentRole;
  label: string;
  publicKey: string;
  ruleId: number | null;
  status: "Active" | "Revoked" | "Expired";
  policy: AgentPolicySummary | null;
}

export interface OnChainAuditEvent {
  id: string;
  ledger: number;
  timestamp: string;
  type: "enforced" | "installed" | "uninstalled";
  ruleId: number;
  recipient?: string;
  amount?: string;
  totalSpentInPeriod?: string;
  maxPerTx?: string;
  maxPerPeriod?: string;
  txHash: string;
  explorerUrl: string;
}

export class WebMandateService {
  public readonly cfg: WebMandateConfig;
  public readonly server: rpc.Server;
  public readonly feePayer: Keypair;
  public readonly owner: Keypair;
  public readonly agent: Keypair;
  public readonly researchAgent: Keypair;

  constructor() {
    this.cfg = getWebConfig();
    this.server = new rpc.Server(this.cfg.rpcUrl);
    this.feePayer = Keypair.fromSecret(this.cfg.feePayerSecret);
    this.owner = Keypair.fromSecret(this.cfg.ownerSecret);
    this.agent = Keypair.fromSecret(this.cfg.agentSecret);
    // Deterministic secondary keypair for the Research Agent fleet member
    const researchSeed = crypto
      .createHash("sha256")
      .update(`${this.cfg.agentSecret}:mandate:research-agent`)
      .digest();
    this.researchAgent = Keypair.fromRawEd25519Seed(researchSeed);
  }

  public keypairForRole(role: AgentRole): Keypair {
    if (role === "agent" || role === "compute-agent") {
      return this.agent;
    }
    if (role === "research-agent") {
      return this.researchAgent;
    }
    const derived = crypto
      .createHash("sha256")
      .update(`${this.cfg.agentSecret}:mandate:${role}`)
      .digest();
    return Keypair.fromRawEd25519Seed(derived);
  }

  private async buildTx(op: xdr.Operation) {
    const source = await this.server.getAccount(this.feePayer.publicKey());
    return new TransactionBuilder(source, {
      fee: BASE_FEE,
      networkPassphrase: this.cfg.networkPassphrase,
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

  private externalSigner(kp: Keypair): xdr.ScVal {
    return xdr.ScVal.scvVec([
      xdr.ScVal.scvSymbol("External"),
      new Address(this.cfg.verifierId).toScVal(),
      xdr.ScVal.scvBytes(kp.rawPublicKey()),
    ]);
  }

  private async readView<T>(contractId: string, fnName: string, args: xdr.ScVal[]): Promise<T> {
    const sim = await this.simulateWithRetry(
      await this.buildTx(
        Operation.invokeContractFunction({ contract: contractId, function: fnName, args })
      )
    );
    if (rpc.Api.isSimulationError(sim) || !sim.result?.retval) {
      throw new Error(rpc.Api.isSimulationError(sim) ? sim.error : `No return for ${fnName}`);
    }
    return scValToNative(sim.result.retval) as T;
  }

  public async findActiveRuleIdsByName(): Promise<Record<string, number>> {
    const found: Record<string, number> = {};
    const count = await this.readView<number>(
      this.cfg.smartAccountId,
      "get_context_rules_count",
      []
    );
    if (!count || count <= 1) return found;
    // Scan recent rule IDs descending so newest active rule for each name wins
    for (let id = Math.min(count + 20, 60); id >= 1; id--) {
      try {
        const rule = await this.readView<{ id: number; name: string }>(
          this.cfg.smartAccountId,
          "get_context_rule",
          [xdr.ScVal.scvU32(id)]
        );
        if (rule?.name && !(rule.name in found)) {
          found[rule.name] = Number(rule.id);
        }
      } catch {
        // removed rule id
      }
    }
    return found;
  }

  public async findActiveAgentRuleId(role: AgentRole = "agent"): Promise<number | null> {
    const map = await this.findActiveRuleIdsByName();
    return map[role] ?? null;
  }

  private async readPolicySummary(ruleId: number): Promise<AgentPolicySummary | null> {
    try {
      const raw = await this.readView<Record<string, unknown>>(
        this.cfg.policyId,
        "get_policy_state",
        [new Address(this.cfg.smartAccountId).toScVal(), xdr.ScVal.scvU32(ruleId)]
      );
      const maxPerTx = BigInt(raw.max_per_tx as bigint | number | string);
      const maxPerPeriod = BigInt(raw.max_per_period as bigint | number | string);
      const spent = BigInt(raw.spent_in_window as bigint | number | string);
      const remaining = BigInt(raw.remaining_in_window as bigint | number | string);
      return {
        maxPerTx: formatUsdc(maxPerTx),
        maxPerTxUsdc: Number(maxPerTx) / 10_000_000,
        maxPerPeriod: formatUsdc(maxPerPeriod),
        maxPerPeriodUsdc: Number(maxPerPeriod) / 10_000_000,
        periodLedgers: Number(raw.period_ledgers),
        spentInWindow: formatUsdc(spent),
        remainingInWindow: formatUsdc(remaining),
        spentStroops: spent.toString(),
        maxPeriodStroops: maxPerPeriod.toString(),
        allowedRecipients: (raw.allowed_recipients as string[]) ?? [],
        validUntil: raw.valid_until != null ? Number(raw.valid_until) : null,
        revoked: Boolean(raw.revoked),
        isExpired: Boolean(raw.is_expired),
      };
    } catch {
      return null;
    }
  }

  public async getStatus() {
    const currentLedger = (await this.server.getLatestLedger()).sequence;
    const balance = BigInt(
      await this.readView<bigint>(this.cfg.tokenId, "balance", [
        new Address(this.cfg.smartAccountId).toScVal(),
      ])
    );

    let ownerActive = false;
    try {
      const r0 = await this.readView(this.cfg.smartAccountId, "get_context_rule", [
        xdr.ScVal.scvU32(0),
      ]);
      ownerActive = Boolean(r0);
    } catch {
      ownerActive = false;
    }

    const activeRules = await this.findActiveRuleIdsByName();
    const builtInRoles: Array<{ role: string; label: string }> = [
      { role: "agent", label: "Finance Officer" },
      { role: "research-agent", label: "Procurement Agent" },
    ];

    // Also surface any custom-named mandates created on-chain via "Create New Agent Mandate"
    const seen = new Set(builtInRoles.map((r) => r.role));
    const allRoles = [...builtInRoles];
    for (const name of Object.keys(activeRules)) {
      if (name !== "owner" && !seen.has(name)) {
        seen.add(name);
        allRoles.push({
          role: name,
          label: name
            .split(/[-_]+/)
            .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ""))
            .join(" "),
        });
      }
    }

    const fleet: FleetAgentView[] = [];
    for (const { role, label } of allRoles) {
      const ruleId = activeRules[role] ?? null;
      let status: "Active" | "Revoked" | "Expired" = ruleId === null ? "Revoked" : "Active";
      const policy = ruleId !== null ? await this.readPolicySummary(ruleId) : null;
      if (policy) {
        if (policy.revoked) status = "Revoked";
        else if (policy.isExpired) status = "Expired";
      } else if (ruleId !== null) {
        status = "Revoked";
      }
      fleet.push({
        role,
        label,
        publicKey: this.keypairForRole(role).publicKey(),
        ruleId,
        status,
        policy,
      });
    }

    const primary = fleet[0];

    return {
      smartAccountId: this.cfg.smartAccountId,
      smartAccountExplorerUrl: stellarExpertContractUrl(this.cfg.smartAccountId),
      policyId: this.cfg.policyId,
      tokenId: this.cfg.tokenId,
      merchantAddress: this.cfg.merchantAddress,
      untrustedMerchantAddress: this.cfg.untrustedMerchantAddress,
      balance: formatUsdc(balance),
      balanceStroops: balance.toString(),
      currentLedger,
      ownerActive,
      ownerPublicKey: this.owner.publicKey(),
      agentPublicKey: primary.publicKey,
      agentRuleId: primary.ruleId,
      agentStatus: primary.status,
      policy: primary.policy,
      fleet,
    };
  }

  public async invokeWithAuth(
    contractId: string,
    fnName: string,
    args: xdr.ScVal[],
    signerKp: Keypair,
    ruleId: number
  ): Promise<{
    ok: boolean;
    decision?: FinalSettlementDecision;
    txHash?: string;
    explorerUrl?: string;
    ledger?: number;
    wireTrace?: WireTrace;
    error?: { code: number | null; reason: string };
  }> {
    const makeOp = (auth?: xdr.SorobanAuthorizationEntry[]) =>
      Operation.invokeContractFunction({
        contract: contractId,
        function: fnName,
        args,
        ...(auth ? { auth } : {}),
      });

    const sim1 = await this.simulateWithRetry(await this.buildTx(makeOp()));
    if (rpc.Api.isSimulationError(sim1)) {
      return { ok: false, error: decodeContractError(sim1.error, sim1.events) };
    }

    const entry = (sim1.result?.auth ?? []).find((a) => {
      if (a.credentials.type === "sorobanCredentialsAddress") {
        return (
          Address.fromScAddress(a.credentials.address.address).toString() ===
          this.cfg.smartAccountId
        );
      }
      if (a.credentials.type === "sorobanCredentialsAddressV2") {
        return (
          Address.fromScAddress(a.credentials.addressV2.address).toString() ===
          this.cfg.smartAccountId
        );
      }
      return false;
    });
    if (
      !entry ||
      (entry.credentials.type !== "sorobanCredentialsAddress" &&
        entry.credentials.type !== "sorobanCredentialsAddressV2")
    ) {
      return { ok: false, error: { code: null, reason: "Missing smart account auth entry" } };
    }

    const isV2 = entry.credentials.type === "sorobanCredentialsAddressV2";
    const creds = isV2 ? entry.credentials.addressV2 : entry.credentials.address;
    const expirationLedger = (await this.server.getLatestLedger()).sequence + 100;

    const signaturePayload = hash(
      (isV2
        ? xdr.HashIdPreimage.envelopeTypeSorobanAuthorizationWithAddress(
            new xdr.HashIdPreimageSorobanAuthorizationWithAddress({
              networkId: hash(Buffer.from(this.cfg.networkPassphrase)),
              nonce: creds.nonce,
              signatureExpirationLedger: expirationLedger,
              address: creds.address,
              invocation: entry.rootInvocation,
            })
          )
        : xdr.HashIdPreimage.envelopeTypeSorobanAuthorization(
            new xdr.HashIdPreimageSorobanAuthorization({
              networkId: hash(Buffer.from(this.cfg.networkPassphrase)),
              nonce: creds.nonce,
              signatureExpirationLedger: expirationLedger,
              invocation: entry.rootInvocation,
            })
          )
      ).toXDR()
    );

    const ruleIds = xdr.ScVal.scvVec([xdr.ScVal.scvU32(ruleId)]);
    const preimage = xdr.ScVal.scvMap([
      new xdr.ScMapEntry({
        key: xdr.ScVal.scvSymbol("account"),
        val: new Address(this.cfg.smartAccountId).toScVal(),
      }),
      new xdr.ScMapEntry({
        key: xdr.ScVal.scvSymbol("context_rule_ids"),
        val: ruleIds,
      }),
      new xdr.ScMapEntry({
        key: xdr.ScVal.scvSymbol("signature_payload"),
        val: xdr.ScVal.scvBytes(signaturePayload),
      }),
    ]);

    const digest = hash(preimage.toXDR());
    const wireTrace: WireTrace = {
      scheme: "preimage-v1 (stellar-accounts v0.8.0)",
      credentialType: entry.credentials.type,
      ruleId,
      contractId,
      fnName,
      expirationLedger,
      digestHex: Buffer.from(digest).toString("hex"),
    };

    const signedCreds = new xdr.SorobanAddressCredentials({
      address: creds.address,
      nonce: creds.nonce,
      signatureExpirationLedger: expirationLedger,
      signature: xdr.ScVal.scvMap([
        new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("context_rule_ids"), val: ruleIds }),
        new xdr.ScMapEntry({
          key: xdr.ScVal.scvSymbol("signers"),
          val: xdr.ScVal.scvMap([
            new xdr.ScMapEntry({
              key: this.externalSigner(signerKp),
              val: xdr.ScVal.scvBytes(signerKp.sign(digest)),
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

    const tx = await this.buildTx(makeOp([signedEntry]));
    const sim2 = await this.simulateWithRetry(tx);
    if (rpc.Api.isSimulationError(sim2)) {
      return {
        ok: false,
        wireTrace,
        error: decodeContractError(sim2.error, sim2.events),
      };
    }

    const assembled = rpc.assembleTransaction(tx, sim2).build();
    assembled.sign(this.feePayer);

    const sent = await this.server.sendTransaction(assembled);
    const subStatus = sent.status as "PENDING" | "DUPLICATE" | "TRY_AGAIN_LATER" | "ERROR";

    if (subStatus !== "PENDING") {
      const verdict = evaluateSettlement({
        submissionStatus: subStatus,
        txHash: sent.hash,
        errorReason:
          subStatus === "ERROR"
            ? decodeContractError(JSON.stringify(sent.errorResult ?? sent)).reason
            : undefined,
      });
      console.info(
        JSON.stringify({
          event: "mandate_tx_submission",
          fnName,
          submissionStatus: subStatus,
          txHash: verdict.txHash ?? null,
          finalStatus: verdict.decision,
          errorCode: null,
        })
      );
      return {
        ok: false,
        decision: verdict.decision,
        txHash: verdict.txHash,
        explorerUrl: verdict.explorerUrl,
        wireTrace,
        error: { code: null, reason: verdict.reason },
      };
    }

    const res = await this.server.pollTransaction(sent.hash, { attempts: 35 });
    const confirmedHash = isValidStellarTxHash((res as { txHash?: string }).txHash)
      ? (res as { txHash: string }).txHash
      : sent.hash;
    const confirmedLedger =
      "ledger" in res && typeof res.ledger === "number" ? res.ledger : null;

    const verdict = evaluateSettlement({
      submissionStatus: "PENDING",
      finalRpcStatus: res.status as "SUCCESS" | "FAILED" | "NOT_FOUND",
      txHash: confirmedHash,
      ledger: confirmedLedger,
      errorReason: res.status === rpc.Api.GetTransactionStatus.FAILED ? "Transaction failed on Stellar Testnet." : undefined,
    });

    console.info(
      JSON.stringify({
        event: "mandate_tx_final",
        fnName,
        submissionStatus: subStatus,
        txHash: verdict.txHash ?? null,
        finalStatus: res.status,
        ledger: confirmedLedger,
        decision: verdict.decision,
      })
    );

    if (!verdict.ok) {
      return {
        ok: false,
        decision: verdict.decision,
        txHash: verdict.txHash,
        explorerUrl: verdict.explorerUrl,
        ledger: confirmedLedger ?? undefined,
        wireTrace,
        error: { code: null, reason: verdict.reason },
      };
    }

    return {
      ok: true,
      decision: "settled" as FinalSettlementDecision,
      txHash: verdict.txHash,
      explorerUrl: verdict.explorerUrl,
      ledger: confirmedLedger ?? undefined,
      wireTrace,
    };
  }

  public async agentTransfer(
    toAddress: string,
    amountStroops: bigint,
    role: AgentRole = "agent",
    overrideRuleId?: number
  ) {
    const ruleId =
      overrideRuleId ?? (await this.findActiveAgentRuleId(role)) ?? (role === "agent" ? 1 : 99);
    return this.invokeWithAuth(
      this.cfg.tokenId,
      "transfer",
      [
        new Address(this.cfg.smartAccountId).toScVal(),
        new Address(toAddress).toScVal(),
        nativeToScVal(amountStroops, { type: "i128" }),
      ],
      this.keypairForRole(role),
      ruleId
    );
  }

  /**
   * Simulates a poisoned signing interface substituting `approve` for `transfer`.
   * MandatePolicy rejects non-transfer calls on-chain with #3905 (UnauthorizedFunction).
   */
  public async agentApproveAttempt(spenderAddress: string, role: AgentRole = "agent") {
    const ruleId = (await this.findActiveAgentRuleId(role)) ?? 1;
    const expLedger = (await this.server.getLatestLedger()).sequence + 1000;
    return this.invokeWithAuth(
      this.cfg.tokenId,
      "approve",
      [
        new Address(this.cfg.smartAccountId).toScVal(),
        new Address(spenderAddress).toScVal(),
        nativeToScVal(5_000_000_000n, { type: "i128" }), // 500 Mock USDC unlimited-style drain
        xdr.ScVal.scvU32(expLedger),
      ],
      this.keypairForRole(role),
      ruleId
    );
  }

  public async withdrawAsOwner(toAddress: string, amountStroops: bigint) {
    return this.invokeWithAuth(
      this.cfg.tokenId,
      "transfer",
      [
        new Address(this.cfg.smartAccountId).toScVal(),
        new Address(toAddress).toScVal(),
        nativeToScVal(amountStroops, { type: "i128" }),
      ],
      this.owner,
      0
    );
  }

  public async revokeAgent(role: AgentRole = "agent") {
    const ruleId = await this.findActiveAgentRuleId(role);
    if (ruleId === null) {
      return { ok: false, error: { code: 3000, reason: `${role} is already revoked` } };
    }
    return this.invokeWithAuth(
      this.cfg.smartAccountId,
      "remove_context_rule",
      [xdr.ScVal.scvU32(ruleId)],
      this.owner,
      0
    );
  }

  public async freezeAllAgents() {
    const active = await this.findActiveRuleIdsByName();
    const results: Array<{ role: string; ruleId: number; ok: boolean; txHash?: string; explorerUrl?: string }> = [];
    for (const [role, ruleId] of Object.entries(active)) {
      const res = await this.invokeWithAuth(
        this.cfg.smartAccountId,
        "remove_context_rule",
        [xdr.ScVal.scvU32(ruleId)],
        this.owner,
        0
      );
      results.push({ role, ruleId, ok: res.ok, txHash: res.txHash, explorerUrl: res.explorerUrl });
    }
    return results;
  }

  public async installOrUpdateAgentRule(opts: {
    role?: AgentRole;
    maxPerTxStroops?: bigint;
    maxPerPeriodStroops?: bigint;
    periodLedgers?: number;
    allowedRecipients?: string[];
    validForLedgers?: number;
  }) {
    const role: AgentRole = opts.role ?? "agent";
    const defaultPerTx =
      role === "research-agent" ? 5_000_000n : this.cfg.maxPerTxStroops;
    const defaultPerPeriod =
      role === "research-agent" ? 20_000_000n : this.cfg.maxPerPeriodStroops;

    const maxPerTx = opts.maxPerTxStroops ?? defaultPerTx;
    const maxPerPeriod = opts.maxPerPeriodStroops ?? defaultPerPeriod;
    const periodLedgers = opts.periodLedgers ?? this.cfg.periodLedgers;
    const recipients = opts.allowedRecipients ?? [this.cfg.merchantAddress];
    const validForLedgers = opts.validForLedgers ?? 17_280 * 30;

    // If this role already has an active rule, remove it first so the new policy replaces it cleanly
    const existingRuleId = await this.findActiveAgentRuleId(role);
    if (existingRuleId !== null) {
      const rm = await this.invokeWithAuth(
        this.cfg.smartAccountId,
        "remove_context_rule",
        [xdr.ScVal.scvU32(existingRuleId)],
        this.owner,
        0
      );
      if (!rm.ok) return rm;
    }

    const latest = (await this.server.getLatestLedger()).sequence;
    const validUntil = latest + validForLedgers;

    const contextType = xdr.ScVal.scvVec([
      xdr.ScVal.scvSymbol("CallContract"),
      new Address(this.cfg.tokenId).toScVal(),
    ]);
    const policyParams = xdr.ScVal.scvMap([
      new xdr.ScMapEntry({
        key: xdr.ScVal.scvSymbol("allowed_recipients"),
        val: xdr.ScVal.scvVec(recipients.map((addr) => new Address(addr).toScVal())),
      }),
      new xdr.ScMapEntry({
        key: xdr.ScVal.scvSymbol("max_per_period"),
        val: nativeToScVal(maxPerPeriod, { type: "i128" }),
      }),
      new xdr.ScMapEntry({
        key: xdr.ScVal.scvSymbol("max_per_tx"),
        val: nativeToScVal(maxPerTx, { type: "i128" }),
      }),
      new xdr.ScMapEntry({
        key: xdr.ScVal.scvSymbol("period_ledgers"),
        val: xdr.ScVal.scvU32(periodLedgers),
      }),
      new xdr.ScMapEntry({
        key: xdr.ScVal.scvSymbol("valid_until"),
        val: xdr.ScVal.scvU32(validUntil),
      }),
    ]);
    const policies = xdr.ScVal.scvMap([
      new xdr.ScMapEntry({
        key: new Address(this.cfg.policyId).toScVal(),
        val: policyParams,
      }),
    ]);

    return this.invokeWithAuth(
      this.cfg.smartAccountId,
      "add_context_rule",
      [
        contextType,
        xdr.ScVal.scvString(role),
        xdr.ScVal.scvU32(validUntil),
        xdr.ScVal.scvVec([this.externalSigner(this.keypairForRole(role))]),
        policies,
      ],
      this.owner,
      0
    );
  }

  public async reEnableAgent(role: AgentRole = "agent") {
    return this.installOrUpdateAgentRule({ role });
  }

  /**
   * Queries real on-chain Soroban contract events emitted by MandatePolicy
   * so both CLI (`npm run demo`) and dashboard actions appear in one unified audit trail.
   */
  public async fetchOnChainEvents(): Promise<OnChainAuditEvent[]> {
    const latest = (await this.server.getLatestLedger()).sequence;
    const startLedger = Math.max(1, latest - 8_000);
    try {
      const resp = await this.server.getEvents({
        startLedger,
        filters: [
          {
            type: "contract",
            contractIds: [this.cfg.policyId],
          },
        ],
        limit: 40,
      });

      const out: OnChainAuditEvent[] = [];
      for (const ev of resp.events) {
        const topics = ev.topic.map((t) => scValToNative(t));
        const name = String(topics[0] ?? "");
        const account = String(topics[1] ?? "");
        if (account !== this.cfg.smartAccountId) continue;

        const data = scValToNative(ev.value) as Record<string, unknown>;
        const txHash = ev.txHash;
        if (name === "mandate_policy_enforced") {
          out.push({
            id: ev.id,
            ledger: ev.ledger,
            timestamp: ev.ledgerClosedAt,
            type: "enforced",
            ruleId: Number(data.context_rule_id ?? 0),
            recipient: String(data.recipient ?? ""),
            amount: formatUsdc(BigInt((data.amount as bigint | number | string) ?? 0)),
            totalSpentInPeriod: formatUsdc(
              BigInt((data.total_spent_in_period as bigint | number | string) ?? 0)
            ),
            txHash,
            explorerUrl: stellarExpertTxUrl(txHash),
          });
        } else if (name === "mandate_policy_installed") {
          out.push({
            id: ev.id,
            ledger: ev.ledger,
            timestamp: ev.ledgerClosedAt,
            type: "installed",
            ruleId: Number(data.context_rule_id ?? 0),
            maxPerTx: formatUsdc(BigInt((data.max_per_tx as bigint | number | string) ?? 0)),
            maxPerPeriod: formatUsdc(
              BigInt((data.max_per_period as bigint | number | string) ?? 0)
            ),
            txHash,
            explorerUrl: stellarExpertTxUrl(txHash),
          });
        } else if (name === "mandate_policy_uninstalled") {
          out.push({
            id: ev.id,
            ledger: ev.ledger,
            timestamp: ev.ledgerClosedAt,
            type: "uninstalled",
            ruleId: Number(data.context_rule_id ?? 0),
            txHash,
            explorerUrl: stellarExpertTxUrl(txHash),
          });
        }
      }
      return out.reverse();
    } catch {
      return [];
    }
  }
}
