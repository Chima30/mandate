"use client";

import React from "react";

/**
 * Ownable Mandate Seal: interlocking cell boundaries crossed by a signature stroke.
 * Never a generic shield, lock, hexagon, cube, or gradient orb.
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
      {/* Interlocking Cell A & Cell B boundaries */}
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
      {/* Calligraphic signature stroke locking both boundaries */}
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

export type RouteState = "idle" | "running-approved" | "settled" | "running-diversion" | "blocked";

/**
 * Forked Payment Route: leaves the signed mandate instrument and forks into
 * the approved supplier route (SETTLED) and the changed-address route (BLOCKED BEFORE FUNDS MOVE).
 */
export function ForkedRoute({ state }: { state: RouteState }) {
  const approvedActive = state === "running-approved" || state === "settled";
  const diversionActive = state === "running-diversion" || state === "blocked";

  return (
    <div className="mt-5 border-t border-[#10131A]/15 pt-4">
      <div className="flex items-center justify-between text-[11px] font-medium uppercase tracking-[0.12em] text-[#10131A]/60">
        <span>Enforced payment route</span>
        <span className="font-mono text-[#8C651B]">SOROBAN GATE</span>
      </div>

      {/* Desktop horizontal forked route */}
      <div className="mt-3 hidden sm:block">
        <div className="grid grid-cols-12 items-center gap-2">
          <div className="col-span-5">
            <svg viewBox="0 0 180 76" fill="none" className="h-[76px] w-full overflow-visible">
              {/* Trunk from instrument */}
              <path
                d="M0 38 H56"
                stroke="#10131A"
                strokeOpacity="0.4"
                strokeWidth="1.6"
              />
              {/* Mandate gate node */}
              <rect
                x="52"
                y="32"
                width="12"
                height="12"
                fill="#FAF7F0"
                stroke="#B98A2F"
                strokeWidth="1.6"
              />
              {/* Upper fork: Approved supplier */}
              <path
                d="M64 36 H96 L112 16 H178"
                stroke={approvedActive ? "#137A4A" : "#10131A"}
                strokeOpacity={approvedActive ? 1 : 0.25}
                strokeWidth={approvedActive ? 2.2 : 1.4}
                className={approvedActive ? "animate-route-draw" : ""}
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
                className={diversionActive ? "animate-route-draw" : ""}
              />
              {/* Termination bar at boundary */}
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
                className={`text-xs ${
                  approvedActive ? "font-medium text-[#10131A]" : "text-[#10131A]/65"
                }`}
              >
                Approved supplier
              </span>
              <span
                className={`px-2 py-0.5 font-mono text-[11px] font-medium uppercase tracking-[0.08em] ${
                  state === "settled"
                    ? "stamp-settled animate-stamp-land"
                    : "border border-[#10131A]/20 text-[#10131A]/55"
                }`}
              >
                SETTLED
              </span>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span
                className={`text-xs ${
                  diversionActive ? "font-medium text-[#10131A]" : "text-[#10131A]/65"
                }`}
              >
                Changed address
              </span>
              <span
                className={`px-2 py-0.5 font-mono text-[11px] font-medium uppercase tracking-[0.08em] ${
                  state === "blocked"
                    ? "stamp-blocked animate-stamp-land"
                    : "border border-[#10131A]/20 text-[#10131A]/55"
                }`}
              >
                BLOCKED BEFORE FUNDS MOVE
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Mobile vertical forked route */}
      <div className="mt-3 space-y-2.5 sm:hidden">
        <div className="flex items-center justify-between gap-2 border-l-2 border-[#137A4A] pl-3 py-1">
          <span className="text-xs text-[#10131A]">Approved supplier</span>
          <span
            className={`px-2 py-0.5 font-mono text-[10px] font-medium uppercase tracking-[0.08em] ${
              state === "settled"
                ? "stamp-settled"
                : "border border-[#10131A]/20 text-[#10131A]/60"
            }`}
          >
            SETTLED
          </span>
        </div>
        <div className="flex items-center justify-between gap-2 border-l-2 border-dashed border-[#C7352B] pl-3 py-1">
          <span className="text-xs text-[#10131A]">Changed address</span>
          <span
            className={`px-2 py-0.5 font-mono text-[10px] font-medium uppercase tracking-[0.08em] ${
              state === "blocked"
                ? "stamp-blocked"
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
