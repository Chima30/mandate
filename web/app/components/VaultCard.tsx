"use client";

import { useState } from "react";
import { Check, Copy, ExternalLink, ShieldCheck } from "lucide-react";

interface VaultCardProps {
  balance: string;
  smartAccountId: string;
  explorerUrl: string;
  currentLedger: number;
  ownerActive: boolean;
  agentStatus: "Active" | "Revoked" | "Expired";
  agentRuleId: number | null;
}

function shortAddr(addr: string): string {
  if (!addr || addr.length < 14) return addr;
  return `${addr.slice(0, 8)}…${addr.slice(-6)}`;
}

export function VaultCard({
  balance,
  smartAccountId,
  explorerUrl,
  currentLedger,
  ownerActive,
  agentStatus,
  agentRuleId,
}: VaultCardProps) {
  const [copied, setCopied] = useState(false);

  function copyAddress() {
    navigator.clipboard.writeText(smartAccountId);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  }

  return (
    <div className="flex flex-col justify-between rounded-2xl border border-[#23262f] bg-[#111318] p-5 text-white">
      {/* Top Row: Chip + Network */}
      <div className="flex items-start justify-between">
        <div className="flex items-center gap-3">
          {/* Hardware security chip sigil */}
          <svg
            width="36"
            height="28"
            viewBox="0 0 36 28"
            fill="none"
            className="shrink-0"
            aria-hidden="true"
          >
            <rect
              x="0.75"
              y="0.75"
              width="34.5"
              height="26.5"
              rx="4.5"
              fill="#1b1e26"
              stroke="#343946"
              strokeWidth="1.5"
            />
            <path
              d="M12 1V27M24 1V27M1 10H12M24 10H35M1 18H12M24 18H35"
              stroke="#343946"
              strokeWidth="1.2"
            />
            <rect x="14.5" y="9.5" width="7" height="9" rx="1.5" fill="#0d9488" />
          </svg>
          <div>
            <div className="text-xs font-medium text-slate-300">Mandate Vault</div>
            <div className="font-mono text-[11px] text-slate-500">
              stellar-accounts v0.8.0
            </div>
          </div>
        </div>

        <a
          href={explorerUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 rounded-md border border-[#282c37] bg-[#181b23] px-2.5 py-1 text-[11px] font-medium text-slate-300 transition-colors hover:border-slate-500 hover:text-white"
        >
          <span>Explorer</span>
          <ExternalLink className="h-3 w-3" strokeWidth={1.6} />
        </a>
      </div>

      {/* Center: Balance */}
      <div className="my-5">
        <div className="flex items-center justify-between text-xs text-slate-400">
          <span>Treasury operating float</span>
          <span className="rounded bg-[#1b1f2a] px-2 py-0.5 font-mono text-[10px] text-amber-300">
            Mock USDC (testnet)
          </span>
        </div>
        <div className="mt-1.5 font-mono text-2xl font-medium tracking-tight tabular-nums text-white sm:text-3xl">
          {balance}
        </div>
        <div className="mt-2 flex items-center gap-2">
          <span className="font-mono text-xs text-slate-400">
            {shortAddr(smartAccountId)}
          </span>
          <button
            type="button"
            onClick={copyAddress}
            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-slate-400 transition-colors hover:bg-[#1e222d] hover:text-slate-200"
            title="Copy smart account contract ID"
          >
            {copied ? (
              <>
                <Check className="h-3 w-3 text-teal-400" strokeWidth={1.8} />
                <span className="text-teal-400">Copied</span>
              </>
            ) : (
              <>
                <Copy className="h-3 w-3" strokeWidth={1.6} />
                <span>Copy</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Bottom: Rule Status Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#22252f] pt-4 text-xs">
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5 text-slate-300">
            <ShieldCheck className="h-3.5 w-3.5 text-teal-400" strokeWidth={1.6} />
            Owner #0 {ownerActive ? "active" : "inactive"}
          </span>
          <span className="inline-flex items-center gap-1.5 text-slate-300">
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                agentStatus === "Active"
                  ? "bg-teal-400"
                  : agentStatus === "Expired"
                    ? "bg-amber-400"
                    : "bg-rose-400"
              }`}
            />
            Agent {agentRuleId !== null ? `#${agentRuleId}` : ""} · {agentStatus}
          </span>
        </div>
        <span className="font-mono text-[11px] tabular-nums text-slate-500">
          Ledger #{currentLedger.toLocaleString()}
        </span>
      </div>
    </div>
  );
}
