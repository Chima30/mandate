"use client";

import { useState } from "react";
import { Wallet } from "lucide-react";

declare global {
  interface Window {
    freighterApi?: {
      isConnected?: () => Promise<boolean>;
      requestAccess?: () => Promise<{ address?: string; error?: string } | string>;
      getPublicKey?: () => Promise<string>;
    };
  }
}

function shortAddr(addr: string): string {
  if (!addr || addr.length < 14) return addr;
  return `${addr.slice(0, 5)}…${addr.slice(-5)}`;
}

export function FreighterConnect() {
  const [connectedAddr, setConnectedAddr] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  async function handleConnect() {
    setNote(null);
    const api = typeof window !== "undefined" ? window.freighterApi : undefined;
    if (!api) {
      setNote("Freighter not detected · Using Testnet demo owner");
      return;
    }
    try {
      if (api.requestAccess) {
        const res = await api.requestAccess();
        const addr = typeof res === "string" ? res : res?.address;
        if (addr) {
          setConnectedAddr(addr);
          return;
        }
      }
      if (api.getPublicKey) {
        const pk = await api.getPublicKey();
        if (pk) {
          setConnectedAddr(pk);
          return;
        }
      }
      setNote("Wallet access declined · Using Testnet demo owner");
    } catch {
      setNote("Could not connect · Using Testnet demo owner");
    }
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-slate-700">Owner signer</span>
        <span className="inline-flex items-center gap-1 text-[11px] text-teal-700">
          <span className="h-1.5 w-1.5 rounded-full bg-teal-600" />
          {connectedAddr ? "Freighter" : "Demo key"}
        </span>
      </div>

      {connectedAddr ? (
        <div className="mt-2 flex items-center justify-between">
          <span className="font-mono text-[11px] text-slate-600">
            {shortAddr(connectedAddr)}
          </span>
          <button
            type="button"
            onClick={() => setConnectedAddr(null)}
            className="text-[11px] font-medium text-slate-500 hover:text-slate-800"
          >
            Disconnect
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={handleConnect}
          className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100"
        >
          <Wallet className="h-3.5 w-3.5 text-slate-500" strokeWidth={1.6} />
          <span>Connect Freighter</span>
        </button>
      )}

      {note && <p className="mt-1.5 text-[11px] leading-snug text-slate-500">{note}</p>}
    </div>
  );
}
