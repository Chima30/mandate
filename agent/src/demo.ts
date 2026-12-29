import {
  Address,
  BASE_FEE,
  Keypair,
  Operation,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  xdr,
} from "@stellar/stellar-sdk";
import {
  MandateConfig,
  formatUsdc,
  loadPublicTestnetConfig,
  stellarExpertContractUrl,
  stellarExpertTxUrl,
} from "./config.js";
import { MandateClient } from "./mandate-client.js";
import { X402AgentClient } from "./x402-client.js";
import { startLocalX402Server } from "./local-x402-server.js";

function divider(title: string) {
  console.log(`\n${"=".repeat(70)}`);
  console.log(`  ${title}`);
  console.log(`${"=".repeat(70)}`);
}

async function fundViaFriendbot(publicKey: string) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    const res = await fetch(
      `https://friendbot.stellar.org?addr=${encodeURIComponent(publicKey)}`
    );
    if (res.ok) return;
    const text = await res.text();
    if (text.includes("createAccountAlreadyExist")) return;
    if (attempt === 3) throw new Error(`Friendbot failed for ${publicKey}: ${res.status}`);
    await new Promise((r) => setTimeout(r, 1500 * attempt));
  }
}

async function submitAdminOp(
  server: rpc.Server,
  networkPassphrase: string,
  feePayer: Keypair,
  op: xdr.Operation
) {
  for (let attempt = 1; attempt <= 4; attempt++) {
    const source = await server.getAccount(feePayer.publicKey());
    const tx = new TransactionBuilder(source, {
      fee: BASE_FEE,
      networkPassphrase,
    })
      .addOperation(op)
      .setTimeout(180)
      .build();

    const sim = await server.simulateTransaction(tx);
    if (rpc.Api.isSimulationError(sim)) {
      if (sim.error.includes("preflight queue full") && attempt < 4) {
        await new Promise((r) => setTimeout(r, 2500 * attempt));
        continue;
      }
      throw new Error(`Simulation failed: ${sim.error}`);
    }

    const assembled = rpc.assembleTransaction(tx, sim).build();
    assembled.sign(feePayer);
    const sent = await server.sendTransaction(assembled);
    if (sent.status === "ERROR") {
      throw new Error(`sendTransaction error: ${JSON.stringify(sent.errorResult ?? sent)}`);
    }
    const res = await server.pollTransaction(sent.hash, { attempts: 40 });
    if (res.status !== rpc.Api.GetTransactionStatus.SUCCESS) {
      throw new Error(`Tx ${sent.hash} ended with status ${res.status}`);
    }
    return { hash: sent.hash, returnValue: res.returnValue };
  }
  throw new Error("Transaction failed after retries");
}

async function main() {
  const pub = loadPublicTestnetConfig();
  const server = new rpc.Server(pub.rpcUrl);

  // ── STEP 1: Ephemeral Zero-Key Provisioning on Stellar Testnet ────────
  divider("STEP 1: Provision Ephemeral Mandate Smart Account (Zero Private Keys)");
  const feePayer = Keypair.random();
  const owner = Keypair.random();
  const agent = Keypair.random();
  const merchant = Keypair.random();
  const untrustedMerchant = Keypair.random();

  console.log("  Funding fresh ephemeral Testnet accounts via Friendbot...");
  await Promise.all([
    fundViaFriendbot(feePayer.publicKey()),
    fundViaFriendbot(owner.publicKey()),
    fundViaFriendbot(merchant.publicKey()),
    fundViaFriendbot(untrustedMerchant.publicKey()),
  ]);

  // Instantiate fresh SEP-41 Mock USDC from uploaded Testnet WASM hash
  console.log("  Instantiating ephemeral Mock USDC from Testnet WASM hash...");
  const tokenDeploy = await submitAdminOp(
    server,
    pub.networkPassphrase,
    feePayer,
    Operation.createCustomContract({
      address: new Address(feePayer.publicKey()),
      wasmHash: Buffer.from(pub.tokenWasmHash, "hex"),
      constructorArgs: [
        new Address(feePayer.publicKey()).toScVal(),
        xdr.ScVal.scvString("USD Coin"),
        xdr.ScVal.scvString("USDC"),
        xdr.ScVal.scvU32(7),
      ],
    })
  );
  const tokenId = Address.fromScVal(tokenDeploy.returnValue!).toString();

  // Instantiate fresh MandateAccount from uploaded Testnet WASM hash (stellar-accounts v0.8.0)
  const latestLedger = (await server.getLatestLedger()).sequence;
  const validForLedgers = 17_280; // ~24h
  const validUntil = latestLedger + validForLedgers;

  const ownerSigner = xdr.ScVal.scvVec([
    xdr.ScVal.scvSymbol("External"),
    new Address(pub.verifierId).toScVal(),
    xdr.ScVal.scvBytes(owner.rawPublicKey()),
  ]);
  const agentSigner = xdr.ScVal.scvVec([
    xdr.ScVal.scvSymbol("External"),
    new Address(pub.verifierId).toScVal(),
    xdr.ScVal.scvBytes(agent.rawPublicKey()),
  ]);

  const policyParams = xdr.ScVal.scvMap([
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol("allowed_recipients"),
      val: xdr.ScVal.scvVec([new Address(merchant.publicKey()).toScVal()]),
    }),
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol("max_per_period"),
      val: nativeToScVal(50_000_000n, { type: "i128" }), // 5 USDC / 24h
    }),
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol("max_per_tx"),
      val: nativeToScVal(10_000_000n, { type: "i128" }), // 1 USDC / tx
    }),
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol("period_ledgers"),
      val: xdr.ScVal.scvU32(17_280),
    }),
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol("valid_until"),
      val: xdr.ScVal.scvU32(validUntil),
    }),
  ]);

  console.log("  Instantiating MandateAccount (v0.8.0) with Owner Rule #0 & Agent Rule #1...");
  const accountDeploy = await submitAdminOp(
    server,
    pub.networkPassphrase,
    feePayer,
    Operation.createCustomContract({
      address: new Address(feePayer.publicKey()),
      wasmHash: Buffer.from(pub.accountWasmHash, "hex"),
      constructorArgs: [
        ownerSigner,
        agentSigner,
        new Address(tokenId).toScVal(),
        new Address(pub.policyId).toScVal(),
        policyParams,
        xdr.ScVal.scvU32(validForLedgers),
      ],
    })
  );
  const smartAccountId = Address.fromScVal(accountDeploy.returnValue!).toString();

  // Mint 20 USDC into the ephemeral Mandate smart account
  const mintRes = await submitAdminOp(
    server,
    pub.networkPassphrase,
    feePayer,
    Operation.invokeContractFunction({
      contract: tokenId,
      function: "mint",
      args: [
        new Address(smartAccountId).toScVal(),
        nativeToScVal(200_000_000n, { type: "i128" }), // 20 USDC
      ],
    })
  );

  const ephemeralConfig: MandateConfig = {
    rpcUrl: pub.rpcUrl,
    networkPassphrase: pub.networkPassphrase,
    explorerBaseUrl: "https://stellar.expert/explorer/testnet",
    smartAccountId,
    policyId: pub.policyId,
    verifierId: pub.verifierId,
    tokenId,
    merchantAddress: merchant.publicKey(),
    untrustedMerchantAddress: untrustedMerchant.publicKey(),
    feePayerSecret: feePayer.secret(),
    ownerSecret: owner.secret(),
    agentSecret: agent.secret(),
    maxPerTxStroops: 10_000_000n,
    maxPerPeriodStroops: 50_000_000n,
    periodLedgers: 17_280,
  };

  const mandate = new MandateClient(ephemeralConfig);
  const status = await mandate.getStatus();

  console.log(`  Smart Account : ${smartAccountId}`);
  console.log(`  Explorer      : ${stellarExpertContractUrl(smartAccountId)}`);
  console.log(`  Funded Tx     : ${stellarExpertTxUrl(mintRes.hash)}`);
  console.log(`  USDC Balance  : ${formatUsdc(status.balanceStroops)}`);
  console.log(`  Agent Mandate : Active (Rule #${status.agentRuleId})`);
  if (status.policy) {
    console.log(`  Max Per-Tx    : ${formatUsdc(status.policy.maxPerTx)}`);
    console.log(`  Rolling Cap   : ${formatUsdc(status.policy.maxPerPeriod)} / 24h`);
    console.log(`  Whitelist     : ${status.policy.allowedRecipients.join(", ")}`);
  }

  const localServer = await startLocalX402Server(ephemeralConfig);
  const x402 = new X402AgentClient(mandate);

  try {
    // ── STEP 2 ──────────────────────────────────────────────────────────
    divider("STEP 2: Agent Pays 0.5 USDC via x402 (/api/x402/market-feed)");
    const step2 = await x402.fetchPaidResource(`${localServer.baseUrl}/api/x402/market-feed`);
    if (!step2.paid) {
      throw new Error(`Expected 0.5 USDC payment to succeed, got: ${step2.error?.reason}`);
    }
    console.log(`  HTTP Status   : ${step2.httpStatus} OK`);
    console.log(`  Paid          : ${step2.challenge?.amountFormatted}`);
    console.log(`  Tx Hash       : ${step2.txHash}`);
    console.log(`  Stellar Expert: ${step2.explorerUrl}`);
    console.log(`  Payload       : ${JSON.stringify((step2.payload as Record<string, unknown>)?.data)}`);

    // ── STEP 3 ──────────────────────────────────────────────────────────
    divider("STEP 3: Agent Attempts 2.0 USDC via x402 (/api/x402/premium-report)");
    const step3 = await x402.fetchPaidResource(`${localServer.baseUrl}/api/x402/premium-report`);
    if (step3.paid) {
      throw new Error("Expected 2.0 USDC payment to be rejected on-chain!");
    }
    console.log(`  Outcome       : REJECTED ON-CHAIN (as expected)`);
    console.log(`  Error Code    : #${step3.error?.code ?? "N/A"}`);
    console.log(`  Reason        : ${step3.error?.reason}`);

    // ── STEP 4 ──────────────────────────────────────────────────────────
    divider("STEP 4: Agent Attempts 0.5 USDC via x402 (/api/x402/rogue-api)");
    const step4 = await x402.fetchPaidResource(`${localServer.baseUrl}/api/x402/rogue-api`);
    if (step4.paid) {
      throw new Error("Expected rogue-api payment to be rejected on-chain!");
    }
    console.log(`  Outcome       : REJECTED ON-CHAIN (as expected)`);
    console.log(`  Error Code    : #${step4.error?.code ?? "N/A"}`);
    console.log(`  Reason        : ${step4.error?.reason}`);

    // ── STEP 5 ──────────────────────────────────────────────────────────
    divider("STEP 5: Owner Triggers Kill Switch (Revokes Agent Key)");
    const activeRuleId = status.agentRuleId!;
    const revokeRes = await mandate.revokeAgent(activeRuleId);
    if (!revokeRes.ok) {
      throw new Error(`Kill Switch failed: ${revokeRes.error?.reason}`);
    }
    console.log(`  Kill Switch Tx: ${revokeRes.txHash}`);
    console.log(`  Stellar Expert: ${revokeRes.explorerUrl}`);

    const afterRevoke = await x402.fetchPaidResource(
      `${localServer.baseUrl}/api/x402/market-feed`,
      activeRuleId
    );
    if (afterRevoke.paid) {
      throw new Error("Expected agent payment to fail after Kill Switch!");
    }
    console.log(`  Post-Kill     : REJECTED ON-CHAIN (as expected)`);
    console.log(`  Error Code    : #${afterRevoke.error?.code ?? "N/A"}`);
    console.log(`  Reason        : ${afterRevoke.error?.reason}`);

    // ── STEP 6 ──────────────────────────────────────────────────────────
    divider("STEP 6: Owner Withdraws Remaining Funds Freely (Unrestricted Rule #0)");
    const remaining = await mandate.getTokenBalance(smartAccountId);
    const withdrawRes = await mandate.withdrawAsOwner(owner.publicKey(), remaining);
    if (!withdrawRes.ok) {
      throw new Error(`Owner withdrawal failed: ${withdrawRes.error?.reason}`);
    }
    console.log(`  Withdrawn     : ${formatUsdc(remaining)} -> ${owner.publicKey()}`);
    console.log(`  Tx Hash       : ${withdrawRes.txHash}`);
    console.log(`  Stellar Expert: ${withdrawRes.explorerUrl}`);

    divider("DEMO COMPLETE — Clean Ephemeral Run Verified on Stellar Testnet");
  } finally {
    await localServer.close();
  }
}

main().catch((err) => {
  console.error("\n[Demo Error]", err);
  process.exit(1);
});
