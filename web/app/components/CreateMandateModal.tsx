"use client";

import { useState } from "react";
import { Plus, X } from "lucide-react";

interface CreateMandateModalProps {
  open: boolean;
  defaultMerchant: string;
  busy: boolean;
  onClose: () => void;
  onSubmit: (payload: {
    role: string;
    maxPerTxUsdc: number;
    maxPerPeriodUsdc: number;
    validForHours: number;
    allowedRecipients: string[];
  }) => Promise<void>;
}

export function CreateMandateModal({
  open,
  defaultMerchant,
  busy,
  onClose,
  onSubmit,
}: CreateMandateModalProps) {
  const [name, setName] = useState("research-agent");
  const [maxPerTx, setMaxPerTx] = useState("0.5");
  const [maxPerPeriod, setMaxPerPeriod] = useState("2");
  const [validHours, setValidHours] = useState("24");
  const [whitelist, setWhitelist] = useState(defaultMerchant);

  if (!open) return null;

  async function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    const recipients = whitelist
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    await onSubmit({
      role: name.trim().toLowerCase().replace(/[^a-z0-9-_]/g, "-") || "custom-agent",
      maxPerTxUsdc: Number(maxPerTx),
      maxPerPeriodUsdc: Number(maxPerPeriod),
      validForHours: Number(validHours),
      allowedRecipients: recipients.length > 0 ? recipients : [defaultMerchant],
    });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Create new operator mandate
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Owner Rule #0 pre-commits payee whitelist, caps, and expiry on Stellar Testnet
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" strokeWidth={1.6} />
          </button>
        </div>

        <form onSubmit={handleFormSubmit} className="mt-5 space-y-4 text-xs">
          <div>
            <label className="block font-medium text-slate-700">Agent mandate name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. research-agent, trading-bot"
              className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none"
              required
            />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block font-medium text-slate-700">Max / tx (USDC)</label>
              <input
                type="number"
                step="0.1"
                min="0.1"
                value={maxPerTx}
                onChange={(e) => setMaxPerTx(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono tabular-nums"
                required
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700">24h cap (USDC)</label>
              <input
                type="number"
                step="0.5"
                min="0.5"
                value={maxPerPeriod}
                onChange={(e) => setMaxPerPeriod(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono tabular-nums"
                required
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700">Expiry (hrs)</label>
              <input
                type="number"
                min="1"
                max="720"
                value={validHours}
                onChange={(e) => setValidHours(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono tabular-nums"
                required
              />
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-700">
              Whitelisted recipients (comma-separated Stellar addresses)
            </label>
            <input
              type="text"
              value={whitelist}
              onChange={(e) => setWhitelist(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-[11px]"
              required
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#111318] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={1.8} />
              <span>{busy ? "Installing on Testnet…" : "Install mandate on-chain"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
