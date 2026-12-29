"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  Copy,
  Power,
  Plus,
  RefreshCw,
  RotateCcw,
  Wallet,
  X,
} from "lucide-react";
import { CreateMandateModal } from "./components/CreateMandateModal";
import { InvoiceMandateSection } from "./components/InvoiceMandateSection";
import {
  AnimatedBalance,
  ExpandableAddress,
  ForkedRoute,
  MandateSeal,
  useInViewOnce,
  type RouteState,
} from "./components/MandateMotif";
import {
  HeaderOwnerWallet,
  OwnerWalletInstrument,
  useOwnerWallet,
} from "./components/OwnerWallet";
import {
  SUBMISSION_PROOF_BUNDLE,
  VERIFIED_EVIDENCE_RECEIPTS,
  VERIFIED_HISTORICAL_LEDGER,
} from "./lib/evidence";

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
}

interface CellView {
  cellId: string;
  label: string;
  accountAddress: string;
  accountExplorerUrl: string;
  policyAddress: string;
  balanceUsdc: string;
}

interface CellsResponse {
  sharedOwner?: { address: string; explorerUrl: string };
  cells: CellView[];
}

interface VerdictRow {
  id: string;
  attempt: string;
  amount: string;
  recipientLabel: string;
  recipient: string;
  ruleChecked: string;
  status: "settled" | "blocked" | "unconfirmed";
  reason: string;
  errorCode: number | null;
  executionMode: "settled_transaction" | "preflight_rejection" | "simulation" | "unconfirmed_tx";
  txHash?: string;
  explorerUrl?: string;
  timestamp: string;
}

interface OwnerSessionState {
  authenticated: boolean;
  requiresToken: boolean;
  mutationsDisabled: boolean;
}

type ClauseKey = "supplier" | "perTx" | "rolling" | "expiry" | "authority" | "killSwitch" | null;

interface AttackClause {
  num: string;
  id: string;
  apiScene: string;
  attack: string;
  rule: string;
  expectedVerdict: string;
  flashClause: ClauseKey;
  checkIndex: number;
  isAgentFlow?: boolean;
  isKillSwitch?: boolean;
}

const PRIMARY_ATTACKS: AttackClause[] = [
  {
    num: "01",
    id: "changed-address",
    apiScene: "fake-changed-address",
    attack: "Changed-address invoice",
    rule: "Recipient not on pre-committed supplier whitelist",
    expectedVerdict: "BLOCKED",
    flashClause: "supplier",
    checkIndex: 0,
  },
  {
    num: "02",
    id: "inflated",
    apiScene: "inflated-invoice",
    attack: "Inflated invoice (2.00 Mock USDC)",
    rule: "Per-payment cap (1.00 Mock USDC) exceeded",
    expectedVerdict: "BLOCKED",
    flashClause: "perTx",
    checkIndex: 1,
  },
  {
    num: "03",
    id: "payload-sub",
    apiScene: "payload-substitution",
    attack: "Payload substitution (approve instead of transfer)",
    rule: "Transfer-only authority blocks token approvals",
    expectedVerdict: "BLOCKED",
    flashClause: "authority",
    checkIndex: 3,
  },
];

const MORE_ATTACKS: AttackClause[] = [
  {
    num: "04",
    id: "lookalike",
    apiScene: "lookalike-address",
    attack: "Lookalike address",
    rule: "Address-poisoning lookalike rejected by exact whitelist check",
    expectedVerdict: "BLOCKED",
    flashClause: "supplier",
    checkIndex: 0,
  },
  {
    num: "05",
    id: "cap-drain",
    apiScene: "rolling-cap-drain",
    attack: "Rolling-cap drain",
    rule: "Cumulative 24-hour budget (5.00 Mock USDC) reached",
    expectedVerdict: "BLOCKED",
    flashClause: "rolling",
    checkIndex: 1,
  },
  {
    num: "06",
    id: "expired",
    apiScene: "expired-mandate",
    attack: "Expired-mandate fixture",
    rule: "Separate expired-ledger fixture past pre-committed valid_until",
    expectedVerdict: "BLOCKED",
    flashClause: "expiry",
    checkIndex: 2,
  },
  {
    num: "07",
    id: "cross-op",
    apiScene: "independent-operators",
    attack: "Cross-operator isolation",
    rule: "Unauthorized key cannot spend from another operator rule or cell",
    expectedVerdict: "BLOCKED",
    flashClause: "killSwitch",
    checkIndex: 0,
  },
  {
    num: "08",
    id: "ai-agent",
    apiScene: "ai_procurement_agent",
    attack: "AI procurement agent invoice",
    rule: "Automated x402-style invoice checked against the same Soroban mandate",
    expectedVerdict: "ENFORCED",
    flashClause: "supplier",
    checkIndex: 0,
    isAgentFlow: true,
  },
  {
    num: "09",
    id: "kill-switch",
    apiScene: "kill_switch_retry",
    attack: "Kill switch retry",
    rule: "Owner revokes operator mandate; subsequent payout retry stops",
    expectedVerdict: "REVOKED",
    flashClause: "killSwitch",
    checkIndex: 2,
    isKillSwitch: true,
  },
];

const HOW_CLAUSES = [
  {
    num: "01",
    title: "Commit",
    body: "Owner approves supplier, per-payment cap, 24-hour cap and expiry in Soroban.",
  },
  {
    num: "02",
    title: "Request",
    body: "Finance officer or automated operator signs a transfer against the treasury cell.",
  },
  {
    num: "03",
    title: "Verify",
    body: "Soroban checks signature, supplier whitelist, caps, expiry and transfer-only scope.",
  },
  {
    num: "04",
    title: "Settle or stop",
    body: "Funds settle only if every clause passes; any diversion terminates before settlement.",
  },
  {
    num: "05",
    title: "Receipt",
    body: "Settled transaction hash or preflight diagnostic evidence is recorded in the ledger.",
  },
];

function shortAddr(addr: string | undefined | null): string {
  if (!addr) return "—";
  if (addr.length <= 16) return addr;
  return `${addr.slice(0, 6)}...${addr.slice(-6)}`;
}

function parseBalanceNum(bal: string | undefined | null): number | null {
  if (!bal) return null;
  const n = Number.parseFloat(bal.replace(/[^0-9.]/g, ""));
  return Number.isFinite(n) ? n : null;
}

function formatApproxExpiry(validUntil?: number | null, currentLedger?: number): string {
  const target = validUntil ?? 6919652;
  if (!currentLedger || target <= currentLedger) {
    return `Ledger #${target.toLocaleString()}`;
  }
  const approxMs = Date.now() + (target - currentLedger) * 5000;
  const d = new Date(approxMs).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  return `~${d} · #${target.toLocaleString()}`;
}

function plainReason(reason: string, code: number | null): string {
  if (code === 3901) return "Amount exceeds the per-payment cap locked in the mandate.";
  if (code === 3902) return "Payment exceeds the rolling 24-hour spending cap.";
  if (code === 3903) return "Recipient address is not on the pre-committed supplier whitelist.";
  if (code === 3904 || code === 3000 || code === 3001 || code === 3002)
    return "Operator mandate is expired or revoked by the owner.";
  if (code === 3905) return "Transfer-only authority blocks token approvals and contract edits.";
  if (code === 3004 || code === 3016)
    return "Signer key is not authorized for this treasury cell.";
  return reason;
}

export default function MandateHomePage() {
  const [status, setStatus] = useState<StatusResponse | null>(null);
  const [cellsData, setCellsData] = useState<CellsResponse | null>(null);
  const [ownerSession, setOwnerSession] = useState<OwnerSessionState>({
    authenticated: false,
    requiresToken: false,
    mutationsDisabled: false,
  });

  const [loading, setLoading] = useState(true);
  const [scrolled, setScrolled] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [busyStage, setBusyStage] = useState<string>("");
  const [routeState, setRouteState] = useState<RouteState>("idle");
  const [activeCheckIndex, setActiveCheckIndex] = useState<number>(-1);
  const [flashedClause, setFlashedClause] = useState<ClauseKey>(null);
  const [balanceNotice, setBalanceNotice] = useState<string | null>(null);
  const [sealKey, setSealKey] = useState<number>(0);
  const [verdictRows, setVerdictRows] = useState<VerdictRow[]>([]);
  const [showMoreAttacks, setShowMoreAttacks] = useState(false);

  // Header Demo menu
  const [demoMenuOpen, setDemoMenuOpen] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const demoMenuRef = useRef<HTMLDivElement>(null);

  // Owner admin (collapsed at bottom)
  const [ownerOpen, setOwnerOpen] = useState(false);
  const [ownerTokenInput, setOwnerTokenInput] = useState("");
  const [ownerAuthError, setOwnerAuthError] = useState<string | null>(null);
  const [withdrawAmount, setWithdrawAmount] = useState("1.0");
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const ownerWallet = useOwnerWallet();

  // Scroll observers for disciplined reveal animations
  const cellsSection = useInViewOnce<HTMLElement>();
  const howSection = useInViewOnce<HTMLElement>();
  const evidenceSection = useInViewOnce<HTMLElement>();

  const payoutAvailable = status ? status.payoutServiceAvailable !== false : false;

  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const [statusRes, cellsRes, sessionRes] = await Promise.all([
        fetch("/api/status", { cache: "no-store" }),
        fetch("/api/cells", { cache: "no-store" }),
        fetch("/api/owner/session", { cache: "no-store" }),
      ]);
      const statusJson = (await statusRes.json()) as StatusResponse;
      setStatus(statusJson);
      if (statusJson.agentStatus === "Revoked") {
        setRouteState("revoked");
      }
      if (cellsRes.ok) {
        const cJson = (await cellsRes.json()) as CellsResponse;
        setCellsData(cJson);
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

  // Persist verdict ledger receipts across page refresh
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("mandate_verdict_ledger_v1");
      if (saved) {
        const parsed = JSON.parse(saved) as VerdictRow[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          setVerdictRows(parsed.slice(0, 12));
        }
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    if (verdictRows.length === 0) return;
    try {
      window.localStorage.setItem(
        "mandate_verdict_ledger_v1",
        JSON.stringify(verdictRows.slice(0, 12))
      );
    } catch {
      // ignore storage errors
    }
  }, [verdictRows]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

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
    setTimeout(() => setCopiedKey(null), 1500);
  };

  const triggerClauseFlash = (clause: ClauseKey) => {
    setFlashedClause(null);
    requestAnimationFrame(() => setFlashedClause(clause));
    setTimeout(() => setFlashedClause(null), 500);
  };

  const prependVerdict = (row: VerdictRow) => {
    setVerdictRows((prev) => [row, ...prev].slice(0, 12));
  };

  const checkPendingTx = async (rowId: string, txHash: string) => {
    try {
      const res = await fetch(`/api/tx/verify?hash=${encodeURIComponent(txHash)}`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (data.confirmed) {
        await fetchAll();
        setRouteState("settled");
        setBalanceNotice("Balance updated");
        setVerdictRows((prev) =>
          prev.map((r) =>
            r.id === rowId
              ? {
                  ...r,
                  status: "settled",
                  executionMode: "settled_transaction",
                  reason: `Confirmed on Stellar Testnet (Ledger #${data.ledger ?? "—"}).`,
                  explorerUrl: data.explorerUrl || r.explorerUrl,
                }
              : r
          )
        );
      }
    } catch {
      // keep unconfirmed
    }
  };

  const runLegitimate = async () => {
    if (!payoutAvailable || busyId) return;
    setBusyId("legitimate");
    setBusyStage("Checking mandate...");
    setBalanceNotice(null);
    setRouteState("running-approved");
    setActiveCheckIndex(0);

    // Sequential clause lights while Soroban verifies (never fakes settlement before chain confirmation)
    const t1 = setTimeout(() => setActiveCheckIndex(1), 180);
    const t2 = setTimeout(() => setActiveCheckIndex(2), 360);
    const t3 = setTimeout(() => {
      setActiveCheckIndex(3);
      setBusyStage("Confirming on Stellar...");
    }, 540);

    try {
      const res = await fetch("/api/payout/scene", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scene: "legitimate" }),
      });
      const data = await res.json();
      const decision: "settled" | "blocked" | "unconfirmed" =
        data.decision === "settled" || (data.status === "settled" && Boolean(data.fundsMoved))
          ? "settled"
          : data.decision === "unconfirmed"
            ? "unconfirmed"
            : "blocked";
      const errCode = typeof data.errorCode === "number" ? data.errorCode : null;
      const rawHash = typeof data.txHash === "string" ? data.txHash.trim().toLowerCase() : undefined;
      const verifiedUrl =
        rawHash && /^[0-9a-f]{64}$/.test(rawHash)
          ? `https://stellar.expert/explorer/testnet/tx/${rawHash}`
          : undefined;

      if (decision === "settled") {
        await fetchAll();
        setRouteState("settled");
        setActiveCheckIndex(3);
        setBalanceNotice("Balance updated");
      } else if (decision === "unconfirmed") {
        setRouteState("idle");
        setBalanceNotice("Balance unchanged (unconfirmed)");
      } else {
        setRouteState("blocked");
        setBalanceNotice("Balance unchanged");
        triggerClauseFlash(errCode === 3000 ? "killSwitch" : "supplier");
      }
      prependVerdict({
        id: `${Date.now()}`,
        attempt: "Legitimate supplier payout",
        amount: data.amount || "0.50 Mock USDC",
        recipientLabel: "Verified supplier",
        recipient: data.recipient || status?.merchantAddress || "",
        ruleChecked: data.ruleChecked || "Supplier whitelist + Per-payment cap",
        status: decision,
        reason:
          decision === "settled"
            ? "Confirmed on Stellar Testnet · Verified supplier, amount within caps, mandate active."
            : decision === "unconfirmed"
              ? "Submission not confirmed within polling window. Balance was not decremented."
              : plainReason(data.reason || data.error || "Rejected on-chain.", errCode),
        errorCode: errCode,
        executionMode:
          decision === "settled"
            ? "settled_transaction"
            : decision === "unconfirmed"
              ? "unconfirmed_tx"
              : "preflight_rejection",
        txHash: rawHash,
        explorerUrl: verifiedUrl,
        timestamp: new Date().toLocaleTimeString(),
      });
    } catch {
      setRouteState("blocked");
      setBalanceNotice("Balance unchanged");
    } finally {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
      setBusyId(null);
      setBusyStage("");
    }
  };

  const runAttack = async (clause: AttackClause) => {
    if (!payoutAvailable || busyId) return;
    setBusyId(clause.id);
    setBusyStage("Checking mandate...");
    setBalanceNotice(null);
    setRouteState(clause.isAgentFlow ? "running-approved" : "running-diversion");
    setActiveCheckIndex(clause.checkIndex);

    const tSubmit = setTimeout(() => setBusyStage("Submitting to Stellar..."), 450);

    try {
      if (clause.isAgentFlow) {
        const res = await fetch("/api/agent", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            prompt: "Pay the standard verified market feed invoice (0.50 Mock USDC).",
            role: "agent",
          }),
        });
        const data = await res.json();
        await fetchAll();
        const settled = Boolean(data.txHash);
        const errCode = typeof data.errorCode === "number" ? data.errorCode : null;
        setRouteState(settled ? "settled" : "blocked");
        setBalanceNotice(settled ? "Balance updated" : "Balance unchanged");
        if (!settled) triggerClauseFlash(clause.flashClause);
        prependVerdict({
          id: `${Date.now()}`,
          attempt: clause.attack,
          amount: "0.50 Mock USDC",
          recipientLabel: "Verified supplier",
          recipient: status?.merchantAddress || "",
          ruleChecked: "Supplier whitelist + Per-payment cap",
          status: settled ? "settled" : "blocked",
          reason: settled
            ? "Automated invoice matched pre-committed supplier and cap."
            : plainReason(data.summary || data.error || "Rejected by mandate.", errCode),
          errorCode: errCode,
          executionMode: settled ? "settled_transaction" : "preflight_rejection",
          txHash: data.txHash,
          explorerUrl: data.explorerUrl,
          timestamp: new Date().toLocaleTimeString(),
        });
        return;
      }

      if (clause.isKillSwitch) {
        if (!ownerSession.authenticated) {
          setOwnerOpen(true);
          setRouteState("blocked");
          setBalanceNotice("Balance unchanged");
          triggerClauseFlash("killSwitch");
          prependVerdict({
            id: `${Date.now()}`,
            attempt: clause.attack,
            amount: "0.50 Mock USDC",
            recipientLabel: "Verified supplier",
            recipient: status?.merchantAddress || "",
            ruleChecked: "Owner kill switch",
            status: "blocked",
            reason: "Unlock Owner admin at the bottom to revoke the operator and test retry.",
            errorCode: 401,
            executionMode: "simulation",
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
        setRouteState("revoked");
        setBalanceNotice("Balance unchanged");
        triggerClauseFlash("killSwitch");
        prependVerdict({
          id: `${Date.now()}`,
          attempt: clause.attack,
          amount: "0.50 Mock USDC",
          recipientLabel: "Verified supplier",
          recipient: status?.merchantAddress || "",
          ruleChecked: "Operator revocation check",
          status: "blocked",
          reason:
            retryData.reason ||
            "Owner revoked operator mandate on Soroban; subsequent retry stopped before funds moved.",
          errorCode: retryData.errorCode ?? 3000,
          executionMode: revokeData.txHash ? "settled_transaction" : "preflight_rejection",
          txHash: revokeData.txHash,
          explorerUrl: revokeData.explorerUrl,
          timestamp: new Date().toLocaleTimeString(),
        });
        return;
      }

      const res = await fetch("/api/payout/scene", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scene: clause.apiScene }),
      });
      const data = await res.json();
      await fetchAll();
      const settled = data.status === "settled" || Boolean(data.fundsMoved);
      const errCode = typeof data.errorCode === "number" ? data.errorCode : null;
      setRouteState(settled ? "settled" : "blocked");
      setBalanceNotice(settled ? "Balance updated" : "Balance unchanged");
      if (!settled) {
        triggerClauseFlash(clause.flashClause);
      }
      prependVerdict({
        id: `${Date.now()}`,
        attempt: clause.attack,
        amount: data.amount || "0.50 Mock USDC",
        recipientLabel: data.recipientLabel || "Unapproved recipient",
        recipient: data.recipient || "",
        ruleChecked: data.ruleChecked || clause.rule,
        status: settled ? "settled" : "blocked",
        reason: settled
          ? "Settled on Stellar Testnet."
          : plainReason(data.reason || data.error || "Stopped by Soroban policy.", errCode),
        errorCode: errCode,
        executionMode:
          data.executionMode || (settled ? "settled_transaction" : "preflight_rejection"),
        txHash: data.txHash,
        explorerUrl: data.explorerUrl,
        timestamp: new Date().toLocaleTimeString(),
      });
    } catch {
      setRouteState("blocked");
      setBalanceNotice("Balance unchanged");
    } finally {
      clearTimeout(tSubmit);
      setBusyId(null);
      setBusyStage("");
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
        setOwnerAuthError(data.error || "Unable to unlock owner controls.");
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
    setBusyStage("Submitting to Stellar...");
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
      if (action === "revoke" && res.ok && data.ok !== false) {
        setRouteState("revoked");
        triggerClauseFlash("killSwitch");
      } else if (action === "reset-demo" && res.ok && data.ok !== false) {
        setRouteState("idle");
        setSealKey((k) => k + 1);
      }
      prependVerdict({
        id: `${Date.now()}`,
        attempt:
          action === "revoke"
            ? "Owner kill switch"
            : action === "reset-demo"
              ? "Reset demo mandate"
              : "Add operator mandate",
        amount: "—",
        recipientLabel: "Supplier Payments cell",
        recipient: status?.smartAccountId || "",
        ruleChecked: "Unrestricted Owner rule (#0)",
        status: res.ok && data.ok !== false ? "settled" : "blocked",
        reason:
          res.ok && data.ok !== false
            ? action === "revoke"
              ? "Operator revoked on Soroban."
              : action === "reset-demo"
                ? "Finance Officer mandate restored on Soroban."
                : "New scoped operator mandate installed."
            : data.error || "Owner session required.",
        errorCode: res.ok ? null : res.status,
        executionMode: data.txHash ? "settled_transaction" : "preflight_rejection",
        txHash: data.txHash,
        explorerUrl: data.explorerUrl,
        timestamp: new Date().toLocaleTimeString(),
      });
    } finally {
      setBusyId(null);
      setBusyStage("");
    }
  };

  const handleOwnerWithdraw = async () => {
    if (!payoutAvailable) return;
    setBusyId("owner-withdraw");
    setBusyStage("Submitting to Stellar...");
    try {
      const res = await fetch("/api/owner/withdraw", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amountUsdc: withdrawAmount }),
      });
      const data = await res.json();
      await fetchAll();
      prependVerdict({
        id: `${Date.now()}`,
        attempt: "Withdraw to owner",
        amount: `${withdrawAmount} Mock USDC`,
        recipientLabel: "Shared owner",
        recipient: status?.ownerPublicKey || "",
        ruleChecked: "Unrestricted Owner rule (#0)",
        status: res.ok && data.ok !== false ? "settled" : "blocked",
        reason:
          res.ok && data.ok !== false
            ? "Owner withdrew funds freely."
            : data.error || "Owner withdrawal failed.",
        errorCode: res.ok ? null : res.status,
        executionMode: data.txHash ? "settled_transaction" : "preflight_rejection",
        txHash: data.txHash,
        explorerUrl: data.explorerUrl,
        timestamp: new Date().toLocaleTimeString(),
      });
    } finally {
      setBusyId(null);
      setBusyStage("");
    }
  };

  const supplierCell = cellsData?.cells?.find((c) => c.cellId === "supplier");
  const payrollCell = cellsData?.cells?.find((c) => c.cellId === "payroll");
  const sharedOwnerAddr =
    cellsData?.sharedOwner?.address || "GAFNURGO6IOKWY6DA5AHJJAWAUEIM7NDITSMLLQEAVSSDPRWPQMKRB7M";
  const sharedOwnerExplorer =
    cellsData?.sharedOwner?.explorerUrl ||
    `https://stellar.expert/explorer/testnet/account/${sharedOwnerAddr}`;

  const liveBalanceNum = parseBalanceNum(status?.balance);
  const supplierBalNum = liveBalanceNum ?? parseBalanceNum(supplierCell?.balanceUsdc);
  const payrollBalNum = parseBalanceNum(payrollCell?.balanceUsdc);
  const treasuryTotalNum =
    supplierBalNum !== null && payrollBalNum !== null
      ? supplierBalNum + payrollBalNum
      : null;

  return (
    <div id="live-proof" className="min-h-screen bg-[#F4F0E6] text-[#10131A]">
      {/* Header — 60px, gains hairline and paper backdrop after scroll */}
      <header
        className={`sticky top-0 z-30 h-[60px] transition-colors duration-150 ${
          scrolled
            ? "border-b border-[#10131A]/15 bg-[#F4F0E6]/95 backdrop-blur"
            : "border-b border-transparent bg-[#F4F0E6]"
        }`}
      >
        <div className="mx-auto flex h-full max-w-[1280px] items-center justify-between gap-4 px-4 sm:px-8">
          <Link href="/" className="flex items-center gap-2.5 text-[#10131A]">
            <MandateSeal className="h-6 w-6" strokeColor="#10131A" accentColor="#B98A2F" />
            <span className="font-display text-xl font-medium tracking-tight">Mandate</span>
          </Link>

          <nav className="hidden items-center gap-7 text-sm text-[#10131A]/75 md:flex">
            <a href="#live-proof" className="font-medium text-[#10131A]">
              Live Proof
            </a>
            <Link href="/passport" className="transition-colors duration-150 hover:text-[#10131A]">
              Treasury Cells
            </Link>
            <a href="#how-it-works" className="transition-colors duration-150 hover:text-[#10131A]">
              How It Works
            </a>
            <a href="#evidence" className="transition-colors duration-150 hover:text-[#10131A]">
              Evidence
            </a>
          </nav>

          <div className="flex items-center gap-2.5 sm:gap-3">
            <div className="hidden items-center gap-2 text-xs text-[#10131A]/75 md:flex">
              <span
                className={`h-2 w-2 rounded-full ${
                  loading || busyId
                    ? "animate-status-pulse bg-[#2447F9]"
                    : payoutAvailable
                      ? "bg-[#137A4A]"
                      : "bg-[#B98A2F]"
                }`}
              />
              <span>Stellar Testnet</span>
              {status?.currentLedger ? (
                <span className="font-mono text-[#10131A]/55">
                  #{status.currentLedger.toLocaleString()}
                </span>
              ) : null}
            </div>

            <HeaderOwnerWallet wallet={ownerWallet} />

            <div className="relative" ref={demoMenuRef}>
              <button
                type="button"
                onClick={() => {
                  setDemoMenuOpen((v) => !v);
                  setConfirmReset(false);
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-[2px] border border-[#10131A]/25 bg-[#FAF7F0] px-3 text-xs font-medium text-[#10131A] transition-colors duration-150 hover:border-[#10131A]"
              >
                <span>Demo</span>
                <ChevronDown className="h-3.5 w-3.5" />
              </button>

              {demoMenuOpen && (
                <div className="absolute right-0 mt-1.5 w-64 rounded-[2px] border border-[#10131A] bg-[#FAF7F0] p-1.5 shadow-[4px_4px_0_0_#10131A]">
                  <Link
                    href="/passport"
                    onClick={() => setDemoMenuOpen(false)}
                    className="flex items-center justify-between px-3 py-2 text-sm text-[#10131A] hover:bg-[#10131A]/5 md:hidden"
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
                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-[#10131A] hover:bg-[#10131A]/5"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
                    <span>Refresh on-chain state</span>
                  </button>

                  {!confirmReset ? (
                    <button
                      type="button"
                      disabled={!payoutAvailable || !ownerSession.authenticated || busyId !== null}
                      onClick={() => setConfirmReset(true)}
                      className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-[#10131A] hover:bg-[#10131A]/5 disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>Reset demo mandate</span>
                    </button>
                  ) : (
                    <div className="border-t border-[#10131A]/15 p-2.5 text-xs">
                      <p className="text-[#10131A]/80">
                        Re-install active Finance Officer mandate on Soroban?
                      </p>
                      <div className="mt-2 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void callOwnerAction("reset-demo")}
                          className="rounded-[2px] bg-[#2447F9] px-2.5 py-1.5 font-medium text-white"
                        >
                          Confirm reset
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmReset(false)}
                          className="rounded-[2px] border border-[#10131A]/25 px-2.5 py-1.5 text-[#10131A]"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}

                  {!ownerSession.authenticated && (
                    <p className="border-t border-[#10131A]/10 px-3 py-2 text-xs text-[#10131A]/60">
                      Unlock Owner admin at bottom to reset mandates.
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* 1. Hero Proof — 12-Column Editorial Grid with Left Marginal Clause Index */}
      <section className="relative mx-auto max-w-[1280px] border-b border-[#10131A]/15 px-4 py-10 sm:px-8 lg:py-16">
        <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-12 lg:gap-10">
          {/* Subtle vertical marginal clause index (desktop left margin, non-clickable editorial marginalia) */}
          <aside
            aria-label="Mandate enforcement sequence"
            className="hidden select-none border-r border-[#10131A]/12 pr-3 pt-1 lg:col-span-1 lg:flex lg:flex-col lg:gap-5"
          >
            {[
              { sym: "§1", label: "Commit" },
              { sym: "§2", label: "Request" },
              { sym: "§3", label: "Verify" },
              { sym: "§4", label: "Settle or stop" },
            ].map((item) => (
              <div key={item.sym} className="leading-tight">
                <div className="font-mono text-[11px] font-medium text-[#8C651B]">{item.sym}</div>
                <div className="mt-0.5 text-[11px] text-[#10131A]/50">{item.label}</div>
              </div>
            ))}
          </aside>

          {/* Left: Oversized Editorial Headline (staggered entrance < 900ms, never blocks buttons) */}
          <div className="lg:col-span-6">
            <div className="animate-headline-1 font-mono text-xs font-medium uppercase tracking-[0.14em] text-[#8C651B]">
              PRE-COMMITTED PAYOUTS ON STELLAR
            </div>

            <h1 className="font-display animate-headline-2 mt-4 text-[44px] leading-[1.04] font-medium tracking-[-0.025em] text-[#10131A] sm:text-[64px] lg:text-[78px]">
              A fooled operator still cannot divert the treasury.
            </h1>

            <p className="mt-6 max-w-xl text-base leading-relaxed text-[#10131A]/75 sm:text-lg">
              Mandate locks the supplier, caps and expiry into Soroban before an operator can
              request payment.
            </p>

            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
              <button
                type="button"
                disabled={!payoutAvailable || busyId !== null}
                onClick={() => void runLegitimate()}
                className="group inline-flex min-h-[48px] items-center justify-center gap-2 rounded-[2px] bg-[#2447F9] px-6 text-sm font-medium text-white transition-colors duration-150 hover:bg-[#1a37cc] disabled:cursor-not-allowed disabled:bg-[#10131A]/20 disabled:text-[#10131A]/60"
              >
                <span>
                  {busyId === "legitimate"
                    ? busyStage || "Checking mandate..."
                    : "Run legitimate payout"}
                </span>
                <ArrowRight className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-[3px]" />
              </button>

              <button
                type="button"
                disabled={!payoutAvailable || busyId !== null}
                onClick={() => void runAttack(PRIMARY_ATTACKS[0])}
                className="inline-flex min-h-[48px] items-center justify-center rounded-[2px] border border-[#10131A] bg-[#FAF7F0] px-6 text-sm font-medium text-[#10131A] transition-colors duration-150 hover:bg-[#10131A] hover:text-[#F4F0E6] disabled:cursor-not-allowed disabled:border-[#10131A]/25 disabled:bg-[#FAF7F0] disabled:text-[#10131A]/55"
              >
                <span className="link-draw">
                  {busyId === PRIMARY_ATTACKS[0].id
                    ? busyStage || "Checking mandate..."
                    : "Try changed-address invoice"}
                </span>
              </button>
            </div>

            {/* Single plain status line — never raw env var names */}
            <div className="mt-6 border-t border-[#10131A]/15 pt-4 text-sm text-[#10131A]/75">
              {loading ? (
                <div className="space-y-2">
                  <span>Stellar Testnet · Mock USDC · Checking live proof status...</span>
                  <div className="skeleton-ledger-line w-48" />
                </div>
              ) : payoutAvailable ? (
                <span>
                  Stellar Testnet · Mock USDC ·{" "}
                  <strong className="font-medium text-[#137A4A]">Live proof ready</strong>
                </span>
              ) : (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span>
                    Stellar Testnet · Mock USDC ·{" "}
                    <strong className="font-medium text-[#8C651B]">
                      Live payout service unavailable — read-only inspection active
                    </strong>
                  </span>
                  <Link
                    href="/passport"
                    className="link-draw font-medium text-[#2447F9]"
                  >
                    Inspect Treasury Cells
                  </Link>
                </div>
              )}
            </div>
          </div>

          {/* Right: Signed Mandate Instrument + Forked Route */}
          <div className="lg:col-span-5">
            <div className="mandate-instrument animate-instrument-place rounded-[2px] p-6">
              <div className="flex items-start justify-between gap-4 border-b border-[#10131A]/15 pb-4">
                <div>
                  <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#8C651B]">
                    SIGNED MANDATE INSTRUMENT
                  </div>
                  <div className="mt-1 font-mono text-sm font-medium text-[#10131A]">
                    Mandate No. {status?.agentRuleId ? `#0${status.agentRuleId}` : "#04"}
                  </div>
                </div>
                <span
                  key={sealKey}
                  className="stamp-brass animate-seal-press px-2.5 py-1 font-mono text-[10px] font-medium uppercase tracking-[0.1em]"
                >
                  COMMITTED ON SOROBAN
                </span>
              </div>

              <dl className="mt-3 divide-y divide-[#10131A]/12 text-sm">
                <div className="flex items-baseline justify-between gap-4 py-2.5">
                  <dt className="text-[#10131A]/60">Treasury cell</dt>
                  <dd className="text-right font-medium text-[#10131A]">Supplier Payments</dd>
                </div>
                <div className="flex items-baseline justify-between gap-4 py-2.5">
                  <dt className="text-[#10131A]/60">Operator</dt>
                  <dd className="text-right font-medium text-[#10131A]">Finance Officer</dd>
                </div>
                <div
                  className={`flex items-baseline justify-between gap-4 px-1 py-2.5 -mx-1 ${
                    flashedClause === "supplier" ? "animate-clause-flash-red" : ""
                  }`}
                >
                  <dt className="text-[#10131A]/60">Approved supplier</dt>
                  <dd className="flex flex-wrap items-center justify-end gap-2 text-right">
                    <span className="font-medium text-[#10131A]">Verified supplier</span>
                    <ExpandableAddress address={status?.merchantAddress || ""} />
                  </dd>
                </div>
                <div
                  className={`flex items-baseline justify-between gap-4 px-1 py-2.5 -mx-1 ${
                    flashedClause === "perTx" ? "animate-clause-flash-red" : ""
                  }`}
                >
                  <dt className="text-[#10131A]/60">Per-payment cap</dt>
                  <dd className="font-mono text-sm text-[#10131A]">
                    {status?.policy?.maxPerTx || "1 Mock USDC"}
                  </dd>
                </div>
                <div
                  className={`flex items-baseline justify-between gap-4 px-1 py-2.5 -mx-1 ${
                    flashedClause === "rolling" ? "animate-clause-flash-red" : ""
                  }`}
                >
                  <dt className="text-[#10131A]/60">24-hour cap</dt>
                  <dd className="text-right font-mono text-sm text-[#10131A]">
                    {status?.policy?.maxPerPeriod || "5 Mock USDC"}
                    {status?.policy?.remainingInWindow ? (
                      <span className="ml-2 text-xs text-[#10131A]/55">
                        ({status.policy.remainingInWindow} left)
                      </span>
                    ) : null}
                  </dd>
                </div>
                <div
                  className={`flex items-baseline justify-between gap-4 px-1 py-2.5 -mx-1 ${
                    flashedClause === "expiry" ? "animate-clause-flash-red" : ""
                  }`}
                >
                  <dt className="text-[#10131A]/60">Expiry</dt>
                  <dd className="text-right font-mono text-xs text-[#10131A]">
                    {formatApproxExpiry(status?.policy?.validUntil, status?.currentLedger)}
                  </dd>
                </div>
                <div
                  className={`flex items-baseline justify-between gap-4 px-1 py-2.5 -mx-1 ${
                    flashedClause === "authority" ? "animate-clause-flash-red" : ""
                  }`}
                >
                  <dt className="text-[#10131A]/60">Authority</dt>
                  <dd className="font-medium text-[#2447F9]">Transfer only</dd>
                </div>
                <div
                  className={`flex items-baseline justify-between gap-4 px-1 py-2.5 -mx-1 ${
                    flashedClause === "killSwitch" ? "animate-clause-flash-red" : ""
                  }`}
                >
                  <dt className="text-[#10131A]/60">Kill switch</dt>
                  <dd
                    className={`font-mono text-xs font-medium uppercase tracking-[0.08em] ${
                      status?.agentStatus === "Revoked" ? "text-[#C7352B]" : "text-[#137A4A]"
                    }`}
                  >
                    {status?.agentStatus === "Revoked" ? "REVOKED" : "ARMED · ACTIVE"}
                  </dd>
                </div>
              </dl>

              {/* Forked Route directly below instrument clauses */}
              <ForkedRoute
                state={routeState}
                activeCheckIndex={activeCheckIndex}
                balanceNotice={balanceNotice}
              />
            </div>
          </div>
        </div>
      </section>

      {/* 2. Live Verdict Ledger */}
      <section className="mx-auto max-w-[1280px] border-b border-[#10131A]/15 px-4 py-12 sm:px-8">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <div className="font-mono text-xs uppercase tracking-[0.14em] text-[#8C651B]">
              LIVE VERDICT LEDGER
            </div>
            <h2 className="font-display mt-1 text-3xl font-medium tracking-tight text-[#10131A] sm:text-4xl">
              Every attempt leaves a verifiable verdict.
            </h2>
          </div>
          <div className="font-mono text-sm text-[#10131A]/75">
            Cell balance:{" "}
            <strong className="text-[#10131A]">
              <AnimatedBalance value={liveBalanceNum} />
            </strong>
          </div>
        </div>

        <div className="mt-6 border-y border-[#10131A]/20">
          <div className="hidden grid-cols-12 gap-4 border-b border-[#10131A]/15 py-3 text-xs font-medium text-[#10131A]/60 md:grid">
            <div className="col-span-3">Attempt</div>
            <div className="col-span-2">Amount</div>
            <div className="col-span-2">Recipient</div>
            <div className="col-span-2">Rule checked</div>
            <div className="col-span-1">Verdict</div>
            <div className="col-span-2 text-right">Evidence</div>
          </div>

          {verdictRows.length === 0 ? (
            <div className="border-b border-[#10131A]/12 py-4 text-sm text-[#10131A]/65">
              No session attempt yet. Click <strong className="font-medium text-[#10131A]">Run legitimate payout</strong> or{" "}
              <strong className="font-medium text-[#10131A]">Try changed-address invoice</strong> above to add a live run.
            </div>
          ) : (
            <div className="divide-y divide-[#10131A]/12 border-b border-[#10131A]/15">
              {verdictRows.map((row, idx) => (
                <div
                  key={row.id}
                  className={`grid grid-cols-1 gap-3 py-4 text-sm md:grid-cols-12 md:items-center md:gap-4 ${
                    idx === 0 ? "animate-ledger-insert" : ""
                  }`}
                >
                  <div className="md:col-span-3">
                    <div className="font-medium text-[#10131A]">{row.attempt}</div>
                    <div className="mt-0.5 text-xs text-[#10131A]/65">{row.reason}</div>
                  </div>
                  <div className="font-mono text-sm text-[#10131A] md:col-span-2">
                    {row.amount}
                  </div>
                  <div className="md:col-span-2">
                    <div className="text-[#10131A]">{row.recipientLabel}</div>
                    {row.recipient && <ExpandableAddress address={row.recipient} />}
                  </div>
                  <div className="text-[#10131A]/80 md:col-span-2">{row.ruleChecked}</div>
                  <div className="md:col-span-1">
                    <span
                      className={`inline-block px-2 py-0.5 font-mono text-[11px] font-medium uppercase tracking-[0.08em] ${
                        row.status === "settled"
                          ? "stamp-settled animate-stamp-settled"
                          : row.status === "unconfirmed"
                            ? "stamp-brass"
                            : "stamp-blocked animate-stamp-blocked"
                      }`}
                    >
                      {row.status === "settled"
                        ? "SETTLED"
                        : row.status === "unconfirmed"
                          ? "UNCONFIRMED"
                          : "BLOCKED"}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 md:col-span-2 md:justify-end">
                    {row.status === "unconfirmed" && row.txHash ? (
                      <button
                        type="button"
                        onClick={() => void checkPendingTx(row.id, row.txHash!)}
                        className="font-mono text-xs text-[#2447F9] underline underline-offset-4"
                      >
                        Check again ({shortAddr(row.txHash)})
                      </button>
                    ) : row.explorerUrl && row.txHash ? (
                      <>
                        <a
                          href={row.explorerUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="link-draw inline-flex items-center gap-1 font-mono text-xs text-[#2447F9]"
                        >
                          <span>{shortAddr(row.txHash)}</span>
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        </a>
                        <button
                          type="button"
                          onClick={() => copyText(`tx-${row.id}`, row.txHash!)}
                          aria-label="Copy full 64-character transaction hash"
                          className="text-[#10131A]/50 hover:text-[#10131A]"
                        >
                          {copiedKey === `tx-${row.id}` ? (
                            <Check className="h-3.5 w-3.5 text-[#137A4A]" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </>
                    ) : (
                      <div className="font-mono text-xs text-[#10131A]/60">
                        Preflight block{row.errorCode ? ` · #${row.errorCode}` : ""}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Verified historical testnet evidence (always visible in fresh browser) */}
          <div className="bg-[#FAF7F0]/60 px-2 py-2 font-mono text-[11px] uppercase tracking-[0.12em] text-[#8C651B]">
            Verified testnet evidence (historical)
          </div>
          <div className="divide-y divide-[#10131A]/12 bg-[#FAF7F0]/40">
            {VERIFIED_HISTORICAL_LEDGER.map((row) => (
              <div
                key={row.id}
                className="grid grid-cols-1 gap-3 px-2 py-3.5 text-sm md:grid-cols-12 md:items-center md:gap-4"
              >
                <div className="md:col-span-3">
                  <div className="font-medium text-[#10131A]">{row.attempt}</div>
                  <div className="mt-0.5 text-xs text-[#10131A]/65">{row.reason}</div>
                </div>
                <div className="font-mono text-sm text-[#10131A] md:col-span-2">{row.amount}</div>
                <div className="md:col-span-2">
                  <div className="text-[#10131A]">{row.recipientLabel}</div>
                  <ExpandableAddress address={row.recipient} />
                </div>
                <div className="text-[#10131A]/80 md:col-span-2">{row.ruleChecked}</div>
                <div className="md:col-span-1">
                  <span
                    className={`inline-block px-2 py-0.5 font-mono text-[11px] font-medium uppercase tracking-[0.08em] ${
                      row.status === "settled" ? "stamp-settled" : "stamp-blocked"
                    }`}
                  >
                    {row.status === "settled" ? "SETTLED" : "BLOCKED"}
                  </span>
                </div>
                <div className="flex items-center gap-2 md:col-span-2 md:justify-end">
                  {row.explorerUrl && row.txHash ? (
                    <>
                      <a
                        href={row.explorerUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="link-draw inline-flex items-center gap-1 font-mono text-xs text-[#2447F9]"
                      >
                        <span>{shortAddr(row.txHash)}</span>
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      </a>
                      <button
                        type="button"
                        onClick={() => copyText(`hist-${row.id}`, row.txHash!)}
                        aria-label="Copy full 64-character transaction hash"
                        className="text-[#10131A]/50 hover:text-[#10131A]"
                      >
                        {copiedKey === `hist-${row.id}` ? (
                          <Check className="h-3.5 w-3.5 text-[#137A4A]" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </>
                  ) : (
                    <div className="font-mono text-xs text-[#10131A]/60">
                      Preflight block · #{row.errorCode}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 3. Attack Clauses (clause number fills cobalt, rule line draws, verdict stamp full opacity on hover) */}
      <section className="mx-auto max-w-[1280px] border-b border-[#10131A]/15 px-4 py-14 sm:px-8">
        <div className="font-mono text-xs uppercase tracking-[0.14em] text-[#8C651B]">
          ATTACK CLAUSES
        </div>
        <h2 className="font-display mt-2 max-w-2xl text-4xl leading-[1.08] font-medium tracking-tight text-[#10131A] sm:text-5xl">
          Every diversion hits a rule signed in advance.
        </h2>

        <div className="mt-8 divide-y divide-[#10131A]/15 border-y border-[#10131A]/20">
          {PRIMARY_ATTACKS.map((clause) => (
            <div
              key={clause.id}
              className="group grid grid-cols-1 gap-4 py-5 md:grid-cols-12 md:items-center"
            >
              <div className="md:col-span-1">
                <span className="inline-flex h-7 w-9 items-center justify-center font-mono text-xs font-medium text-[#8C651B] transition-colors duration-150 group-hover:bg-[#2447F9] group-hover:text-white">
                  {clause.num}
                </span>
              </div>
              <div className="md:col-span-4">
                <span className="link-draw text-lg font-medium text-[#10131A]">
                  {clause.attack}
                </span>
              </div>
              <div className="text-sm text-[#10131A]/75 md:col-span-4">{clause.rule}</div>
              <div className="flex items-center justify-between gap-3 md:col-span-3 md:justify-end">
                <span className="border border-[#C7352B]/40 px-2 py-0.5 font-mono text-[11px] uppercase tracking-[0.06em] text-[#C7352B] opacity-55 transition-opacity duration-150 group-hover:opacity-100">
                  {clause.expectedVerdict}
                </span>
                <button
                  type="button"
                  disabled={!payoutAvailable || busyId !== null}
                  onClick={() => void runAttack(clause)}
                  className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-[2px] border border-[#10131A] bg-[#FAF7F0] px-4 text-xs font-medium text-[#10131A] transition-colors duration-150 hover:bg-[#10131A] hover:text-[#F4F0E6] disabled:cursor-not-allowed disabled:border-[#10131A]/20 disabled:text-[#10131A]/40"
                >
                  {busyId === clause.id ? busyStage || "Checking..." : "Test clause"}
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* Collapsible More attack tests */}
        <div className="border-b border-[#10131A]/20">
          <button
            type="button"
            onClick={() => setShowMoreAttacks((v) => !v)}
            className="flex min-h-[48px] w-full items-center justify-between py-3 text-left text-sm font-medium text-[#10131A] transition-colors duration-150 hover:text-[#2447F9]"
          >
            <span>More attack clauses ({MORE_ATTACKS.length})</span>
            <ChevronDown
              className={`h-4 w-4 transition-transform duration-150 ${
                showMoreAttacks ? "rotate-180" : ""
              }`}
            />
          </button>

          {showMoreAttacks && (
            <div className="divide-y divide-[#10131A]/12 border-t border-[#10131A]/15">
              {MORE_ATTACKS.map((clause) => (
                <div
                  key={clause.id}
                  className="group grid grid-cols-1 gap-4 py-4 md:grid-cols-12 md:items-center"
                >
                  <div className="md:col-span-1">
                    <span className="inline-flex h-7 w-9 items-center justify-center font-mono text-xs font-medium text-[#8C651B] transition-colors duration-150 group-hover:bg-[#2447F9] group-hover:text-white">
                      {clause.num}
                    </span>
                  </div>
                  <div className="md:col-span-4">
                    <span className="link-draw text-base font-medium text-[#10131A]">
                      {clause.attack}
                    </span>
                  </div>
                  <div className="text-sm text-[#10131A]/75 md:col-span-4">{clause.rule}</div>
                  <div className="flex items-center justify-between gap-3 md:col-span-3 md:justify-end">
                    <span className="border border-[#10131A]/25 px-2 py-0.5 font-mono text-[11px] uppercase tracking-[0.06em] text-[#10131A]/75 opacity-55 transition-opacity duration-150 group-hover:opacity-100">
                      {clause.expectedVerdict}
                    </span>
                    <button
                      type="button"
                      disabled={!payoutAvailable || busyId !== null}
                      onClick={() => void runAttack(clause)}
                      className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-[2px] border border-[#10131A]/60 bg-[#FAF7F0] px-4 text-xs font-medium text-[#10131A] transition-colors duration-150 hover:border-[#10131A] hover:bg-[#10131A] hover:text-[#F4F0E6] disabled:cursor-not-allowed disabled:border-[#10131A]/20 disabled:text-[#10131A]/40"
                    >
                      {busyId === clause.id ? busyStage || "Checking..." : "Test clause"}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* 3b. Invoice-Bound Payment Mandate, Supplier-Change Delay & Mandate Passport Receipt */}
      <InvoiceMandateSection />

      {/* 4. Treasury Cells Blueprint — Dark Control-Room Section (#0B0E14) */}
      <section ref={cellsSection.ref} className="bg-[#0B0E14] text-[#F4F0E6]">
        <div
          className={`reveal-section mx-auto max-w-[1280px] px-4 py-16 sm:px-8 lg:py-20 ${
            cellsSection.visible ? "is-visible" : ""
          }`}
        >
          <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
            <div>
              <div className="font-mono text-xs uppercase tracking-[0.14em] text-[#B98A2F]">
                TREASURY CELLS BLUEPRINT
              </div>
              <h2 className="font-display mt-2 text-4xl leading-[1.06] font-medium tracking-tight text-[#F4F0E6] sm:text-5xl">
                One chain. Many governed treasury cells.
              </h2>
            </div>
            <Link
              href="/passport"
              className="group inline-flex min-h-[44px] items-center gap-2 border border-[#F4F0E6]/30 px-5 text-sm font-medium text-[#F4F0E6] transition-colors duration-150 hover:border-[#F4F0E6]"
            >
              <span>Inspect Treasury Cells</span>
              <ArrowRight className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-[3px]" />
            </Link>
          </div>

          <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-y border-[#F4F0E6]/15 py-4 text-sm">
            <div className="flex flex-wrap items-center gap-3">
              <MandateSeal className="h-5 w-5" strokeColor="#F4F0E6" accentColor="#B98A2F" />
              <span className="text-[#F4F0E6]/70">Shared organisation owner (Rule #0):</span>
              <ExpandableAddress address={sharedOwnerAddr} dark />
              <a
                href={sharedOwnerExplorer}
                target="_blank"
                rel="noreferrer"
                className="link-draw inline-flex items-center gap-1 font-mono text-xs text-[#F4F0E6]/85"
              >
                Explorer
                <ArrowUpRight className="h-3.5 w-3.5" />
              </a>
            </div>
            <div className="font-mono text-xs text-[#F4F0E6]/75">
              Treasury total (Cell A + Cell B):{" "}
              <strong className="text-[#F4F0E6]">
                <AnimatedBalance
                  value={treasuryTotalNum}
                  trigger={cellsSection.visible}
                  unavailableLabel={loading ? "Loading..." : "Balance unavailable"}
                />
              </strong>
            </div>
          </div>

          <div className="mt-8 grid grid-cols-1 items-stretch gap-6 lg:grid-cols-11">
            {/* Chamber A */}
            <div className="border-2 border-[#F4F0E6]/25 bg-[#10141D] p-6 lg:col-span-4">
              <div className="flex items-baseline justify-between border-b border-[#F4F0E6]/15 pb-3">
                <div>
                  <div className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#B98A2F]">
                    CELL A
                  </div>
                  <h3 className="font-display mt-1 text-2xl text-[#F4F0E6]">Supplier Payments</h3>
                </div>
                <AnimatedBalance
                  value={supplierBalNum}
                  trigger={cellsSection.visible}
                  className="font-mono text-base text-[#F4F0E6]"
                />
              </div>
              <dl className="mt-4 space-y-2.5 text-sm">
                <div className="flex justify-between gap-2">
                  <dt className="text-[#F4F0E6]/55">Operator</dt>
                  <dd className="text-[#F4F0E6]">Finance Officer</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#F4F0E6]/55">Approved payees</dt>
                  <dd className="text-[#F4F0E6]">Verified supplier</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#F4F0E6]/55">Policy</dt>
                  <dd className="font-mono text-xs text-[#F4F0E6]/85">
                    1/tx · 5/24h · Transfer only
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#F4F0E6]/55">Contract</dt>
                  <dd className="flex items-center gap-1.5">
                    <ExpandableAddress
                      address={
                        supplierCell?.accountAddress ||
                        "CDFSDKZUGQJNRYOXYJZ5ZF3XE62OTIAHHFTWLLY4ASUEFULZJIQ726SM"
                      }
                      dark
                    />
                    <a
                      href={
                        supplierCell?.accountExplorerUrl ||
                        "https://stellar.expert/explorer/testnet/contract/CDFSDKZUGQJNRYOXYJZ5ZF3XE62OTIAHHFTWLLY4ASUEFULZJIQ726SM"
                      }
                      target="_blank"
                      rel="noreferrer"
                      aria-label="Open Cell A on Stellar Expert"
                      className="text-[#F4F0E6]/60 hover:text-[#F4F0E6]"
                    >
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </a>
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#F4F0E6]/55">Kill switch</dt>
                  <dd className="font-mono text-xs text-[#137A4A]">ARMED</dd>
                </div>
              </dl>
            </div>

            {/* Crossed Operator Routes Boundary */}
            <div className="flex flex-col items-center justify-center gap-3 border border-dashed border-[#F4F0E6]/25 bg-[#0B0E14] px-4 py-6 text-center lg:col-span-3">
              <svg viewBox="0 0 140 54" fill="none" className="h-[54px] w-[140px]">
                <path
                  d="M4 14 H56"
                  stroke="#C7352B"
                  strokeWidth="1.8"
                  className={cellsSection.visible ? "animate-route-draw" : ""}
                />
                <path d="M62 8 V20 M67 8 V20" stroke="#C7352B" strokeWidth="1.8" />
                <path
                  d="M136 40 H84"
                  stroke="#C7352B"
                  strokeWidth="1.8"
                  className={cellsSection.visible ? "animate-route-draw" : ""}
                />
                <path d="M73 34 V46 M78 34 V46" stroke="#C7352B" strokeWidth="1.8" />
              </svg>
              <div className="flex items-center gap-2 text-xs text-[#F4F0E6]/80">
                <X className="h-3.5 w-3.5 text-[#C7352B]" />
                <span>Operator A ✕ Cell B · Operator B ✕ Cell A</span>
              </div>
              <span
                className={`border border-[#C7352B] bg-[#C7352B]/15 px-2.5 py-1 font-mono text-[11px] font-medium uppercase tracking-[0.1em] text-[#F4F0E6] ${
                  cellsSection.visible ? "animate-stamp-blocked" : ""
                }`}
              >
                BLOCKED · #3016
              </span>
            </div>

            {/* Chamber B */}
            <div className="border-2 border-[#F4F0E6]/25 bg-[#10141D] p-6 lg:col-span-4">
              <div className="flex items-baseline justify-between border-b border-[#F4F0E6]/15 pb-3">
                <div>
                  <div className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#B98A2F]">
                    CELL B
                  </div>
                  <h3 className="font-display mt-1 text-2xl text-[#F4F0E6]">Contractor Payroll</h3>
                </div>
                <AnimatedBalance
                  value={payrollBalNum}
                  trigger={cellsSection.visible}
                  className="font-mono text-base text-[#F4F0E6]"
                />
              </div>
              <dl className="mt-4 space-y-2.5 text-sm">
                <div className="flex justify-between gap-2">
                  <dt className="text-[#F4F0E6]/55">Operator</dt>
                  <dd className="text-[#F4F0E6]">Payroll Operator</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#F4F0E6]/55">Approved payees</dt>
                  <dd className="text-[#F4F0E6]">Verified contractor</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#F4F0E6]/55">Policy</dt>
                  <dd className="font-mono text-xs text-[#F4F0E6]/85">
                    1/tx · 5/24h · Transfer only
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#F4F0E6]/55">Contract</dt>
                  <dd className="flex items-center gap-1.5">
                    <ExpandableAddress
                      address={
                        payrollCell?.accountAddress ||
                        "CABBAQ5QDJ7MOKJFXF3FC4CALC3YLBL7LNQDLGU73424P5MKLQX5UFVB"
                      }
                      dark
                    />
                    <a
                      href={
                        payrollCell?.accountExplorerUrl ||
                        "https://stellar.expert/explorer/testnet/contract/CABBAQ5QDJ7MOKJFXF3FC4CALC3YLBL7LNQDLGU73424P5MKLQX5UFVB"
                      }
                      target="_blank"
                      rel="noreferrer"
                      aria-label="Open Cell B on Stellar Expert"
                      className="text-[#F4F0E6]/60 hover:text-[#F4F0E6]"
                    >
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </a>
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#F4F0E6]/55">Kill switch</dt>
                  <dd className="font-mono text-xs text-[#137A4A]">ARMED</dd>
                </div>
              </dl>
            </div>
          </div>
        </div>
      </section>

      {/* 5. How It Works — Five Clauses + Connecting Ledger Line */}
      <section
        id="how-it-works"
        ref={howSection.ref}
        className="mx-auto max-w-[1280px] border-b border-[#10131A]/15 px-4 py-14 sm:px-8"
      >
        <div className="font-mono text-xs uppercase tracking-[0.14em] text-[#8C651B]">
          HOW IT WORKS
        </div>
        <h2 className="font-display mt-2 text-4xl font-medium tracking-tight text-[#10131A] sm:text-5xl">
          Five clauses enforced before settlement.
        </h2>

        {/* Connecting ledger line that draws from Commit to Receipt */}
        <div className="mt-8 h-[2px] w-full bg-[#10131A]/10">
          <div
            className={`h-full bg-[#2447F9] ${
              howSection.visible ? "animate-ledger-line" : "scale-x-0"
            }`}
          />
        </div>

        <div className="grid grid-cols-1 divide-y divide-[#10131A]/15 border-b border-[#10131A]/20 md:grid-cols-5 md:divide-x md:divide-y-0">
          {HOW_CLAUSES.map((clause, i) => (
            <div
              key={clause.num}
              style={{ transitionDelay: `${i * 70}ms` }}
              className={`reveal-section py-6 md:px-5 md:first:pl-0 md:last:pr-0 ${
                howSection.visible ? "is-visible" : ""
              }`}
            >
              <div
                className={`font-mono text-xs font-medium uppercase tracking-[0.12em] transition-colors duration-300 ${
                  howSection.visible ? "text-[#2447F9]" : "text-[#8C651B]"
                }`}
              >
                {clause.num} {clause.title}
              </div>
              <p className="mt-3 text-sm leading-relaxed text-[#10131A]/80">{clause.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* 6. Evidence Receipts + Copy Submission Proof */}
      <section
        id="evidence"
        ref={evidenceSection.ref}
        className="mx-auto max-w-[1280px] border-b border-[#10131A]/15 px-4 py-14 sm:px-8"
      >
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <div className="font-mono text-xs uppercase tracking-[0.14em] text-[#8C651B]">
              EVIDENCE RECEIPTS
            </div>
            <h2 className="font-display mt-2 text-4xl font-medium tracking-tight text-[#10131A] sm:text-5xl">
              Proof, not promises.
            </h2>
          </div>

          <button
            type="button"
            onClick={() => copyText("submission-proof", SUBMISSION_PROOF_BUNDLE)}
            className="inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-[2px] border border-[#10131A] bg-[#FAF7F0] px-4 text-xs font-medium text-[#10131A] transition-colors duration-150 hover:bg-[#10131A] hover:text-[#F4F0E6]"
          >
            {copiedKey === "submission-proof" ? (
              <>
                <Check className="h-3.5 w-3.5 text-[#137A4A]" />
                <span>Copied submission proof</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                <span>Copy submission proof</span>
              </>
            )}
          </button>
        </div>

        <p className="mt-3 max-w-2xl text-sm text-[#10131A]/70">
          Preflight rejections carry no settled transaction hash because Soroban rejects the
          authorization during simulation before submission, ensuring funds never move.
        </p>

        <div className="mt-6 divide-y divide-[#10131A]/15 border-y border-[#10131A]/20">
          {VERIFIED_EVIDENCE_RECEIPTS.map((row, idx) => (
            <div
              key={row.id}
              style={{ transitionDelay: `${idx * 50}ms` }}
              className={`reveal-section grid grid-cols-1 gap-2 py-4 text-sm md:grid-cols-12 md:items-center md:gap-4 ${
                evidenceSection.visible ? "is-visible" : ""
              }`}
            >
              <div className="font-medium text-[#10131A] md:col-span-3">{row.event}</div>
              <div className="font-mono text-sm text-[#10131A] md:col-span-2">{row.amount}</div>
              <div className="text-[#10131A]/75 md:col-span-5">
                {row.detail}
                {row.ledger ? (
                  <span className="ml-1.5 font-mono text-xs text-[#10131A]/50">
                    (Ledger #{row.ledger.toLocaleString()})
                  </span>
                ) : null}
              </div>
              <div className="flex items-center gap-2 md:col-span-2 md:justify-end">
                {row.hash ? (
                  <>
                    <a
                      href={`https://stellar.expert/explorer/testnet/tx/${row.hash}`}
                      target="_blank"
                      rel="noreferrer"
                      className="link-draw inline-flex items-center gap-1 font-mono text-xs text-[#2447F9]"
                    >
                      <span>{shortAddr(row.hash)}</span>
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </a>
                    <button
                      type="button"
                      onClick={() => copyText(`ev-${idx}`, row.hash!)}
                      aria-label={`Copy ${row.event} hash`}
                      className="inline-flex items-center gap-0.5 text-xs text-[#10131A]/50 hover:text-[#10131A]"
                    >
                      {copiedKey === `ev-${idx}` ? (
                        <span className="text-[11px] font-medium text-[#137A4A]">Copied</span>
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </>
                ) : (
                  <span className="font-mono text-xs text-[#10131A]/55">
                    Preflight block{row.errorCode ? ` · #${row.errorCode}` : ""}
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 7. Limitations and Roadmap */}
      <section className="mx-auto max-w-[1280px] border-b border-[#10131A]/15 px-4 py-14 sm:px-8">
        <div className="font-mono text-xs uppercase tracking-[0.14em] text-[#8C651B]">
          SCOPE &amp; ROADMAP
        </div>
        <div className="mt-6 grid grid-cols-1 gap-8 md:grid-cols-2">
          <div className="border-t border-[#10131A]/20 pt-5">
            <h3 className="font-display text-2xl font-medium text-[#10131A]">Live now</h3>
            <ul className="mt-4 space-y-2 text-base text-[#10131A]/80">
              <li>Stellar Testnet smart accounts (OpenZeppelin v0.8.0)</li>
              <li>Mock USDC (testnet SEP-41 asset, not Circle USDC)</li>
              <li>Public payout amounts, recipients and timing</li>
              <li>Isolated treasury cells via MandateFactory and MandateRegistry</li>
              <li>Bounded operators with caps, whitelist, expiry and kill switch</li>
            </ul>
          </div>

          <div className="border-t border-[#10131A]/20 pt-5">
            <h3 className="font-display text-2xl font-medium text-[#10131A]">Roadmap</h3>
            <ul className="mt-4 space-y-2 text-base text-[#10131A]/80">
              <li>Mandate Veil confidential payout amounts (pending v0.8.0 prover alignment)</li>
              <li>Payee-change timelock and dual approval</li>
              <li>Approval escalation above operator threshold</li>
              <li>Accounting export and treasury webhooks</li>
            </ul>
          </div>
        </div>

        <p className="mt-8 border-l-2 border-[#B98A2F] pl-4 text-base font-medium text-[#10131A]">
          Mandate bounds operators. The owner key remains powerful and should stay cold.
        </p>
      </section>

      {/* 8. Owner Admin — Collapsed at Bottom + Optional Owner Wallet Instrument */}
      <section className="mx-auto max-w-[1280px] border-b border-[#10131A]/15 px-4 py-8 sm:px-8">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <div className="text-sm font-medium text-[#10131A]">
              {ownerSession.authenticated ? "Owner admin — unlocked" : "Owner admin — locked"}
            </div>
            <p className="mt-0.5 text-xs text-[#10131A]/65">
              Demo payouts above work without a wallet. Unlock server controls or connect Freighter
              below to sign your own treasury cell.
            </p>
          </div>
          <div className="flex items-center gap-3">
            {ownerSession.authenticated ? (
              <>
                <button
                  type="button"
                  onClick={() => setOwnerOpen((v) => !v)}
                  className="min-h-[44px] rounded-[2px] border border-[#10131A] px-4 text-xs font-medium text-[#10131A]"
                >
                  {ownerOpen ? "Hide owner controls" : "Show owner controls"}
                </button>
                <button
                  type="button"
                  onClick={() => void handleOwnerLogout()}
                  className="min-h-[44px] px-3 text-xs text-[#10131A]/70 hover:text-[#10131A]"
                >
                  Lock
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setOwnerOpen((v) => !v)}
                className="min-h-[44px] rounded-[2px] border border-[#10131A] px-4 text-xs font-medium text-[#10131A] transition-colors duration-150 hover:bg-[#10131A] hover:text-[#F4F0E6]"
              >
                Unlock owner controls
              </button>
            )}
          </div>
        </div>

        {ownerOpen && !ownerSession.authenticated && (
          <div className="mt-4 border-t border-[#10131A]/15 pt-4">
            {ownerSession.mutationsDisabled ? (
              <p className="text-sm text-[#8C651B]">
                Public owner mutations are disabled on this deployment.
              </p>
            ) : (
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                {ownerSession.requiresToken && (
                  <input
                    type="password"
                    value={ownerTokenInput}
                    onChange={(e) => setOwnerTokenInput(e.target.value)}
                    placeholder="Owner admin token"
                    className="h-11 w-full rounded-[2px] border border-[#10131A]/30 bg-[#FAF7F0] px-3 text-sm sm:w-64"
                  />
                )}
                <button
                  type="button"
                  disabled={busyId !== null}
                  onClick={() => void handleOwnerLogin()}
                  className="min-h-[44px] rounded-[2px] bg-[#2447F9] px-5 text-sm font-medium text-white disabled:opacity-50"
                >
                  {busyId === "owner-login" ? "Unlocking..." : "Start owner session"}
                </button>
                {ownerAuthError && <span className="text-sm text-[#C7352B]">{ownerAuthError}</span>}
              </div>
            )}
          </div>
        )}

        <OwnerWalletInstrument
          wallet={ownerWallet}
          defaultSupplier={status?.merchantAddress || ""}
          onCellDeployed={() => void fetchAll()}
        />

        {ownerOpen && ownerSession.authenticated && (
          <div className="mt-5 space-y-5 border-t border-[#10131A]/15 pt-5">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={!payoutAvailable || busyId !== null}
                onClick={() => setCreateModalOpen(true)}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-[2px] bg-[#2447F9] px-4 text-sm font-medium text-white disabled:opacity-45"
              >
                <Plus className="h-4 w-4" />
                <span>Add operator mandate</span>
              </button>

              <button
                type="button"
                disabled={!payoutAvailable || busyId !== null}
                onClick={() => void callOwnerAction("revoke", { role: "agent" })}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-[2px] border border-[#C7352B] px-4 text-sm font-medium text-[#C7352B] transition-colors duration-150 hover:bg-[#C7352B] hover:text-white disabled:opacity-45"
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
                  className="h-11 w-24 rounded-[2px] border border-[#10131A]/30 bg-[#FAF7F0] px-2.5 font-mono text-sm"
                />
                <button
                  type="button"
                  disabled={!payoutAvailable || busyId !== null}
                  onClick={() => void handleOwnerWithdraw()}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-[2px] border border-[#10131A] px-4 text-sm font-medium text-[#10131A] disabled:opacity-45"
                >
                  <Wallet className="h-4 w-4" />
                  <span>Withdraw to owner</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* 9. Large Typographic Footer */}
      <footer className="mx-auto max-w-[1280px] px-4 py-16 sm:px-8">
        <div className="font-display text-4xl leading-[1.05] font-medium tracking-tight text-[#10131A] sm:text-6xl">
          Sign the rules before the money moves.
        </div>

        <div className="mt-10 flex flex-col justify-between gap-4 border-t border-[#10131A]/15 pt-6 text-sm sm:flex-row sm:items-center">
          <div className="flex flex-wrap items-center gap-6 text-[#10131A]">
            <a href="#live-proof" className="link-draw">
              Live Proof
            </a>
            <Link href="/passport" className="link-draw">
              Treasury Cells
            </Link>
            <a
              href="https://github.com/Chima30/mandate"
              target="_blank"
              rel="noreferrer"
              className="link-draw"
            >
              GitHub
            </a>
            <a
              href="https://stellar.expert/explorer/testnet/contract/CBHS44KEM5W3Y6UTIM4JEHJJ6XHYXPELYHJCKOO2SLGWCN3D5EFNDFYD"
              target="_blank"
              rel="noreferrer"
              className="link-draw"
            >
              Stellar Expert contracts
            </a>
            <a
              href="https://github.com/Chima30/mandate/blob/main/SUBMISSION.md"
              target="_blank"
              rel="noreferrer"
              className="link-draw"
            >
              Submission
            </a>
          </div>
          <div className="text-xs text-[#10131A]/60">
            Stellar Testnet · Mock USDC · Not audited · Confidential amounts are roadmap
          </div>
        </div>
      </footer>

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
