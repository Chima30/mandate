import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Mandate — Signed in Advance on Stellar",
  description:
    "Pre-committed payout instructions enforced by Soroban. Lock approved suppliers, caps, expiry, and transfer-only authority before an operator can request payment.",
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
          href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,400;9..144,500;9..144,600&family=Geist:wght@400;500;600&family=Geist+Mono:wght@400;500&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-screen bg-[#F4F0E6] font-sans text-[#10131A] antialiased selection:bg-[#2447F9]/15 selection:text-[#10131A]">
        {children}
      </body>
    </html>
  );
}
