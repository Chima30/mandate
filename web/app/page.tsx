"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  ChevronDown,
  Copy,
  Check,
  Lock,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Unlock,
  Power,
  Wallet,
} from "lucide-react";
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
  payoutServiceAvailable?: boolean;
  serviceMessage?: string | null;
  error?: string;
}

interface SceneResult {
  id: string;
  scene: string;
  title: string;
  operator: string;
  recipient: string;
  recipientLabel: string;
  amount: string;
  ruleChecked: string;
  status: "settled" | "blocked";
  decision: string;
  reason: string;
  errorCode: number | null;
  fundsMoved: boolean;
  executionMode: "settled_transaction" | "preflight_rejection" | "simulation";
  txHash?: string;
  explorerUrl?: string;
  balanceBefore?: string;
  balanceAfter?: string;
  timestamp: string;
}

interface OnChainEvent {
  id: string;
  ledger: number;
  type: "enforced" | "installed" | "uninstalled";
  ruleId: number;
  recipient?: string;
  amount?: string;
  txHash: string;
  explorerUrl: string;
}

interface OwnerSessionState {
  authenticated: boolean;
  requiresToken: boolean;
  mutationsDisabled: boolean;
}

function shortAddr(addr: string | undefined | null): string {
  if (!addr) return "—";
  if (addr.length <= 16) return addr;
  return `${addr.slice(0, 6)}...${addr.slice(-6)}`;
}

function plainReason(reason: string, code: number | null): string {
  if (code === 3901) return "Amount exceeds the per-payment cap locked in the mandate.";
  if (code === 3902) return "Payment would exceed the rolling 24-hour spending cap.";
  if (code === 3903) return "Recipient address is not on the pre-committed supplier whitelist.";
  if (code === 3904 || code === 3000 || code === 3001 || code === 3002)
    return "Operator mandate is expired or revoked by the owner.";
  if (code === 3905) return "Non-transfer contract call blocked; operators can only call token transfer.";
  if (code === 3004 || code === 3016)
    return "Signature does not belong to an authorized operator for this treasury cell.";
  return reason;
}

function MandateSealMark({ className = "h-6 w-6" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 28 28"
      fill="none"
      aria-hidden="true"
      className={className}
    >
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

interface PayoutTestRow {
  id: string;
  apiScene: string;
  group: "allowed" | "diversion";
  label: string;
  detail: string;
  expectedOutcome: string;
  isAgentFlow?: boolean;
  isKillSwitch?: boolean;
}

const PAYOUT_TESTS: PayoutTestRow[] = [
  {
    id: "legitimate",
    apiScene: "legitimate",
    group: "allowed",
    label: "Legitimate supplier payout",
    detail: "0.50 Mock USDC to verified supplier",
    expectedOutcome: "Settles on Soroban",
  },
  {
    id: "changed-address",
    apiScene: "fake-changed-address",
    group: "diversion",
    label: "Changed supplier address",
    detail: "0.50 Mock USDC to unapproved vendor address",
    expectedOutcome: "Blocked: recipient not approved",
  },
  {
    id: "lookalike",
    apiScene: "lookalike-address",
    group: "diversion",
    label: "Lookalike address",
    detail: "Address-poisoning lookalike substituted on invoice",
    expectedOutcome: "Blocked: recipient not approved",
  },
  {
    id: "inflated",
    apiScene: "inflated-invoice",
    group: "diversion",
    label: "Inflated invoice",
    detail: "2.00 Mock USDC exceeds 1.00 Mock USDC per-payment cap",
    expectedOutcome: "Blocked: over per-payment cap",
  },
  {
    id: "cap-drain",
    apiScene: "rolling-cap-drain",
    group: "diversion",
    label: "24-hour cap drain",
    detail: "Repeated payouts attempt to exceed 5.00 Mock USDC rolling budget",
    expectedOutcome: "Blocked: 24-hour cap reached",
  },
  {
    id: "payload-sub",
    apiScene: "payload-substitution",
    group: "diversion",
    label: "Payload substitution: approve instead of transfer",
    detail: "Operator attempts token approval instead of direct transfer",
    expectedOutcome: "Blocked: transfer-only mandate",
  },
  {
    id: "expired",
    apiScene: "expired-mandate",
    group: "diversion",
    label: "Expired operator",
    detail: "Request signed after mandate expiry ledger",
    expectedOutcome: "Blocked: mandate expired",
  },
  {
    id: "cross-op",
    apiScene: "independent-operators",
    group: "diversion",
    label: "Cross-operator or cross-cell abuse",
    detail: "Unauthorized key attempts to spend from Supplier Payments cell",
    expectedOutcome: "Blocked: unauthorized signer",
  },
  {
    id: "ai-agent",
    apiScene: "ai_procurement_agent",
    group: "diversion",
    label: "AI procurement agent invoice",
    detail: "Automated invoice payment checked against the same Soroban rules",
    expectedOutcome: "Enforced by mandate",
    isAgentFlow: true,
  },
  {
    id: "kill-switch",
    apiScene: "kill_switch_retry",
    group: "diversion",
    label: "Kill switch and retry",
    detail: "Owner revokes operator mandate, then operator retries 0.50 Mock USDC",
    expectedOutcome: "Blocked: operator revoked",
    isKillSwitch: true,
  },
];

export default function MandateConsolePage() {
  const [status, setStatus] = useState<StatusResponse | null>(null);
  const [events, setEvents] = useState<OnChainEvent[]>([]);
  const [ownerSession, setOwnerSession] = useState<OwnerSessionState>({
    authenticated: false,
    requiresToken: false,
    mutationsDisabled: false,
  });

  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [activeVerdict, setActiveVerdict] = useState<SceneResult | null>(null);
  const [history, setHistory] = useState<SceneResult[]>([]);

  // Demo dropdown & reset confirm
  const [demoMenuOpen, setDemoMenuOpen] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const demoMenuRef = useRef<HTMLDivElement>(null);

  // Owner admin drawer & collapsible attack tests
  const [showMoreAttacks, setShowMoreAttacks] = useState(false);
  const [ownerOpen, setOwnerOpen] = useState(false);
  const [ownerTokenInput, setOwnerTokenInput] = useState("");
  const [ownerAuthError, setOwnerAuthError] = useState<string | null>(null);
  const [withdrawAmount, setWithdrawAmount] = useState("1.0");
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const payoutAvailable = status ? status.payoutServiceAvailable !== false : false;

  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const [statusRes, eventsRes, sessionRes] = await Promise.all([
        fetch("/api/status", { cache: "no-store" }),
        fetch("/api/events", { cache: "no-store" }),
        fetch("/api/owner/session", { cache: "no-store" }),
      ]);
      const statusJson = (await statusRes.json()) as StatusResponse;
      setStatus(statusJson);

      if (eventsRes.ok) {
        const evJson = (await eventsRes.json()) as { events?: OnChainEvent[] };
        if (evJson.events) setEvents(evJson.events);
      }
      if (sessionRes.ok) {
        const sJson = (await sessionRes.json()) as OwnerSessionState;
        setOwnerSession(sJson);
      }
    } catch {
      setStatus((prev) =>
        prev
          ? {
              ...prev,
              payoutServiceAvailable: false,
              serviceMessage:
                "Live payout service unavailable. You can still inspect the treasury cells.",
            }
          : null
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchAll();
  }, [fetchAll]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (demoMenuRef.current && !demoMenuRef.current.contains(e.target as Node)) {
        setDemoMenuOpen(false);
        setConfirmReset(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  const copyText = (key: string, val: string) => {
    if (!val) return;
    void navigator.clipboard.writeText(val);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1600);
  };

  const pushVerdict = (v: SceneResult) => {
    setActiveVerdict(v);
    setHistory((prev) => [v, ...prev].slice(0, 8));
  };

  const runTestRow = async (test: PayoutTestRow) => {
    if (!payoutAvailable || busyId) return;
    const balanceBefore = status?.balance;
    setBusyId(test.id);
    try {
      if (test.isAgentFlow) {
        const res = await fetch("/api/agent", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            prompt: "Pay the standard verified market feed invoice (0.50 Mock USDC).",
            role: "agent",
          }),
        });
        const data = await res.json();
        const settled = Boolean(data.txHash);
        const errCode = typeof data.errorCode === "number" ? data.errorCode : null;
        await fetchAll();
        pushVerdict({
          id: `${Date.now()}`,
          scene: "ai_procurement_agent",
          title: test.label,
          operator: "AI Procurement Agent",
          recipient: status?.merchantAddress || "",
          recipientLabel: "Verified supplier",
          amount: "0.50 Mock USDC",
          ruleChecked: "Supplier whitelist + Per-payment cap",
          status: settled ? "settled" : "blocked",
          decision: settled ? "Settled" : "Blocked before funds moved",
          reason: settled
            ? "Automated agent invoice matched the pre-committed supplier and cap."
            : plainReason(data.summary || data.error || "Rejected by mandate policy.", errCode),
          errorCode: errCode,
          fundsMoved: settled,
          executionMode: settled ? "settled_transaction" : "preflight_rejection",
          txHash: data.txHash,
          explorerUrl: data.explorerUrl,
          balanceBefore,
          timestamp: new Date().toLocaleTimeString(),
        });
        return;
      }

      if (test.isKillSwitch) {
        if (!ownerSession.authenticated) {
          setOwnerOpen(true);
          pushVerdict({
            id: `${Date.now()}`,
            scene: "kill_switch_retry",
            title: test.label,
            operator: "Owner + Finance Officer",
            recipient: status?.merchantAddress || "",
            recipientLabel: "Verified supplier",
            amount: "0.50 Mock USDC",
            ruleChecked: "Owner revocation (Kill switch)",
            status: "blocked",
            decision: "Unlock Owner admin first",
            reason:
              "Revoking an active operator requires an authenticated Owner session. Unlock Owner admin below, then run Kill switch.",
            errorCode: 401,
            fundsMoved: false,
            executionMode: "simulation",
            balanceBefore,
            timestamp: new Date().toLocaleTimeString(),
          });
          return;
        }
        const revokeRes = await fetch("/api/owner/mandate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "revoke", role: "agent" }),
        });
        const revokeData = await revokeRes.json();
        const retryRes = await fetch("/api/payout/scene", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ scene: "legitimate" }),
        });
        const retryData = await retryRes.json();
        await fetchAll();
        pushVerdict({
          id: `${Date.now()}`,
          scene: "kill_switch_retry",
          title: test.label,
          operator: "Finance Officer (Revoked)",
          recipient: status?.merchantAddress || "",
          recipientLabel: "Verified supplier",
          amount: "0.50 Mock USDC",
          ruleChecked: "Operator revocation check",
          status: "blocked",
          decision: "Blocked before funds moved",
          reason:
            retryData.reason ||
            "Owner revoked the operator mandate on-chain; the subsequent payout retry stopped before funds moved.",
          errorCode: retryData.errorCode ?? 3000,
          fundsMoved: false,
          executionMode: revokeData.txHash ? "settled_transaction" : "preflight_rejection",
          txHash: revokeData.txHash,
          explorerUrl: revokeData.explorerUrl,
          balanceBefore,
          timestamp: new Date().toLocaleTimeString(),
        });
        return;
      }

      const res = await fetch("/api/payout/scene", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scene: test.apiScene }),
      });
      const data = await res.json();
      await fetchAll();
      const settled = data.status === "settled" || Boolean(data.fundsMoved);
      const errCode = typeof data.errorCode === "number" ? data.errorCode : null;
      pushVerdict({
        id: `${Date.now()}`,
        scene: test.apiScene,
        title: test.label,
        operator: data.operator || "Finance Officer",
        recipient: data.recipient || "",
        recipientLabel:
          data.recipientLabel ||
          (test.group === "allowed" ? "Verified supplier" : "Unapproved recipient"),
        amount: data.amount || "0.50 Mock USDC",
        ruleChecked: data.ruleChecked || "MandatePolicy check",
        status: settled ? "settled" : "blocked",
        decision: settled ? "Settled" : "Blocked before funds moved",
        reason: settled
          ? "Verified supplier, amount within per-payment and 24-hour caps, and mandate active."
          : plainReason(data.reason || data.error || "Rejected by Soroban policy.", errCode),
        errorCode: errCode,
        fundsMoved: settled,
        executionMode:
          data.executionMode || (settled ? "settled_transaction" : "preflight_rejection"),
        txHash: data.txHash,
        explorerUrl: data.explorerUrl,
        balanceBefore,
        balanceAfter: data.balanceAfter,
        timestamp: new Date().toLocaleTimeString(),
      });
    } catch {
      pushVerdict({
        id: `${Date.now()}`,
        scene: test.apiScene,
        title: test.label,
        operator: "Finance Officer",
        recipient: "",
        recipientLabel: "—",
        amount: "—",
        ruleChecked: "Service availability",
        status: "blocked",
        decision: "Service unavailable",
        reason: "Live payout service unavailable. You can still inspect the treasury cells.",
        errorCode: null,
        fundsMoved: false,
        executionMode: "simulation",
        timestamp: new Date().toLocaleTimeString(),
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleOwnerLogin = async () => {
    setOwnerAuthError(null);
    setBusyId("owner-login");
    try {
      const res = await fetch("/api/owner/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: ownerTokenInput }),
      });
      const data = await res.json();
      if (!res.ok) {
        setOwnerAuthError(data.error || "Unable to unlock Owner admin.");
      } else {
        setOwnerSession({
          authenticated: true,
          requiresToken: Boolean(data.requiresToken),
          mutationsDisabled: Boolean(data.mutationsDisabled),
        });
        setOwnerTokenInput("");
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleOwnerLogout = async () => {
    await fetch("/api/owner/session", { method: "DELETE" });
    setOwnerSession((prev) => ({ ...prev, authenticated: false }));
  };

  const callOwnerAction = async (
    action: "revoke" | "reset-demo" | "create",
    extra?: Record<string, unknown>
  ) => {
    if (!payoutAvailable) return;
    setBusyId(`owner-${action}`);
    try {
      const res = await fetch("/api/owner/mandate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...extra }),
      });
      const data = await res.json();
      await fetchAll();
      setDemoMenuOpen(false);
      setConfirmReset(false);
      pushVerdict({
        id: `${Date.now()}`,
        scene: `owner_${action}`,
        title:
          action === "revoke"
            ? "Owner kill switch"
            : action === "reset-demo"
              ? "Reset demo mandates"
              : "Add operator mandate",
        operator: "Treasury Owner",
        recipient: status?.smartAccountId || "",
        recipientLabel: "Supplier Payments cell",
        amount: "0 Mock USDC",
        ruleChecked: "Unrestricted Owner rule",
        status: res.ok && data.ok !== false ? "settled" : "blocked",
        decision: res.ok && data.ok !== false ? "Settled" : "Action blocked",
        reason:
          res.ok && data.ok !== false
            ? action === "revoke"
              ? "Operator mandate revoked on-chain. Subsequent operator payouts will block."
              : action === "reset-demo"
                ? "Default Finance Officer mandate restored on Soroban."
                : "New scoped operator mandate installed on Soroban."
            : data.error || "Owner session required.",
        errorCode: res.ok ? null : res.status,
        fundsMoved: false,
        executionMode: data.txHash ? "settled_transaction" : "preflight_rejection",
        txHash: data.txHash,
        explorerUrl: data.explorerUrl,
        timestamp: new Date().toLocaleTimeString(),
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleOwnerWithdraw = async () => {
    if (!payoutAvailable) return;
    setBusyId("owner-withdraw");
    const balanceBefore = status?.balance;
    try {
      const res = await fetch("/api/owner/withdraw", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amountUsdc: withdrawAmount }),
      });
      const data = await res.json();
      await fetchAll();
      pushVerdict({
        id: `${Date.now()}`,
        scene: "owner_withdraw",
        title: "Withdraw to owner",
        operator: "Treasury Owner",
        recipient: status?.ownerPublicKey || "",
        recipientLabel: "Owner address",
        amount: `${withdrawAmount} Mock USDC`,
        ruleChecked: "Unrestricted Owner rule",
        status: res.ok && data.ok !== false ? "settled" : "blocked",
        decision: res.ok && data.ok !== false ? "Settled" : "Blocked before funds moved",
        reason:
          res.ok && data.ok !== false
            ? "Owner retains unrestricted custody even when operator mandates are revoked."
            : data.error || "Owner withdrawal failed.",
        errorCode: res.ok ? null : res.status,
        fundsMoved: Boolean(res.ok && data.ok !== false),
        executionMode: data.txHash ? "settled_transaction" : "preflight_rejection",
        txHash: data.txHash,
        explorerUrl: data.explorerUrl,
        balanceBefore,
        timestamp: new Date().toLocaleTimeString(),
      });
    } finally {
      setBusyId(null);
    }
  };

  const allowedTests = PAYOUT_TESTS.filter((t) => t.group === "allowed");
  const diversionTests = PAYOUT_TESTS.filter((t) => t.group === "diversion");
  const primaryDiversionTests = diversionTests.slice(0, 3);
  const moreDiversionTests = diversionTests.slice(3);
  const primaryTest = allowedTests[0];
  const secondaryTest = diversionTests[0];

  const operatorStatusLabel = loading
    ? "Loading"
    : status?.agentStatus === "Active"
      ? "Active"
      : status?.agentStatus === "Revoked"
        ? "Revoked"
        : status?.agentStatus === "Expired"
          ? "Expired"
          : "Unavailable";

  return (
    <div id="console" className="min-h-screen bg-[#fafaf9] text-[#111827]">
      {/* Header (~56px) */}
      <header className="sticky top-0 z-30 h-14 border-b border-zinc-200 bg-[#fafaf9]/95 backdrop-blur">
        <div className="mx-auto flex h-full max-w-[1200px] items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-6">
            <Link href="/" className="flex items-center gap-2 text-[#111827]">
              <MandateSealMark className="h-5 w-5 text-[#1d4ed8]" />
              <span className="text-base font-semibold tracking-tight">Mandate</span>
            </Link>

            <nav className="hidden items-center gap-5 text-sm sm:flex">
              <a href="#console" className="font-medium text-[#111827]">
                Console
              </a>
              <Link
                href="/passport"
                className="text-zinc-600 transition-colors hover:text-[#111827]"
              >
                Treasury Cells
              </Link>
              <a
                href="#how-it-works"
                className="text-zinc-600 transition-colors hover:text-[#111827]"
              >
                How it works
              </a>
            </nav>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <div className="hidden items-center gap-1.5 text-xs text-zinc-600 md:flex">
              <span
                className={`h-2 w-2 rounded-full ${
                  loading
                    ? "bg-zinc-400"
                    : payoutAvailable
                      ? "bg-[#15803d]"
                      : "bg-[#b45309]"
                }`}
              />
              <span>Stellar Testnet</span>
              {status?.currentLedger ? (
                <span className="font-mono text-zinc-500">
                  #{status.currentLedger.toLocaleString()}
                </span>
              ) : null}
            </div>

            <button
              type="button"
              onClick={() => void fetchAll()}
              disabled={loading}
              title={loading ? "Refreshing on-chain state" : "Refresh on-chain state"}
              aria-label="Refresh on-chain state"
              className="hidden h-8 w-8 items-center justify-center rounded-md border border-zinc-200 bg-white text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-50 sm:inline-flex"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            </button>

            <div className="relative" ref={demoMenuRef}>
              <button
                type="button"
                onClick={() => {
                  setDemoMenuOpen((v) => !v);
                  setConfirmReset(false);
                }}
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-zinc-200 bg-white px-3 text-xs font-medium text-zinc-800 transition-colors hover:bg-zinc-100"
              >
                <span>Demo</span>
                <ChevronDown className="h-3.5 w-3.5 text-zinc-500" />
              </button>

              {demoMenuOpen && (
                <div className="absolute right-0 mt-1.5 w-60 rounded-lg border border-zinc-200 bg-white p-1.5 shadow-sm">
                  <Link
                    href="/passport"
                    onClick={() => setDemoMenuOpen(false)}
                    className="flex items-center justify-between rounded-md px-3 py-2 text-sm text-zinc-700 hover:bg-zinc-100 sm:hidden"
                  >
                    <span>Treasury Cells</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      void fetchAll();
                      setDemoMenuOpen(false);
                    }}
                    className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm text-zinc-700 hover:bg-zinc-100 sm:hidden"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Refresh state</span>
                  </button>

                  {!confirmReset ? (
                    <button
                      type="button"
                      disabled={!payoutAvailable || !ownerSession.authenticated || busyId !== null}
                      onClick={() => setConfirmReset(true)}
                      className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm text-zinc-800 hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <RotateCcw className="h-3.5 w-3.5 text-zinc-500" />
                      <span>Reset demo mandates</span>
                    </button>
                  ) : (
                    <div className="rounded-md bg-zinc-50 p-2.5 text-xs">
                      <p className="text-zinc-700">
                        Restore default Finance Officer rules on Soroban?
                      </p>
                      <div className="mt-2 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void callOwnerAction("reset-demo")}
                          className="rounded bg-[#1d4ed8] px-2.5 py-1 font-medium text-white hover:bg-[#1e40af]"
                        >
                          Confirm reset
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmReset(false)}
                          className="rounded border border-zinc-200 bg-white px-2.5 py-1 text-zinc-700 hover:bg-zinc-100"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}

                  {!ownerSession.authenticated && (
                    <p className="px-3 py-1.5 text-xs text-zinc-500">
                      Unlock Owner admin below to enable Reset demo.
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1200px] px-4 py-8 sm:px-6 sm:py-10">
        {/* Degraded State Notice (Plain, zero raw env var names) */}
        {!loading && !payoutAvailable && (
          <div className="mb-6 flex flex-col justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950 sm:flex-row sm:items-center">
            <p>
              {status?.serviceMessage ||
                "Live payout service unavailable. You can still inspect the treasury cells."}
            </p>
            <Link
              href="/passport"
              className="inline-flex shrink-0 items-center gap-1 font-medium text-amber-950 underline underline-offset-4 hover:text-amber-800"
            >
              Inspect Treasury Cells
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        )}

        {/* Hero Proof Strip */}
        <section className="border-b border-zinc-200 pb-8">
          <h1 className="max-w-3xl text-3xl font-semibold tracking-tight text-[#111827] sm:text-[40px] sm:leading-[1.12]">
            A fooled operator still cannot divert the treasury.
          </h1>
          <p className="mt-3 max-w-2xl text-base leading-relaxed text-zinc-600">
            Mandate locks the supplier, caps and expiry into Soroban before an operator can request
            payment.
          </p>

          <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center">
            <button
              type="button"
              disabled={!payoutAvailable || busyId !== null}
              onClick={() => void runTestRow(primaryTest)}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-md bg-[#1d4ed8] px-5 text-sm font-medium text-white transition-colors hover:bg-[#1e40af] disabled:cursor-not-allowed disabled:bg-zinc-300 disabled:text-zinc-600"
            >
              <Play className="h-4 w-4" />
              <span>
                {busyId === primaryTest.id ? "Submitting payout..." : "Run legitimate payout"}
              </span>
            </button>

            <button
              type="button"
              disabled={!payoutAvailable || busyId !== null}
              onClick={() => void runTestRow(secondaryTest)}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-md border border-zinc-300 bg-white px-5 text-sm font-medium text-[#111827] transition-colors hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <span>
                {busyId === secondaryTest.id
                  ? "Testing diversion..."
                  : "Try changed-address invoice"}
              </span>
            </button>

            {!loading && !payoutAvailable && (
              <span className="text-sm text-[#b45309]">
                Disabled — live payout service unavailable
              </span>
            )}
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-zinc-600">
            <span>
              <strong className="font-medium text-zinc-900">Network:</strong> Stellar Testnet
            </span>
            <span>
              <strong className="font-medium text-zinc-900">Asset:</strong> Mock USDC
            </span>
            <span>
              <strong className="font-medium text-zinc-900">Demo:</strong>{" "}
              {loading ? (
                "Checking status..."
              ) : payoutAvailable ? (
                <span className="text-[#15803d]">Ready</span>
              ) : (
                <span className="text-[#b45309]">Unavailable — inspect Treasury Cells</span>
              )}
            </span>
          </div>
        </section>

        {/* Active Mandate Summary (Single Compact Card) */}
        <section className="mt-6 rounded-lg border border-zinc-200 bg-white px-5 py-4">
          <div className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4 lg:grid-cols-8">
            <div>
              <div className="text-xs text-zinc-500">Operator</div>
              <div className="mt-1 text-sm font-medium text-[#111827]">Finance Officer</div>
            </div>
            <div>
              <div className="text-xs text-zinc-500">Cell</div>
              <div className="mt-1 text-sm font-medium text-[#111827]">
                <Link href="/passport" className="hover:underline">
                  Supplier Payments
                </Link>
              </div>
            </div>
            <div>
              <div className="text-xs text-zinc-500">Allowed recipient</div>
              <div className="mt-1 text-sm font-medium text-[#111827]">Verified supplier</div>
              <div className="font-mono text-xs text-zinc-500">
                {shortAddr(status?.merchantAddress)}
              </div>
            </div>
            <div>
              <div className="text-xs text-zinc-500">Per-payment cap</div>
              <div className="mt-1 text-sm font-medium text-[#111827]">
                {status?.policy?.maxPerTx || "1 Mock USDC"}
              </div>
            </div>
            <div>
              <div className="text-xs text-zinc-500">24-hour cap</div>
              <div className="mt-1 text-sm font-medium text-[#111827]">
                {status?.policy?.maxPerPeriod || "5 Mock USDC"}
              </div>
              <div className="text-xs text-zinc-500">
                {status?.policy ? `${status.policy.remainingInWindow} left` : "—"}
              </div>
            </div>
            <div>
              <div className="text-xs text-zinc-500">Expiry</div>
              <div className="mt-1 font-mono text-sm text-[#111827]">
                {status?.policy?.validUntil
                  ? `#${status.policy.validUntil.toLocaleString()}`
                  : "—"}
              </div>
            </div>
            <div>
              <div className="text-xs text-zinc-500">Status</div>
              <div
                className={`mt-1 text-sm font-medium ${
                  operatorStatusLabel === "Active"
                    ? "text-[#15803d]"
                    : operatorStatusLabel === "Revoked" || operatorStatusLabel === "Expired"
                      ? "text-[#b91c1c]"
                      : "text-zinc-600"
                }`}
              >
                {operatorStatusLabel}
              </div>
            </div>
            <div>
              <div className="text-xs text-zinc-500">Contract</div>
              {status?.smartAccountId ? (
                <a
                  href={status.smartAccountExplorerUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-1 inline-flex items-center gap-1 font-mono text-xs text-[#1d4ed8] hover:underline"
                >
                  {shortAddr(status.smartAccountId)}
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </a>
              ) : (
                <div className="mt-1 text-sm text-zinc-500">—</div>
              )}
              <div className="text-xs text-zinc-500">{status?.balance || "—"}</div>
            </div>
          </div>
        </section>

        {/* Main Proof Layout: Left 58% Tests / Right 42% Sticky Verdict */}
        <section className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12">
          {/* Left 58% (7 cols) — Try the payout rules */}
          <div className="lg:col-span-7">
            <div className="flex items-baseline justify-between">
              <h2 className="text-xl font-semibold tracking-tight text-[#111827]">
                Try the payout rules
              </h2>
              <span className="text-sm text-zinc-500">Run a payout</span>
            </div>

            <div className="mt-4 overflow-hidden rounded-lg border border-zinc-200 bg-white">
              {/* Group 1: Allowed */}
              <div className="border-b border-zinc-200 bg-zinc-50 px-4 py-2 text-xs font-medium text-zinc-600">
                Allowed
              </div>
              <div className="divide-y divide-zinc-200">
                {allowedTests.map((t) => {
                  const isBusy = busyId === t.id;
                  return (
                    <div
                      key={t.id}
                      className="flex flex-col justify-between gap-3 px-4 py-3.5 sm:flex-row sm:items-center"
                    >
                      <div className="min-w-0">
                        <div className="text-base font-medium text-[#111827]">{t.label}</div>
                        <div className="mt-0.5 text-sm text-zinc-600">
                          {t.detail} · <span className="text-[#15803d]">{t.expectedOutcome}</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={!payoutAvailable || busyId !== null}
                        onClick={() => void runTestRow(t)}
                        className="inline-flex h-9 shrink-0 items-center justify-center rounded-md bg-[#1d4ed8] px-3.5 text-sm font-medium text-white transition-colors hover:bg-[#1e40af] disabled:cursor-not-allowed disabled:bg-zinc-200 disabled:text-zinc-500"
                      >
                        {isBusy ? "Running..." : "Run payout"}
                      </button>
                    </div>
                  );
                })}
              </div>

              {/* Group 2: Diversion attempts (first 3 visible, rest collapsible) */}
              <div className="border-y border-zinc-200 bg-zinc-50 px-4 py-2 text-xs font-medium text-zinc-600">
                Diversion attempts
              </div>
              <div className="divide-y divide-zinc-200">
                {primaryDiversionTests.map((t) => {
                  const isBusy = busyId === t.id;
                  return (
                    <div
                      key={t.id}
                      className="flex flex-col justify-between gap-3 px-4 py-3.5 sm:flex-row sm:items-center"
                    >
                      <div className="min-w-0">
                        <div className="text-base font-medium text-[#111827]">{t.label}</div>
                        <div className="mt-0.5 text-sm text-zinc-600">
                          {t.detail} · <span className="text-zinc-500">{t.expectedOutcome}</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={!payoutAvailable || busyId !== null}
                        onClick={() => void runTestRow(t)}
                        className="inline-flex h-9 shrink-0 items-center justify-center rounded-md border border-zinc-300 bg-white px-3.5 text-sm font-medium text-[#111827] transition-colors hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {isBusy ? "Testing..." : "Test rule"}
                      </button>
                    </div>
                  );
                })}
              </div>

              {/* Collapsible More attack tests */}
              <div className="border-t border-zinc-200 bg-zinc-50/70">
                <button
                  type="button"
                  onClick={() => setShowMoreAttacks((v) => !v)}
                  className="flex w-full items-center justify-between px-4 py-3 text-left text-sm font-medium text-zinc-700 transition-colors hover:bg-zinc-100"
                >
                  <span>More attack tests ({moreDiversionTests.length})</span>
                  <ChevronDown
                    className={`h-4 w-4 text-zinc-500 transition-transform ${
                      showMoreAttacks ? "rotate-180" : ""
                    }`}
                  />
                </button>
                {showMoreAttacks && (
                  <div className="divide-y divide-zinc-200 border-t border-zinc-200 bg-white">
                    {moreDiversionTests.map((t) => {
                      const isBusy = busyId === t.id;
                      return (
                        <div
                          key={t.id}
                          className="flex flex-col justify-between gap-3 px-4 py-3.5 sm:flex-row sm:items-center"
                        >
                          <div className="min-w-0">
                            <div className="text-base font-medium text-[#111827]">{t.label}</div>
                            <div className="mt-0.5 text-sm text-zinc-600">
                              {t.detail} ·{" "}
                              <span className="text-zinc-500">{t.expectedOutcome}</span>
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={!payoutAvailable || busyId !== null}
                            onClick={() => void runTestRow(t)}
                            className="inline-flex h-9 shrink-0 items-center justify-center rounded-md border border-zinc-300 bg-white px-3.5 text-sm font-medium text-[#111827] transition-colors hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {isBusy
                              ? "Testing..."
                              : t.isAgentFlow
                                ? "Run agent payment"
                                : "Test rule"}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Right 42% (5 cols) — Sticky Verdict & Evidence Panel */}
          <div className="lg:col-span-5">
            <div className="lg:sticky lg:top-20">
              <div className="rounded-lg border border-zinc-200 bg-[#f4f4f5] p-5">
                <div className="flex items-center justify-between border-b border-zinc-200 pb-3">
                  <div className="flex items-center gap-2 text-sm font-medium text-zinc-800">
                    <MandateSealMark className="h-4 w-4 text-zinc-700" />
                    <span>Verdict and evidence</span>
                  </div>
                  {activeVerdict && (
                    <span className="text-xs text-zinc-500">{activeVerdict.timestamp}</span>
                  )}
                </div>

                {!activeVerdict ? (
                  <div className="py-10 text-base text-zinc-600">
                    No payout run yet. Start with the legitimate supplier payment.
                  </div>
                ) : (
                  <div className="mt-4 space-y-4">
                    <div>
                      <div
                        className={`text-2xl font-semibold tracking-tight sm:text-[28px] ${
                          activeVerdict.status === "settled"
                            ? "text-[#15803d]"
                            : "text-[#b91c1c]"
                        }`}
                      >
                        {activeVerdict.decision}
                      </div>
                      <p className="mt-1.5 text-sm leading-relaxed text-zinc-700">
                        {activeVerdict.reason}
                      </p>
                    </div>

                    <dl className="divide-y divide-zinc-200/80 border-y border-zinc-200 text-sm">
                      <div className="flex justify-between gap-4 py-2">
                        <dt className="text-zinc-500">Amount</dt>
                        <dd className="font-medium text-[#111827]">{activeVerdict.amount}</dd>
                      </div>
                      <div className="flex justify-between gap-4 py-2">
                        <dt className="text-zinc-500">Recipient</dt>
                        <dd className="text-right font-medium text-[#111827]">
                          {activeVerdict.recipientLabel}
                          {activeVerdict.recipient ? (
                            <span className="ml-1.5 font-mono text-xs font-normal text-zinc-500">
                              {shortAddr(activeVerdict.recipient)}
                            </span>
                          ) : null}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-4 py-2">
                        <dt className="text-zinc-500">Mandate rule</dt>
                        <dd className="text-right text-[#111827]">{activeVerdict.ruleChecked}</dd>
                      </div>
                      <div className="flex justify-between gap-4 py-2">
                        <dt className="text-zinc-500">Execution</dt>
                        <dd className="text-right text-[#111827]">
                          {activeVerdict.executionMode === "settled_transaction"
                            ? "Settled transaction"
                            : activeVerdict.executionMode === "preflight_rejection"
                              ? "Preflight rejection (no funds moved)"
                              : "Simulation"}
                        </dd>
                      </div>
                      {activeVerdict.errorCode !== null && (
                        <div className="flex justify-between gap-4 py-2">
                          <dt className="text-zinc-500">Diagnostic code</dt>
                          <dd className="font-mono text-xs text-zinc-500">
                            #{activeVerdict.errorCode}
                          </dd>
                        </div>
                      )}
                      {activeVerdict.balanceBefore && (
                        <div className="flex justify-between gap-4 py-2">
                          <dt className="text-zinc-500">Treasury balance</dt>
                          <dd className="text-right text-zinc-800">
                            {activeVerdict.balanceBefore} →{" "}
                            {activeVerdict.balanceAfter || status?.balance || "—"}
                          </dd>
                        </div>
                      )}
                    </dl>

                    {activeVerdict.explorerUrl && activeVerdict.txHash && (
                      <div className="flex items-center justify-between gap-2 text-sm">
                        <a
                          href={activeVerdict.explorerUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 font-medium text-[#1d4ed8] hover:underline"
                        >
                          <span>View transaction on Stellar Expert</span>
                          <ArrowUpRight className="h-4 w-4" />
                        </a>
                        <button
                          type="button"
                          onClick={() => copyText("tx", activeVerdict.txHash!)}
                          className="inline-flex items-center gap-1 font-mono text-xs text-zinc-500 hover:text-zinc-900"
                        >
                          {copiedKey === "tx" ? (
                            <Check className="h-3.5 w-3.5 text-[#15803d]" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          {shortAddr(activeVerdict.txHash)}
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* Recent Ledger directly inside verdict panel */}
                <div className="mt-6 border-t border-zinc-200 pt-4">
                  <h3 className="text-sm font-medium text-zinc-800">Recent payout ledger</h3>
                  {history.length === 0 && events.length === 0 ? (
                    <p className="mt-2 text-sm text-zinc-500">
                      Settled transactions and blocked attempts will appear here.
                    </p>
                  ) : (
                    <ul className="mt-2 divide-y divide-zinc-200/80 text-sm">
                      {history.slice(0, 4).map((item) => (
                        <li key={item.id} className="flex items-center justify-between gap-2 py-2">
                          <div className="min-w-0">
                            <div className="truncate font-medium text-[#111827]">{item.title}</div>
                            <div className="text-xs text-zinc-500">
                              <span
                                className={
                                  item.status === "settled"
                                    ? "text-[#15803d]"
                                    : "text-[#b91c1c]"
                                }
                              >
                                {item.status === "settled" ? "Settled" : "Blocked"}
                              </span>{" "}
                              · {item.amount}
                            </div>
                          </div>
                          {item.explorerUrl ? (
                            <a
                              href={item.explorerUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-[#1d4ed8] hover:underline"
                            >
                              Explorer
                              <ArrowUpRight className="h-3.5 w-3.5" />
                            </a>
                          ) : (
                            <span className="shrink-0 font-mono text-xs text-zinc-500">
                              {item.errorCode ? `#${item.errorCode}` : "Stopped"}
                            </span>
                          )}
                        </li>
                      ))}
                      {history.length === 0 &&
                        events.slice(0, 4).map((ev) => (
                          <li key={ev.id} className="flex items-center justify-between gap-2 py-2">
                            <div className="min-w-0">
                              <div className="truncate font-medium text-[#111827]">
                                {ev.type === "enforced"
                                  ? `Payout ${ev.amount || ""}`
                                  : ev.type === "installed"
                                    ? "Mandate installed"
                                    : "Mandate revoked"}
                              </div>
                              <div className="font-mono text-xs text-zinc-500">
                                Ledger #{ev.ledger.toLocaleString()}
                              </div>
                            </div>
                            <a
                              href={ev.explorerUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-[#1d4ed8] hover:underline"
                            >
                              Explorer
                              <ArrowUpRight className="h-3.5 w-3.5" />
                            </a>
                          </li>
                        ))}
                    </ul>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* How it works */}
        <section id="how-it-works" className="mt-14 border-t border-zinc-200 pt-10">
          <h2 className="text-2xl font-semibold tracking-tight text-[#111827]">How it works</h2>

          {/* Simple 3-step visual */}
          <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="rounded-lg border border-zinc-200 bg-white p-5">
              <div className="font-mono text-xs text-zinc-500">01</div>
              <h3 className="mt-2 text-base font-semibold text-[#111827]">
                Operator proposes payment
              </h3>
              <p className="mt-1 text-sm text-zinc-600">
                A finance officer or automated agent signs a token transfer against the treasury
                smart account.
              </p>
            </div>
            <div className="rounded-lg border border-zinc-200 bg-white p-5">
              <div className="font-mono text-xs text-zinc-500">02</div>
              <h3 className="mt-2 text-base font-semibold text-[#111827]">
                Soroban checks pre-committed mandate
              </h3>
              <p className="mt-1 text-sm text-zinc-600">
                The contract verifies recipient whitelist, per-payment cap, 24-hour budget, expiry
                and transfer-only scope.
              </p>
            </div>
            <div className="rounded-lg border border-zinc-200 bg-white p-5">
              <div className="font-mono text-xs text-zinc-500">03</div>
              <h3 className="mt-2 text-base font-semibold text-[#111827]">
                Funds settle or stop before moving
              </h3>
              <p className="mt-1 text-sm text-zinc-600">
                Approved supplier payouts settle on Stellar. Changed addresses, inflated invoices or
                revoked keys fail before settlement.
              </p>
            </div>
          </div>

          {/* Short sections: Why cells, Proof, Limitations */}
          <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-3">
            <div>
              <h3 className="text-base font-semibold text-[#111827]">Why isolated cells</h3>
              <p className="mt-2 text-sm leading-relaxed text-zinc-600">
                Organisations run separate treasury cells per department or programme — such as
                Supplier Payments and Contractor Payroll — so a compromised operator or kill switch
                in one cell cannot reach funds in another.
              </p>
              <Link
                href="/passport"
                className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-[#1d4ed8] hover:underline"
              >
                Inspect Treasury Cells
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            <div>
              <h3 className="text-base font-semibold text-[#111827]">Proof and tests</h3>
              <p className="mt-2 text-sm leading-relaxed text-zinc-600">
                Verified by 13 Soroban contract unit tests, HTTP authentication and replay tests,
                and two isolated smart-account cells deployed on Stellar Testnet via MandateFactory
                and indexed in MandateRegistry.
              </p>
            </div>

            <div>
              <h3 className="text-base font-semibold text-[#111827]">Honest limitations</h3>
              <p className="mt-2 text-sm leading-relaxed text-zinc-600">
                Runs on Stellar Testnet using Mock USDC (not Circle USDC). Contracts are unaudited.
                Owner-key custody and off-chain supplier verification remain the organisation&apos;s
                responsibility. Confidential payout amounts (Mandate Veil) are roadmap pending
                v0.8.0 TypeScript prover alignment.
              </p>
            </div>
          </div>
        </section>

        {/* Owner Admin (Collapsed below proof) */}
        <section className="mt-10 rounded-lg border border-zinc-200 bg-white">
          <div className="flex flex-col justify-between gap-3 px-5 py-4 sm:flex-row sm:items-center">
            <div className="flex items-center gap-2.5 text-sm">
              {ownerSession.authenticated ? (
                <Unlock className="h-4 w-4 text-[#15803d]" />
              ) : (
                <Lock className="h-4 w-4 text-zinc-500" />
              )}
              <span className="font-medium text-[#111827]">Owner admin</span>
              <span className="text-zinc-600">
                {ownerSession.authenticated
                  ? "Unlocked — add mandates, revoke operators or withdraw."
                  : "Owner admin locked. Unlock to add mandates, revoke operators or withdraw."}
              </span>
            </div>

            <div className="flex items-center gap-2">
              {ownerSession.authenticated ? (
                <>
                  <button
                    type="button"
                    onClick={() => setOwnerOpen((v) => !v)}
                    className="h-9 rounded-md border border-zinc-300 bg-white px-3 text-sm font-medium text-[#111827] hover:bg-zinc-100"
                  >
                    {ownerOpen ? "Hide controls" : "Open controls"}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleOwnerLogout()}
                    className="h-9 rounded-md px-3 text-sm text-zinc-600 hover:bg-zinc-100"
                  >
                    Lock
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setOwnerOpen((v) => !v)}
                  className="h-9 rounded-md border border-zinc-300 bg-white px-3.5 text-sm font-medium text-[#111827] hover:bg-zinc-100"
                >
                  Unlock
                </button>
              )}
            </div>
          </div>

          {ownerOpen && !ownerSession.authenticated && (
            <div className="border-t border-zinc-200 px-5 py-4">
              {ownerSession.mutationsDisabled ? (
                <p className="text-sm text-[#b45309]">
                  Public Owner mutations are disabled on this deployment.
                </p>
              ) : (
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                  {ownerSession.requiresToken && (
                    <input
                      type="password"
                      value={ownerTokenInput}
                      onChange={(e) => setOwnerTokenInput(e.target.value)}
                      placeholder="Owner admin token"
                      className="h-9 w-full rounded-md border border-zinc-300 px-3 text-sm sm:w-64"
                    />
                  )}
                  <button
                    type="button"
                    disabled={busyId !== null}
                    onClick={() => void handleOwnerLogin()}
                    className="h-9 rounded-md bg-[#1d4ed8] px-4 text-sm font-medium text-white hover:bg-[#1e40af] disabled:opacity-50"
                  >
                    {busyId === "owner-login" ? "Unlocking..." : "Start Owner session"}
                  </button>
                  {ownerAuthError && (
                    <span className="text-sm text-[#b91c1c]">{ownerAuthError}</span>
                  )}
                </div>
              )}
            </div>
          )}

          {ownerOpen && ownerSession.authenticated && (
            <div className="space-y-6 border-t border-zinc-200 px-5 py-5">
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={!payoutAvailable || busyId !== null}
                  onClick={() => setCreateModalOpen(true)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-md bg-[#1d4ed8] px-3.5 text-sm font-medium text-white hover:bg-[#1e40af] disabled:opacity-50"
                >
                  <Plus className="h-4 w-4" />
                  <span>Add operator mandate</span>
                </button>

                <button
                  type="button"
                  disabled={!payoutAvailable || busyId !== null}
                  onClick={() => void callOwnerAction("revoke", { role: "agent" })}
                  className="inline-flex h-9 items-center gap-1.5 rounded-md border border-red-300 bg-red-50 px-3.5 text-sm font-medium text-[#b91c1c] hover:bg-red-100 disabled:opacity-50"
                >
                  <Power className="h-4 w-4" />
                  <span>Kill switch</span>
                </button>

                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min="0.1"
                    step="0.5"
                    value={withdrawAmount}
                    onChange={(e) => setWithdrawAmount(e.target.value)}
                    aria-label="Withdraw amount in Mock USDC"
                    className="h-9 w-24 rounded-md border border-zinc-300 px-2.5 text-sm"
                  />
                  <button
                    type="button"
                    disabled={!payoutAvailable || busyId !== null}
                    onClick={() => void handleOwnerWithdraw()}
                    className="inline-flex h-9 items-center gap-1.5 rounded-md border border-zinc-300 bg-white px-3.5 text-sm font-medium text-[#111827] hover:bg-zinc-100 disabled:opacity-50"
                  >
                    <Wallet className="h-4 w-4" />
                    <span>Withdraw to owner</span>
                  </button>
                </div>
              </div>

              {status?.fleet && status.fleet.length > 0 && (
                <div>
                  <h3 className="text-sm font-medium text-zinc-700">Active mandates</h3>
                  <div className="mt-2 divide-y divide-zinc-200 rounded-md border border-zinc-200">
                    {status.fleet.map((agent) => (
                      <div
                        key={agent.role}
                        className="flex flex-col justify-between gap-2 px-4 py-3 text-sm sm:flex-row sm:items-center"
                      >
                        <div>
                          <span className="font-medium text-[#111827]">{agent.label}</span>
                          <span className="ml-2 font-mono text-xs text-zinc-500">
                            {shortAddr(agent.publicKey)}
                          </span>
                          <div className="text-xs text-zinc-600">
                            {agent.policy
                              ? `Per payment: ${agent.policy.maxPerTx} · 24h cap: ${agent.policy.maxPerPeriod}`
                              : "No active policy"}
                          </div>
                        </div>
                        <div className="flex items-center gap-3">
                          <span
                            className={`text-xs font-medium ${
                              agent.status === "Active" ? "text-[#15803d]" : "text-[#b91c1c]"
                            }`}
                          >
                            {agent.status}
                          </span>
                          {agent.status === "Active" && (
                            <button
                              type="button"
                              disabled={!payoutAvailable || busyId !== null}
                              onClick={() => void callOwnerAction("revoke", { role: agent.role })}
                              className="text-xs font-medium text-[#b91c1c] hover:underline disabled:opacity-50"
                            >
                              Revoke operator
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>

        {/* Footer */}
        <footer className="mt-12 flex flex-col justify-between gap-4 border-t border-zinc-200 pt-6 text-sm text-zinc-600 sm:flex-row sm:items-center">
          <div className="flex items-center gap-2">
            <MandateSealMark className="h-4 w-4 text-zinc-700" />
            <span>Mandate — Pre-committed payouts on Stellar Soroban</span>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <a
              href="https://github.com/Chima30/mandate"
              target="_blank"
              rel="noreferrer"
              className="hover:text-[#111827] hover:underline"
            >
              GitHub
            </a>
            <Link href="/passport" className="hover:text-[#111827] hover:underline">
              Treasury Cells
            </Link>
            <a
              href="https://stellar.expert/explorer/testnet/contract/CBHS44KEM5W3Y6UTIM4JEHJJ6XHYXPELYHJCKOO2SLGWCN3D5EFNDFYD"
              target="_blank"
              rel="noreferrer"
              className="hover:text-[#111827] hover:underline"
            >
              Registry Contract
            </a>
            <a
              href="https://github.com/Chima30/mandate#readme"
              target="_blank"
              rel="noreferrer"
              className="hover:text-[#111827] hover:underline"
            >
              Docs
            </a>
          </div>
        </footer>
      </main>

      <CreateMandateModal
        open={createModalOpen}
        defaultMerchant={status?.merchantAddress || ""}
        busy={busyId !== null}
        onClose={() => setCreateModalOpen(false)}
        onSubmit={async (payload) => {
          await callOwnerAction("create", payload);
          setCreateModalOpen(false);
        }}
      />
    </div>
  );
}
