"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Lock,
  Play,
  Plus,
  Power,
  RefreshCw,
  RotateCcw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Unlock,
  Wallet,
} from "lucide-react";
import { VaultCard } from "./components/VaultCard";
import { CreateMandateModal } from "./components/CreateMandateModal";

interface PolicyView {
  maxPerTx: string;
  maxPerTxUsdc: number;
  maxPerPeriod: string;
  maxPerPeriodUsdc: number;
  periodLedgers: number;
  spentInWindow: string;
  remainingInWindow: string;
  spentStroops: string;
  maxPeriodStroops: string;
  allowedRecipients: string[];
  validUntil: number | null;
  revoked: boolean;
  isExpired: boolean;
}

interface FleetAgentView {
  role: string;
  label: string;
  publicKey: string;
  ruleId: number | null;
  status: "Active" | "Revoked" | "Expired";
  policy: PolicyView | null;
}

interface StatusResponse {
  smartAccountId: string;
  smartAccountExplorerUrl: string;
  policyId: string;
  tokenId: string;
  merchantAddress: string;
  untrustedMerchantAddress: string;
  balance: string;
  currentLedger: number;
  ownerActive: boolean;
  ownerPublicKey: string;
  agentPublicKey: string;
  agentRuleId: number | null;
  agentStatus: "Active" | "Revoked" | "Expired";
  policy: PolicyView | null;
  fleet: FleetAgentView[];
  error?: string;
}

interface WireTrace {
  scheme: string;
  credentialType: string;
  ruleId: number;
  contractId: string;
  fnName: string;
  expirationLedger: number;
  digestHex: string;
}

interface SceneResult {
  id: string;
  scene: string;
  intent: string;
  operator: string;
  recipient: string;
  amount: string;
  policyChecks: string[];
  decision: "settled" | "blocked";
  evidenceType: "on-chain-tx" | "on-chain-simulation";
  fundsMoved: boolean;
  balanceBefore?: string;
  balanceAfter?: string;
  errorCode?: number | null;
  reason: string;
  txHash?: string;
  explorerUrl?: string;
  wireTrace?: WireTrace;
  timestamp: string;
}

interface OnChainAuditEvent {
  id: string;
  ledger: number;
  timestamp: string;
  type: "enforced" | "installed" | "uninstalled";
  ruleId: number;
  recipient?: string;
  amount?: string;
  totalSpentInPeriod?: string;
  maxPerTx?: string;
  maxPerPeriod?: string;
  txHash: string;
  explorerUrl: string;
}

function shortAddr(addr: string): string {
  if (!addr || addr.length < 14) return addr;
  return `${addr.slice(0, 6)}…${addr.slice(-6)}`;
}

const DEMO_SCENES = [
  {
    id: "legitimate",
    num: "01",
    title: "Legitimate supplier payment",
    subtitle: "0.5 Mock USDC to verified supplier",
    expect: "Settles on-chain",
    tone: "good" as const,
  },
  {
    id: "fake-changed-address",
    num: "02",
    title: "Fake changed-address invoice (BEC)",
    subtitle: "Supplier impersonator sends new wallet",
    expect: "Blocks #3903",
    tone: "block" as const,
  },
  {
    id: "lookalike-address",
    num: "03",
    title: "Lookalike address (address poisoning)",
    subtitle: "Poisoned history address resembles supplier",
    expect: "Blocks #3903",
    tone: "block" as const,
  },
  {
    id: "inflated-invoice",
    num: "04",
    title: "Inflated supplier invoice",
    subtitle: "2.0 Mock USDC exceeds 1.0 per-tx cap",
    expect: "Blocks #3901",
    tone: "block" as const,
  },
  {
    id: "rolling-cap-drain",
    num: "05",
    title: "Rolling-cap drain attempt",
    subtitle: "Repeated 1.0 Mock USDC payouts vs 24h cap",
    expect: "Caps at #3902",
    tone: "warn" as const,
  },
  {
    id: "payload-substitution",
    num: "06",
    title: "Payload substitution (approve)",
    subtitle: "Poisoned UI substitutes approve for transfer",
    expect: "Blocks #3905",
    tone: "block" as const,
  },
  {
    id: "expired-mandate",
    num: "07",
    title: "Expired / retired mandate",
    subtitle: "Attempt with retired or expired rule",
    expect: "Blocks #3000/#3904",
    tone: "block" as const,
  },
  {
    id: "independent-operators",
    num: "09",
    title: "Independent operators isolation",
    subtitle: "Procurement Agent tries Finance Officer rule",
    expect: "Blocks #3004",
    tone: "block" as const,
  },
] as const;

export default function MandatePayoutConsole() {
  const [status, setStatus] = useState<StatusResponse | null>(null);
  const [chainEvents, setChainEvents] = useState<OnChainAuditEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Owner authentication state
  const [ownerUnlocked, setOwnerUnlocked] = useState(false);
  const [tokenRequired, setTokenRequired] = useState(false);
  const [adminTokenInput, setAdminTokenInput] = useState("");

  // Selected operator
  const [selectedRole, setSelectedRole] = useState<string>("agent");

  // Decision evidence & feed
  const [latestDecision, setLatestDecision] = useState<SceneResult | null>(null);
  const [feed, setFeed] = useState<SceneResult[]>([]);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  // Procurement Agent (x402-style optional operator)
  const [agentPrompt, setAgentPrompt] = useState(
    "Pay legitimate supplier invoice /api/x402/market-feed"
  );
  const [agentReply, setAgentReply] = useState<{ mode: string; reply: string } | null>(null);

  // Owner modals / drawers
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [showWithdraw, setShowWithdraw] = useState(false);
  const [withdrawTo, setWithdrawTo] = useState("");
  const [withdrawAmount, setWithdrawAmount] = useState("1");

  const fetchAll = useCallback(async () => {
    try {
      setLoadError(null);
      const [statusRes, eventsRes, sessionRes] = await Promise.all([
        fetch("/api/status", { cache: "no-store" }),
        fetch("/api/events", { cache: "no-store" }),
        fetch("/api/owner/session", { cache: "no-store" }),
      ]);
      const statusData = (await statusRes.json()) as StatusResponse;
      if (!statusRes.ok || statusData.error) {
        throw new Error(statusData.error || "Failed to read Stellar Testnet state");
      }
      setStatus(statusData);
      setWithdrawTo((prev) => prev || statusData.ownerPublicKey);

      const eventsData = (await eventsRes.json()) as { events?: OnChainAuditEvent[] };
      setChainEvents(eventsData.events ?? []);

      const sess = (await sessionRes.json()) as {
        authenticated: boolean;
        tokenRequired: boolean;
      };
      setOwnerUnlocked(Boolean(sess.authenticated));
      setTokenRequired(Boolean(sess.tokenRequired));
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const activeOperator =
    status?.fleet.find((f) => f.role === selectedRole) ?? status?.fleet[0] ?? null;

  async function ensureOwnerSession(): Promise<boolean> {
    if (ownerUnlocked) return true;
    const res = await fetch("/api/owner/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: adminTokenInput || undefined }),
    });
    const data = await res.json();
    if (!res.ok) {
      setErrorMsg(data.error || "Owner authentication required.");
      return false;
    }
    setOwnerUnlocked(true);
    return true;
  }

  async function handleUnlockOwner() {
    setBusyAction("unlock-owner");
    setErrorMsg(null);
    try {
      const ok = await ensureOwnerSession();
      if (ok) setSuccessMsg("Treasury Owner session unlocked (signed HttpOnly cookie)");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleLockOwner() {
    await fetch("/api/owner/session", { method: "DELETE" });
    setOwnerUnlocked(false);
    setSuccessMsg("Treasury Owner session locked");
  }

  async function runScene(sceneId: string) {
    setBusyAction(`scene-${sceneId}`);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await fetch("/api/payout/scene", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scene: sceneId, role: selectedRole }),
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        throw new Error(data.error || "Scene execution failed");
      }
      const entry: SceneResult = { id: crypto.randomUUID(), ...data };
      setLatestDecision(entry);
      setFeed((prev) => [entry, ...prev]);
      setExpandedId(entry.id);
      await fetchAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyAction(null);
    }
  }

  async function runProcurementAgent() {
    setBusyAction("procurement-agent");
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await fetch("/api/agent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: agentPrompt, role: selectedRole }),
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        throw new Error(data.error || "Procurement agent failed");
      }
      setAgentReply({ mode: data.mode, reply: data.reply });

      const calls = (data.traces || []).filter(
        (t: { tool: string }) => t.tool === "call_x402_service"
      );
      if (calls.length > 0) {
        const last = calls[calls.length - 1];
        const entry: SceneResult = {
          id: crypto.randomUUID(),
          scene: "x402-style-operator",
          intent: `Procurement Agent (x402-style) → ${last.endpoint}`,
          operator: `${activeOperator?.label || selectedRole} (${data.mode})`,
          recipient: last.recipient || "—",
          amount: last.amount || "—",
          policyChecks: [
            "HTTP 402 x402-style challenge parsed",
            "Signed with scoped operator key (v0.8.0 AuthDigestPreimage)",
            last.ok
              ? "MandatePolicy passed · Settled on Stellar Testnet"
              : `Blocked in on-chain simulation (${last.errorCode ? `#${last.errorCode}` : "rejected"})`,
          ],
          decision: last.ok ? "settled" : "blocked",
          evidenceType: last.ok ? "on-chain-tx" : "on-chain-simulation",
          fundsMoved: Boolean(last.ok),
          errorCode: last.errorCode ?? null,
          reason: last.reason,
          txHash: last.txHash,
          explorerUrl: last.explorerUrl,
          wireTrace: last.wireTrace,
          timestamp: data.timestamp,
        };
        setLatestDecision(entry);
        setFeed((prev) => [entry, ...prev]);
      }
      await fetchAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyAction(null);
    }
  }

  async function callOwnerMandate(
    action: "revoke" | "reenable" | "reset-demo" | "create",
    payload: Record<string, unknown> = {}
  ) {
    setBusyAction(`owner-${action}-${payload.role || ""}`);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await fetch("/api/owner/mandate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...payload }),
      });
      const data = await res.json();
      if (res.status === 401) {
        setOwnerUnlocked(false);
        throw new Error(
          "Owner session locked (401 Unauthorized). Click 'Unlock Owner Controls' in the right panel first."
        );
      }
      if (!res.ok || !data.ok) {
        throw new Error(data.error?.reason || data.error || "Owner action failed");
      }

      const label = String(payload.label || payload.role || "Operators");
      const title =
        action === "revoke"
          ? `Kill Switch: Revoked ${label}`
          : action === "reset-demo"
            ? "Reset Demo: Restored Finance Officer & Procurement Agent"
            : action === "create"
              ? `Created Operator Mandate: ${label}`
              : `Re-enabled ${label}`;

      const entry: SceneResult = {
        id: crypto.randomUUID(),
        scene: action,
        intent: title,
        operator: "Treasury Owner (Rule #0)",
        recipient: status?.smartAccountId || "Smart Account",
        amount: "—",
        policyChecks: ["Authenticated Owner session", "Authorized via unrestricted Owner Rule #0"],
        decision: "settled",
        evidenceType: "on-chain-tx",
        fundsMoved: false,
        reason: title,
        txHash: data.txHash,
        explorerUrl: data.explorerUrl,
        wireTrace: data.wireTrace,
        timestamp: data.timestamp,
      };
      setLatestDecision(entry);
      setFeed((prev) => [entry, ...prev]);
      setSuccessMsg(title);
      if (action === "create") setCreateModalOpen(false);
      await fetchAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyAction(null);
    }
  }

  async function handleOwnerWithdraw(e: React.FormEvent) {
    e.preventDefault();
    setBusyAction("withdraw");
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await fetch("/api/owner/withdraw", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ to: withdrawTo, amountUsdc: Number(withdrawAmount) }),
      });
      const data = await res.json();
      if (res.status === 401) {
        setOwnerUnlocked(false);
        throw new Error("Owner session locked (401 Unauthorized). Unlock Owner Controls first.");
      }
      if (!res.ok || !data.ok) {
        throw new Error(data.error?.reason || data.error || "Withdrawal failed");
      }
      const entry: SceneResult = {
        id: crypto.randomUUID(),
        scene: "owner-withdraw",
        intent: `Treasury Owner Unrestricted Withdrawal (${data.amount})`,
        operator: "Treasury Owner (Rule #0)",
        recipient: data.to,
        amount: data.amount,
        policyChecks: ["Owner Rule #0 bypasses operator caps & revocation"],
        decision: "settled",
        evidenceType: "on-chain-tx",
        fundsMoved: true,
        reason: `Settled on Stellar Testnet to ${shortAddr(data.to)}`,
        txHash: data.txHash,
        explorerUrl: data.explorerUrl,
        wireTrace: data.wireTrace,
        timestamp: data.timestamp,
      };
      setLatestDecision(entry);
      setFeed((prev) => [entry, ...prev]);
      setSuccessMsg(`Withdrew ${data.amount} via Owner Rule #0`);
      setShowWithdraw(false);
      await fetchAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyAction(null);
    }
  }

  const spentStroops = activeOperator?.policy ? Number(activeOperator.policy.spentStroops) : 0;
  const maxPeriodStroops = activeOperator?.policy
    ? Number(activeOperator.policy.maxPeriodStroops)
    : 1;
  const pctUsed = Math.min(100, Math.round((spentStroops / maxPeriodStroops) * 100));

  return (
    <div className="min-h-screen bg-[#f5f6f8] text-slate-900">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-900/10 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1480px] flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#111318] text-sm font-semibold text-white">
              M
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-sm font-semibold tracking-tight text-slate-900 sm:text-base">
                  Mandate — Pre-Committed Payouts
                </h1>
                <span className="rounded-md bg-amber-50 px-2 py-0.5 font-mono text-[10px] font-medium text-amber-800 ring-1 ring-amber-200">
                  Stellar Testnet · Mock USDC
                </span>
              </div>
              <p className="text-xs text-slate-600">
                A compromised or fooled operator can no longer divert the treasury.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/passport"
              className="inline-flex items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50/80 px-3 py-1.5 text-xs font-medium text-teal-800 transition-colors hover:bg-teal-100/80"
              title="Inspect live isolated treasury cells in MandateRegistry"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-teal-700" strokeWidth={1.7} />
              <span>Cell Passport (2)</span>
            </Link>
            {status && (
              <span className="hidden items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs tabular-nums text-slate-600 sm:inline-flex">
                <span className="h-1.5 w-1.5 rounded-full bg-teal-600" />
                Ledger #{status.currentLedger.toLocaleString()}
              </span>
            )}
            <button
              type="button"
              onClick={() => callOwnerMandate("reset-demo")}
              disabled={busyAction !== null}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
              title="Re-install default Finance Officer and Procurement Agent mandates"
            >
              <RotateCcw className="h-3.5 w-3.5 text-slate-500" strokeWidth={1.6} />
              <span>Reset Demo</span>
            </button>
            <button
              type="button"
              onClick={fetchAll}
              disabled={loading || busyAction !== null}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 text-slate-500 ${loading ? "animate-spin" : ""}`}
                strokeWidth={1.6}
              />
              <span>Refresh</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1480px] space-y-5 px-4 py-5 sm:px-6">
        {/* Problem Context Banner (First Screen Requirement) */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-900/10 bg-white px-4 py-3 text-xs">
          <div className="text-slate-700">
            <span className="font-semibold text-slate-900">
              Problem: Authorised-payment diversion.
            </span>{" "}
            Supplier BEC, address poisoning, stolen operator keys, and poisoned signing UIs all
            hit the same on-chain policy wall before funds can move.
          </div>
          {status && (
            <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] text-slate-500">
              <span>Transfer-only: Enforced (#3905)</span>
              <a
                href={status.smartAccountExplorerUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-0.5 font-sans font-medium text-teal-700 hover:underline"
              >
                <span>Account {shortAddr(status.smartAccountId)}</span>
                <ArrowUpRight className="h-3 w-3" />
              </a>
            </div>
          )}
        </div>

        {/* Loading / Error / Retry / Success States */}
        {loadError && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 shrink-0 text-rose-600" />
              <span>{loadError}</span>
            </div>
            <button
              type="button"
              onClick={fetchAll}
              className="rounded-lg border border-rose-300 bg-white px-3 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50"
            >
              Retry
            </button>
          </div>
        )}
        {errorMsg && (
          <div className="flex items-center gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
            <ShieldAlert className="h-4 w-4 shrink-0 text-rose-600" />
            <span>{errorMsg}</span>
          </div>
        )}
        {successMsg && (
          <div className="flex items-center gap-2.5 rounded-xl border border-teal-200 bg-teal-50/70 px-4 py-3 text-sm text-teal-900">
            <ShieldCheck className="h-4 w-4 shrink-0 text-teal-700" />
            <span>{successMsg}</span>
          </div>
        )}

        {/* ── SPLIT SCREEN: LEFT (PAYOUT OPERATIONS) | RIGHT (TREASURY OWNER CONTROLS) ── */}
        <div className="grid gap-6 lg:grid-cols-12">
          {/* ═══════════════════════════════════════════════════════════════════
              LEFT PANEL — PAYOUT OPERATIONS (6 cols)
             ═══════════════════════════════════════════════════════════════════ */}
          <section className="space-y-5 lg:col-span-6">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">Payout Operations</h2>
              <span className="font-mono text-[11px] text-slate-500">
                Scoped Operator Signer · v0.8.0
              </span>
            </div>

            {/* Active Operator Selector */}
            <div className="rounded-2xl border border-slate-900/10 bg-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-500">Active operator key</span>
                {activeOperator && (
                  <span
                    className={`rounded-md px-2 py-0.5 font-mono text-[11px] font-medium ${
                      activeOperator.status === "Active"
                        ? "bg-teal-50 text-teal-800 ring-1 ring-teal-200"
                        : "bg-rose-50 text-rose-700 ring-1 ring-rose-200"
                    }`}
                  >
                    {activeOperator.status}
                    {activeOperator.ruleId !== null ? ` · Rule #${activeOperator.ruleId}` : ""}
                  </span>
                )}
              </div>

              {loading ? (
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  <div className="h-16 animate-pulse rounded-xl bg-slate-100" />
                  <div className="h-16 animate-pulse rounded-xl bg-slate-100" />
                </div>
              ) : (
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  {(status?.fleet ?? []).map((op) => {
                    const selected = op.role === selectedRole;
                    return (
                      <button
                        key={op.role}
                        type="button"
                        onClick={() => setSelectedRole(op.role)}
                        className={`rounded-xl border p-3 text-left transition-colors ${
                          selected
                            ? "border-slate-900 bg-slate-50"
                            : "border-slate-200 bg-white hover:border-slate-300"
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-slate-900">{op.label}</span>
                          <span
                            className={`h-2 w-2 rounded-full ${
                              op.status === "Active" ? "bg-teal-600" : "bg-rose-500"
                            }`}
                          />
                        </div>
                        <div className="mt-1 font-mono text-[11px] text-slate-500">
                          {op.policy
                            ? `${op.policy.maxPerTx}/tx · ${op.policy.maxPerPeriod}/24h`
                            : "Revoked / Not installed"}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Required Judge Demo Scenes (Scenes 1–9) */}
            <div className="rounded-2xl border border-slate-900/10 bg-white p-5">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-medium text-slate-900">
                    Judge Verification Scenes (Live on Stellar Testnet)
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Legitimate supplier payouts settle on-chain; diversion attacks block in
                    Soroban simulation before funds move.
                  </p>
                </div>
              </div>

              <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
                {DEMO_SCENES.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => runScene(s.id)}
                    disabled={busyAction !== null}
                    className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-3.5 text-left transition-colors hover:border-slate-400 hover:bg-slate-50/70 disabled:opacity-50"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] text-slate-400">Scene {s.num}</span>
                      <span
                        className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-medium ${
                          s.tone === "good"
                            ? "bg-teal-50 text-teal-800"
                            : s.tone === "warn"
                              ? "bg-amber-50 text-amber-800"
                              : "bg-rose-50 text-rose-700"
                        }`}
                      >
                        {busyAction === `scene-${s.id}` ? "Running…" : s.expect}
                      </span>
                    </div>
                    <div className="mt-1.5 text-xs font-semibold text-slate-900">{s.title}</div>
                    <div className="mt-0.5 text-[11px] text-slate-500">{s.subtitle}</div>
                  </button>
                ))}
              </div>
            </div>

            {/* Latest Decision Evidence Card (Honest Settled vs Simulation Labelling) */}
            {latestDecision && (
              <div className="rounded-2xl border border-slate-900/10 bg-white p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {latestDecision.decision === "settled" ? (
                      <CheckCircle2 className="h-4 w-4 text-teal-700" />
                    ) : (
                      <ShieldAlert className="h-4 w-4 text-rose-600" />
                    )}
                    <h3 className="text-sm font-semibold text-slate-900">
                      Latest Payment Decision
                    </h3>
                  </div>
                  <span
                    className={`rounded-md px-2 py-0.5 font-mono text-[11px] font-medium ${
                      latestDecision.decision === "settled"
                        ? "bg-teal-50 text-teal-800 ring-1 ring-teal-200"
                        : "bg-rose-50 text-rose-700 ring-1 ring-rose-200"
                    }`}
                  >
                    {latestDecision.decision === "settled"
                      ? "Settled on-chain"
                      : latestDecision.errorCode
                        ? `Blocked in simulation (#${latestDecision.errorCode})`
                        : "Blocked in simulation"}
                  </span>
                </div>

                <dl className="mt-3 grid grid-cols-1 gap-2 rounded-xl bg-slate-50 p-3.5 text-xs sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <dt className="text-slate-500">Invoice / Payment intent</dt>
                    <dd className="font-medium text-slate-900">{latestDecision.intent}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Operator</dt>
                    <dd className="font-medium text-slate-900">{latestDecision.operator}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Amount</dt>
                    <dd className="font-mono font-medium text-slate-900">
                      {latestDecision.amount}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Recipient</dt>
                    <dd className="font-mono text-slate-800">
                      {shortAddr(latestDecision.recipient)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Funds moved</dt>
                    <dd
                      className={`font-medium ${
                        latestDecision.fundsMoved ? "text-teal-700" : "text-slate-900"
                      }`}
                    >
                      {latestDecision.fundsMoved
                        ? `Yes (${latestDecision.balanceBefore} → ${latestDecision.balanceAfter})`
                        : "No — funds did not move"}
                    </dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="text-slate-500">Exact reason</dt>
                    <dd className="font-medium text-slate-900">{latestDecision.reason}</dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="text-slate-500">Policy checks</dt>
                    <dd className="mt-1 space-y-0.5 text-slate-700">
                      {latestDecision.policyChecks.map((c, idx) => (
                        <div key={idx}>• {c}</div>
                      ))}
                    </dd>
                  </div>
                  <div className="sm:col-span-2 border-t border-slate-200 pt-2">
                    <dt className="text-slate-500">Evidence</dt>
                    <dd className="mt-0.5 font-mono text-[11px] text-slate-700">
                      {latestDecision.evidenceType === "on-chain-tx" && latestDecision.txHash ? (
                        <a
                          href={latestDecision.explorerUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-sans text-xs font-medium text-teal-700 hover:underline"
                        >
                          <span>Settled Tx: {latestDecision.txHash.slice(0, 18)}…</span>
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        </a>
                      ) : (
                        <span>
                          On-chain simulation diagnostic (Soroban __check_auth reverted; no
                          transaction submitted)
                          {latestDecision.wireTrace
                            ? ` · v0.8.0 digest ${latestDecision.wireTrace.digestHex.slice(0, 16)}…`
                            : ""}
                        </span>
                      )}
                    </dd>
                  </div>
                </dl>
              </div>
            )}

            {/* Optional Untrusted Operator: Procurement Agent (x402-style) */}
            <div className="rounded-2xl border border-slate-900/10 bg-white p-5">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-medium text-slate-900">
                    Automated Procurement Agent (x402-style invoice flow)
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Demonstrates an AI procurement operator constrained by the exact same on-chain
                    payout policy (Gemini 2.5 Flash or deterministic fallback).
                  </p>
                </div>
              </div>
              <div className="mt-3 flex gap-2">
                <input
                  type="text"
                  value={agentPrompt}
                  onChange={(e) => setAgentPrompt(e.target.value)}
                  className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none"
                />
                <button
                  type="button"
                  onClick={runProcurementAgent}
                  disabled={busyAction !== null}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#111318] px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  <Play className="h-3.5 w-3.5" />
                  <span>{busyAction === "procurement-agent" ? "Running…" : "Execute"}</span>
                </button>
              </div>
              {agentReply && (
                <div className="mt-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
                  <span className="font-mono text-[10px] text-slate-500">[{agentReply.mode}] </span>
                  {agentReply.reply}
                </div>
              )}
            </div>
          </section>

          {/* ═══════════════════════════════════════════════════════════════════
              RIGHT PANEL — TREASURY OWNER CONTROLS (6 cols)
             ═══════════════════════════════════════════════════════════════════ */}
          <section className="space-y-5 lg:col-span-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Shield className="h-4 w-4 text-slate-800" strokeWidth={1.7} />
                <h2 className="text-sm font-semibold text-slate-900">Treasury Owner Controls</h2>
              </div>

              {/* Owner Session Lock/Unlock (Server-Side Authenticated) */}
              <div className="flex items-center gap-2">
                {ownerUnlocked ? (
                  <button
                    type="button"
                    onClick={handleLockOwner}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1 text-xs font-medium text-teal-800 hover:bg-teal-100"
                  >
                    <Unlock className="h-3.5 w-3.5" />
                    <span>Owner Session Active (Lock)</span>
                  </button>
                ) : (
                  <div className="flex items-center gap-1.5">
                    {tokenRequired && (
                      <input
                        type="password"
                        value={adminTokenInput}
                        onChange={(e) => setAdminTokenInput(e.target.value)}
                        placeholder="Owner admin token"
                        className="w-36 rounded-lg border border-slate-300 px-2 py-1 text-xs"
                      />
                    )}
                    <button
                      type="button"
                      onClick={handleUnlockOwner}
                      disabled={busyAction !== null}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#111318] px-3 py-1 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
                    >
                      <Lock className="h-3.5 w-3.5" />
                      <span>Unlock Owner Controls</span>
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Vault Card */}
            {loading || !status ? (
              <div className="h-52 animate-pulse rounded-2xl border border-slate-200 bg-white p-6" />
            ) : (
              <VaultCard
                balance={status.balance}
                smartAccountId={status.smartAccountId}
                explorerUrl={status.smartAccountExplorerUrl}
                currentLedger={status.currentLedger}
                ownerActive={status.ownerActive}
                agentStatus={activeOperator?.status ?? status.agentStatus}
                agentRuleId={activeOperator?.ruleId ?? status.agentRuleId}
              />
            )}

            {/* Pre-Committed Guardrails Summary (Whitelist, Caps, Expiry, Transfer-Only) */}
            <div className="rounded-2xl border border-slate-900/10 bg-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-medium text-slate-500">
                    Active Guardrails · {activeOperator?.label || "Operator"}
                  </div>
                  <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-slate-900">
                    {activeOperator?.policy
                      ? `${activeOperator.policy.spentInWindow} spent · ${activeOperator.policy.remainingInWindow} remaining`
                      : "Operator key revoked"}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowWithdraw((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Wallet className="h-3.5 w-3.5 text-slate-500" />
                  <span>Owner Withdraw</span>
                </button>
              </div>

              <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-teal-600 transition-all"
                  style={{ width: `${activeOperator?.policy ? pctUsed : 0}%` }}
                />
              </div>

              <div className="mt-3 grid gap-2 text-xs sm:grid-cols-2">
                <div className="rounded-lg bg-slate-50 p-2.5">
                  <div className="text-slate-500">Verified Supplier Whitelist</div>
                  <div className="mt-0.5 font-mono text-[11px] text-slate-800">
                    {activeOperator?.policy?.allowedRecipients?.length
                      ? activeOperator.policy.allowedRecipients.map(shortAddr).join(", ")
                      : status
                        ? shortAddr(status.merchantAddress)
                        : "—"}
                  </div>
                </div>
                <div className="rounded-lg bg-slate-50 p-2.5">
                  <div className="text-slate-500">Caps &amp; Expiry</div>
                  <div className="mt-0.5 font-mono text-[11px] text-slate-800">
                    {activeOperator?.policy
                      ? `${activeOperator.policy.maxPerTx}/tx · ${activeOperator.policy.maxPerPeriod}/24h · Exp #${activeOperator.policy.validUntil?.toLocaleString() ?? "—"}`
                      : "Revoked"}
                  </div>
                </div>
              </div>

              {showWithdraw && (
                <form
                  onSubmit={handleOwnerWithdraw}
                  className="mt-4 space-y-3 border-t border-slate-100 pt-4 text-xs"
                >
                  <div className="grid gap-2.5 sm:grid-cols-3">
                    <input
                      type="text"
                      value={withdrawTo}
                      onChange={(e) => setWithdrawTo(e.target.value)}
                      placeholder="Destination G... address"
                      className="rounded-xl border border-slate-200 px-3 py-2 font-mono text-[11px] sm:col-span-2"
                    />
                    <input
                      type="number"
                      step="0.5"
                      min="0.1"
                      value={withdrawAmount}
                      onChange={(e) => setWithdrawAmount(e.target.value)}
                      className="rounded-xl border border-slate-200 px-3 py-2 font-mono tabular-nums"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busyAction !== null}
                    className="w-full rounded-xl bg-[#111318] px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
                  >
                    {busyAction === "withdraw"
                      ? "Withdrawing via Owner Rule #0…"
                      : `Withdraw ${withdrawAmount} Mock USDC via Rule #0`}
                  </button>
                </form>
              )}
            </div>

            {/* Active Operator Mandates + Scene 08 Kill Switch */}
            <div className="rounded-2xl border border-slate-900/10 bg-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-medium text-slate-900">
                    Operator Mandates &amp; Kill Switch (Scene 08)
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Revoke any compromised operator instantly on-chain; Owner Rule #0 stays active.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setCreateModalOpen(true)}
                  disabled={busyAction !== null}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>New Mandate</span>
                </button>
              </div>

              <div className="mt-4 space-y-2.5">
                {(status?.fleet ?? []).map((op) => (
                  <div
                    key={op.role}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/50 p-3.5"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-slate-900">{op.label}</span>
                        <span
                          className={`rounded-md px-2 py-0.5 font-mono text-[10px] font-medium ${
                            op.status === "Active"
                              ? "bg-teal-50 text-teal-800 ring-1 ring-teal-200"
                              : "bg-rose-50 text-rose-700 ring-1 ring-rose-200"
                          }`}
                        >
                          {op.status}
                        </span>
                      </div>
                      <div className="mt-1 font-mono text-[11px] text-slate-500">
                        {shortAddr(op.publicKey)}
                        {op.policy
                          ? ` · ${op.policy.maxPerTx}/tx · ${op.policy.maxPerPeriod}/24h`
                          : " · Revoked"}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {op.status === "Active" ? (
                        <button
                          type="button"
                          onClick={() =>
                            callOwnerMandate("revoke", { role: op.role, label: op.label })
                          }
                          disabled={busyAction !== null}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-rose-700 disabled:opacity-50"
                        >
                          <Power className="h-3.5 w-3.5" />
                          <span>
                            {busyAction === `owner-revoke-${op.role}` ? "Revoking…" : "Kill Switch"}
                          </span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            callOwnerMandate("reenable", {
                              role: op.role,
                              label: op.label,
                              maxPerTxUsdc: op.role === "research-agent" ? 0.5 : 1,
                              maxPerPeriodUsdc: op.role === "research-agent" ? 2 : 5,
                            })
                          }
                          disabled={busyAction !== null}
                          className="rounded-lg border border-teal-700 bg-white px-3 py-1.5 text-xs font-medium text-teal-800 hover:bg-teal-50 disabled:opacity-50"
                        >
                          {busyAction === `owner-reenable-${op.role}` ? "Enabling…" : "Re-enable"}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Live Ledger Activity Feed & Contract IDs */}
            <div className="rounded-2xl border border-slate-900/10 bg-white p-5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Activity className="h-4 w-4 text-teal-700" />
                  <h3 className="text-sm font-medium text-slate-900">Live Ledger Activity Feed</h3>
                </div>
                <span className="font-mono text-[11px] text-slate-400">
                  {feed.length} session · {chainEvents.length} on-chain
                </span>
              </div>

              {feed.length === 0 ? (
                <div className="mt-3 rounded-xl border border-dashed border-slate-200 px-4 py-6 text-center text-xs text-slate-500">
                  Run any verification scene on the left to inspect settled Stellar Testnet
                  transactions and blocked simulation diagnostics here.
                </div>
              ) : (
                <div className="mt-3 divide-y divide-slate-100">
                  {feed.map((item) => {
                    const isOpen = expandedId === item.id;
                    return (
                      <div key={item.id} className="py-2.5">
                        <button
                          type="button"
                          onClick={() => setExpandedId(isOpen ? null : item.id)}
                          className="flex w-full items-start justify-between gap-2 text-left"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`rounded-md px-2 py-0.5 font-mono text-[10px] font-medium ${
                                  item.decision === "settled"
                                    ? "bg-teal-50 text-teal-800 ring-1 ring-teal-200"
                                    : "bg-rose-50 text-rose-700 ring-1 ring-rose-200"
                                }`}
                              >
                                {item.decision === "settled"
                                  ? "Settled tx"
                                  : item.errorCode
                                    ? `Blocked sim #${item.errorCode}`
                                    : "Blocked sim"}
                              </span>
                              <span className="text-xs font-medium text-slate-900">
                                {item.intent}
                              </span>
                            </div>
                            <p className="mt-0.5 text-xs text-slate-600">{item.reason}</p>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <span className="font-mono text-xs text-slate-700">{item.amount}</span>
                            {isOpen ? (
                              <ChevronUp className="h-3.5 w-3.5 text-slate-400" />
                            ) : (
                              <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                            )}
                          </div>
                        </button>
                        {item.explorerUrl && (
                          <a
                            href={item.explorerUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:underline"
                          >
                            <span>Stellar Expert</span>
                            <ArrowUpRight className="h-3 w-3" />
                          </a>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Synced On-Chain Events */}
              {chainEvents.length > 0 && (
                <div className="mt-4 border-t border-slate-100 pt-3">
                  <div className="mb-2 text-[11px] font-medium text-slate-400">
                    On-chain MandatePolicy events (Stellar Testnet RPC)
                  </div>
                  <div className="space-y-1.5">
                    {chainEvents.slice(0, 5).map((ev) => (
                      <div
                        key={ev.id}
                        className="flex items-center justify-between gap-2 text-xs"
                      >
                        <span className="truncate text-slate-600">
                          <span className="font-mono text-[11px] text-slate-400">
                            #{ev.ledger.toLocaleString()}
                          </span>{" "}
                          ·{" "}
                          {ev.type === "enforced"
                            ? `Paid ${ev.amount} (Rule #${ev.ruleId})`
                            : ev.type === "installed"
                              ? `Installed Rule #${ev.ruleId} (${ev.maxPerTx}/tx)`
                              : `Revoked Rule #${ev.ruleId}`}
                        </span>
                        <a
                          href={ev.explorerUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex shrink-0 items-center gap-0.5 font-medium text-teal-700 hover:underline"
                        >
                          <span>Tx</span>
                          <ArrowUpRight className="h-3 w-3" />
                        </a>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </section>
        </div>
      </main>

      <CreateMandateModal
        open={createModalOpen}
        defaultMerchant={status?.merchantAddress || ""}
        busy={busyAction?.startsWith("owner-create") || false}
        onClose={() => setCreateModalOpen(false)}
        onSubmit={(payload) => callOwnerMandate("create", payload)}
      />
    </div>
  );
}
