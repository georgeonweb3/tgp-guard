// wallet-screen tests — the OFAC SDN wallet leg added 2026-12-02 after
// PYTHON's cross-test case (clean name, listed Solana wallet). These run
// fully offline: the wallet leg is a local exact-match check against
// data/sdn-crypto-addresses.json, and the combined-screen tests stub the
// miner transport by pointing the screen at a wallet-only run (no paid
// asks are made when no name is supplied).
import { test } from "node:test";
import assert from "node:assert/strict";
import { walletScreen, sanctionsScreen } from "../mcp-server/checks.mjs";

const SHELBIT_SOL = "6wjqWWra8ombzaw6VHrG5xpQ972jCYF6bbHiFCbWmr4U"; // OFAC SDN entry 58287 (SHPS / Shelbit Exchange)
const LAZARUS_ETH = "0x098B716B8Aaf21512996dC57EB0615e2383E2f96";   // OFAC SDN entry 27307 (Lazarus Group)
const CLEAN_EVM = "0xfFDd2f83555c64d1CaA17f5646C08b80013ED38b";     // not on the SDN list

test("listed Solana wallet HITs with party and SDN entry", () => {
  const r = walletScreen(SHELBIT_SOL);
  assert.equal(r.ok, true);
  assert.equal(r.verdict, "HIT");
  assert.match(r.detail, /SHPS Shelbit/);
  assert.match(r.detail, /58287/);
});

test("listed EVM wallet HITs case-insensitively", () => {
  const r = walletScreen(LAZARUS_ETH.toLowerCase());
  assert.equal(r.ok, true);
  assert.equal(r.verdict, "HIT");
  assert.match(r.detail, /Lazarus Group/);
  assert.match(r.detail, /27307/);
});

test("base58 is case-sensitive: a case-mangled Solana address does not HIT", () => {
  const r = walletScreen(SHELBIT_SOL.toLowerCase());
  assert.equal(r.ok, true);
  assert.equal(r.verdict, "CLEAR");
});

test("unlisted wallet CLEARs and says what was checked", () => {
  const r = walletScreen(CLEAN_EVM);
  assert.equal(r.ok, true);
  assert.equal(r.verdict, "CLEAR");
  assert.match(r.detail, /no exact match among \d+ OFAC SDN digital currency addresses/);
});

test("whitespace is trimmed before matching", () => {
  const r = walletScreen(`  ${SHELBIT_SOL}  `);
  assert.equal(r.verdict, "HIT");
});

test("empty wallet fails closed (ok:false, never a silent CLEAR)", () => {
  const r = walletScreen("   ");
  assert.equal(r.ok, false);
});

test("wallet-only screen BLOCKs on a listed wallet with no paid asks", async () => {
  const r = await sanctionsScreen(null, { wallet: SHELBIT_SOL });
  assert.equal(r.verdict, "BLOCK");
  assert.match(r.reason, /wallet is OFAC-listed/);
  assert.equal(r.paid_answers, 0);
  assert.equal(r.cost_usd, 0);
});

test("wallet-only screen ALLOWs a clean wallet and states the scope", async () => {
  const r = await sanctionsScreen(null, { wallet: CLEAN_EVM });
  assert.equal(r.verdict, "ALLOW");
  assert.match(r.reason, /exact-match address screening only/);
});

test("screen with neither name nor wallet throws", async () => {
  await assert.rejects(() => sanctionsScreen(null, {}), /required/);
});

test("a hung miner times out into a failed leg and the screen HOLDs (2026-12-02 stall)", async () => {
  const hangingPay = (url, init) => new Promise((_, rej) => {
    init.signal.addEventListener("abort", () => rej(new Error("The operation was aborted due to timeout")));
  });
  const r = await sanctionsScreen(hangingPay, { entity: "Laden", askTimeoutMs: 50 });
  assert.equal(r.verdict, "HOLD");
  assert.match(r.reason, /unavailable, cannot clear/);
  assert.equal(r.paid_answers, 0);
});
