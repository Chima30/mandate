import { ImageResponse } from "next/og";

export const runtime = "edge";
export const alt = "Mandate — Signed in Advance on Stellar";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          backgroundColor: "#F4F0E6",
          color: "#10131A",
          padding: "56px 64px",
          justifyContent: "space-between",
          alignItems: "center",
          fontFamily: "Georgia, serif",
        }}
      >
        {/* Left: Editorial headline */}
        <div style={{ display: "flex", flexDirection: "column", width: "54%" }}>
          <div
            style={{
              fontSize: 16,
              letterSpacing: "0.14em",
              color: "#8C651B",
              fontFamily: "monospace",
              textTransform: "uppercase",
            }}
          >
            PRE-COMMITTED PAYOUTS ON STELLAR
          </div>
          <div
            style={{
              marginTop: 20,
              fontSize: 58,
              lineHeight: 1.06,
              fontWeight: 600,
              letterSpacing: "-0.02em",
            }}
          >
            A fooled operator still cannot divert the treasury.
          </div>
          <div
            style={{
              marginTop: 24,
              fontSize: 22,
              lineHeight: 1.4,
              color: "#3F434D",
              fontFamily: "sans-serif",
            }}
          >
            Approved suppliers, caps, expiry and transfer-only authority enforced by Soroban.
          </div>
        </div>

        {/* Right: Signed Mandate Instrument + Forked Route */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            width: "42%",
            backgroundColor: "#FAF7F0",
            border: "2px solid #10131A",
            boxShadow: "8px 8px 0 0 #10131A",
            padding: "28px 30px",
            fontFamily: "sans-serif",
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              borderBottom: "1px solid rgba(16,19,26,0.16)",
              paddingBottom: 14,
            }}
          >
            <div style={{ fontSize: 14, fontFamily: "monospace", color: "#8C651B" }}>
              MANDATE NO. #04
            </div>
            <div
              style={{
                fontSize: 12,
                fontFamily: "monospace",
                color: "#8C651B",
                border: "1.5px solid #B98A2F",
                padding: "4px 8px",
              }}
            >
              COMMITTED ON SOROBAN
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 12, marginTop: 18, fontSize: 16 }}>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span style={{ color: "#555A66" }}>Treasury cell</span>
              <span style={{ fontWeight: 600 }}>Supplier Payments</span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span style={{ color: "#555A66" }}>Operator</span>
              <span style={{ fontWeight: 600 }}>Finance Officer</span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span style={{ color: "#555A66" }}>Per-payment cap</span>
              <span style={{ fontFamily: "monospace" }}>1 Mock USDC</span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span style={{ color: "#555A66" }}>Authority</span>
              <span style={{ color: "#2447F9", fontWeight: 600 }}>Transfer only</span>
            </div>
          </div>

          {/* Forked Route Summary */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 10,
              marginTop: 22,
              borderTop: "1px solid rgba(16,19,26,0.16)",
              paddingTop: 16,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ fontSize: 14 }}>Approved supplier</span>
              <span
                style={{
                  fontSize: 13,
                  fontFamily: "monospace",
                  color: "#137A4A",
                  border: "1.5px solid #137A4A",
                  padding: "3px 10px",
                }}
              >
                SETTLED
              </span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ fontSize: 14 }}>Changed address</span>
              <span
                style={{
                  fontSize: 13,
                  fontFamily: "monospace",
                  color: "#C7352B",
                  border: "1.5px solid #C7352B",
                  padding: "3px 10px",
                }}
              >
                BLOCKED BEFORE FUNDS MOVE
              </span>
            </div>
          </div>
        </div>
      </div>
    ),
    { ...size }
  );
}
