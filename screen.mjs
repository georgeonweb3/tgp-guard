// screen.mjs — sanctions screen (thin CLI wrapper over mcp-server/checks.mjs).
// Verdict logic lives in checks.mjs; this file only parses argv, prints
// the human-readable output and appends the evidence log. Nothing here
// parses free-form stdout (audit F1/F2, 2026-11-21).
// Voters: OFAC SDN + UN Consolidated are exact-name list miners (a hit BLOCKs).
// Counterproof (registration id 5298; the old YAML id 731002 was retired by the node 2026-12-02) is the second-opinion voter
// added 2026-11-11: one ask screens US OFAC + UN + EU + UK lists with fuzzy matching
// (GET /screen, payload {q}). Its labels are CLEAR / REVIEW / BLOCK. A Counterproof-only
// signal never BLOCKs on its own — it escalates to HOLD for human review — because its
// fuzzy matcher can clear a bare name the exact-name lists hit (verified live 2026-11-11:
// "Laden" is BLOCK on OFAC+UN yet CLEAR on Counterproof, confidence 0.207). That
// disagreement is information, not a contradiction: it adds EU/UK coverage the list
// miners do not have, and its REVIEW/BLOCK on a name the lists clear is exactly the
// case a human should see before money moves.
// The exact-name lists are queried with canonical case variants of the name
// (F5, 2026-11-21): a listed name typed in a different case must not clear.
// Wallet leg (2026-12-02, PYTHON cross-test): --wallet ADDRESS screens the
// address against OFAC's published SDN digital currency addresses
// (data/sdn-crypto-addresses.json) as a local deterministic exact-match
// check. A listed wallet BLOCKs even when the name is clean.
import { createPay, sanctionsScreen } from "./mcp-server/checks.mjs";
import { appendFileSync } from "node:fs";

const args = process.argv.slice(2);
const down = args.includes("--down");
const wi = args.indexOf("--wallet");
const wallet = wi >= 0 ? args[wi + 1] : null;
const entity = args.filter((a, i) => !a.startsWith("--") && (wi < 0 || i !== wi + 1)).join(" ");
if (!entity && !wallet) { console.error('usage: screen.mjs "NAME" [--wallet ADDRESS] [--down]'); process.exit(1); }

const pay = createPay();
const r = await sanctionsScreen(pay, { entity: entity || null, wallet, down });
console.log(`\n"${r.entity ?? "(wallet only)"}"${r.wallet ? ` wallet ${r.wallet}` : ""}  =>  ${r.verdict}\n${r.reason}\n`);
for (const x of r.results) console.log(x.ok ? `${x.name.padEnd(28)} ${x.verdict === "HIT" ? "LISTED" : x.verdict === "REVIEW" ? "REVIEW" : "no match"}  receipt ${x.receipt ?? "none"}${x.detail ? `\n${" ".repeat(28)} ${x.detail}` : ""}` : `${x.name.padEnd(28)} FAILED  ${x.error}`);
appendFileSync("evidence/screen-log.jsonl", JSON.stringify({ ts: new Date().toISOString(), entity: r.entity, wallet: r.wallet, verdict: r.verdict, reason: r.reason, results: r.results }) + "\n");
