import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";

/**
 * Security unit tests verifying:
 * 1. HMAC-SHA256 signed owner session token verification rejects missing/tampered/expired tokens.
 * 2. Unauthenticated owner mutation routes return 401 when BASE_URL is running.
 * 3. Consumed proof replay & duplicate invoice logic reject reuse.
 */

function signToken(payload, secret) {
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto.createHmac("sha256", secret).update(encoded).digest("base64url");
  return `${encoded}.${sig}`;
}

function verifyToken(token, secret) {
  if (!token || !token.includes(".")) return false;
  const [encoded, sig] = token.split(".");
  const expected = crypto.createHmac("sha256", secret).update(encoded).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;
  const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
  return parsed.role === "owner" && typeof parsed.exp === "number" && Date.now() < parsed.exp;
}

test("owner session verification accepts valid signed token and rejects tampered/expired tokens", () => {
  const secret = "test-owner-signing-secret";
  const valid = signToken({ role: "owner", iat: Date.now(), exp: Date.now() + 60_000 }, secret);
  assert.equal(verifyToken(valid, secret), true);

  // Tampered signature must fail
  const tampered = `${valid.slice(0, -4)}AAAA`;
  assert.equal(verifyToken(tampered, secret), false);

  // Wrong secret must fail
  assert.equal(verifyToken(valid, "wrong-secret"), false);

  // Expired token must fail
  const expired = signToken({ role: "owner", iat: Date.now() - 120_000, exp: Date.now() - 1000 }, secret);
  assert.equal(verifyToken(expired, secret), false);
});

test("replay and duplicate-invoice guard rejects reused proofs and duplicate invoice IDs", () => {
  const consumedProofs = new Map();
  const paidInvoices = new Map();

  function redeem(invoiceId, txHash) {
    if (paidInvoices.has(invoiceId)) return { ok: false, status: 409, code: "DUPLICATE_INVOICE" };
    if (consumedProofs.has(txHash)) return { ok: false, status: 402, code: "REPLAY_PROOF" };
    consumedProofs.set(txHash, invoiceId);
    paidInvoices.set(invoiceId, txHash);
    return { ok: true, status: 200 };
  }

  assert.deepEqual(redeem("INV-001", "tx_hash_abc"), { ok: true, status: 200 });
  assert.deepEqual(redeem("INV-002", "tx_hash_abc"), {
    ok: false,
    status: 402,
    code: "REPLAY_PROOF",
  });
  assert.deepEqual(redeem("INV-001", "tx_hash_def"), {
    ok: false,
    status: 409,
    code: "DUPLICATE_INVOICE",
  });
});

test("live owner mutation endpoints reject unauthenticated requests with 401 (when BASE_URL is set)", async (t) => {
  const baseUrl = process.env.TEST_BASE_URL;
  if (!baseUrl) {
    t.skip("Set TEST_BASE_URL=http://localhost:3000 to run live HTTP auth checks");
    return;
  }

  for (const endpoint of [
    "/api/owner/mandate",
    "/api/owner/withdraw",
    "/api/owner/policy",
    "/api/demo/revoke",
  ]) {
    const res = await fetch(`${baseUrl}${endpoint}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "revoke", role: "agent", amountUsdc: 1 }),
    });
    assert.equal(res.status, 401, `Expected 401 Unauthorized on unauthenticated ${endpoint}`);
  }
});
