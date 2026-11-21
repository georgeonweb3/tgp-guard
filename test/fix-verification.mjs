// test/fix-verification.mjs — offline verification for the 2026-11-21
// hackathon-audit fixes (F1–F11). No network, no keys, no spend: every
// check runs against a stub `pay` that mimics the devnode's answers, plus
// CLI-level checks that fail before any network or key use, plus a local
// paid-preflight server spawned with a throwaway key (no payment ever
// completes in these tests — bodies are invalid/oversized on purpose).
// Run: npm test   (node --test test/)
import test from "node:test";
import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import {
  priceCheck, sanctionsScreen, linkScan, contractAudit, fullPreflight,
  isValidReceiptHash, parseReceiptHeader,
} from "../mcp-server/checks.mjs";

const exec = promisify(execFile);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const R = (ch) => `0x${ch.repeat(64)}`; // well-formed fake receipt hashes
const DUMMY_KEY = `0x${"22".repeat(32)}`; // throwaway, never funded, never used on-chain
const USDT = "0xdAC17F958D2ee523a2206206994597C13D831ec7";

// Stub pay: routes by miner id in the URL, records every payload.
// handlers: { [minerId]: (payload) => ({ status?, body?, text?, receipt? }) }
function stubPay(handlers, seen = []) {
  return async (url, opts) => {
    const id = String(url).split("/").pop();
    const req = JSON.parse(opts.body);
    seen.push({ id, payload: req.payload });
    const h = handlers[id];
    const out = h ? h(req.payload) : { status: 404, body: { error: `no stub for ${id}` } };
    const receiptHeader = out.receipt
      ? Buffer.from(JSON.stringify({ receipt_hash: out.receipt })).toString("base64") : null;
    return {
      status: out.status ?? 200,
      headers: { get: (n) => (n.toLowerCase() === "x-telegraph-receipt" ? receiptHeader : null) },
      json: async () => out.body ?? null,
      text: async () => (typeof out.text === "string" ? out.text : JSON.stringify(out.body ?? null)),
    };
  };
}

const priceHandlers = (tx, cg, kr) => ({
  9002: () => ({ body: { result: { price_usd: tx } }, receipt: R("1") }),
  32001: () => ({ body: { result: { bitcoin: { usd: cg } } }, receipt: R("2") }),
  // Kraken's miner answer nests once more: body.result.result = { PAIR: { c: [price] } }
  190076: () => ({ body: { result: { result: { XXBTZUSD: { c: [String(kr)] } } } }, receipt: R("3") }),
});

test("F1/F2 root fix: no aggregator or paid server parses child stdout any more", () => {
  for (const f of ["preflight.mjs", "swap.mjs", "stablecoin.mjs", "paid-preflight/server.mjs"]) {
    const src = readFileSync(join(ROOT, f), "utf8");
    assert.ok(!src.includes("execFile"), `${f} still spawns a child process`);
    assert.ok(!src.includes("matchAll(/receipt"), `${f} still regexes receipts out of stdout`);
    assert.ok(!src.includes("match(/=>"), `${f} still regexes a verdict out of stdout`);
  }
  const paid = readFileSync(join(ROOT, "paid-preflight/server.mjs"), "utf8");
  assert.ok(paid.includes("fullPreflight(pay"), "paid server does not call fullPreflight directly");
  assert.ok(paid.includes("facilitator.verify("), "paid server does not re-verify before settle (F3)");
  const checks = readFileSync(join(ROOT, "mcp-server/checks.mjs"), "utf8");
  assert.ok(checks.includes("export async function contractAudit"), "checks.mjs has no contractAudit (F6)");
});

test("priceCheck: agreeing sources ALLOW, >2% spread BLOCKs, no quorum HOLDs", async () => {
  const allow = await priceCheck(stubPay(priceHandlers(100, 100.2, 100.1)), { asset: "bitcoin" });
  assert.equal(allow.verdict, "ALLOW");
  assert.equal(allow.paid_answers, 3);
  const block = await priceCheck(stubPay(priceHandlers(100, 100, 103)), { asset: "bitcoin" });
  assert.equal(block.verdict, "BLOCK");
  const noQuorum = await priceCheck(stubPay({
    ...priceHandlers(100, 100, 100),
    190076: () => ({ status: 500, body: null }),
  }), { asset: "bitcoin" });
  assert.equal(noQuorum.verdict, "HOLD");
});

test("linkScan: 2 flags BLOCK, all clean ALLOW; malformed receipt header is rejected (F2)", async () => {
  const clean = await linkScan(stubPay({
    20260828: () => ({ body: { result: { verdict: "Safe" } }, receipt: R("a") }),
    5001: () => ({ body: { result: { verdict: "safe" } }, receipt: R("b") }),
    7334: () => ({ body: { result: { safe: true, risk: "none" } }, receipt: R("c") }),
  }), { url: "https://github.com" });
  assert.equal(clean.verdict, "ALLOW");
  const flagged = await linkScan(stubPay({
    20260828: () => ({ body: { result: { verdict: "listed" } }, receipt: R("a") }),
    5001: () => ({ body: { result: { verdict: "malicious" } }, receipt: "0x1234" }),
    7334: () => ({ body: { result: { safe: true, risk: "none" } }, receipt: R("c") }),
  }), { url: "https://example.com" });
  assert.equal(flagged.verdict, "BLOCK");
  assert.equal(flagged.results[1].receipt, null, "malformed receipt must not be accepted");
  assert.equal(flagged.paid_answers, 2, "only well-formed receipts count as paid");
  assert.ok(isValidReceiptHash(R("f")));
  assert.ok(!isValidReceiptHash("0x1234"));
  assert.equal(parseReceiptHeader("not-base64!!!"), null);
});

test("F5: a listed name typed lowercase/padded is still caught via case variants", async () => {
  const seen = [];
  const pay = stubPay({
    78021: (p) => ({ body: { result: { on_list: p.entity === "Laden" ? 1 : 0 } }, receipt: R("4") }),
    78022: (p) => ({ body: { result: { on_list: p.entity === "Laden" ? 1 : 0 } }, receipt: R("5") }),
    731002: () => ({ body: { result: { label: "CLEAR" } }, receipt: R("6") }),
  }, seen);
  const r = await sanctionsScreen(pay, { entity: "  laden  " });
  assert.equal(r.entity, "laden", "entity is trimmed + whitespace-collapsed");
  assert.ok(seen.some((s) => s.payload.entity === "Laden"), "Title Case variant was queried");
  assert.equal(r.verdict, "BLOCK", "lowercase 'laden' must not clear when 'Laden' is listed");
});

test("F7: Counterproof HIT with failed lists says the lists are unavailable, never 'clear'", async () => {
  const r = await sanctionsScreen(stubPay({
    78021: () => ({ status: 500, body: null }),
    78022: () => ({ status: 500, body: null }),
    731002: () => ({ body: { result: { label: "BLOCK" } }, receipt: R("6") }),
  }), { entity: "Roman Abramovich" });
  assert.equal(r.verdict, "HOLD");
  assert.ok(!r.reason.includes("lists clear"), `misleading reason survived: ${r.reason}`);
  assert.ok(r.reason.includes("unavailable"), `reason must name the failed lists: ${r.reason}`);
});

test("F6 contractAudit: honeypot BLOCKs, clean + verified ALLOWs, unverified HOLDs", async () => {
  const goPlus = (over = {}) => ({
    body: { result: { result: { [USDT.toLowerCase()]: {
      token_name: "Tether", token_symbol: "USDT", holder_count: "100",
      is_open_source: "1", is_honeypot: "0", buy_tax: "0", sell_tax: "0", ...over,
    } } } }, receipt: R("7"),
  });
  const sourcify = (match) => ({
    body: { result: { match, runtimeMatch: match, creationMatch: match } }, receipt: R("8"),
  });
  const clean = await contractAudit(stubPay({ 200001: () => goPlus(), 200002: () => sourcify("match") }),
    { address: USDT, chain: "ethereum" });
  assert.equal(clean.verdict, "ALLOW");
  const honey = await contractAudit(stubPay({ 200001: () => goPlus({ is_honeypot: "1" }), 200002: () => sourcify("match") }),
    { address: USDT, chain: "ethereum" });
  assert.equal(honey.verdict, "BLOCK");
  assert.ok(honey.reason.includes("honeypot"));
  const unv = await contractAudit(stubPay({ 200001: () => goPlus(), 200002: () => sourcify("none") }),
    { address: USDT, chain: "ethereum" });
  assert.equal(unv.verdict, "HOLD");
});

test("fullPreflight: worst-of-legs, now including the contract audit leg (F6)", async () => {
  const pay = stubPay({
    ...priceHandlers(100, 100.1, 100.2),
    78021: () => ({ body: { result: { on_list: 0 } }, receipt: R("4") }),
    78022: () => ({ body: { result: { on_list: 0 } }, receipt: R("5") }),
    731002: () => ({ body: { result: { label: "CLEAR" } }, receipt: R("6") }),
    20260828: () => ({ body: { result: { verdict: "Safe" } }, receipt: R("a") }),
    5001: () => ({ body: { result: { verdict: "safe" } }, receipt: R("b") }),
    7334: () => ({ body: { result: { safe: true, risk: "none" } }, receipt: R("c") }),
    200001: () => ({ body: { result: { result: { [USDT.toLowerCase()]: {
      token_name: "T", token_symbol: "T", holder_count: "1", is_open_source: "1",
      is_honeypot: "1", buy_tax: "0", sell_tax: "0",
    } } } }, receipt: R("7") }),
    200002: () => ({ body: { result: { match: "match", runtimeMatch: "match", creationMatch: "match" } }, receipt: R("8") }),
  });
  const r = await fullPreflight(pay, { asset: "bitcoin", counterparty: "Acme Bakery", url: "https://github.com", contract: USDT });
  assert.equal(r.checks.length, 4);
  assert.equal(r.verdict, "BLOCK", "contract BLOCK must dominate three ALLOW legs");
});

test("F8: ask.mjs bad JSON fails cleanly, no uncaught stack (dummy key, no network)", async () => {
  for (const args of [["--auto", "test-intent", "not-json{"], ["123", "GET", "/query", "not-json{"]]) {
    const err = await exec(process.execPath, ["ask.mjs", ...args], { cwd: ROOT, env: { ...process.env, EVM_PRIVATE_KEY: DUMMY_KEY } }).catch((e) => e);
    assert.equal(err.code, 1, `ask.mjs ${args[0]} should exit 1`);
    const out = String(err.stderr || "") + String(err.stdout || "");
    assert.ok(out.includes("invalid JSON"), `clean error expected, got: ${out.slice(0, 200)}`);
    assert.ok(!out.includes("SyntaxError") && !out.includes(" at "), `uncaught stack leaked: ${out.slice(0, 200)}`);
  }
});

test("F10: fund helpers reject bad amounts before any key or chain use", async () => {
  for (const [script, args] of [
    ["fund-escrow.mjs", ["abc"]],
    ["fund-escrow.mjs", ["-5"]],
    ["fund-escrow.mjs", ["0"]],
    ["paid-preflight/fund-buyer.mjs", ["0x0000000000000000000000000000000000000001", "0"]],
  ]) {
    const err = await exec(process.execPath, [script, ...args], { cwd: ROOT, env: { ...process.env, EVM_PRIVATE_KEY: undefined } }).catch((e) => e);
    assert.equal(err.code, 1, `${script} ${args.join(" ")} should exit 1`);
    assert.ok(String(err.stderr).includes("positive number"), `expected amount validation, got: ${String(err.stderr).slice(0, 200)}`);
  }
});

test("F9: anjoman-api-key is git-ignored", async () => {
  const gitignore = readFileSync(join(ROOT, ".gitignore"), "utf8");
  assert.ok(gitignore.split("\n").includes("anjoman-api-key"), ".gitignore lacks anjoman-api-key");
  await exec("git", ["check-ignore", "-q", "anjoman-api-key"], { cwd: ROOT });
});

test("F11: demo page carries a CSP allowing only self + the CoinGecko fetch", () => {
  const html = readFileSync(join(ROOT, "docs/index.html"), "utf8");
  assert.ok(html.includes("Content-Security-Policy"), "no CSP meta tag");
  assert.ok(html.includes("connect-src https://api.coingecko.com"), "CSP must allow the live CoinGecko fetch");
  assert.ok(html.includes("object-src 'none'"), "CSP should block plugins/objects");
});

test("F6: MCP server registers contract_audit and full_preflight takes a contract", () => {
  const src = readFileSync(join(ROOT, "mcp-server/server.mjs"), "utf8");
  assert.ok(src.includes('"contract_audit"'), "no contract_audit tool");
  assert.ok(src.includes("contract: z.string().regex"), "full_preflight has no contract param");
});

// --- F4: paid-preflight server abuse guards, live HTTP, throwaway key -------
async function startPaidServer(port) {
  const child = spawn(process.execPath, ["server.mjs"], {
    cwd: join(ROOT, "paid-preflight"),
    env: { ...process.env, EVM_PRIVATE_KEY: DUMMY_KEY, PORT: String(port) },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const base = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + 15000;
  for (;;) {
    try {
      const res = await fetch(`${base}/health`);
      if (res.ok) return { child, base };
    } catch { /* not up yet */ }
    if (Date.now() > deadline) {
      child.kill();
      throw new Error(`paid-preflight server did not come up on :${port}`);
    }
    await new Promise((r) => setTimeout(r, 250));
  }
}

test("F4: oversized body is rejected 413 before payment flow", { timeout: 30000 }, async () => {
  const { child, base } = await startPaidServer(18731);
  try {
    const res = await fetch(`${base}/v1/preflight`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ asset: "bitcoin", counterparty: "x", url: "https://example.com", pad: "y".repeat(70000) }),
    });
    assert.equal(res.status, 413);
  } finally { child.kill(); }
});

test("F4: more than 10 POSTs/minute per IP gets 429", { timeout: 30000 }, async () => {
  const { child, base } = await startPaidServer(18732);
  try {
    const statuses = [];
    for (let i = 0; i < 12; i++) {
      const res = await fetch(`${base}/v1/preflight`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      statuses.push(res.status);
    }
    assert.ok(statuses.slice(0, 10).every((s) => s === 400), `first 10 should be 400 (validation), got ${statuses}`);
    assert.ok(statuses.slice(10).every((s) => s === 429), `11th+ should be 429, got ${statuses}`);
  } finally { child.kill(); }
});
