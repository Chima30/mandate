import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Mandate — Pre-Committed Payouts on Stellar",
  description:
    "Pre-committed on-chain payout mandates with verified recipient whitelists, per-transaction and rolling caps, isolated treasury cells, and instant owner kill switches on Stellar Soroban.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600&family=Geist+Mono:wght@400;500;600&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-screen bg-[#f5f6f8] font-sans text-[#0f172a] antialiased">
        {children}
      </body>
    </html>
  );
}
