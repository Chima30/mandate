import test from "node:test";
import assert from "node:assert/strict";
import {
  buildVerifiedExplorerUrl,
  evaluateSettlement,
  formatDisplayHash,
  isValidStellarTxHash,
} from "../app/lib/settlement.ts";

const VALID_64_HASH = "4cbfe2bf08a47053203aa01b3ab75809cf3ba8708e62767ca5bde9615118be99";
const TRUNCATED_DISPLAY_HASH = "4cbfe2...18be99";
const SHORT_63_HASH = "4cbfe2bf08a47053203aa01b3ab75809cf3ba8708e62767ca5bde9615118be9";

test("simulation success alone never produces a settled verdict", () => {
  const verdict = evaluateSettlement({
    submissionStatus: "SIMULATED_ONLY",
    txHash: VALID_64_HASH,
  });
  assert.equal(verdict.ok, false);
  assert.equal(verdict.decision, "blocked");
});

test("submission ERROR, TRY_AGAIN_LATER, DUPLICATE, and poll NOT_FOUND/FAILED never settle", () => {
  for (const sub of ["ERROR", "TRY_AGAIN_LATER", "DUPLICATE"]) {
    const v = evaluateSettlement({ submissionStatus: sub, txHash: VALID_64_HASH });
    assert.equal(v.ok, false);
    assert.notEqual(v.decision, "settled");
  }

  const notFound = evaluateSettlement({
    submissionStatus: "PENDING",
    finalRpcStatus: "NOT_FOUND",
    txHash: VALID_64_HASH,
  });
  assert.equal(notFound.ok, false);
  assert.equal(notFound.decision, "unconfirmed");

  const failed = evaluateSettlement({
    submissionStatus: "PENDING",
    finalRpcStatus: "FAILED",
    txHash: VALID_64_HASH,
  });
  assert.equal(failed.ok, false);
  assert.equal(failed.decision, "blocked");
});

test("only confirmed SUCCESS with valid 64-char hex hash settles and preserves exact href", () => {
  assert.equal(isValidStellarTxHash(VALID_64_HASH), true);
  assert.equal(isValidStellarTxHash(TRUNCATED_DISPLAY_HASH), false);
  assert.equal(isValidStellarTxHash(SHORT_63_HASH), false);

  const bad = evaluateSettlement({
    submissionStatus: "PENDING",
    finalRpcStatus: "SUCCESS",
    txHash: TRUNCATED_DISPLAY_HASH,
  });
  assert.equal(bad.ok, false);
  assert.equal(bad.decision, "unconfirmed");

  const good = evaluateSettlement({
    submissionStatus: "PENDING",
    finalRpcStatus: "SUCCESS",
    txHash: VALID_64_HASH,
    ledger: 6509727,
  });
  assert.equal(good.ok, true);
  assert.equal(good.decision, "settled");
  assert.equal(good.txHash, VALID_64_HASH);
  assert.equal(good.explorerUrl, `https://stellar.expert/explorer/testnet/tx/${VALID_64_HASH}`);

  // Display truncation must never alter the underlying hash or explorer URL
  const display = formatDisplayHash(good.txHash);
  assert.equal(display, "4cbfe2...18be99");
  assert.equal(buildVerifiedExplorerUrl(good.txHash), good.explorerUrl);
});
