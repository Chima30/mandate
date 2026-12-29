import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";

const ROOT = path.resolve(process.cwd());
const TARGET_FILES = [
  "web/app/lib/evidence.ts",
  "web/app/page.tsx",
  "web/app/passport/page.tsx",
  "README.md",
  "SUBMISSION.md",
];

const PLACEHOLDER_PATTERNS = [
  /1234567890abcdef/i,
  /a1b2c3d4e5f6/i,
  /1a2b3c4d5e6f/i,
  /2a1b3c4d5e6f/i,
];

const HEX_64_LOWER = /^[0-9a-f]{64}$/;
const hashes = new Set();

for (const rel of TARGET_FILES) {
  const full = path.join(ROOT, rel);
  const content = fs.readFileSync(full, "utf8");

  // Match any stellar.expert tx URL
  for (const m of content.matchAll(/stellar\.expert\/explorer\/testnet\/tx\/([A-Za-z0-9]+)/g)) {
    hashes.add(m[1]);
  }
  // Match any hash: "..." field in evidence registry
  for (const m of content.matchAll(/hash:\s*"([^"]+)"/g)) {
    hashes.add(m[1]);
  }
}

// Optionally audit live deployed HTML pages when AUDIT_LIVE_URL is set
const liveBase = process.env.AUDIT_LIVE_URL?.trim();
if (liveBase) {
  for (const route of ["/", "/passport"]) {
    const res = await fetch(`${liveBase.replace(/\/$/, "")}${route}`);
    assert.equal(res.status, 200, `Live page ${route} returned ${res.status}`);
    const html = await res.text();
    for (const m of html.matchAll(/stellar\.expert\/explorer\/testnet\/tx\/([A-Za-z0-9]+)/g)) {
      hashes.add(m[1]);
    }
  }
}

assert.ok(hashes.size > 0, "Expected at least one evidence transaction hash to audit");

console.log(`Auditing ${hashes.size} unique Stellar Testnet transaction hash(es)...`);
for (const h of hashes) {
  assert.match(h, HEX_64_LOWER, `Hash "${h}" is not 64 lowercase hex characters`);
  for (const pat of PLACEHOLDER_PATTERNS) {
    assert.ok(!pat.test(h), `Hash "${h}" matched forbidden placeholder pattern ${pat}`);
  }
  const res = await fetch(`https://horizon-testnet.stellar.org/transactions/${h}`);
  assert.equal(res.status, 200, `Horizon returned HTTP ${res.status} for tx ${h}`);
  const json = await res.json();
  assert.equal(json.successful, true, `Transaction ${h} was not successful on Horizon`);
  console.log(`  OK 200 | ${h} | ledger=${json.ledger} | successful=${json.successful}`);
}
console.log("EVIDENCE_AUDIT=PASS");
