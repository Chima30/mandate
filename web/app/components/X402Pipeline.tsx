"use client";

import { ArrowRight, CheckCircle2, FileKey2, Globe, ShieldAlert, ShieldCheck } from "lucide-react";

interface PipelineTrace {
  title: string;
  amount: string;
  status: "success" | "rejected";
  errorCode?: number | null;
  reason?: string;
  txHash?: string;
  wireTrace?: {
    credentialType: string;
    ruleId: number;
    digestHex: string;
  };
}

interface X402PipelineProps {
  latest: PipelineTrace | null;
  isBusy: boolean;
}

export function X402Pipeline({ latest, isBusy }: X402PipelineProps) {
  const stages = [
    {
      num: "01",
      label: "HTTP 402 challenge",
      detail: latest ? `${latest.amount} · stellar:testnet` : "Awaiting x402 request",
      icon: Globe,
      state: isBusy ? "active" : latest ? "done" : "idle",
    },
    {
      num: "02",
      label: "v0.8.0 auth digest",
      detail: latest?.wireTrace
        ? `${latest.wireTrace.digestHex.slice(0, 12)}… · Rule #${latest.wireTrace.ruleId}`
        : "AuthDigestPreimage",
      icon: FileKey2,
      state: isBusy ? "active" : latest?.wireTrace ? "done" : "idle",
    },
    {
      num: "03",
      label: "MandatePolicy.enforce",
      detail:
        latest?.status === "rejected"
          ? latest.errorCode
            ? `Rejected #${latest.errorCode}`
            : "Rejected on-chain"
          : latest?.status === "success"
            ? "Caps & whitelist passed"
            : "Per-tx · 24h · Whitelist",
      icon: latest?.status === "rejected" ? ShieldAlert : ShieldCheck,
      state: isBusy
        ? "active"
        : latest?.status === "rejected"
          ? "error"
          : latest?.status === "success"
            ? "done"
            : "idle",
    },
    {
      num: "04",
      label: "On-chain settlement",
      detail:
        latest?.status === "success"
          ? latest.txHash
            ? `200 OK · ${latest.txHash.slice(0, 10)}…`
            : "200 OK · Verified"
          : latest?.status === "rejected"
            ? "Blocked before settlement"
            : "Soroban finality (~5s)",
      icon: CheckCircle2,
      state: isBusy
        ? "active"
        : latest?.status === "success"
          ? "done"
          : latest?.status === "rejected"
            ? "skipped"
            : "idle",
    },
  ] as const;

  return (
    <div className="rounded-2xl border border-slate-900/10 bg-white p-5">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-sm font-medium text-slate-900">
            Live x402 authorization pipeline
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            {isBusy
              ? "Simulating Soroban __check_auth and MandatePolicy.enforce on Stellar Testnet"
              : latest
                ? `Last run: ${latest.title} — ${latest.reason || latest.status}`
                : "Trigger an autonomous task or scenario below to trace each cryptographic stage"}
          </p>
        </div>
        <span className="font-mono text-[11px] text-slate-400">
          preimage-v1 · Protocol 28
        </span>
      </div>

      <div className="mt-4 grid gap-3 md:grid-cols-4">
        {stages.map((s, idx) => {
          const Icon = s.icon;
          const borderClass =
            s.state === "done"
              ? "border-teal-600/30 bg-teal-50/40"
              : s.state === "error"
                ? "border-rose-500/40 bg-rose-50/50"
                : s.state === "active"
                  ? "border-slate-900/30 bg-slate-50"
                  : "border-slate-200 bg-slate-50/40";

          const iconClass =
            s.state === "done"
              ? "text-teal-700"
              : s.state === "error"
                ? "text-rose-600"
                : "text-slate-400";

          return (
            <div key={s.num} className="relative flex items-center">
              <div className={`w-full rounded-xl border p-3.5 transition-colors ${borderClass}`}>
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[11px] text-slate-400">{s.num}</span>
                  <Icon className={`h-4 w-4 ${iconClass}`} strokeWidth={1.6} />
                </div>
                <div className="mt-2 text-xs font-medium text-slate-900">{s.label}</div>
                <div className="mt-0.5 truncate font-mono text-[11px] text-slate-500">
                  {s.detail}
                </div>
              </div>
              {idx < stages.length - 1 && (
                <ArrowRight
                  className="mx-1 hidden h-3.5 w-3.5 shrink-0 text-slate-300 md:block"
                  strokeWidth={1.6}
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
