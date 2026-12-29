import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..", "..");

// Load root .env first, then fallback to .env.example for public Testnet defaults
dotenv.config({ path: path.join(rootDir, ".env") });
dotenv.config({ path: path.join(rootDir, ".env.example") });

export interface PublicTestnetConfig {
  rpcUrl: string;
  networkPassphrase: string;
  accountWasmHash: string;
  tokenWasmHash: string;
  verifierId: string;
  policyId: string;
  x402BaseUrl?: string;
}

export interface MandateConfig {
  rpcUrl: string;
  networkPassphrase: string;
  explorerBaseUrl: string;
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
  x402BaseUrl?: string;
}

export const USDC_DECIMALS = 7;
export const STROOPS_PER_USDC = 10_000_000n;

export function formatUsdc(stroops: bigint): string {
  const negative = stroops < 0n;
  const abs = negative ? -stroops : stroops;
  const whole = abs / STROOPS_PER_USDC;
  const frac = (abs % STROOPS_PER_USDC).toString().padStart(USDC_DECIMALS, "0").replace(/0+$/, "");
  return `${negative ? "-" : ""}${whole}${frac ? "." + frac : ""} USDC`;
}

export function stellarExpertTxUrl(txHash: string): string {
  return `https://stellar.expert/explorer/testnet/tx/${txHash}`;
}

export function stellarExpertContractUrl(contractId: string): string {
  return `https://stellar.expert/explorer/testnet/contract/${contractId}`;
}

export function loadPublicTestnetConfig(): PublicTestnetConfig {
  return {
    rpcUrl: process.env.STELLAR_RPC_URL?.trim() || "https://soroban-testnet.stellar.org",
    networkPassphrase:
      process.env.STELLAR_NETWORK_PASSPHRASE?.trim() || "Test SDF Network ; September 2015",
    accountWasmHash:
      process.env.MANDATE_ACCOUNT_WASM_HASH?.trim() ||
      "b79807f5552ffd8be331cf97d563a046446670d2f4d59e6bdfe4d5e13d7df9f4",
    tokenWasmHash:
      process.env.MOCK_USDC_WASM_HASH?.trim() ||
      "4cee82f521794159fa8a054e2800fe64e7b2547bc025fd44079d8e014fe6f3b6",
    verifierId:
      process.env.ED25519_VERIFIER_ID?.trim() ||
      "CCEG52BGU6M3D5MU3DJ2TXGJLUCT2WLK677FRXCXKUAQSPOLAYNWLHCP",
    policyId:
      process.env.MANDATE_POLICY_ID?.trim() ||
      "CAQUD533DKC5WIZT6QZGGS4M5O4YYBMEGWVUMKCFQFLUJ4WII5ZUCNEH",
    x402BaseUrl: process.env.X402_BASE_URL?.trim() || undefined,
  };
}

export function loadConfig(): MandateConfig {
  const required = (name: string): string => {
    const val = process.env[name]?.trim();
    if (!val) {
      throw new Error(`Missing required environment variable: ${name}`);
    }
    return val;
  };

  return {
    rpcUrl: process.env.STELLAR_RPC_URL?.trim() || "https://soroban-testnet.stellar.org",
    networkPassphrase:
      process.env.STELLAR_NETWORK_PASSPHRASE?.trim() || "Test SDF Network ; September 2015",
    explorerBaseUrl: "https://stellar.expert/explorer/testnet",
    smartAccountId: required("MANDATE_ACCOUNT_ID"),
    policyId: required("MANDATE_POLICY_ID"),
    verifierId: required("ED25519_VERIFIER_ID"),
    tokenId: required("MOCK_USDC_ID"),
    merchantAddress: required("MERCHANT_ADDRESS"),
    untrustedMerchantAddress: required("UNTRUSTED_MERCHANT_ADDRESS"),
    feePayerSecret: required("FEE_PAYER_SECRET"),
    ownerSecret: required("OWNER_SECRET"),
    agentSecret: required("AGENT_SECRET"),
    maxPerTxStroops: BigInt(process.env.MANDATE_MAX_PER_TX || "10000000"),
    maxPerPeriodStroops: BigInt(process.env.MANDATE_MAX_PER_PERIOD || "50000000"),
    periodLedgers: Number(process.env.MANDATE_PERIOD_LEDGERS || "17280"),
    x402BaseUrl: process.env.X402_BASE_URL?.trim() || undefined,
  };
}
