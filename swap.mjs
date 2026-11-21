// swap.mjs — Mission 01 (Exchange) use case: before an agent executes a swap,
// check the price, screen the counterparty, and audit the token contract —
// one verdict, receipts attached. This is the pre-listing / pre-trade evidence
// class: the same checks a listings desk buys in parallel, returned as one
// signed-off verdict with a cost line.
// Calls the shared checks in mcp-server/checks.mjs directly (same code the
// MCP server uses). No child processes, no stdout parsing (audit F1/F2).
//   node --env-file=.env swap.mjs --asset bitcoin --quote 74400 --counterparty "Acme Bakery" --contract 0xdAC17F958D2ee523a2206206994597C13D831ec7
import { createPay, priceCheck, sanctionsScreen, contractAudit, isValidReceiptHash } from "./mcp-server/checks.mjs";
import { appendFileSync } from "node:fs";

const a = process.argv.slice(2);
const opt = k => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : null; };
const asset = opt("--asset"), quote = opt("--quote"), who = opt("--counterparty");
const contract = opt("--contract"), chain = opt("--chain");
if (!asset || !who || !contract || !/^0x[0-9a-fA-F]{40}$/.test(contract)) {
  console.error('usage: swap.mjs --asset bitcoin [--quote 74400] --counterparty "NAME" --contract 0xADDRESS [--chain ethereum]');
  process.exit(1);
}
const pay = createPay();
const receiptsOf = (check) => (check.results || []).filter(r => r.receipt && isValidReceiptHash(r.receipt)).map(r => r.receipt);
const leg = async (label, check) => {
  const c = await check;
  return { label, verdict: c.verdict, reason: c.reason, receipts: receiptsOf(c) };
};
const results = await Promise.all([
  leg(`price check (${asset}${quote ? " @ " + quote : ""})`, priceCheck(pay, { asset, quote: quote ? Number(quote) : null })),
  leg(`sanctions screen ("${who}")`, sanctionsScreen(pay, { entity: who })),
  leg(`contract audit (${contract.slice(0, 10)}…${chain ? " on " + chain : ""})`, contractAudit(pay, { address: contract, chain: chain || "ethereum" })),
]);
const rank = { ALLOW: 0, HOLD: 1, BLOCK: 2 };
const final = results.reduce((m, r) => rank[r.verdict] > rank[m] ? r.verdict : m, "ALLOW");
console.log(`\n=== SWAP CHECK: ${final} ===`);
console.log(`Swap ${asset}${quote ? " @ " + quote : ""} with "${who}", token ${contract}${chain ? " on " + chain : ""}\n`);
for (const r of results) {
  console.log(`${r.verdict.padEnd(6)} ${r.label}\n       ${r.reason}`);
  for (const h of r.receipts) console.log(`       receipt ${h}`);
}
const n = results.reduce((s, r) => s + r.receipts.length, 0);
console.log(`\ntotal paid answers: ${n}  (~$${(n * 0.01).toFixed(2)})`);
appendFileSync("evidence/swap-log.jsonl", JSON.stringify({ ts: new Date().toISOString(), asset, quote, who, contract, chain, final, results }) + "\n");
