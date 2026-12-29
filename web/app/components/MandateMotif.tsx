"use client";

import React, { useEffect, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";

/**
 * Ownable Mandate Seal: interlocking cell boundaries crossed by a signature stroke.
 */
export function MandateSeal({
  className = "h-6 w-6",
  strokeColor = "currentColor",
  accentColor = "#B98A2F",
}: {
  className?: string;
  strokeColor?: string;
  accentColor?: string;
}) {
  return (
    <svg viewBox="0 0 32 32" fill="none" aria-hidden="true" className={className}>
      <rect
        x="3"
        y="5"
        width="17"
        height="17"
        rx="1.5"
        stroke={strokeColor}
        strokeWidth="1.6"
      />
      <rect
        x="12"
        y="10"
        width="17"
        height="17"
        rx="1.5"
        stroke={accentColor}
        strokeWidth="1.6"
      />
      <path
        d="M7.5 19.5C11 16.5 14.5 11.5 18 11.5C20 11.5 19.2 15.8 21.5 15.8C22.8 15.8 24 14.2 25.5 13"
        stroke={strokeColor}
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export type RouteState =
  | "idle"
  | "running-approved"
  | "settled"
  | "running-diversion"
  | "blocked"
  | "revoked";

const GATE_CHECKS = ["Recipient", "Cap", "Expiry", "Transfer-only"] as const;

/**
 * Forked Payment Route: reacts to live test state with sequential clause checks,
 * route draw, and distinct SETTLED vs BLOCKED stamps.
 */
export function ForkedRoute({
  state,
  activeCheckIndex = -1,
  balanceNotice,
  routeAmount = "0.50 Mock USDC",
}: {
  state: RouteState;
  activeCheckIndex?: number;
  balanceNotice?: string | null;
  routeAmount?: string;
}) {
  const approvedActive = state === "running-approved" || state === "settled";
  const diversionActive = state === "running-diversion" || state === "blocked";
  const revokedCut = state === "revoked";

  return (
    <div className="mt-5 border-t border-[#10131A]/15 pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-medium uppercase tracking-[0.1em] text-[#10131A]/65">
        <span>Enforced payment route</span>
        {balanceNotice ? (
          <span className="font-mono text-xs normal-case tracking-normal text-[#10131A]">
            {balanceNotice}
          </span>
        ) : (
          <span className="font-mono text-xs text-[#8C651B]">{routeAmount}</span>
        )}
      </div>

      {/* Sequential clause check indicators */}
      <div className="mt-2.5 flex flex-wrap items-center gap-x-3.5 gap-y-1 font-mono text-xs">
        {GATE_CHECKS.map((label, idx) => {
          const passed =
            state === "settled" || (state === "running-approved" && activeCheckIndex >= idx);
          const failed =
            (state === "blocked" || state === "revoked") && activeCheckIndex === idx;
          return (
            <span
              key={label}
              className={`inline-flex items-center gap-1.5 transition-colors duration-150 ${
                passed
                  ? "font-medium text-[#137A4A]"
                  : failed
                    ? "font-medium text-[#C7352B]"
                    : "text-[#10131A]/50"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  passed ? "bg-[#137A4A]" : failed ? "bg-[#C7352B]" : "bg-[#10131A]/25"
                }`}
              />
              {label}
            </span>
          );
        })}
      </div>

      {/* Desktop horizontal forked route */}
      <div className="mt-3.5 hidden sm:block">
        <div className="grid grid-cols-12 items-center gap-3">
          <div className="col-span-4">
            <svg viewBox="0 0 156 84" fill="none" className="h-[84px] w-full overflow-visible">
              {/* Trunk from instrument */}
              <path
                d={revokedCut ? "M0 42 H28" : "M0 42 H46"}
                stroke={revokedCut ? "#C7352B" : "#10131A"}
                strokeOpacity={revokedCut ? 1 : 0.55}
                strokeWidth="2"
                className="animate-route-initial"
              />
              {revokedCut && (
                <path d="M30 34 L40 50 M40 34 L30 50" stroke="#C7352B" strokeWidth="2.4" />
              )}
              {/* Mandate gate node */}
              <rect
                x="42"
                y="35"
                width="14"
                height="14"
                fill="#FAF7F0"
                stroke={revokedCut ? "#C7352B" : approvedActive ? "#137A4A" : "#B98A2F"}
                strokeWidth="2"
              />
              {/* Upper fork: Approved supplier */}
              <path
                d="M56 39 H84 L100 18 H154"
                stroke={approvedActive ? "#137A4A" : "#10131A"}
                strokeOpacity={approvedActive ? 1 : 0.28}
                strokeWidth={approvedActive ? 2.5 : 1.6}
                className={approvedActive ? "animate-route-draw" : "animate-route-initial"}
              />
              <circle
                cx="152"
                cy="18"
                r="3.5"
                fill={approvedActive ? "#137A4A" : "#10131A"}
                fillOpacity={approvedActive ? 1 : 0.28}
              />
              {/* Lower fork: Changed address (breaks hard at mandate boundary) */}
              <path
                d="M56 45 H84 L100 66 H130"
                stroke={diversionActive ? "#C7352B" : "#10131A"}
                strokeOpacity={diversionActive ? 1 : 0.28}
                strokeWidth={diversionActive ? 2.5 : 1.6}
                strokeDasharray={diversionActive ? undefined : "4 3"}
                className={diversionActive ? "animate-route-draw" : "animate-route-initial"}
              />
              {/* Strong termination wall */}
              <path
                d="M136 56 V76 M143 56 V76"
                stroke={diversionActive ? "#C7352B" : "#10131A"}
                strokeOpacity={diversionActive ? 1 : 0.45}
                strokeWidth="2.8"
              />
            </svg>
          </div>

          <div className="col-span-8 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div
                  className={`text-[13px] ${
                    approvedActive ? "font-semibold text-[#10131A]" : "font-medium text-[#10131A]/75"
                  }`}
                >
                  Verified supplier
                </div>
                <div className="font-mono text-[11px] text-[#10131A]/55">{routeAmount}</div>
              </div>
              <span
                className={`shrink-0 px-2.5 py-1 font-mono text-xs font-semibold uppercase tracking-[0.08em] ${
                  state === "settled"
                    ? "stamp-settled animate-stamp-settled"
                    : "border border-[#10131A]/25 text-[#10131A]/55"
                }`}
              >
                SETTLED
              </span>
            </div>

            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div
                  className={`text-[13px] ${
                    diversionActive ? "font-semibold text-[#10131A]" : "font-medium text-[#10131A]/75"
                  }`}
                >
                  Unapproved address
                </div>
                <div className="font-mono text-[11px] text-[#10131A]/55">Stops at boundary</div>
              </div>
              <span
                className={`shrink-0 px-2.5 py-1 font-mono text-xs font-semibold uppercase tracking-[0.08em] ${
                  state === "blocked" || state === "revoked"
                    ? "stamp-blocked animate-stamp-blocked"
                    : "border border-[#10131A]/25 text-[#10131A]/55"
                }`}
              >
                BLOCKED
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Mobile simplified vertical route */}
      <div className="mt-3.5 space-y-3 sm:hidden">
        <div className="flex items-center justify-between gap-2 border-l-2 border-[#137A4A] py-1 pl-3">
          <div>
            <div className="text-xs font-medium text-[#10131A]">Verified supplier</div>
            <div className="font-mono text-[11px] text-[#10131A]/55">{routeAmount}</div>
          </div>
          <span
            className={`shrink-0 px-2 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] ${
              state === "settled"
                ? "stamp-settled animate-stamp-settled"
                : "border border-[#10131A]/25 text-[#10131A]/60"
            }`}
          >
            SETTLED
          </span>
        </div>
        <div className="flex items-center justify-between gap-2 border-l-2 border-dashed border-[#C7352B] py-1 pl-3">
          <div>
            <div className="text-xs font-medium text-[#10131A]">Unapproved address</div>
            <div className="font-mono text-[11px] text-[#10131A]/55">Stops at boundary</div>
          </div>
          <span
            className={`shrink-0 px-2 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] ${
              state === "blocked" || state === "revoked"
                ? "stamp-blocked animate-stamp-blocked"
                : "border border-[#10131A]/25 text-[#10131A]/60"
            }`}
          >
            BLOCKED
          </span>
        </div>
      </div>
    </div>
  );
}

/**
 * Truncated monospace address that expands on hover (desktop) or tap (mobile), with optional copy.
 */
export function ExpandableAddress({
  address,
  dark = false,
}: {
  address: string;
  dark?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const [copied, setCopied] = useState(false);

  if (!address) return <span className="font-mono text-xs">—</span>;
  const short =
    address.length <= 16 ? address : `${address.slice(0, 6)}...${address.slice(-6)}`;

  const handleCopy = (e: React.MouseEvent) => {
    e.stopPropagation();
    void navigator.clipboard.writeText(address);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <span
      className="inline-flex items-center gap-1.5"
      onMouseEnter={() => setExpanded(true)}
      onMouseLeave={() => setExpanded(false)}
    >
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        title={address}
        className={`max-w-[200px] truncate text-left font-mono text-xs transition-colors sm:max-w-[260px] ${
          dark ? "text-[#F4F0E6]/80 hover:text-[#F4F0E6]" : "text-[#10131A]/70 hover:text-[#10131A]"
        }`}
      >
        {expanded ? address : short}
      </button>
      <button
        type="button"
        onClick={handleCopy}
        aria-label="Copy address"
        className={`inline-flex items-center gap-0.5 text-[11px] transition-colors ${
          dark ? "text-[#F4F0E6]/55 hover:text-[#F4F0E6]" : "text-[#10131A]/50 hover:text-[#10131A]"
        }`}
      >
        {copied ? (
          <>
            <Check className="h-3 w-3 text-[#137A4A]" />
            <span className="font-sans text-[10px] text-[#137A4A]">Copied</span>
          </>
        ) : (
          <Copy className="h-3 w-3" />
        )}
      </button>
    </span>
  );
}

/**
 * Counts smoothly to a numeric Mock USDC balance (respects prefers-reduced-motion).
 */
export function AnimatedBalance({
  value,
  suffix = " Mock USDC",
  trigger = true,
  unavailableLabel = "Balance unavailable",
  className = "",
}: {
  value: number | null;
  suffix?: string;
  trigger?: boolean;
  unavailableLabel?: string;
  className?: string;
}) {
  const [display, setDisplay] = useState<number | null>(value);
  const prevRef = useRef<number | null>(value);

  useEffect(() => {
    if (value === null) {
      setDisplay(null);
      prevRef.current = null;
      return;
    }
    // Always sync immediately on first real value so we never display 0.00 before scroll
    if (prevRef.current === null || !trigger) {
      setDisplay(value);
      prevRef.current = value;
      return;
    }
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      setDisplay(value);
      prevRef.current = value;
      return;
    }
    const start = prevRef.current;
    const end = value;
    if (Math.abs(end - start) < 0.001) {
      setDisplay(end);
      return;
    }
    const duration = 420;
    const startTs = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const t = Math.min(1, (now - startTs) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(start + (end - start) * eased);
      if (t < 1) {
        raf = requestAnimationFrame(step);
      } else {
        prevRef.current = end;
      }
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, trigger]);

  if (display === null) return <span className={className}>{unavailableLabel}</span>;
  return (
    <span className={className}>
      {display.toFixed(2)}
      {suffix}
    </span>
  );
}

/**
 * Lightweight IntersectionObserver hook (triggers once, respects reduced motion).
 */
export function useInViewOnce<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.14 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return { ref, visible };
}
