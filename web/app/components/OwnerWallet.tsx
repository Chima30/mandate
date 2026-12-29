"use client";

import React, { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Check, ChevronDown, Copy, LogOut } from "lucide-react";
import { MandateSeal } from "./MandateMotif";

const TESTNET_PASSPHRASE = "Test SDF Network ; September 2015";

interface FreighterWindowApi {
  isConnected?: () => Promise<boolean | { isConnected?: boolean }>;
  requestAccess?: () => Promise<{ address?: string; error?: string } | string>;
  getAddress?: () => Promise<{ address?: string; error?: string } | string>;
  getPublicKey?: () => Promise<string>;
  getNetwork?: () => Promise<{ network?: string; networkPassphrase?: string } | string>;
  getNetworkDetails?: () => Promise<{ network?: string; networkPassphrase?: string }>;
  signTransaction?: (
    xdr: string,
    opts?: { networkPassphrase?: string; address?: string; network?: string }
  ) => Promise<{ signedTxXdr?: string; error?: string } | string>;
}

function getFreighterApi(): FreighterWindowApi | undefined {
  if (typeof window === "undefined") return undefined;
  return (window as unknown as { freighterApi?: FreighterWindowApi }).freighterApi;
}

export type WalletStatus =
  | "disconnected"
  | "connecting"
  | "not-installed"
  | "locked"
  | "rejected"
  | "wrong-network"
  | "connected";

export interface OwnerWalletState {
  status: WalletStatus;
  address: string | null;
  networkName: string | null;
  networkPassphrase: string | null;
  message: string | null;
  connect: () => Promise<void>;
  disconnect: () => void;
  signXdr: (unsignedXdr: string) => Promise<string>;
}

function shortAddr(addr: string): string {
  if (!addr || addr.length <= 14) return addr;
  return `${addr.slice(0, 5)}...${addr.slice(-5)}`;
}

function isStellarGKey(v: string): boolean {
  return /^G[A-Z2-7]{55}$/.test(v.trim());
}

export function useOwnerWallet(): OwnerWalletState {
  const [status, setStatus] = useState<WalletStatus>("disconnected");
  const [address, setAddress] = useState<string | null>(null);
  const [networkName, setNetworkName] = useState<string | null>(null);
  const [networkPassphrase, setNetworkPassphrase] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const checkNetwork = async (api: FreighterWindowApi) => {
    try {
      if (api.getNetworkDetails) {
        const d = await api.getNetworkDetails();
        return {
          name: d?.network || "Unknown",
          passphrase: d?.networkPassphrase || "",
        };
      }
      if (api.getNetwork) {
        const n = await api.getNetwork();
        if (typeof n === "string") {
          return {
            name: n,
            passphrase: n.toUpperCase() === "TESTNET" ? TESTNET_PASSPHRASE : "",
          };
        }
        return {
          name: n?.network || "Unknown",
          passphrase: n?.networkPassphrase || "",
        };
      }
    } catch {
      // ignore
    }
    return { name: "Unknown", passphrase: "" };
  };

  const connect = async () => {
    setMessage(null);
    const api = getFreighterApi();
    if (!api) {
      setStatus("not-installed");
      setMessage(
        "Freighter browser extension not detected. Install Freighter or continue using the demo without a wallet."
      );
      return;
    }

    setStatus("connecting");
    try {
      let addr = "";
      if (api.requestAccess) {
        const res = await api.requestAccess();
        if (typeof res === "string") {
          addr = res;
        } else if (res?.error) {
          const errText = String(res.error);
          if (/declin|reject|cancel|denied/i.test(errText)) {
            setStatus("rejected");
            setMessage("Connection declined in Freighter. Demo payouts still work without a wallet.");
            return;
          }
          setStatus("locked");
          setMessage("Freighter appears locked. Unlock Freighter and try again.");
          return;
        } else if (res?.address) {
          addr = res.address;
        }
      } else if (api.getPublicKey) {
        addr = await api.getPublicKey();
      }

      if (!addr) {
        setStatus("locked");
        setMessage("Freighter is locked or returned no address. Unlock Freighter and try again.");
        return;
      }

      const net = await checkNetwork(api);
      setAddress(addr);
      setNetworkName(net.name);
      setNetworkPassphrase(net.passphrase);

      const isTestnet =
        net.passphrase === TESTNET_PASSPHRASE || net.name.toUpperCase() === "TESTNET";

      if (!isTestnet) {
        setStatus("wrong-network");
        setMessage(
          `Freighter is set to ${net.name || "another network"}. Switch Freighter to Stellar Testnet before signing.`
        );
        return;
      }

      setStatus("connected");
      setMessage(null);
    } catch (err) {
      const text = err instanceof Error ? err.message : String(err);
      if (/declin|reject|cancel|denied/i.test(text)) {
        setStatus("rejected");
        setMessage("Connection declined in Freighter. Demo payouts still work without a wallet.");
      } else {
        setStatus("locked");
        setMessage("Could not connect to Freighter. Ensure it is unlocked and try again.");
      }
    }
  };

  const disconnect = () => {
    setStatus("disconnected");
    setAddress(null);
    setNetworkName(null);
    setNetworkPassphrase(null);
    setMessage(null);
  };

  const signXdr = async (unsignedXdr: string): Promise<string> => {
    const api = getFreighterApi();
    if (!api || !api.signTransaction || !address) {
      throw new Error("Freighter wallet is not connected.");
    }
    const net = await checkNetwork(api);
    const isTestnet =
      net.passphrase === TESTNET_PASSPHRASE || net.name.toUpperCase() === "TESTNET";
    if (!isTestnet) {
      setStatus("wrong-network");
      setMessage("Switch Freighter to Stellar Testnet before signing.");
      throw new Error("Wrong network: switch Freighter to Stellar Testnet.");
    }

    const res = await api.signTransaction(unsignedXdr, {
      networkPassphrase: TESTNET_PASSPHRASE,
      address,
      network: "TESTNET",
    });

    if (typeof res === "string") {
      if (!res) throw new Error("Signature cancelled in Freighter.");
      return res;
    }
    if (res?.error) {
      throw new Error(
        /declin|reject|cancel/i.test(res.error)
          ? "Signature declined in Freighter."
          : "Freighter could not sign the transaction."
      );
    }
    if (!res?.signedTxXdr) {
      throw new Error("Freighter did not return a signed transaction.");
    }
    return res.signedTxXdr;
  };

  return {
    status,
    address,
    networkName,
    networkPassphrase,
    message,
    connect,
    disconnect,
    signXdr,
  };
}

/**
 * Header right-side button (placed before Demo menu).
 * Rectangular hairline button matching Signed-in-Advance identity.
 */
export function HeaderOwnerWallet({ wallet }: { wallet: OwnerWalletState }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  if (wallet.address && (wallet.status === "connected" || wallet.status === "wrong-network")) {
    const wrongNet = wallet.status === "wrong-network";
    return (
      <div className="relative" ref={menuRef}>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="inline-flex h-9 items-center gap-2 rounded-[2px] border border-[#10131A]/35 bg-[#FAF7F0] px-2.5 text-xs text-[#10131A] transition-colors duration-150 hover:border-[#10131A]"
        >
          <span
            className={`h-2 w-2 rounded-full ${wrongNet ? "bg-[#C7352B]" : "bg-[#137A4A]"}`}
          />
          <span className="font-mono">{shortAddr(wallet.address)}</span>
          <ChevronDown className="h-3.5 w-3.5 text-[#10131A]/60" />
        </button>

        {open && (
          <div className="absolute right-0 mt-1.5 w-60 rounded-[2px] border border-[#10131A] bg-[#FAF7F0] p-1.5 shadow-[4px_4px_0_0_#10131A]">
            <div className="border-b border-[#10131A]/12 px-3 py-2 text-xs">
              <div className="font-mono text-[#10131A]">{shortAddr(wallet.address)}</div>
              <div className={`mt-0.5 ${wrongNet ? "text-[#C7352B]" : "text-[#137A4A]"}`}>
                {wrongNet ? "Switch Freighter to Stellar Testnet" : "Freighter · Stellar Testnet"}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard.writeText(wallet.address!);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
              className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-[#10131A] hover:bg-[#10131A]/5"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-[#137A4A]" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>Copy address</span>
                </>
              )}
            </button>
            <a
              href={`https://stellar.expert/explorer/testnet/account/${wallet.address}`}
              target="_blank"
              rel="noreferrer"
              onClick={() => setOpen(false)}
              className="flex w-full items-center justify-between px-3 py-2 text-xs text-[#10131A] hover:bg-[#10131A]/5"
            >
              <span>View explorer</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </a>
            <button
              type="button"
              onClick={() => {
                wallet.disconnect();
                setOpen(false);
              }}
              className="flex w-full items-center gap-2 border-t border-[#10131A]/12 px-3 py-2 text-left text-xs text-[#C7352B] hover:bg-[#C7352B]/5"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Disconnect</span>
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => void wallet.connect()}
      disabled={wallet.status === "connecting"}
      className="inline-flex h-9 items-center gap-1.5 rounded-[2px] border border-[#10131A]/30 bg-[#FAF7F0] px-2.5 text-xs font-medium text-[#10131A] transition-colors duration-150 hover:border-[#10131A] disabled:opacity-50 sm:px-3"
    >
      <span className="hidden sm:inline">
        {wallet.status === "connecting" ? "Connecting..." : "Connect owner wallet"}
      </span>
      <span className="sm:hidden">
        {wallet.status === "connecting" ? "..." : "Wallet"}
      </span>
    </button>
  );
}

/**
 * Signed Owner Instrument inside Owner Admin section:
 * Optional Freighter wallet connection + real MandateFactory::deploy_cell signing flow.
 */
export function OwnerWalletInstrument({
  wallet,
  defaultSupplier,
  onCellDeployed,
}: {
  wallet: OwnerWalletState;
  defaultSupplier: string;
  onCellDeployed?: () => void;
}) {
  const [cellName, setCellName] = useState("Operations Vendors");
  const [supplierAddress, setSupplierAddress] = useState(defaultSupplier);
  const [operatorAddress, setOperatorAddress] = useState("");
  const [maxPerTxUsdc, setMaxPerTxUsdc] = useState("1");
  const [maxPerPeriodUsdc, setMaxPerPeriodUsdc] = useState("5");
  const [expiryDays, setExpiryDays] = useState("30");

  const [step, setStep] = useState<"form" | "review" | "signing" | "done">("form");
  const [prepared, setPrepared] = useState<{
    xdr: string;
    validUntil: number;
    factoryId: string;
    summary: {
      cellName: string;
      ownerAddress: string;
      operatorAddress: string;
      supplierAddress: string;
      maxPerTxUsdc: number;
      maxPerPeriodUsdc: number;
      expiryDays: number;
      validUntil: number;
    };
  } | null>(null);
  const [deployed, setDeployed] = useState<{
    cellContractId: string | null;
    cellExplorerUrl: string | null;
    txHash: string;
    txExplorerUrl: string;
  } | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (defaultSupplier && !supplierAddress) {
      setSupplierAddress(defaultSupplier);
    }
  }, [defaultSupplier, supplierAddress]);

  const sameAsOwner =
    Boolean(wallet.address) &&
    operatorAddress.trim().length > 0 &&
    operatorAddress.trim() === wallet.address;

  const handlePrepare = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!wallet.address || wallet.status !== "connected") {
      setFormError("Connect Freighter on Stellar Testnet first.");
      return;
    }
    const perTx = Number(maxPerTxUsdc);
    const perPeriod = Number(maxPerPeriodUsdc);
    const days = Number(expiryDays);

    if (cellName.trim().length < 2) {
      setFormError("Enter a cell name (at least 2 characters).");
      return;
    }
    if (!isStellarGKey(supplierAddress)) {
      setFormError("Approved supplier must be a valid Stellar public key (G...).");
      return;
    }
    if (!isStellarGKey(operatorAddress)) {
      setFormError("Operator public key must be a valid Stellar public key (G...).");
      return;
    }
    if (!Number.isFinite(perTx) || perTx <= 0) {
      setFormError("Per-payment cap must be a positive number.");
      return;
    }
    if (!Number.isFinite(perPeriod) || perPeriod < perTx) {
      setFormError("24-hour cap must be greater than or equal to the per-payment cap.");
      return;
    }
    if (!Number.isFinite(days) || days < 1) {
      setFormError("Expiry must be at least 1 day in the future.");
      return;
    }

    setBusy(true);
    try {
      const res = await fetch("/api/factory/prepare-cell", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ownerAddress: wallet.address,
          operatorAddress: operatorAddress.trim(),
          supplierAddress: supplierAddress.trim(),
          cellName: cellName.trim(),
          maxPerTxUsdc: perTx,
          maxPerPeriodUsdc: perPeriod,
          expiryDays: days,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFormError(data.error || "Could not prepare deployment transaction.");
        return;
      }
      setPrepared(data);
      setStep("review");
    } catch {
      setFormError("Network error while preparing cell deployment.");
    } finally {
      setBusy(false);
    }
  };

  const handleSignAndDeploy = async () => {
    if (!prepared) return;
    setFormError(null);
    setStep("signing");
    try {
      const signedXdr = await wallet.signXdr(prepared.xdr);
      const res = await fetch("/api/factory/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ signedXdr }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setFormError(data.error || "Stellar Testnet rejected the signed transaction.");
        setStep("review");
        return;
      }
      setDeployed(data);
      setStep("done");
      onCellDeployed?.();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Signing cancelled or failed.");
      setStep("review");
    }
  };

  return (
    <div className="mt-5 border border-[#10131A]/20 bg-[#FAF7F0] p-5">
      <div className="flex flex-col justify-between gap-3 border-b border-[#10131A]/15 pb-4 sm:flex-row sm:items-start">
        <div className="flex items-start gap-3">
          <MandateSeal className="mt-0.5 h-5 w-5 shrink-0" strokeColor="#10131A" accentColor="#B98A2F" />
          <div>
            <div className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#8C651B]">
              OPTIONAL OWNER WALLET
            </div>
            <p className="mt-1 text-sm text-[#10131A]">
              Optional. Demo payouts work without a wallet. Connect Freighter on Stellar Testnet to
              sign your own mandate.
            </p>
            <p className="mt-1 text-xs text-[#10131A]/65">
              Owner key stays in your wallet. Mandate never asks for your seed phrase.
            </p>
          </div>
        </div>

        {wallet.status !== "connected" && (
          <button
            type="button"
            onClick={() => void wallet.connect()}
            disabled={wallet.status === "connecting"}
            className="min-h-[44px] shrink-0 rounded-[2px] border border-[#10131A] bg-[#F4F0E6] px-4 text-xs font-medium text-[#10131A] transition-colors duration-150 hover:bg-[#10131A] hover:text-[#F4F0E6] disabled:opacity-50"
          >
            {wallet.status === "connecting" ? "Connecting..." : "Connect owner wallet"}
          </button>
        )}
      </div>

      {wallet.message && (
        <div className="mt-3 border-l-2 border-[#B98A2F] pl-3 text-xs text-[#10131A]/85">
          {wallet.message}
        </div>
      )}

      {wallet.status === "connected" && wallet.address && (
        <div className="mt-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-[#137A4A]" />
              <span className="text-[#10131A]/70">Connected owner:</span>
              <span className="font-mono text-[#10131A]">{shortAddr(wallet.address)}</span>
              <span className="text-[#137A4A]">· Stellar Testnet</span>
            </div>
            <button
              type="button"
              onClick={wallet.disconnect}
              className="text-xs text-[#C7352B] hover:underline"
            >
              Disconnect
            </button>
          </div>

          {step === "form" && (
            <form onSubmit={(e) => void handlePrepare(e)} className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-[#10131A]/75">
                    Treasury cell name
                  </label>
                  <input
                    type="text"
                    value={cellName}
                    onChange={(e) => setCellName(e.target.value)}
                    placeholder="e.g. Operations Vendors"
                    className="mt-1 h-10 w-full rounded-[2px] border border-[#10131A]/30 bg-white px-3 text-sm text-[#10131A]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#10131A]/75">
                    Approved supplier address (G...)
                  </label>
                  <input
                    type="text"
                    value={supplierAddress}
                    onChange={(e) => setSupplierAddress(e.target.value)}
                    placeholder="G..."
                    className="mt-1 h-10 w-full rounded-[2px] border border-[#10131A]/30 bg-white px-3 font-mono text-xs text-[#10131A]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-[#10131A]/75">
                    Scoped operator public key (G...)
                  </label>
                  <input
                    type="text"
                    value={operatorAddress}
                    onChange={(e) => setOperatorAddress(e.target.value)}
                    placeholder="G... (separate key from owner)"
                    className="mt-1 h-10 w-full rounded-[2px] border border-[#10131A]/30 bg-white px-3 font-mono text-xs text-[#10131A]"
                  />
                  {sameAsOwner && (
                    <p className="mt-1 text-xs text-[#C7352B]">
                      Warning: operator public key matches your owner address. Use a separate
                      operator key so owner custody remains cold.
                    </p>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#10131A]/75">
                    Per-payment cap (Mock USDC)
                  </label>
                  <input
                    type="number"
                    min="0.1"
                    step="0.1"
                    value={maxPerTxUsdc}
                    onChange={(e) => setMaxPerTxUsdc(e.target.value)}
                    className="mt-1 h-10 w-full rounded-[2px] border border-[#10131A]/30 bg-white px-3 font-mono text-sm text-[#10131A]"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#10131A]/75">
                      24-hour cap
                    </label>
                    <input
                      type="number"
                      min="0.1"
                      step="0.5"
                      value={maxPerPeriodUsdc}
                      onChange={(e) => setMaxPerPeriodUsdc(e.target.value)}
                      className="mt-1 h-10 w-full rounded-[2px] border border-[#10131A]/30 bg-white px-3 font-mono text-sm text-[#10131A]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#10131A]/75">
                      Expiry (days)
                    </label>
                    <input
                      type="number"
                      min="1"
                      max="365"
                      value={expiryDays}
                      onChange={(e) => setExpiryDays(e.target.value)}
                      className="mt-1 h-10 w-full rounded-[2px] border border-[#10131A]/30 bg-white px-3 font-mono text-sm text-[#10131A]"
                    />
                  </div>
                </div>
              </div>

              {formError && <p className="text-xs text-[#C7352B]">{formError}</p>}

              <button
                type="submit"
                disabled={busy}
                className="min-h-[44px] rounded-[2px] bg-[#2447F9] px-5 text-sm font-medium text-white transition-colors duration-150 hover:bg-[#1a37cc] disabled:opacity-50"
              >
                {busy ? "Preparing Soroban transaction..." : "Review signed mandate instrument"}
              </button>
            </form>
          )}

          {(step === "review" || step === "signing") && prepared && (
            <div className="border border-[#10131A] bg-white p-4">
              <div className="flex items-center justify-between border-b border-[#10131A]/15 pb-3">
                <span className="font-mono text-xs uppercase tracking-[0.12em] text-[#8C651B]">
                  TRANSACTION SUMMARY · MANDATE FACTORY
                </span>
                <span className="font-mono text-xs text-[#137A4A]">Stellar Testnet</span>
              </div>
              <dl className="mt-3 divide-y divide-[#10131A]/10 text-xs">
                <div className="flex justify-between py-2">
                  <dt className="text-[#10131A]/60">Cell name</dt>
                  <dd className="font-medium text-[#10131A]">{prepared.summary.cellName}</dd>
                </div>
                <div className="flex justify-between py-2">
                  <dt className="text-[#10131A]/60">Owner (Rule #0)</dt>
                  <dd className="font-mono text-[#10131A]">
                    {shortAddr(prepared.summary.ownerAddress)}
                  </dd>
                </div>
                <div className="flex justify-between py-2">
                  <dt className="text-[#10131A]/60">Operator (Rule #1)</dt>
                  <dd className="font-mono text-[#10131A]">
                    {shortAddr(prepared.summary.operatorAddress)}
                  </dd>
                </div>
                <div className="flex justify-between py-2">
                  <dt className="text-[#10131A]/60">Approved supplier</dt>
                  <dd className="font-mono text-[#10131A]">
                    {shortAddr(prepared.summary.supplierAddress)}
                  </dd>
                </div>
                <div className="flex justify-between py-2">
                  <dt className="text-[#10131A]/60">Caps &amp; authority</dt>
                  <dd className="font-mono text-[#10131A]">
                    {prepared.summary.maxPerTxUsdc}/tx · {prepared.summary.maxPerPeriodUsdc}/24h ·
                    Transfer only
                  </dd>
                </div>
                <div className="flex justify-between py-2">
                  <dt className="text-[#10131A]/60">Expiry</dt>
                  <dd className="font-mono text-[#10131A]">
                    {prepared.summary.expiryDays} days (Ledger #
                    {prepared.summary.validUntil.toLocaleString()})
                  </dd>
                </div>
              </dl>

              {formError && <p className="mt-3 text-xs text-[#C7352B]">{formError}</p>}

              <div className="mt-4 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={step === "signing"}
                  onClick={() => void handleSignAndDeploy()}
                  className="min-h-[44px] rounded-[2px] bg-[#2447F9] px-5 text-sm font-medium text-white disabled:opacity-50"
                >
                  {step === "signing"
                    ? "Confirm signature in Freighter..."
                    : "Sign & deploy cell in Freighter"}
                </button>
                <button
                  type="button"
                  disabled={step === "signing"}
                  onClick={() => setStep("form")}
                  className="min-h-[44px] rounded-[2px] border border-[#10131A]/30 px-4 text-xs font-medium text-[#10131A]"
                >
                  Edit clauses
                </button>
              </div>
            </div>
          )}

          {step === "done" && deployed && (
            <div className="border border-[#137A4A] bg-[#137A4A]/5 p-4 text-sm">
              <div className="font-mono text-xs font-semibold uppercase tracking-[0.1em] text-[#137A4A]">
                TREASURY CELL DEPLOYED ON STELLAR TESTNET
              </div>
              <dl className="mt-3 space-y-2 text-xs">
                {deployed.cellContractId && (
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-[#10131A]/65">New cell contract</dt>
                    <dd>
                      <a
                        href={deployed.cellExplorerUrl || "#"}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-mono text-[#2447F9] hover:underline"
                      >
                        {shortAddr(deployed.cellContractId)}
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      </a>
                    </dd>
                  </div>
                )}
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-[#10131A]/65">Transaction hash</dt>
                  <dd>
                    <a
                      href={deployed.txExplorerUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-mono text-[#2447F9] hover:underline"
                    >
                      {shortAddr(deployed.txHash)}
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </a>
                  </dd>
                </div>
              </dl>
              <button
                type="button"
                onClick={() => {
                  setDeployed(null);
                  setPrepared(null);
                  setStep("form");
                }}
                className="mt-4 text-xs font-medium text-[#10131A] underline underline-offset-4"
              >
                Deploy another treasury cell
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
