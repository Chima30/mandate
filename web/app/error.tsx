"use client";

import React from "react";
import Link from "next/link";

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F4F0E6] px-6 text-[#10131A]">
      <div className="mandate-instrument max-w-md rounded-[2px] p-8">
        <div className="font-mono text-xs uppercase tracking-[0.14em] text-[#8C651B]">
          CONSOLE RECOVERY
        </div>
        <h1 className="font-display mt-2 text-3xl font-medium">
          Something interrupted the console.
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-[#10131A]/75">
          Your Soroban contracts and balances are unaffected. Reload the view or return to Treasury
          Cells to continue inspecting the deployment.
        </p>
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => reset()}
            className="min-h-[44px] rounded-[2px] bg-[#2447F9] px-5 text-sm font-medium text-white"
          >
            Reload console
          </button>
          <Link
            href="/passport"
            className="inline-flex min-h-[44px] items-center rounded-[2px] border border-[#10131A] px-5 text-sm font-medium text-[#10131A]"
          >
            Inspect Treasury Cells
          </Link>
        </div>
      </div>
    </div>
  );
}
