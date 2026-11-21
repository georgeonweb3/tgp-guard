// audit.mjs — contract audit (thin CLI wrapper over mcp-server/checks.mjs).
// Verdict logic lives in checks.mjs; this file only parses argv, prints
// the human-readable output and appends the evidence log. Nothing here
// parses free-form stdout (audit F1/F2, 2026-11-21).
// Flags that mean "do not touch this contract" on their own (GoPlus values are "0"/"1" strings):
// honeypot, cannot_buy, selfdestruct, hidden_owner, can_take_back_ownership,
// honeypot_with_same_creator; buy/sell tax above 10% is critical; source not
// open/verified is critical. Owner controls common on legitimate tokens
// (mintable, proxy, pausable, blacklist, ...) are reported, never blocking alone.
import { createPay, contractAudit } from "./mcp-server/checks.mjs";
import { appendFileSync } from "node:fs";

const args = process.argv.slice(2);
const down = args.includes("--down");
const ci = args.indexOf("--chain");
const chainName = (ci >= 0 ? args[ci + 1] : "ethereum").toLowerCase();
const address = args.find(a => /^0x[0-9a-fA-F]{40}$/.test(a));
if (!address) { console.error('usage: audit.mjs 0xADDRESS [--chain ethereum|bsc|base|arbitrum|polygon|optimism|sepolia] [--down]'); process.exit(1); }

const pay = createPay();
let r;
try {
  r = await contractAudit(pay, { address, chain: chainName, down });
} catch (e) {
  console.error(`audit failed: ${e.message}`);
  process.exit(1);
}
const [g, s] = r.results;
console.log(`\n${address} on ${r.chain} (chain ${r.chainId})  =>  ${r.verdict}\n${r.reason}\n`);
for (const x of [g, s]) console.log(x.ok ? `${x.name.padEnd(16)} ${x.detail}${x.receipt ? "  receipt " + x.receipt : ""}` : `${x.name.padEnd(16)} FAILED  ${x.error}`);
appendFileSync("evidence/audit-log.jsonl", JSON.stringify({ ts: new Date().toISOString(), address, chain: r.chain, chainId: r.chainId, verdict: r.verdict, reason: r.reason, results: [g, s] }) + "\n");
