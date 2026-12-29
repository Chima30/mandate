"use client";

import { useState } from "react";

interface AuditEvent {
  id: string;
  ledger: number;
  timestamp: string;
  type: "enforced" | "installed" | "uninstalled";
  ruleId: number;
  amount?: string;
  totalSpentInPeriod?: string;
}

interface SpendChartProps {
  events: AuditEvent[];
  maxPerTxUsdc: number;
  maxPerPeriodUsdc: number;
  spentInWindow: string;
  remainingInWindow: string;
  periodLedgers: number;
}

function parseUsdc(val?: string): number {
  if (!val) return 0;
  const n = Number.parseFloat(val.replace(/[^0-9.-]/g, ""));
  return Number.isFinite(n) ? n : 0;
}

export function SpendChart({
  events,
  maxPerTxUsdc,
  maxPerPeriodUsdc,
  spentInWindow,
  remainingInWindow,
  periodLedgers,
}: SpendChartProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  // Build chronological cumulative points from real on-chain `MandatePolicyEnforced` events
  const enforced = [...events]
    .filter((e) => e.type === "enforced")
    .reverse();

  const points: Array<{ label: string; ledger: number; txAmount: number; cumulative: number }> = [
    { label: "Window start", ledger: 0, txAmount: 0, cumulative: 0 },
  ];

  let running = 0;
  for (const ev of enforced) {
    const amt = parseUsdc(ev.amount);
    running = Number((running + amt).toFixed(4));
    points.push({
      label: `#${ev.ledger.toLocaleString()}`,
      ledger: ev.ledger,
      txAmount: amt,
      cumulative: running,
    });
  }

  const W = 560;
  const H = 172;
  const padL = 42;
  const padR = 16;
  const padT = 18;
  const padB = 26;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const yMax = Math.max(maxPerPeriodUsdc * 1.15, running * 1.2, 1);
  const toX = (i: number) =>
    points.length <= 1 ? padL : padL + (i / (points.length - 1)) * plotW;
  const toY = (v: number) => padT + plotH - (Math.min(v, yMax) / yMax) * plotH;

  const linePath = points
    .map((p, i) => `${i === 0 ? "M" : "L"} ${toX(i).toFixed(1)} ${toY(p.cumulative).toFixed(1)}`)
    .join(" ");

  const areaPath =
    points.length > 1
      ? `${linePath} L ${toX(points.length - 1).toFixed(1)} ${(padT + plotH).toFixed(1)} L ${padL} ${(padT + plotH).toFixed(1)} Z`
      : "";

  const capY = toY(maxPerPeriodUsdc);
  const perTxY = toY(maxPerTxUsdc);
  const yTicks = [0, maxPerPeriodUsdc * 0.5, maxPerPeriodUsdc];

  const hovered = hoveredIdx !== null ? points[hoveredIdx] : null;

  return (
    <div className="flex h-full flex-col justify-between rounded-2xl border border-slate-900/10 bg-white p-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-medium text-slate-900">
            Rolling 24h spend against on-chain cap
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Cumulative verified transfers over {periodLedgers.toLocaleString()} ledgers
          </p>
        </div>

        <div className="flex items-baseline gap-4 text-right">
          <div>
            <div className="text-[11px] text-slate-500">Spent</div>
            <div className="font-mono text-sm font-semibold tabular-nums text-slate-900">
              {spentInWindow}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500">Remaining</div>
            <div className="font-mono text-sm font-semibold tabular-nums text-teal-700">
              {remainingInWindow}
            </div>
          </div>
        </div>
      </div>

      {/* SVG Chart */}
      <div className="relative mt-4">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="h-[172px] w-full overflow-visible"
          role="img"
          aria-label="Rolling 24-hour spend chart"
        >
          {/* Horizontal gridlines */}
          {yTicks.map((tick) => {
            const y = toY(tick);
            return (
              <g key={tick}>
                <line
                  x1={padL}
                  y1={y}
                  x2={W - padR}
                  y2={y}
                  stroke="#e2e8f0"
                  strokeWidth="1"
                />
                <text
                  x={padL - 8}
                  y={y + 3.5}
                  textAnchor="end"
                  className="fill-slate-400 font-mono text-[10px]"
                >
                  {tick.toFixed(tick % 1 === 0 ? 0 : 1)}
                </text>
              </g>
            );
          })}

          {/* 24h Rolling Cap dashed guardrail */}
          <line
            x1={padL}
            y1={capY}
            x2={W - padR}
            y2={capY}
            stroke="#e11d48"
            strokeWidth="1.2"
            strokeDasharray="4 4"
          />
          <text
            x={W - padR}
            y={capY - 5}
            textAnchor="end"
            className="fill-rose-600 font-mono text-[10px]"
          >
            24h cap · {maxPerPeriodUsdc} USDC
          </text>

          {/* Per-tx reference line */}
          {maxPerTxUsdc < maxPerPeriodUsdc && (
            <>
              <line
                x1={padL}
                y1={perTxY}
                x2={W - padR}
                y2={perTxY}
                stroke="#94a3b8"
                strokeWidth="1"
                strokeDasharray="2 4"
              />
              <text
                x={W - padR}
                y={perTxY - 4}
                textAnchor="end"
                className="fill-slate-400 font-mono text-[10px]"
              >
                Per-tx · {maxPerTxUsdc} USDC
              </text>
            </>
          )}

          {/* Subtle teal fill under cumulative curve */}
          {areaPath && <path d={areaPath} fill="rgba(13, 148, 136, 0.08)" />}

          {/* Cumulative spend line */}
          {points.length > 1 && (
            <path
              d={linePath}
              fill="none"
              stroke="#0d9488"
              strokeWidth="2"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          )}

          {/* Data points */}
          {points.map((pt, i) => {
            const cx = toX(i);
            const cy = toY(pt.cumulative);
            const isActive = hoveredIdx === i;
            return (
              <g
                key={`${pt.ledger}-${i}`}
                onMouseEnter={() => setHoveredIdx(i)}
                onMouseLeave={() => setHoveredIdx(null)}
                className="cursor-pointer"
              >
                <circle cx={cx} cy={cy} r={10} fill="transparent" />
                <circle
                  cx={cx}
                  cy={cy}
                  r={isActive ? 4.5 : 3}
                  fill={i === 0 ? "#94a3b8" : "#0d9488"}
                  stroke="#ffffff"
                  strokeWidth="1.5"
                />
                {(i === 0 || i === points.length - 1) && (
                  <text
                    x={cx}
                    y={H - 6}
                    textAnchor={i === 0 ? "start" : "end"}
                    className="fill-slate-400 font-mono text-[10px]"
                  >
                    {pt.label}
                  </text>
                )}
              </g>
            );
          })}
        </svg>

        {/* Quiet footer readout */}
        <div className="mt-1 flex items-center justify-between border-t border-slate-100 pt-2.5 text-xs text-slate-500">
          <span>
            {hovered
              ? hovered.ledger > 0
                ? `Ledger #${hovered.ledger.toLocaleString()} · +${hovered.txAmount} USDC (total ${hovered.cumulative} USDC)`
                : "Window start · 0 USDC"
              : `${enforced.length} on-chain enforced transfer${enforced.length === 1 ? "" : "s"} in recent history`}
          </span>
          <span className="font-mono text-[11px] text-slate-400">USDC (7 dec)</span>
        </div>
      </div>
    </div>
  );
}
