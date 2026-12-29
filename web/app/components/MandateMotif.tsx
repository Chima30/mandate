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
}: {
  state: RouteState;
  activeCheckIndex?: number;
  balanceNotice?: string | null;
}) {
  const approvedActive = state === "running-approved" || state === "settled";
  const diversionActive = state === "running-diversion" || state === "blocked";
  const revokedCut = state === "revoked";

  return (
    <div className="mt-5 border-t border-[#10131A]/15 pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-medium uppercase tracking-[0.12em] text-[#10131A]/60">
        <span>Enforced payment route</span>
        {balanceNotice ? (
          <span className="font-mono text-[11px] normal-case tracking-normal text-[#10131A]/75">
            {balanceNotice}
          </span>
        ) : (
          <span className="font-mono text-[#8C651B]">SOROBAN GATE</span>
        )}
      </div>

      {/* Sequential clause check indicators */}
      <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px]">
        {GATE_CHECKS.map((label, idx) => {
          const passed =
            state === "settled" || (state === "running-approved" && activeCheckIndex >= idx);
          const failed =
            (state === "blocked" || state === "revoked") && activeCheckIndex === idx;
          return (
            <span
              key={label}
              className={`inline-flex items-center gap-1 transition-colors duration-150 ${
                passed
                  ? "font-medium text-[#137A4A]"
                  : failed
                    ? "font-medium text-[#C7352B]"
                    : "text-[#10131A]/45"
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
      <div className="mt-3 hidden sm:block">
        <div className="grid grid-cols-12 items-center gap-2">
          <div className="col-span-5">
            <svg viewBox="0 0 180 76" fill="none" className="h-[76px] w-full overflow-visible">
              {/* Trunk from instrument */}
              <path
                d={revokedCut ? "M0 38 H34" : "M0 38 H56"}
                stroke={revokedCut ? "#C7352B" : "#10131A"}
                strokeOpacity={revokedCut ? 1 : 0.45}
                strokeWidth="1.7"
                className="animate-route-initial"
              />
              {revokedCut && (
                <path d="M36 31 L44 45 M44 31 L36 45" stroke="#C7352B" strokeWidth="2" />
              )}
              {/* Mandate gate node */}
              <rect
                x="52"
                y="32"
                width="12"
                height="12"
                fill="#FAF7F0"
                stroke={revokedCut ? "#C7352B" : approvedActive ? "#137A4A" : "#B98A2F"}
                strokeWidth="1.7"
              />
              {/* Upper fork: Approved supplier */}
              <path
                d="M64 36 H96 L112 16 H178"
                stroke={approvedActive ? "#137A4A" : "#10131A"}
                strokeOpacity={approvedActive ? 1 : 0.25}
                strokeWidth={approvedActive ? 2.2 : 1.4}
                className={approvedActive ? "animate-route-draw" : "animate-route-initial"}
              />
              <circle
                cx="176"
                cy="16"
                r="3"
                fill={approvedActive ? "#137A4A" : "#10131A"}
                fillOpacity={approvedActive ? 1 : 0.25}
              />
              {/* Lower fork: Changed address (breaks before settlement) */}
              <path
                d="M64 40 H96 L112 60 H148"
                stroke={diversionActive ? "#C7352B" : "#10131A"}
                strokeOpacity={diversionActive ? 1 : 0.25}
                strokeWidth={diversionActive ? 2.2 : 1.4}
                strokeDasharray={diversionActive ? undefined : "4 3"}
                className={diversionActive ? "animate-route-draw" : "animate-route-initial"}
              />
              {/* Termination boundary bar */}
              <path
                d="M152 53 V67 M157 53 V67"
                stroke={diversionActive ? "#C7352B" : "#10131A"}
                strokeOpacity={diversionActive ? 1 : 0.35}
                strokeWidth="2"
              />
            </svg>
          </div>

          <div className="col-span-7 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span
                className={`text-xs transition-colors duration-150 ${
                  approvedActive ? "font-medium text-[#10131A]" : "text-[#10131A]/65"
                }`}
              >
                Approved supplier
              </span>
              <span
                className={`px-2 py-0.5 font-mono text-[11px] font-medium uppercase tracking-[0.08em] ${
                  state === "settled"
                    ? "stamp-settled animate-stamp-settled"
                    : "border border-[#10131A]/20 text-[#10131A]/55"
                }`}
              >
                SETTLED
              </span>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span
                className={`text-xs transition-colors duration-150 ${
                  diversionActive ? "font-medium text-[#10131A]" : "text-[#10131A]/65"
                }`}
              >
                Changed address
              </span>
              <span
                className={`px-2 py-0.5 font-mono text-[11px] font-medium uppercase tracking-[0.08em] ${
                  state === "blocked" || state === "revoked"
                    ? "stamp-blocked animate-stamp-blocked"
                    : "border border-[#10131A]/20 text-[#10131A]/55"
                }`}
              >
                BLOCKED BEFORE FUNDS MOVE
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Mobile simplified vertical route */}
      <div className="mt-3 space-y-2.5 sm:hidden">
        <div className="flex items-center justify-between gap-2 border-l-2 border-[#137A4A] py-1 pl-3">
          <span className="text-xs text-[#10131A]">Approved supplier</span>
          <span
            className={`px-2 py-0.5 font-mono text-[10px] font-medium uppercase tracking-[0.08em] ${
              state === "settled"
                ? "stamp-settled animate-stamp-settled"
                : "border border-[#10131A]/20 text-[#10131A]/60"
            }`}
          >
            SETTLED
          </span>
        </div>
        <div className="flex items-center justify-between gap-2 border-l-2 border-dashed border-[#C7352B] py-1 pl-3">
          <span className="text-xs text-[#10131A]">Changed address</span>
          <span
            className={`px-2 py-0.5 font-mono text-[10px] font-medium uppercase tracking-[0.08em] ${
              state === "blocked" || state === "revoked"
                ? "stamp-blocked animate-stamp-blocked"
                : "border border-[#10131A]/20 text-[#10131A]/60"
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
  className = "",
}: {
  value: number | null;
  suffix?: string;
  trigger?: boolean;
  className?: string;
}) {
  const [display, setDisplay] = useState<number>(value ?? 0);
  const prevRef = useRef<number>(value ?? 0);

  useEffect(() => {
    if (value === null || !trigger) return;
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

  if (value === null) return <span className={className}>—</span>;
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
