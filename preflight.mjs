// preflight.mjs — full preflight aggregator.
// Calls the shared checks in mcp-server/checks.mjs directly (same code the
// MCP server uses) and combines the structured verdicts worst-of-legs.
// It no longer spawns the check scripts as child processes and never parses
// free-form stdout (audit F1/F2, 2026-11-21: attacker-controlled input
// echoed to a child's stdout used to supply a fake ALLOW and fake receipts).
import { createPay, priceCheck, sanctionsScreen, linkScan, contractAudit, isValidReceiptHash } from "./mcp-server/checks.mjs";
import { appendFileSync } from "node:fs";

const a = process.argv.slice(2);
const opt = k => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : null; };
const down = a.includes("--down");
const asset = opt("--asset"), quote = opt("--quote"), who = opt("--counterparty"), url = opt("--url");
const wallet = opt("--wallet");
const contract = opt("--contract"), chain = opt("--chain");
if (!asset && !who && !wallet && !url && !contract) {
  console.error('usage: preflight.mjs [--asset bitcoin [--quote 79000]] [--counterparty "NAME"] [--wallet ADDRESS] [--url https://...] [--contract 0xADDRESS [--chain bsc]] [--down]');
  process.exit(1);
}
const pay = createPay();
const receiptsOf = (check) => (check.results || []).filter(r => r.receipt && isValidReceiptHash(r.receipt)).map(r => r.receipt);
const leg = async (label, check) => {
  const c = await check;
  return { label, verdict: c.verdict, reason: c.reason, receipts: receiptsOf(c) };
};
const jobs = [];
if (asset) jobs.push(leg(`price check (${asset}${quote ? " @ " + quote : ""})`, priceCheck(pay, { asset, quote: quote ? Number(quote) : null, down })));
if (who || wallet) jobs.push(leg(`sanctions screen (${who ? `"${who}"` : "no name"}${wallet ? ` + wallet ${wallet.slice(0, 10)}…` : ""})`, sanctionsScreen(pay, { entity: who, wallet, down })));
if (url) jobs.push(leg(`link check`, linkScan(pay, { url, down })));
if (contract) jobs.push(leg(`contract audit (${contract.slice(0, 10)}…${chain ? " on " + chain : ""})`, contractAudit(pay, { address: contract, chain: chain || "ethereum", down })));
const results = await Promise.all(jobs);
const rank = { ALLOW: 0, HOLD: 1, BLOCK: 2 };
const final = results.reduce((m, r) => rank[r.verdict] > rank[m] ? r.verdict : m, "ALLOW");
const blockers = results.filter(r => r.verdict !== "ALLOW");
console.log(`\n=== PREFLIGHT: ${final} ===`);
if (blockers.length) console.log("because: " + blockers.map(r => `${r.label} -> ${r.verdict}`).join("; "));
console.log("");
for (const r of results) {
  console.log(`${r.verdict.padEnd(6)} ${r.label}\n       ${r.reason}`);
  for (const h of r.receipts) console.log(`       receipt ${h}`);
}
const n = results.reduce((s, r) => s + r.receipts.length, 0);
console.log(`\ntotal paid answers: ${n}  (~$${(n * 0.01).toFixed(2)})`);
appendFileSync("evidence/preflight-log.jsonl", JSON.stringify({ ts: new Date().toISOString(), args: a, final, results }) + "\n");
