"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Check, Copy, RefreshCw, X } from "lucide-react";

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
  sharedOwner?: { address: string; explorerUrl: string };
  registry: { contractId: string; explorerUrl: string; wasmHash: string };
  factory: { contractId: string; explorerUrl: string; wasmHash: string };
  accountWasmHash: string;
  cells: CellView[];
  error?: string;
}

const TX_EVIDENCE = [
  {
    cell: "Supplier Payments",
    event: "Cell deployed",
    detail: "Supplier Payments smart account deployed and registered",
    hash: "c4669a705c15b3fa81ddaee2b24be35011f5faec56cc30a520a52d6ba37a4eb7",
  },
  {
    cell: "Supplier Payments",
    event: "Supplier payout",
    detail: "0.50 Mock USDC settled to verified supplier within mandate caps",
    hash: "d1f24939ecfa1f9fa1e996956fd93e447bf8025a8e76042879f64cbb9d99168e",
  },
  {
    cell: "Contractor Payroll",
    event: "Cell created",
    detail: "Deployed via MandateFactory and indexed in MandateRegistry",
    hash: "2d74891bf8643c86f01f0e483e8f3e81c72be48b72c4a5ddae6b8f80e7c44c83",
  },
  {
    cell: "Contractor Payroll",
    event: "Cell funded",
    detail: "250.00 Mock USDC minted to isolated Contractor Payroll cell",
    hash: "3933066453e6d97db14a2dd3b37318720ac55841bc5b90384adb62a56a59c69f",
  },
  {
    cell: "Contractor Payroll",
    event: "Contractor payout",
    detail: "0.50 Mock USDC settled to verified contractor",
    hash: "8deac8c633110a6a1f4459e2525a9cde544944236614107c10bde46d59a1f4bc",
  },
  {
    cell: "Cross-cell boundary",
    event: "Cross-cell rejection",
    detail:
      "Supplier Payments operator blocked from spending Contractor Payroll cell — stopped during Soroban preflight simulation before any transaction was submitted or funds moved",
    hash: null,
  },
];

function shortAddr(addr: string) {
  if (!addr || addr.length < 16) return addr;
  return `${addr.slice(0, 8)}...${addr.slice(-6)}`;
}

function MandateSealMark({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 28 28" fill="none" aria-hidden="true" className={className}>
      <path
        d="M14 2.5L23.5 7.5V20.5L14 25.5L4.5 20.5V7.5L14 2.5Z"
        stroke="currentColor"
        strokeWidth="1.75"
      />
      <path
        d="M14 6.5L20 9.75V18.25L14 21.5L8 18.25V9.75L14 6.5Z"
        stroke="currentColor"
        strokeWidth="1.25"
        strokeOpacity="0.45"
      />
      <path
        d="M10.75 14.25L13 16.5L17.5 11.75"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default function TreasuryCellsPage() {
  const [data, setData] = useState<CellsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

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

  const copyAddr = (key: string, value: string) => {
    void navigator.clipboard.writeText(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1500);
  };

  const displayName = (cell: CellView) => {
    if (cell.cellId === "supplier") return "Supplier Payments";
    if (cell.cellId === "payroll") return "Contractor Payroll";
    return cell.label;
  };

  const ownerAddr =
    data?.sharedOwner?.address || "GAFNURGO6IOKWY6DA5AHJJAWAUEIM7NDITSMLLQEAVSSDPRWPQMKRB7M";
  const ownerExplorer =
    data?.sharedOwner?.explorerUrl ||
    `https://stellar.expert/explorer/testnet/account/${ownerAddr}`;

  return (
    <div className="min-h-screen bg-[#fafaf9] text-[#111827]">
      {/* Consistent 56px Header */}
      <header className="sticky top-0 z-30 h-14 border-b border-zinc-200 bg-[#fafaf9]/95 backdrop-blur">
        <div className="mx-auto flex h-full max-w-[1200px] items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-6">
            <Link href="/" className="flex items-center gap-2 text-[#111827]">
              <MandateSealMark className="h-5 w-5 text-[#1d4ed8]" />
              <span className="text-base font-semibold tracking-tight">Mandate</span>
            </Link>

            <nav className="flex items-center gap-5 text-sm">
              <Link href="/" className="text-zinc-600 transition-colors hover:text-[#111827]">
                Console
              </Link>
              <Link href="/passport" className="font-medium text-[#111827]">
                Treasury Cells
              </Link>
              <Link
                href="/#how-it-works"
                className="hidden text-zinc-600 transition-colors hover:text-[#111827] sm:inline"
              >
                How it works
              </Link>
            </nav>
          </div>

          <div className="flex items-center gap-3">
            {data && !data.error && (
              <div className="hidden items-center gap-1.5 text-xs text-zinc-600 sm:flex">
                <span className="h-2 w-2 rounded-full bg-[#15803d]" />
                <span>Stellar Testnet</span>
                <span className="font-mono text-zinc-500">
                  #{data.currentLedger.toLocaleString()}
                </span>
              </div>
            )}
            <button
              type="button"
              onClick={() => void load()}
              disabled={loading}
              title={loading ? "Refreshing treasury cells" : "Refresh treasury cells"}
              aria-label="Refresh treasury cells"
              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-zinc-200 bg-white text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1200px] px-4 py-8 sm:px-6 sm:py-10">
        {/* Heading (removed Mandate Passport eyebrow) */}
        <section className="border-b border-zinc-200 pb-6">
          <h1 className="text-3xl font-semibold tracking-tight text-[#111827] sm:text-4xl">
            Treasury Cells — Isolation Proof
          </h1>
          <p className="mt-3 max-w-2xl text-base leading-relaxed text-zinc-600">
            Each department holds its own smart-account contract, balance, operator keys and
            approved payees. A compromised operator or kill switch in one cell cannot touch another.
          </p>
        </section>

        {/* Shared Owner & Registry Summary */}
        <section className="mt-6 rounded-lg border border-zinc-200 bg-white px-5 py-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <div className="text-xs text-zinc-500">Shared organisation owner</div>
              <div className="mt-1 flex items-center gap-2">
                <a
                  href={ownerExplorer}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-mono text-xs text-[#1d4ed8] hover:underline"
                >
                  {shortAddr(ownerAddr)}
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </a>
                <button
                  type="button"
                  onClick={() => copyAddr("shared-owner", ownerAddr)}
                  aria-label="Copy shared owner address"
                  className="text-zinc-400 hover:text-zinc-700"
                >
                  {copiedKey === "shared-owner" ? (
                    <Check className="h-3.5 w-3.5 text-[#15803d]" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
              <div className="mt-0.5 text-xs text-zinc-600">
                Unrestricted owner rule (#0) on both cells with independent kill switches.
              </div>
            </div>

            <div>
              <div className="text-xs text-zinc-500">On-chain registry</div>
              {data && !data.error ? (
                <div className="mt-1 flex items-center gap-2">
                  <a
                    href={data.registry.explorerUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-mono text-xs text-[#1d4ed8] hover:underline"
                  >
                    {shortAddr(data.registry.contractId)}
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </a>
                  <button
                    type="button"
                    onClick={() => copyAddr("registry", data.registry.contractId)}
                    aria-label="Copy registry address"
                    className="text-zinc-400 hover:text-zinc-700"
                  >
                    {copiedKey === "registry" ? (
                      <Check className="h-3.5 w-3.5 text-[#15803d]" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              ) : (
                <div className="mt-1 text-sm text-zinc-500">Loading...</div>
              )}
              <div className="mt-0.5 text-xs text-zinc-600">
                Public directory indexing every cell deployed for the organisation.
              </div>
            </div>

            <div>
              <div className="text-xs text-zinc-500">Cell factory</div>
              {data && !data.error ? (
                <div className="mt-1 flex items-center gap-2">
                  <a
                    href={data.factory.explorerUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-mono text-xs text-[#1d4ed8] hover:underline"
                  >
                    {shortAddr(data.factory.contractId)}
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </a>
                  <button
                    type="button"
                    onClick={() => copyAddr("factory", data.factory.contractId)}
                    aria-label="Copy factory address"
                    className="text-zinc-400 hover:text-zinc-700"
                  >
                    {copiedKey === "factory" ? (
                      <Check className="h-3.5 w-3.5 text-[#15803d]" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              ) : (
                <div className="mt-1 text-sm text-zinc-500">Loading...</div>
              )}
              <div className="mt-0.5 text-xs text-zinc-600">
                Deploys isolated smart accounts from the verified template WASM.
              </div>
            </div>
          </div>
        </section>

        {/* Two Isolated Cell Cards */}
        <section className="mt-6">
          {loading && !data ? (
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              {[0, 1].map((idx) => (
                <div
                  key={idx}
                  className="rounded-lg border border-zinc-200 bg-white p-6 text-sm text-zinc-500"
                >
                  Loading treasury cells...
                </div>
              ))}
            </div>
          ) : data?.error ? (
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
              Unable to load treasury cells right now. Please refresh in a moment.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              {data?.cells.map((cell, index) => (
                <article
                  key={cell.cellId}
                  className="rounded-lg border border-zinc-200 bg-white p-6"
                >
                  <div className="flex items-start justify-between gap-4 border-b border-zinc-200 pb-4">
                    <div>
                      <div className="text-xs text-zinc-500">
                        Cell {index === 0 ? "A" : "B"} · Isolated smart account
                      </div>
                      <h2 className="mt-1 text-xl font-semibold tracking-tight text-[#111827]">
                        {displayName(cell)}
                      </h2>
                    </div>
                    <div className="text-right">
                      <div className="text-xl font-semibold text-[#111827]">
                        {cell.balanceUsdc}
                      </div>
                      <div className="text-xs text-zinc-500">Mock USDC</div>
                    </div>
                  </div>

                  <dl className="mt-4 divide-y divide-zinc-100 text-sm">
                    <div className="flex items-center justify-between gap-3 py-2.5">
                      <dt className="text-zinc-500">Status</dt>
                      <dd className="font-medium text-[#15803d]">Active · Transfer-only</dd>
                    </div>

                    <div className="flex items-center justify-between gap-3 py-2.5">
                      <dt className="text-zinc-500">Smart account</dt>
                      <dd className="flex items-center gap-2">
                        <a
                          href={cell.accountExplorerUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-mono text-xs text-[#1d4ed8] hover:underline"
                        >
                          {shortAddr(cell.accountAddress)}
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        </a>
                        <button
                          type="button"
                          onClick={() => copyAddr(`acct-${cell.cellId}`, cell.accountAddress)}
                          aria-label={`Copy ${displayName(cell)} contract address`}
                          className="text-zinc-400 hover:text-zinc-700"
                        >
                          {copiedKey === `acct-${cell.cellId}` ? (
                            <Check className="h-3.5 w-3.5 text-[#15803d]" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </dd>
                    </div>

                    <div className="flex items-center justify-between gap-3 py-2.5">
                      <dt className="text-zinc-500">Policy contract</dt>
                      <dd className="flex items-center gap-2">
                        <a
                          href={cell.policyExplorerUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-mono text-xs text-zinc-700 hover:text-[#1d4ed8] hover:underline"
                        >
                          {shortAddr(cell.policyAddress)}
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        </a>
                        <button
                          type="button"
                          onClick={() => copyAddr(`pol-${cell.cellId}`, cell.policyAddress)}
                          aria-label="Copy policy address"
                          className="text-zinc-400 hover:text-zinc-700"
                        >
                          {copiedKey === `pol-${cell.cellId}` ? (
                            <Check className="h-3.5 w-3.5 text-[#15803d]" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </dd>
                    </div>

                    <div className="flex items-center justify-between gap-3 py-2.5">
                      <dt className="text-zinc-500">Token contract</dt>
                      <dd className="flex items-center gap-2">
                        <a
                          href={cell.tokenExplorerUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-mono text-xs text-zinc-700 hover:text-[#1d4ed8] hover:underline"
                        >
                          {shortAddr(cell.tokenAddress)}
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        </a>
                      </dd>
                    </div>

                    <div className="flex items-center justify-between gap-3 py-2.5">
                      <dt className="text-zinc-500">Created ledger</dt>
                      <dd className="font-mono text-xs text-zinc-700">
                        #{cell.createdAtLedger.toLocaleString()}
                      </dd>
                    </div>

                    <div className="flex items-center justify-between gap-3 py-2.5">
                      <dt className="text-zinc-500">Amount visibility</dt>
                      <dd className="text-zinc-700">
                        {cell.confidentialMode ? "Confidential" : "Public (current Mandate mode)"}
                      </dd>
                    </div>
                  </dl>
                </article>
              ))}
            </div>
          )}
        </section>

        {/* Isolation Diagram */}
        <section className="mt-8 rounded-lg border border-zinc-200 bg-[#f4f4f5] p-6">
          <h2 className="text-lg font-semibold text-[#111827]">Cross-cell isolation boundary</h2>
          <p className="mt-1 text-sm text-zinc-600">
            Soroban enforces signer keys per smart-account contract. Crossing the cell boundary
            stops before settlement.
          </p>

          <div className="mt-5 grid grid-cols-1 items-center gap-4 md:grid-cols-3">
            <div className="rounded-md border border-zinc-200 bg-white p-4">
              <div className="text-xs text-zinc-500">Cell A</div>
              <div className="mt-1 text-base font-semibold text-[#111827]">Supplier Payments</div>
              <div className="mt-1 text-sm text-zinc-600">
                Operator A can only pay approved suppliers from Cell A.
              </div>
            </div>

            <div className="flex flex-col items-center justify-center gap-2 rounded-md border border-dashed border-zinc-300 bg-white/90 p-4 text-center text-sm">
              <div className="flex items-center gap-1.5 font-medium text-[#b91c1c]">
                <X className="h-4 w-4" />
                <span>Cell A operator cannot spend Cell B</span>
              </div>
              <div className="flex items-center gap-1.5 font-medium text-[#b91c1c]">
                <X className="h-4 w-4" />
                <span>Cell B operator cannot spend Cell A</span>
              </div>
              <div className="font-mono text-xs text-zinc-500">Diagnostic code #3016</div>
            </div>

            <div className="rounded-md border border-zinc-200 bg-white p-4">
              <div className="text-xs text-zinc-500">Cell B</div>
              <div className="mt-1 text-base font-semibold text-[#111827]">Contractor Payroll</div>
              <div className="mt-1 text-sm text-zinc-600">
                Operator B can only pay approved contractors from Cell B.
              </div>
            </div>
          </div>
        </section>

        {/* Transaction Evidence (Supplier Payments + Contractor Payroll) */}
        <section className="mt-8 rounded-lg border border-zinc-200 bg-white">
          <div className="border-b border-zinc-200 px-5 py-4">
            <h2 className="text-lg font-semibold text-[#111827]">Testnet transaction evidence</h2>
          </div>
          <div className="divide-y divide-zinc-200">
            {TX_EVIDENCE.map((row) => (
              <div
                key={`${row.cell}-${row.event}`}
                className="flex flex-col justify-between gap-2 px-5 py-3.5 text-sm sm:flex-row sm:items-center"
              >
                <div className="min-w-0">
                  <span className="font-medium text-[#111827]">{row.cell}</span>
                  <span className="mx-1.5 text-zinc-400">·</span>
                  <span className="font-medium text-zinc-800">{row.event}:</span>{" "}
                  <span className="text-zinc-600">{row.detail}</span>
                </div>
                {row.hash ? (
                  <a
                    href={`https://stellar.expert/explorer/testnet/tx/${row.hash}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex shrink-0 items-center gap-1 font-mono text-xs text-[#1d4ed8] hover:underline"
                  >
                    {shortAddr(row.hash)}
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </a>
                ) : (
                  <span className="shrink-0 font-mono text-xs text-zinc-500">
                    Preflight block (no tx hash)
                  </span>
                )}
              </div>
            ))}
          </div>
        </section>

        {/* Shortened Privacy & Veil Roadmap Note */}
        <section className="mt-8 rounded-lg border border-amber-200 bg-amber-50/70 px-5 py-4 text-sm text-amber-950">
          <strong className="font-semibold">Privacy scope:</strong> Amounts are public on Stellar
          Testnet (Mock USDC). Confidential payout amounts (Mandate Veil) are roadmap pending
          upstream v0.8.0 prover circuit alignment.
        </section>
      </main>
    </div>
  );
}
