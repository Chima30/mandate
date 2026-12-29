import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  Address,
  BASE_FEE,
  Keypair,
  Networks,
  Operation,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..", "..");
const wasmDir = path.join(rootDir, "contracts", "target", "wasm32v1-none", "release");

const RPC_URL = "https://soroban-testnet.stellar.org";
const NETWORK_PASSPHRASE = Networks.TESTNET;
const server = new rpc.Server(RPC_URL);

async function fundViaFriendbot(publicKey: string) {
  const res = await fetch(`https://friendbot.stellar.org?addr=${encodeURIComponent(publicKey)}`);
  if (!res.ok) {
    const text = await res.text();
    if (!text.includes("createAccountAlreadyExist")) {
      throw new Error(`Friendbot failed for ${publicKey}: ${res.status} ${text}`);
    }
  }
}

async function submitOp(feePayer: Keypair, op: xdr.Operation) {
  const source = await server.getAccount(feePayer.publicKey());
  const tx = new TransactionBuilder(source, {
    fee: BASE_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(op)
    .setTimeout(180)
    .build();

  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) {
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
    throw new Error(`Tx ${sent.hash} failed with status ${res.status}`);
  }
  return { hash: sent.hash, returnValue: res.returnValue };
}

async function uploadWasm(feePayer: Keypair, fileName: string): Promise<Buffer> {
  const wasmPath = path.join(wasmDir, fileName);
  const wasm = fs.readFileSync(wasmPath);
  console.log(`Uploading ${fileName} (${wasm.length} bytes)...`);
  const res = await submitOp(feePayer, Operation.uploadContractWasm({ wasm }));
  const wasmHash = Buffer.from(scValToNative(res.returnValue!) as Uint8Array);
  console.log(`  -> wasmHash: ${wasmHash.toString("hex")} (tx: ${res.hash})`);
  return wasmHash;
}

async function deployContract(
  feePayer: Keypair,
  wasmHash: Buffer,
  constructorArgs: xdr.ScVal[] = []
): Promise<{ contractId: string; txHash: string }> {
  const op = Operation.createCustomContract({
    address: new Address(feePayer.publicKey()),
    wasmHash,
    constructorArgs,
  });
  const res = await submitOp(feePayer, op);
  const contractId = Address.fromScVal(res.returnValue!).toString();
  return { contractId, txHash: res.hash };
}

async function main() {
  console.log("=== Mandate Stellar Testnet Deployment ===\n");

  const feePayer = Keypair.random();
  const owner = Keypair.random();
  const agent = Keypair.random();
  const merchant = Keypair.random();
  const untrustedMerchant = Keypair.random();

  console.log("Funding Testnet accounts via Friendbot...");
  await Promise.all([
    fundViaFriendbot(feePayer.publicKey()),
    fundViaFriendbot(owner.publicKey()),
    fundViaFriendbot(merchant.publicKey()),
    fundViaFriendbot(untrustedMerchant.publicKey()),
  ]);
  console.log(`  Fee Payer         : ${feePayer.publicKey()}`);
  console.log(`  Owner             : ${owner.publicKey()}`);
  console.log(`  Agent             : ${agent.publicKey()}`);
  console.log(`  Merchant (Trusted): ${merchant.publicKey()}`);
  console.log(`  Merchant (Untrust): ${untrustedMerchant.publicKey()}\n`);

  // 1. Upload all 4 WASMs
  const verifierWasm = await uploadWasm(feePayer, "ed25519_verifier.wasm");
  const policyWasm = await uploadWasm(feePayer, "mandate_policy.wasm");
  const tokenWasm = await uploadWasm(feePayer, "mock_usdc.wasm");
  const accountWasm = await uploadWasm(feePayer, "mandate_account.wasm");

  // 2. Deploy Ed25519 Verifier
  console.log("\nDeploying Ed25519Verifier...");
  const verifier = await deployContract(feePayer, verifierWasm);
  console.log(`  -> ED25519_VERIFIER_ID = ${verifier.contractId}`);

  // 3. Deploy MandatePolicy
  console.log("Deploying MandatePolicy...");
  const policy = await deployContract(feePayer, policyWasm);
  console.log(`  -> MANDATE_POLICY_ID   = ${policy.contractId}`);

  // 4. Deploy MockUsdc (7 decimals)
  console.log("Deploying MockUsdc (7 decimals)...");
  const token = await deployContract(feePayer, tokenWasm, [
    new Address(feePayer.publicKey()).toScVal(),
    xdr.ScVal.scvString("USD Coin"),
    xdr.ScVal.scvString("USDC"),
    xdr.ScVal.scvU32(7),
  ]);
  console.log(`  -> MOCK_USDC_ID        = ${token.contractId}`);

  // 5. Deploy MandateAccount with Owner Rule 0 + Agent Rule 1 (1 USDC/tx, 5 USDC/day)
  console.log("Deploying MandateAccount...");
  const latestLedger = (await server.getLatestLedger()).sequence;
  const validForLedgers = 17_280 * 30; // ~30 days
  const validUntil = latestLedger + validForLedgers;

  const ownerSigner = xdr.ScVal.scvVec([
    xdr.ScVal.scvSymbol("External"),
    new Address(verifier.contractId).toScVal(),
    xdr.ScVal.scvBytes(owner.rawPublicKey()),
  ]);
  const agentSigner = xdr.ScVal.scvVec([
    xdr.ScVal.scvSymbol("External"),
    new Address(verifier.contractId).toScVal(),
    xdr.ScVal.scvBytes(agent.rawPublicKey()),
  ]);

  const policyParams = xdr.ScVal.scvMap([
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol("allowed_recipients"),
      val: xdr.ScVal.scvVec([new Address(merchant.publicKey()).toScVal()]),
    }),
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol("max_per_period"),
      val: nativeToScVal(50_000_000n, { type: "i128" }), // 5 USDC
    }),
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol("max_per_tx"),
      val: nativeToScVal(10_000_000n, { type: "i128" }), // 1 USDC
    }),
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol("period_ledgers"),
      val: xdr.ScVal.scvU32(17_280), // ~24h
    }),
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol("valid_until"),
      val: xdr.ScVal.scvU32(validUntil),
    }),
  ]);

  const account = await deployContract(feePayer, accountWasm, [
    ownerSigner,
    agentSigner,
    new Address(token.contractId).toScVal(),
    new Address(policy.contractId).toScVal(),
    policyParams,
    xdr.ScVal.scvU32(validForLedgers),
  ]);
  console.log(`  -> MANDATE_ACCOUNT_ID  = ${account.contractId}`);

  // 6. Mint 500 USDC to MandateAccount so judges can run the demo repeatedly
  console.log("\nMinting 500 USDC to MandateAccount...");
  const mintRes = await submitOp(
    feePayer,
    Operation.invokeContractFunction({
      contract: token.contractId,
      function: "mint",
      args: [
        new Address(account.contractId).toScVal(),
        nativeToScVal(5_000_000_000n, { type: "i128" }),
      ],
    })
  );
  console.log(`  -> Minted 500 USDC (tx: ${mintRes.hash})`);

  // 7. Write local .env (gitignored) and public .env.example (no private secrets)
  const envContent = [
    `STELLAR_RPC_URL=${RPC_URL}`,
    `STELLAR_NETWORK_PASSPHRASE="${NETWORK_PASSPHRASE}"`,
    `MANDATE_ACCOUNT_ID=${account.contractId}`,
    `MANDATE_POLICY_ID=${policy.contractId}`,
    `ED25519_VERIFIER_ID=${verifier.contractId}`,
    `MOCK_USDC_ID=${token.contractId}`,
    `MERCHANT_ADDRESS=${merchant.publicKey()}`,
    `UNTRUSTED_MERCHANT_ADDRESS=${untrustedMerchant.publicKey()}`,
    `MANDATE_MAX_PER_TX=10000000`,
    `MANDATE_MAX_PER_PERIOD=50000000`,
    `MANDATE_PERIOD_LEDGERS=17280`,
    `FEE_PAYER_SECRET=${feePayer.secret()}`,
    `OWNER_SECRET=${owner.secret()}`,
    `AGENT_SECRET=${agent.secret()}`,
    "",
  ].join("\n");

  const envExampleContent = [
    `# Stellar Testnet RPC & Network`,
    `STELLAR_RPC_URL=${RPC_URL}`,
    `STELLAR_NETWORK_PASSPHRASE="${NETWORK_PASSPHRASE}"`,
    ``,
    `# Pre-deployed Mandate Testnet Contracts (stellar-accounts v0.8.0)`,
    `MANDATE_ACCOUNT_ID=${account.contractId}`,
    `MANDATE_POLICY_ID=${policy.contractId}`,
    `ED25519_VERIFIER_ID=${verifier.contractId}`,
    `MOCK_USDC_ID=${token.contractId}`,
    ``,
    `# Demo Merchant Addresses (Testnet)`,
    `MERCHANT_ADDRESS=${merchant.publicKey()}`,
    `UNTRUSTED_MERCHANT_ADDRESS=${untrustedMerchant.publicKey()}`,
    ``,
    `# Policy Guardrails (7 decimals: 10000000 = 1 USDC, 50000000 = 5 USDC)`,
    `MANDATE_MAX_PER_TX=10000000`,
    `MANDATE_MAX_PER_PERIOD=50000000`,
    `MANDATE_PERIOD_LEDGERS=17280`,
    ``,
    `# Testnet Demo Keys — copy to .env and fill with your Testnet keys (or run \`npm run deploy\`)`,
    `FEE_PAYER_SECRET=`,
    `OWNER_SECRET=`,
    `AGENT_SECRET=`,
    "",
  ].join("\n");

  fs.writeFileSync(path.join(rootDir, ".env"), envContent, "utf8");
  fs.writeFileSync(path.join(rootDir, ".env.example"), envExampleContent, "utf8");

  console.log("\nWrote .env and .env.example successfully!");
  console.log(JSON.stringify({
    verifier: verifier.contractId,
    policy: policy.contractId,
    token: token.contractId,
    account: account.contractId,
    mintTx: mintRes.hash,
  }, null, 2));
}

main().catch((err) => {
  console.error("Deployment failed:", err);
  process.exit(1);
});
