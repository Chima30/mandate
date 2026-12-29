"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowUpRight,
  CheckCircle2,
  Layers,
  Lock,
  RefreshCw,
  Shield,
  ShieldCheck,
  AlertTriangle,
} from "lucide-react";

interface CellView {
  cellId: string;
  orgId: string;
  label: string;
  accountAddress: string;
  accountExplorerUrl: string;
  policyAddress: string;
  policyExplorerUrl: string;
  tokenAddress: string;
  tokenExplorerUrl: string;
  auditorId: number;
  confidentialMode: boolean;
  createdAtLedger: number;
  balanceUsdc: string;
  accountWasmHash: string;
}

interface CellsResponse {
  network: string;
  currentLedger: number;
  registry: { contractId: string; explorerUrl: string; wasmHash: string };
  factory: { contractId: string; explorerUrl: string; wasmHash: string };
  accountWasmHash: string;
  cells: CellView[];
  error?: string;
}

function shortAddr(addr: string) {
  if (!addr || addr.length < 16) return addr;
  return `${addr.slice(0, 8)}...${addr.slice(-6)}`;
}

export default function MandatePassportPage() {
  const [data, setData] = useState<CellsResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/cells", { cache: "no-store" });
      const json = (await res.json()) as CellsResponse;
      setData(json);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  return (
    <div className="min-h-screen bg-[#fafafa] text-zinc-900">
      <header className="sticky top-0 z-20 border-b border-zinc-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-md border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Payout Console
            </Link>
            <div className="flex items-center gap-2">
              <div className="flex h-7 w-7 items-center justify-center rounded-md bg-zinc-900 text-white">
                <Shield className="h-4 w-4" />
              </div>
              <div>
                <h1 className="text-sm font-semibold tracking-tight text-zinc-900">
                  Mandate Passport
                </h1>
                <p className="text-[11px] text-zinc-500">
                  Public On-Chain Cell Proof &amp; Isolation Registry
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {data && !data.error && (
              <span className="hidden rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-mono text-[11px] text-emerald-700 sm:inline-flex">
                Stellar Testnet · Ledger #{data.currentLedger.toLocaleString()}
              </span>
            )}
            <button
              onClick={() => void load()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-md border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
        {/* Summary & Architecture Banner */}
        <section className="rounded-xl border border-zinc-200 bg-white p-5">
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-start">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                <Layers className="h-3.5 w-3.5" />
                Isolated Multi-Cell Treasury Architecture
              </div>
              <h2 className="text-lg font-semibold tracking-tight text-zinc-900">
                One Contract Cell per Treasury Purpose — Never a Shared Vault
              </h2>
              <p className="max-w-3xl text-sm text-zinc-600">
                Every organisation cell deployed by <code className="rounded bg-zinc-100 px-1 py-0.5 font-mono text-xs">MandateFactory</code> is an isolated OpenZeppelin{" "}
                <code className="rounded bg-zinc-100 px-1 py-0.5 font-mono text-xs">stellar-accounts v0.8.0</code>{" "}
                smart account with its own balance, operator keys, verified recipient list, caps, and kill switch — indexed on-chain by{" "}
                <code className="rounded bg-zinc-100 px-1 py-0.5 font-mono text-xs">MandateRegistry</code>.
              </p>
            </div>
          </div>

          {data && !data.error && (
            <div className="mt-4 grid grid-cols-1 gap-3 border-t border-zinc-100 pt-4 sm:grid-cols-3">
              <div className="rounded-lg border border-zinc-200 bg-zinc-50/70 p-3">
                <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                  MandateRegistry
                </div>
                <a
                  href={data.registry.explorerUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-1 inline-flex items-center gap-1 font-mono text-xs text-zinc-900 hover:text-emerald-700"
                >
                  {shortAddr(data.registry.contractId)}
                  <ArrowUpRight className="h-3 w-3" />
                </a>
                <div className="mt-1 font-mono text-[10px] text-zinc-500">
                  WASM: {data.registry.wasmHash.slice(0, 14)}...
                </div>
              </div>

              <div className="rounded-lg border border-zinc-200 bg-zinc-50/70 p-3">
                <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                  MandateFactory
                </div>
                <a
                  href={data.factory.explorerUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-1 inline-flex items-center gap-1 font-mono text-xs text-zinc-900 hover:text-emerald-700"
                >
                  {shortAddr(data.factory.contractId)}
                  <ArrowUpRight className="h-3 w-3" />
                </a>
                <div className="mt-1 font-mono text-[10px] text-zinc-500">
                  WASM: {data.factory.wasmHash.slice(0, 14)}...
                </div>
              </div>

              <div className="rounded-lg border border-zinc-200 bg-zinc-50/70 p-3">
                <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                  MandateAccount Template
                </div>
                <div className="mt-1 font-mono text-xs text-zinc-900">
                  {data.accountWasmHash.slice(0, 16)}...
                </div>
                <div className="mt-1 text-[11px] text-zinc-500">
                  {data.cells.length} isolated Testnet cells registered
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Registered Cells Grid */}
        {loading && !data ? (
          <div className="rounded-xl border border-zinc-200 bg-white p-8 text-center text-sm text-zinc-500">
            Querying MandateRegistry::list_cells() on Stellar Testnet...
          </div>
        ) : data?.error ? (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
            {data.error}
          </div>
        ) : (
          <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {data?.cells.map((cell) => (
              <div
                key={cell.cellId}
                className="flex flex-col justify-between rounded-xl border border-zinc-200 bg-white p-5"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="rounded bg-zinc-900 px-1.5 py-0.5 font-mono text-[10px] uppercase text-white">
                          {cell.orgId}/{cell.cellId}
                        </span>
                        <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                          Auditor #{cell.auditorId}
                        </span>
                      </div>
                      <h3 className="mt-2 text-base font-semibold text-zinc-900">
                        {cell.label}
                      </h3>
                    </div>
                    <div className="text-right">
                      <div className="font-mono text-lg font-semibold text-zinc-900">
                        {cell.balanceUsdc}
                      </div>
                      <div className="text-[11px] text-zinc-500">Mock USDC (testnet)</div>
                    </div>
                  </div>

                  <dl className="mt-4 space-y-2 border-t border-zinc-100 pt-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-zinc-500">Cell Smart Account</dt>
                      <dd>
                        <a
                          href={cell.accountExplorerUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-mono text-zinc-900 hover:text-emerald-700"
                        >
                          {shortAddr(cell.accountAddress)}
                          <ArrowUpRight className="h-3 w-3" />
                        </a>
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-zinc-500">MandatePolicy</dt>
                      <dd>
                        <a
                          href={cell.policyExplorerUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-mono text-zinc-700 hover:text-emerald-700"
                        >
                          {shortAddr(cell.policyAddress)}
                          <ArrowUpRight className="h-3 w-3" />
                        </a>
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-zinc-500">Asset Contract</dt>
                      <dd>
                        <a
                          href={cell.tokenExplorerUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-mono text-zinc-700 hover:text-emerald-700"
                        >
                          {shortAddr(cell.tokenAddress)}
                          <ArrowUpRight className="h-3 w-3" />
                        </a>
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-zinc-500">Registered Ledger</dt>
                      <dd className="font-mono text-zinc-700">
                        #{cell.createdAtLedger.toLocaleString()}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-zinc-500">Amount Visibility</dt>
                      <dd className="font-medium text-zinc-700">
                        {cell.confidentialMode
                          ? "Confidential (ZK commitment)"
                          : "Public SEP-41 (Testnet Mock USDC)"}
                      </dd>
                    </div>
                  </dl>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-zinc-100 pt-3 text-[11px] text-zinc-500">
                  <span className="inline-flex items-center gap-1 text-emerald-700">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Isolated storage &amp; signers
                  </span>
                  <span className="font-mono">transfer-only</span>
                </div>
              </div>
            ))}
          </section>
        )}

        {/* Isolation Proofs & Honest Boundaries */}
        <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-zinc-200 bg-white p-5">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-zinc-900">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              Verified Cell Isolation Properties
            </h3>
            <ul className="mt-3 space-y-2 text-xs text-zinc-600">
              <li>
                • <strong>Distinct Contract Addresses:</strong> Supplier Payments Cell and Contractor Payroll Cell are separate deployed <code className="font-mono">MandateAccount</code> contracts — zero shared balance pool.
              </li>
              <li>
                • <strong>Cross-Cell Signer Blocking (#3016):</strong> Supplier operator key is rejected on-chain when attempting to authorize payouts on the Payroll Cell.
              </li>
              <li>
                • <strong>Independent Kill Switches:</strong> Revoking an operator on Cell A immediately blocks Cell A while Cell B continues settling uninterrupted (proven in Soroban unit tests).
              </li>
              <li>
                • <strong>On-Chain Discovery:</strong> Every cell address is publicly verifiable via <code className="font-mono">MandateRegistry::list_cells()</code>.
              </li>
            </ul>
          </div>

          <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-5">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-amber-950">
              <AlertTriangle className="h-4 w-4 text-amber-700" />
              Honest Scope, Privacy &amp; Veil Roadmap Disclosure
            </h3>
            <ul className="mt-3 space-y-2 text-xs text-amber-950/90">
              <li>
                • <strong>Public Testnet Amounts:</strong> Both live cells currently run in Public Mandate mode over <code className="font-mono">Mock USDC (testnet)</code> (not Circle USDC). Sender, recipient, amount, and timing are publicly visible on Stellar Testnet.
              </li>
              <li>
                • <strong>Veil Confidential Token Spike Finding:</strong> OpenZeppelin <code className="font-mono">stellar-confidential 0.8.0</code> adds <code className="font-mono">r_tilde_aud_s</code> to transfer/withdraw/spender payloads, while the latest published npm prover SDK (<code className="font-mono">0.1.9</code>) ships pre-0.8.0 circuits without <code className="font-mono">r_tilde_aud_s</code> or <code className="font-mono">set_spender</code> circuits. Confidential amounts are therefore kept as a documented roadmap stretch rather than faked.
              </li>
              <li>
                • <strong>Unaudited Testnet Prototype:</strong> Smart contracts are unaudited and not mainnet-ready. Owner key security and off-chain payee verification remain the organisation&apos;s responsibility.
              </li>
            </ul>
          </div>
        </section>
      </main>
    </div>
  );
}
