"use client";

import { useEffect, useState } from "react";
import type {
  InvoiceMandate,
  InvoiceSceneId,
  MandatePassportReceipt,
  PendingSupplierChange,
} from "@/lib/invoice-mandate";

interface InvoiceSceneMeta {
  id: InvoiceSceneId;
  num: string;
  label: string;
  rule: string;
  expected: "SETTLED" | "BLOCKED";
}

const SCENES: InvoiceSceneMeta[] = [
  {
    id: "approved-invoice",
    num: "01",
    label: "Approved invoice",
    rule: "INV-2026-041 · 0.50 Mock USDC · Verified supplier · Nonce #41",
    expected: "SETTLED",
  },
  {
    id: "changed-address",
    num: "02",
    label: "Changed address",
    rule: "Supplier wallet swapped to unapproved destination",
    expected: "BLOCKED",
  },
  {
    id: "duplicate-invoice",
    num: "03",
    label: "Duplicate invoice",
    rule: "INV-2026-041 replayed after nonce #41 already settled",
    expected: "BLOCKED",
  },
  {
    id: "inflated-amount",
    num: "04",
    label: "Inflated amount",
    rule: "2.00 Mock USDC requested against 0.50 invoice max",
    expected: "BLOCKED",
  },
  {
    id: "new-supplier-pending",
    num: "05",
    label: "New supplier pending",
    rule: "Newly added supplier wallet still inside activation delay",
    expected: "BLOCKED",
  },
  {
    id: "wrong-cell",
    num: "06",
    label: "Wrong cell",
    rule: "Supplier Payments invoice attempted on Contractor Payroll cell",
    expected: "BLOCKED",
  },
];

function shortStr(value: string, head = 6, tail = 6) {
  if (!value || value.length <= head + tail + 3) return value;
  return `${value.slice(0, head)}…${value.slice(-tail)}`;
}

export function InvoiceMandateSection() {
  const [mandate, setMandate] = useState<InvoiceMandate | null>(null);
  const [pendingSupplier, setPendingSupplier] = useState<PendingSupplierChange | null>(null);
  const [receipt, setReceipt] = useState<MandatePassportReceipt | null>(null);
  const [activeScene, setActiveScene] = useState<InvoiceSceneId>("approved-invoice");
  const [loadingScene, setLoadingScene] = useState<InvoiceSceneId | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const [metaRes, seedRes] = await Promise.all([
          fetch("/api/invoice-mandate", { cache: "no-store" }),
          fetch("/api/invoice-mandate", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ scene: "approved-invoice" }),
          }),
        ]);
        if (!mounted) return;
        if (metaRes.ok) {
          const meta = await metaRes.json();
          setMandate(meta.mandate ?? null);
          setPendingSupplier(meta.pendingSupplier ?? null);
        }
        if (seedRes.ok) {
          const seed = await seedRes.json();
          setReceipt(seed.receipt ?? null);
        }
      } catch {
        // Non-fatal: keep page usable
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  async function runScene(scene: InvoiceSceneId) {
    setActiveScene(scene);
    setLoadingScene(scene);
    try {
      const res = await fetch("/api/invoice-mandate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scene }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.receipt) setReceipt(data.receipt);
      }
    } finally {
      setLoadingScene(null);
    }
  }

  function copyValue(key: string, value: string) {
    navigator.clipboard?.writeText(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 1500);
  }

  return (
    <section
      id="invoice-mandate"
      className="mx-auto max-w-[1280px] border-b border-[#10131A]/15 px-4 py-14 sm:px-8"
    >
      <div className="mb-8 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="font-mono text-[12px] uppercase tracking-[0.14em] text-[#B98A2F]">
            INVOICE-BOUND MANDATE
          </p>
          <h2 className="mt-2 font-serif text-[32px] leading-[1.08] tracking-[-0.02em] text-[#10131A] sm:text-[42px]">
            Other tools limit who can spend. Mandate limits what payment can exist.
          </h2>
          <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-[#10131A]/75">
            Each approved invoice is bound to a specific supplier wallet, maximum amount, treasury
            cell, expiry, and single-use nonce—paired with a pending delay on newly added supplier
            wallets.
          </p>
        </div>
      </div>

      {/* Pending supplier-change delay warning strip */}
      {pendingSupplier && (
        <div className="mb-8 border border-[#B98A2F]/50 bg-[#F4F0E6] px-4 py-3 text-[13px] text-[#10131A]">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="border border-[#B98A2F] px-1.5 py-0.5 font-mono text-[11px] uppercase tracking-wider text-[#B98A2F]">
                SUPPLIER PENDING
              </span>
              <span className="font-medium">
                {pendingSupplier.supplierName} ({shortStr(pendingSupplier.wallet)})
              </span>
              <span className="text-[#10131A]/70">
                Cannot receive payouts until activated by {pendingSupplier.requiresApprover}.
              </span>
            </div>
            <span className="font-mono text-[11px] text-[#10131A]/60">
              {pendingSupplier.delayLabel}
            </span>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Left: Committed Invoice Object + 6 Scenes */}
        <div className="lg:col-span-6">
          {mandate && (
            <div className="mb-6 border border-[#10131A]/20 bg-[#F4F0E6] p-4">
              <div className="flex items-center justify-between border-b border-[#10131A]/14 pb-2.5">
                <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#B98A2F]">
                  COMMITTED INVOICE · {mandate.invoiceId}
                </span>
                <span className="font-mono text-[11px] uppercase tracking-wider text-[#2447F9]">
                  NONCE #{mandate.nonce} · {mandate.status}
                </span>
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-[13px]">
                <div>
                  <dt className="text-[#10131A]/55">Approved supplier</dt>
                  <dd className="font-mono text-[12px] text-[#10131A]">
                    {mandate.supplierName} · {shortStr(mandate.approvedSupplierWallet)}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#10131A]/55">Max amount / Token</dt>
                  <dd className="font-mono text-[12px] text-[#10131A]">
                    {mandate.maxAmount} {mandate.token}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#10131A]/55">Treasury cell / Operator</dt>
                  <dd className="font-mono text-[12px] text-[#10131A]">
                    {mandate.treasuryCell} · {mandate.operator}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#10131A]/55">Expiry</dt>
                  <dd className="font-mono text-[12px] text-[#10131A]">
                    {mandate.expiry.slice(0, 10)} · #{mandate.expiryLedger.toLocaleString()}
                  </dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-[#10131A]/55">Invoice commitment hash (SHA-256)</dt>
                  <dd className="flex items-center gap-2 font-mono text-[12px] text-[#10131A]">
                    <span>{shortStr(mandate.invoiceHash, 12, 10)}</span>
                    <button
                      type="button"
                      onClick={() => copyValue("inv-hash", mandate.invoiceHash)}
                      className="border border-[#10131A]/20 px-1.5 py-0.5 text-[11px] hover:border-[#2447F9] hover:text-[#2447F9]"
                    >
                      {copiedKey === "inv-hash" ? "Copied" : "Copy"}
                    </button>
                  </dd>
                </div>
              </dl>
            </div>
          )}

          {/* 6 Ledger Scenes */}
          <div className="border-t border-[#10131A]/20">
            {SCENES.map((s) => {
              const isSelected = activeScene === s.id;
              const isBusy = loadingScene === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => runScene(s.id)}
                  disabled={loadingScene !== null}
                  className={`flex w-full items-center justify-between gap-3 border-b border-[#10131A]/15 px-3 py-3.5 text-left transition-colors ${
                    isSelected ? "bg-[#10131A]/[0.05]" : "hover:bg-[#10131A]/[0.03]"
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <span
                      className={`mt-0.5 font-mono text-[12px] ${
                        isSelected ? "font-semibold text-[#2447F9]" : "text-[#B98A2F]"
                      }`}
                    >
                      {s.num}
                    </span>
                    <div>
                      <div className="text-[15px] font-medium text-[#10131A]">
                        {s.label}
                        {isBusy && (
                          <span className="ml-2 font-mono text-[11px] text-[#2447F9]">
                            Checking mandate…
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-[13px] text-[#10131A]/65">{s.rule}</div>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 border px-2 py-0.5 font-mono text-[11px] uppercase tracking-wider ${
                      s.expected === "SETTLED"
                        ? "border-[#137A4A] text-[#137A4A]"
                        : "border-[#C7352B] text-[#C7352B]"
                    }`}
                  >
                    {s.expected}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: Mandate Passport Receipt */}
        <div className="lg:col-span-6">
          <div className="border border-[#10131A]/25 bg-[#F4F0E6] p-5 shadow-[4px_4px_0_rgba(16,19,26,0.08)]">
            <div className="flex items-start justify-between gap-4 border-b border-[#10131A]/15 pb-4">
              <div>
                <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#B98A2F]">
                  MANDATE PASSPORT RECEIPT
                </p>
                <h3 className="mt-1 text-[18px] font-semibold text-[#10131A]">
                  {receipt ? receipt.title : "Select a scene to inspect receipt"}
                </h3>
              </div>
              {receipt && (
                <span
                  className={`shrink-0 border-2 px-2.5 py-1 font-mono text-[12px] font-bold uppercase tracking-[0.12em] ${
                    receipt.verdict === "SETTLED"
                      ? "border-[#137A4A] text-[#137A4A]"
                      : "border-[#C7352B] text-[#C7352B]"
                  }`}
                >
                  {receipt.verdict}
                </span>
              )}
            </div>

            {receipt && (
              <>
                <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2.5 border-b border-[#10131A]/15 pb-4 text-[13px]">
                  <div>
                    <dt className="text-[#10131A]/55">Invoice ID</dt>
                    <dd className="font-mono text-[12px] text-[#10131A]">{receipt.invoiceId}</dd>
                  </div>
                  <div>
                    <dt className="text-[#10131A]/55">Amount</dt>
                    <dd className="font-mono text-[12px] text-[#10131A]">{receipt.amount}</dd>
                  </div>
                  <div>
                    <dt className="text-[#10131A]/55">Supplier</dt>
                    <dd className="font-mono text-[12px] text-[#10131A]">
                      {receipt.supplierName} ({shortStr(receipt.supplierWallet)})
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[#10131A]/55">Treasury cell / Operator</dt>
                    <dd className="font-mono text-[12px] text-[#10131A]">
                      {receipt.treasuryCell} · {receipt.operator}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[#10131A]/55">Balance before → after</dt>
                    <dd className="font-mono text-[12px] text-[#10131A]">
                      {receipt.balanceChanged
                        ? `${receipt.balanceBefore} → ${receipt.balanceAfter}`
                        : `${receipt.balanceBefore} (Balance unchanged)`}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[#10131A]/55">Evidence</dt>
                    <dd className="font-mono text-[12px]">
                      {receipt.txHash && receipt.explorerUrl ? (
                        <a
                          href={receipt.explorerUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[#2447F9] underline underline-offset-2"
                        >
                          {shortStr(receipt.txHash)} · Ledger #{receipt.ledger?.toLocaleString()}
                        </a>
                      ) : (
                        <span className="text-[#C7352B]">
                          Preflight / gate block · {receipt.errorCode ?? "BLOCKED"} · No tx hash
                        </span>
                      )}
                    </dd>
                  </div>
                </dl>

                {/* Individual checks with honest enforcement layer tags */}
                <div className="mt-4">
                  <p className="mb-2 font-mono text-[11px] uppercase tracking-[0.12em] text-[#10131A]/60">
                    VERIFICATION CHECKS
                  </p>
                  <ul className="divide-y divide-[#10131A]/10 border-t border-b border-[#10131A]/15">
                    {receipt.checks.map((c) => (
                      <li key={c.id} className="flex items-start justify-between gap-3 py-2 text-[13px]">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`font-mono text-[11px] font-semibold uppercase ${
                                c.passed ? "text-[#137A4A]" : "text-[#C7352B]"
                              }`}
                            >
                              {c.passed ? "PASS" : "FAIL"}
                            </span>
                            <span className="font-medium text-[#10131A]">{c.label}</span>
                            <span className="font-mono text-[10px] text-[#10131A]/50">
                              [{c.layer === "soroban-onchain" ? "Soroban on-chain" : "Pre-execution gate (server)"}]
                            </span>
                          </div>
                          <p className="mt-0.5 text-[12px] text-[#10131A]/70">{c.detail}</p>
                        </div>
                        {c.code && (
                          <span className="shrink-0 font-mono text-[11px] text-[#C7352B]">
                            {c.code}
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>

                <p className="mt-3 text-[12px] leading-relaxed text-[#10131A]/65">
                  {receipt.enforcementNote}
                </p>
              </>
            )}
          </div>
        </div>
      </div>

      <p className="mt-6 text-[12px] text-[#10131A]/65">
        <strong>Enforcement boundary (honest label):</strong> Recipient whitelist (
        <span className="font-mono">#3903</span>), per-payment cap (
        <span className="font-mono">#3901</span>), rolling 24h cap (
        <span className="font-mono">#3902</span>), transfer-only authority (
        <span className="font-mono">#3905</span>), expiry, and cross-cell isolation (
        <span className="font-mono">#3016</span>) are enforced on-chain by Soroban. Invoice
        commitment hash, single-use nonce replay lock, and the 30s demo supplier-change delay are
        enforced in the pre-execution mandate gate for this hackathon build.
      </p>
    </section>
  );
}
