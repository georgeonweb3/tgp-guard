// guard.mjs — price check (thin CLI wrapper over mcp-server/checks.mjs).
// Verdict logic lives in checks.mjs; this file only parses argv, prints
// the human-readable output and appends the evidence log. Nothing here
// parses free-form stdout (audit F1/F2, 2026-11-21).
import { createPay, priceCheck } from "./mcp-server/checks.mjs";
import { appendFileSync } from "node:fs";

const MAX_SPEND_USD = 0.05;
const args = process.argv.slice(2);
const asset = args[0] || "bitcoin";
const quoted = args[1] && !args[1].startsWith("--") ? parseFloat(args[1]) : null;
const down = args.includes("--down");
const QUORUM = args.includes("--quorum2") ? 2 : 3;
const KRAKEN = { bitcoin: "XBTUSD", ethereum: "ETHUSD", solana: "SOLUSD" };
if (!KRAKEN[asset]) { console.error("asset must be: " + Object.keys(KRAKEN).join(", ")); process.exit(1); }

const pay = createPay();
const r = await priceCheck(pay, { asset, quote: quoted, quorum: QUORUM, down });
const { verdict, reason, median: med, spread_pct: spread, quote_deviation_pct: dev } = r;
const total = r.results.filter(x => x.ok).reduce((s, x) => s + (x.cost_usd || 0), 0);
console.log(`\n${asset.toUpperCase()}  =>  ${verdict}\n${reason}`);
console.log(`median ${med?.toFixed(2)}  spread ${spread?.toFixed(3)}%  spent $${total.toFixed(2)}${total > MAX_SPEND_USD ? "  !! OVER BUDGET" : ""}\n`);
for (const x of r.results) console.log(x.ok ? `${x.name.padEnd(10)} ${String(x.price).padEnd(12)} receipt ${x.receipt ?? "none"}` : `${x.name.padEnd(10)} FAILED  ${x.error}`);
appendFileSync("evidence/guard-log.jsonl", JSON.stringify({ ts: new Date().toISOString(), asset, quoted, verdict, reason, median: med, spread, dev, total,
  results: r.results.map(x => ({ name: x.name, ok: x.ok, price: x.price, cost: x.cost_usd, receipt: x.receipt, signal: x.signal, error: x.error })) }) + "\n");
