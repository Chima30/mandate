import { NextResponse } from "next/server";
import {
  Address,
  BASE_FEE,
  Contract,
  Keypair,
  Networks,
  TransactionBuilder,
  rpc,
  scValToNative,
} from "@stellar/stellar-sdk";

const RPC_URL = process.env.STELLAR_RPC_URL || "https://soroban-testnet.stellar.org";
const PASSPHRASE = process.env.STELLAR_NETWORK_PASSPHRASE || Networks.TESTNET;
const REGISTRY_ID =
  process.env.MANDATE_REGISTRY_ID || "CBHS44KEM5W3Y6UTIM4JEHJJ6XHYXPELYHJCKOO2SLGWCN3D5EFNDFYD";
const FACTORY_ID =
  process.env.MANDATE_FACTORY_ID || "CDD63Z2FN7JYC5G2P762EBOV3SSVEGRFZNMN2VXXCRHUL7DXELC3VQUI";
const ACCOUNT_WASM_HASH =
  process.env.MANDATE_ACCOUNT_WASM_HASH ||
  "b79807f5552ffd8be331cf97d563a046446670d2f4d59e6bdfe4d5e13d7df9f4";
const REGISTRY_WASM_HASH = "e867b833fce1f9f67799a200e94bb7c92f347d6d503af29117976ae3fd03f279";
const FACTORY_WASM_HASH = "8080bacd3b51194ec436d8eff5becb0caf8769a9d5f76ac3411d4d81c268e89e";

const EXPLORER_CONTRACT = "https://stellar.expert/explorer/testnet/contract";

interface RawCellRecord {
  cell_id: string;
  org_id: string;
  label: string;
  account: string;
  policy: string;
  token: string;
  auditor_id: number;
  confidential_mode: boolean;
  created_at_ledger: number;
}

async function simulateReadOnly(server: rpc.Server, contractId: string, fn: string, args: unknown[] = []) {
  const dummy = Keypair.random();
  const source = new (await import("@stellar/stellar-sdk")).Account(dummy.publicKey(), "0");
  const contract = new Contract(contractId);
  const tx = new TransactionBuilder(source, { fee: BASE_FEE, networkPassphrase: PASSPHRASE })
    .addOperation(contract.call(fn, ...(args as never[])))
    .setTimeout(30)
    .build();
  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim) || !sim.result?.retval) {
    throw new Error(`Read-only simulation failed for ${fn}`);
  }
  return scValToNative(sim.result.retval);
}

function formatUsdc(stroops: bigint): string {
  const whole = stroops / 10_000_000n;
  const frac = (stroops % 10_000_000n).toString().padStart(7, "0").slice(0, 2);
  return `${whole.toString()}.${frac}`;
}

export async function GET() {
  try {
    const server = new rpc.Server(RPC_URL);
    const [latestLedger, rawCells] = await Promise.all([
      server.getLatestLedger(),
      simulateReadOnly(server, REGISTRY_ID, "list_cells") as Promise<RawCellRecord[]>,
    ]);

    const cells = await Promise.all(
      rawCells.map(async (c) => {
        let balanceStroops = 0n;
        try {
          const bal = await simulateReadOnly(server, c.token, "balance", [
            new Address(c.account).toScVal(),
          ]);
          balanceStroops = BigInt(bal);
        } catch {
          balanceStroops = 0n;
        }
        return {
          cellId: String(c.cell_id),
          orgId: String(c.org_id),
          label: String(c.label),
          accountAddress: String(c.account),
          accountExplorerUrl: `${EXPLORER_CONTRACT}/${c.account}`,
          policyAddress: String(c.policy),
          policyExplorerUrl: `${EXPLORER_CONTRACT}/${c.policy}`,
          tokenAddress: String(c.token),
          tokenExplorerUrl: `${EXPLORER_CONTRACT}/${c.token}`,
          auditorId: Number(c.auditor_id),
          confidentialMode: Boolean(c.confidential_mode),
          createdAtLedger: Number(c.created_at_ledger),
          balanceUsdc: formatUsdc(balanceStroops),
          balanceStroops: balanceStroops.toString(),
          accountWasmHash: ACCOUNT_WASM_HASH,
        };
      })
    );

    return NextResponse.json({
      network: "Stellar Testnet",
      currentLedger: latestLedger.sequence,
      sharedOwner: {
        address: "GAFNURGO6IOKWY6DA5AHJJAWAUEIM7NDITSMLLQEAVSSDPRWPQMKRB7M",
        explorerUrl:
          "https://stellar.expert/explorer/testnet/account/GAFNURGO6IOKWY6DA5AHJJAWAUEIM7NDITSMLLQEAVSSDPRWPQMKRB7M",
      },
      registry: {
        contractId: REGISTRY_ID,
        explorerUrl: `${EXPLORER_CONTRACT}/${REGISTRY_ID}`,
        wasmHash: REGISTRY_WASM_HASH,
      },
      factory: {
        contractId: FACTORY_ID,
        explorerUrl: `${EXPLORER_CONTRACT}/${FACTORY_ID}`,
        wasmHash: FACTORY_WASM_HASH,
      },
      accountWasmHash: ACCOUNT_WASM_HASH,
      cells,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load MandateRegistry cells" },
      { status: 500 }
    );
  }
}
