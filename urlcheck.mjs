// urlcheck.mjs — link check (thin CLI wrapper over mcp-server/checks.mjs).
// Verdict logic lives in checks.mjs; this file only parses argv, prints
// the human-readable output and appends the evidence log. Nothing here
// parses free-form stdout (audit F1/F2, 2026-11-21).
import { createPay, linkScan } from "./mcp-server/checks.mjs";
import { appendFileSync } from "node:fs";

const args = process.argv.slice(2);
const down = args.includes("--down");
const url = args.find(a => !a.startsWith("--"));
if (!url || !/^https?:\/\//i.test(url)) { console.error('usage: urlcheck.mjs "https://..." [--down]'); process.exit(1); }

const pay = createPay();
const r = await linkScan(pay, { url, down });
const spent = r.paid_answers * 0.01;
console.log(`\n${url}\n=> ${r.verdict}\n${r.reason}  spent $${spent.toFixed(2)}\n`);
for (const x of r.results) console.log(`${x.name.padEnd(12)} ${x.cls.padEnd(8)} ${x.detail}${x.receipt ? "  receipt " + x.receipt : ""}`);
appendFileSync("evidence/url-log.jsonl", JSON.stringify({ ts: new Date().toISOString(), url, verdict: r.verdict, reason: r.reason, results: r.results }) + "\n");
