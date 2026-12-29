"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Check, Copy, RefreshCw, X } from "lucide-react";
import { MandateSeal } from "../components/MandateMotif";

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
  confidentialMode: boolean;
  createdAtLedger: number;
  balanceUsdc: string;
}

interface CellsResponse {
  network: string;
  currentLedger: number;
  sharedOwner?: { address: string; explorerUrl: string };
  registry: { contractId: string; explorerUrl: string; wasmHash: string };
  factory: { contractId: string; explorerUrl: string; wasmHash: string };
  cells: CellView[];
  error?: string;
}

const TX_EVIDENCE = [
  {
    event: "Supplier cell deployed",
    amount: "—",
    detail: "Supplier Payments smart account deployed and registered",
    hash: "c4669a705c15b3fa81ddaee2b24be35011f5faec56cc30a520a52d6ba37a4eb7",
  },
  {
    event: "Legitimate supplier payout",
    amount: "0.50 Mock USDC",
    detail: "Finance Officer paid verified supplier within mandate caps",
    hash: "d1f24939ecfa1f9fa1e996956fd93e447bf8025a8e76042879f64cbb9d99168e",
  },
  {
    event: "Contractor Payroll cell created",
    amount: "—",
    detail: "Deployed via MandateFactory and indexed in MandateRegistry",
    hash: "2d74891bf8643c86f01f0e483e8f3e81c72be48b72c4a5ddae6b8f80e7c44c83",
  },
  {
    event: "Contractor Payroll cell funded",
    amount: "250.00 Mock USDC",
    detail: "Initial operating float minted to isolated Contractor Payroll cell",
    hash: "3933066453e6d97db14a2dd3b37318720ac55841bc5b90384adb62a56a59c69f",
  },
  {
    event: "Contractor payout settled",
    amount: "0.50 Mock USDC",
    detail: "Payroll Operator paid verified contractor",
    hash: "8deac8c633110a6a1f4459e2525a9cde544944236614107c10bde46d59a1f4bc",
  },
  {
    event: "Cross-cell rejection",
    amount: "0.50 Mock USDC",
    detail:
      "Supplier Payments operator blocked from spending Contractor Payroll cell (#3016) during Soroban preflight simulation — no settled tx hash because funds never moved",
    hash: null,
  },
];

function shortAddr(addr: string) {
  if (!addr || addr.length < 16) return addr;
  return `${addr.slice(0, 8)}...${addr.slice(-6)}`;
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
    <div className="min-h-screen bg-[#F4F0E6] text-[#10131A]">
      {/* Consistent 60px Header */}
      <header className="sticky top-0 z-30 h-[60px] border-b border-[#10131A]/15 bg-[#F4F0E6]/95 backdrop-blur">
        <div className="mx-auto flex h-full max-w-[1280px] items-center justify-between gap-4 px-4 sm:px-8">
          <Link href="/" className="flex items-center gap-2.5 text-[#10131A]">
            <MandateSeal className="h-6 w-6" strokeColor="#10131A" accentColor="#B98A2F" />
            <span className="font-display text-xl font-medium tracking-tight">Mandate</span>
          </Link>

          <nav className="flex items-center gap-6 text-sm text-[#10131A]/75">
            <Link href="/" className="transition-colors hover:text-[#10131A]">
              Live Proof
            </Link>
            <Link href="/passport" className="font-medium text-[#10131A]">
              Treasury Cells
            </Link>
            <Link
              href="/#how-it-works"
              className="hidden transition-colors hover:text-[#10131A] sm:inline"
            >
              How It Works
            </Link>
          </nav>

          <div className="flex items-center gap-3">
            {data && !data.error && (
              <div className="hidden items-center gap-2 text-xs text-[#10131A]/70 sm:flex">
                <span className="h-2 w-2 rounded-full bg-[#137A4A]" />
                <span>Stellar Testnet</span>
                <span className="font-mono text-[#10131A]/55">
                  #{data.currentLedger.toLocaleString()}
                </span>
              </div>
            )}
            <button
              type="button"
              onClick={() => void load()}
              disabled={loading}
              title="Refresh treasury cells"
              aria-label="Refresh treasury cells"
              className="inline-flex h-9 w-9 items-center justify-center rounded-[2px] border border-[#10131A]/25 bg-[#FAF7F0] text-[#10131A] transition-colors hover:border-[#10131A] disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1280px] px-4 py-10 sm:px-8 lg:py-14">
        {/* Heading */}
        <section className="border-b border-[#10131A]/15 pb-8">
          <div className="font-mono text-xs font-medium uppercase tracking-[0.14em] text-[#8C651B]">
            TREASURY CELLS
          </div>
          <h1 className="font-display mt-3 text-[44px] leading-[1.04] font-medium tracking-[-0.025em] text-[#10131A] sm:text-6xl">
            Isolation proof
          </h1>
          <p className="mt-4 max-w-2xl text-base leading-relaxed text-[#10131A]/75 sm:text-lg">
            Each department holds its own Soroban smart-account contract, balance, operator keys
            and approved payees. A compromised operator or kill switch in one cell cannot reach
            another.
          </p>
        </section>

        {/* Shared Owner shown once above both cells */}
        <section className="mt-6 flex flex-wrap items-center justify-between gap-4 border-b border-[#10131A]/15 pb-6 text-sm">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-mono text-xs uppercase tracking-[0.1em] text-[#8C651B]">
              SHARED OWNER (RULE #0)
            </span>
            <a
              href={ownerExplorer}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-mono text-sm text-[#2447F9] hover:underline"
            >
              {shortAddr(ownerAddr)}
              <ArrowUpRight className="h-3.5 w-3.5" />
            </a>
            <button
              type="button"
              onClick={() => copyAddr("owner", ownerAddr)}
              aria-label="Copy shared owner address"
              className="inline-flex h-8 w-8 items-center justify-center text-[#10131A]/55 hover:text-[#10131A]"
            >
              {copiedKey === "owner" ? (
                <Check className="h-4 w-4 text-[#137A4A]" />
              ) : (
                <Copy className="h-4 w-4" />
              )}
            </button>
          </div>
          <span className="text-xs text-[#10131A]/65">
            Retains unrestricted custody and independent kill switches on both cells.
          </span>
        </section>

        {/* Two Cell Chambers + Crossed Operator Routes */}
        <section className="mt-8">
          {loading && !data ? (
            <div className="border border-[#10131A]/20 bg-[#FAF7F0] p-8 text-sm text-[#10131A]/65">
              Loading treasury cells...
            </div>
          ) : data?.error ? (
            <div className="border border-[#B98A2F] bg-[#FAF7F0] p-5 text-sm text-[#10131A]">
              Unable to load treasury cells right now. Please refresh in a moment.
            </div>
          ) : (
            <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-11">
              {data?.cells[0] && (
                <article className="border-2 border-[#10131A] bg-[#FAF7F0] p-6 lg:col-span-4">
                  <div className="flex items-start justify-between gap-4 border-b border-[#10131A]/15 pb-4">
                    <div>
                      <div className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#8C651B]">
                        CELL A
                      </div>
                      <h2 className="font-display mt-1 text-2xl font-medium text-[#10131A]">
                        {displayName(data.cells[0])}
                      </h2>
                    </div>
                    <div className="text-right font-mono">
                      <div className="text-lg font-medium text-[#10131A]">
                        {data.cells[0].balanceUsdc}
                      </div>
                      <div className="text-xs text-[#10131A]/60">Mock USDC</div>
                    </div>
                  </div>

                  <dl className="mt-4 divide-y divide-[#10131A]/12 text-sm">
                    <div className="flex justify-between gap-3 py-2.5">
                      <dt className="text-[#10131A]/60">Status</dt>
                      <dd className="font-mono text-xs font-medium uppercase text-[#137A4A]">
                        ACTIVE · TRANSFER ONLY
                      </dd>
                    </div>
                    <div className="flex justify-between gap-3 py-2.5">
                      <dt className="text-[#10131A]/60">Operator</dt>
                      <dd className="font-medium text-[#10131A]">Finance Officer</dd>
                    </div>
                    <div className="flex justify-between gap-3 py-2.5">
                      <dt className="text-[#10131A]/60">Smart account</dt>
                      <dd className="flex items-center gap-1.5">
                        <a
                          href={data.cells[0].accountExplorerUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-mono text-xs text-[#2447F9] hover:underline"
                        >
                          {shortAddr(data.cells[0].accountAddress)}
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        </a>
                        <button
                          type="button"
                          onClick={() => copyAddr("acct-a", data.cells[0].accountAddress)}
                          aria-label="Copy Cell A contract address"
                          className="text-[#10131A]/50 hover:text-[#10131A]"
                        >
                          {copiedKey === "acct-a" ? (
                            <Check className="h-3.5 w-3.5 text-[#137A4A]" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </dd>
                    </div>
                    <div className="flex justify-between gap-3 py-2.5">
                      <dt className="text-[#10131A]/60">Policy contract</dt>
                      <dd>
                        <a
                          href={data.cells[0].policyExplorerUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-mono text-xs text-[#10131A]/80 hover:text-[#2447F9] hover:underline"
                        >
                          {shortAddr(data.cells[0].policyAddress)}
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        </a>
                      </dd>
                    </div>
                    <div className="flex justify-between gap-3 py-2.5">
                      <dt className="text-[#10131A]/60">Created ledger</dt>
                      <dd className="font-mono text-xs text-[#10131A]/75">
                        #{data.cells[0].createdAtLedger.toLocaleString()}
                      </dd>
                    </div>
                  </dl>
                </article>
              )}

              {/* Crossed Operator Routes Boundary */}
              <div className="flex flex-col items-center justify-center gap-3 border border-dashed border-[#10131A]/35 bg-[#0B0E14] px-5 py-6 text-center text-[#F4F0E6] lg:col-span-3">
                <MandateSeal className="h-7 w-7" strokeColor="#F4F0E6" accentColor="#B98A2F" />
                <div className="flex items-center gap-1.5 text-xs text-[#F4F0E6]/85">
                  <X className="h-4 w-4 text-[#C7352B]" />
                  <span>Cell A operator cannot spend Cell B</span>
                </div>
                <div className="flex items-center gap-1.5 text-xs text-[#F4F0E6]/85">
                  <X className="h-4 w-4 text-[#C7352B]" />
                  <span>Cell B operator cannot spend Cell A</span>
                </div>
                <span className="mt-1 border border-[#C7352B] bg-[#C7352B]/15 px-2.5 py-1 font-mono text-[11px] uppercase tracking-[0.1em] text-[#F4F0E6]">
                  BLOCKED · #3016
                </span>
              </div>

              {data?.cells[1] && (
                <article className="border-2 border-[#10131A] bg-[#FAF7F0] p-6 lg:col-span-4">
                  <div className="flex items-start justify-between gap-4 border-b border-[#10131A]/15 pb-4">
                    <div>
                      <div className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#8C651B]">
                        CELL B
                      </div>
                      <h2 className="font-display mt-1 text-2xl font-medium text-[#10131A]">
                        {displayName(data.cells[1])}
                      </h2>
                    </div>
                    <div className="text-right font-mono">
                      <div className="text-lg font-medium text-[#10131A]">
                        {data.cells[1].balanceUsdc}
                      </div>
                      <div className="text-xs text-[#10131A]/60">Mock USDC</div>
                    </div>
                  </div>

                  <dl className="mt-4 divide-y divide-[#10131A]/12 text-sm">
                    <div className="flex justify-between gap-3 py-2.5">
                      <dt className="text-[#10131A]/60">Status</dt>
                      <dd className="font-mono text-xs font-medium uppercase text-[#137A4A]">
                        ACTIVE · TRANSFER ONLY
                      </dd>
                    </div>
                    <div className="flex justify-between gap-3 py-2.5">
                      <dt className="text-[#10131A]/60">Operator</dt>
                      <dd className="font-medium text-[#10131A]">Payroll Operator</dd>
                    </div>
                    <div className="flex justify-between gap-3 py-2.5">
                      <dt className="text-[#10131A]/60">Smart account</dt>
                      <dd className="flex items-center gap-1.5">
                        <a
                          href={data.cells[1].accountExplorerUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-mono text-xs text-[#2447F9] hover:underline"
                        >
                          {shortAddr(data.cells[1].accountAddress)}
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        </a>
                        <button
                          type="button"
                          onClick={() => copyAddr("acct-b", data.cells[1].accountAddress)}
                          aria-label="Copy Cell B contract address"
                          className="text-[#10131A]/50 hover:text-[#10131A]"
                        >
                          {copiedKey === "acct-b" ? (
                            <Check className="h-3.5 w-3.5 text-[#137A4A]" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </dd>
                    </div>
                    <div className="flex justify-between gap-3 py-2.5">
                      <dt className="text-[#10131A]/60">Policy contract</dt>
                      <dd>
                        <a
                          href={data.cells[1].policyExplorerUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-mono text-xs text-[#10131A]/80 hover:text-[#2447F9] hover:underline"
                        >
                          {shortAddr(data.cells[1].policyAddress)}
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        </a>
                      </dd>
                    </div>
                    <div className="flex justify-between gap-3 py-2.5">
                      <dt className="text-[#10131A]/60">Created ledger</dt>
                      <dd className="font-mono text-xs text-[#10131A]/75">
                        #{data.cells[1].createdAtLedger.toLocaleString()}
                      </dd>
                    </div>
                  </dl>
                </article>
              )}
            </div>
          )}
        </section>

        {/* Evidence Receipts */}
        <section className="mt-12 border-t border-[#10131A]/15 pt-10">
          <div className="font-mono text-xs uppercase tracking-[0.14em] text-[#8C651B]">
            EVIDENCE RECEIPTS
          </div>
          <h2 className="font-display mt-2 text-3xl font-medium text-[#10131A] sm:text-4xl">
            Verified Testnet transactions
          </h2>

          <div className="mt-6 divide-y divide-[#10131A]/15 border-y border-[#10131A]/20">
            {TX_EVIDENCE.map((row) => (
              <div
                key={row.event}
                className="grid grid-cols-1 gap-2 py-4 text-sm md:grid-cols-12 md:items-center md:gap-4"
              >
                <div className="font-medium text-[#10131A] md:col-span-3">{row.event}</div>
                <div className="font-mono text-sm text-[#10131A] md:col-span-2">{row.amount}</div>
                <div className="text-[#10131A]/75 md:col-span-5">{row.detail}</div>
                <div className="md:col-span-2 md:text-right">
                  {row.hash ? (
                    <a
                      href={`https://stellar.expert/explorer/testnet/tx/${row.hash}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-mono text-xs text-[#2447F9] hover:underline"
                    >
                      {shortAddr(row.hash)}
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </a>
                  ) : (
                    <span className="font-mono text-xs text-[#10131A]/55">
                      Preflight rejection
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Short Privacy Scope Note */}
        <section className="mt-8 border-l-2 border-[#B98A2F] pl-4 text-sm text-[#10131A]/80">
          <strong className="font-medium text-[#10131A]">Privacy scope:</strong> Amounts,
          recipients and timing are public on Stellar Testnet (Mock USDC). Confidential payout
          amounts (Mandate Veil) are roadmap pending upstream v0.8.0 prover circuit alignment.
        </section>

        {/* Registry and Factory BELOW Cells */}
        {data && !data.error && (
          <section className="mt-12 border-t border-[#10131A]/15 pt-8">
            <div className="font-mono text-xs uppercase tracking-[0.14em] text-[#8C651B]">
              INFRASTRUCTURE CONTRACTS
            </div>
            <div className="mt-4 grid grid-cols-1 gap-6 md:grid-cols-2">
              <div className="border-t border-[#10131A]/20 pt-4 text-sm">
                <div className="font-medium text-[#10131A]">MandateRegistry</div>
                <p className="mt-1 text-xs text-[#10131A]/65">
                  Public on-chain directory indexing every isolated treasury cell deployed for the
                  organisation.
                </p>
                <div className="mt-2 flex items-center gap-2">
                  <a
                    href={data.registry.explorerUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-mono text-xs text-[#2447F9] hover:underline"
                  >
                    {shortAddr(data.registry.contractId)}
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </a>
                  <button
                    type="button"
                    onClick={() => copyAddr("reg", data.registry.contractId)}
                    aria-label="Copy registry contract address"
                    className="text-[#10131A]/50 hover:text-[#10131A]"
                  >
                    {copiedKey === "reg" ? (
                      <Check className="h-3.5 w-3.5 text-[#137A4A]" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              </div>

              <div className="border-t border-[#10131A]/20 pt-4 text-sm">
                <div className="font-medium text-[#10131A]">MandateFactory</div>
                <p className="mt-1 text-xs text-[#10131A]/65">
                  Deploys each new isolated smart account from the verified template WASM and
                  registers it automatically.
                </p>
                <div className="mt-2 flex items-center gap-2">
                  <a
                    href={data.factory.explorerUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-mono text-xs text-[#2447F9] hover:underline"
                  >
                    {shortAddr(data.factory.contractId)}
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </a>
                  <button
                    type="button"
                    onClick={() => copyAddr("fac", data.factory.contractId)}
                    aria-label="Copy factory contract address"
                    className="text-[#10131A]/50 hover:text-[#10131A]"
                  >
                    {copiedKey === "fac" ? (
                      <Check className="h-3.5 w-3.5 text-[#137A4A]" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              </div>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
