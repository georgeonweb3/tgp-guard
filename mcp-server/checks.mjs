// checks.mjs — shared tgp-guard check logic for the MCP server AND the CLIs.
//
// Same miners, endpoints, parse rules and verdict rules everywhere
// (guard.mjs = price, screen.mjs = sanctions, urlcheck.mjs = link,
// audit.mjs = contract audit). The CLI scripts are thin wrappers over this
// module and the aggregators (preflight.mjs, swap.mjs, stablecoin.mjs) and
// the paid-preflight server call it directly — no verdict or receipt is
// ever parsed out of a child process's stdout (audit F1/F2, 2026-11-21:
// attacker-controlled input echoed to stdout used to supply a fake ALLOW
// and fake receipts). Verdicts and receipts travel only as structured
// return values, and a receipt is only accepted if it comes from the
// x-telegraph-receipt header AND matches the 0x + 64 hex shape.
//
// Every paid answer costs $0.01 test USDC on Ethereum Sepolia
// (eip155:11155111), capped at 10000 atomic units per payment via
// setSpendControls. Failed calls are not charged.

import { x402Client, wrapFetchWithPayment } from "@x402/fetch";
import { registerExactEvmScheme } from "@x402/evm/exact/client";
import { privateKeyToAccount } from "viem/accounts";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

export const DEVNODE = "https://devnode.telegraphprotocol.com";
export const PAYMENT_ASSET = "0xcc194e1a843B658526D0D5C431f670028582Ae17";
export const NETWORK = "eip155:11155111";
export const PRICE_PER_ANSWER_USD = 0.01;

// A miner receipt is a 32-byte hash. Anything else in the receipt header
// is not a receipt — reject it rather than logging it as one (F2).
export const RECEIPT_RE = /^0x[0-9a-f]{64}$/i;
export function isValidReceiptHash(h) {
  return typeof h === "string" && RECEIPT_RE.test(h);
}

// Parse the x-telegraph-receipt header. Returns the receipt hash only if
// it is well-formed; malformed / missing headers yield null, never a throw.
export function parseReceiptHeader(rc) {
  if (!rc) return null;
  try {
    const h = JSON.parse(Buffer.from(rc, "base64").toString()).receipt_hash;
    return isValidReceiptHash(h) ? h : null;
  } catch {
    return null;
  }
}

// Build the payment-wrapped fetch from the burner key in EVM_PRIVATE_KEY.
// Throws if the key is missing — the server must fail loudly, never run
// without a signer (a payment would fail mid-flight instead).
export function createPay() {
  const key = process.env.EVM_PRIVATE_KEY;
  if (!key) throw new Error("EVM_PRIVATE_KEY is not set (burner Sepolia key — see README.md)");
  const client = new x402Client();
  client.setSpendControls({
    allowedAssets: [{ network: NETWORK, asset: PAYMENT_ASSET, maxAmountPerPayment: "10000" }],
  });
  registerExactEvmScheme(client, { signer: privateKeyToAccount(key) });
  return wrapFetchWithPayment(fetch, client);
}

async function ask(pay, id, method, endpoint, payload, timeoutMs = 60000) {
  // A hung miner must fail its leg, not hang the guard (2026-12-02: a
  // devnode stall left a screen running past 240s with no verdict).
  const res = await pay(`${DEVNODE}/engine/v1/ask/${id}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ method, endpoint, payload }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const rc = res.headers.get("x-telegraph-receipt");
  const receipt = parseReceiptHeader(rc);
  const body = await res.json().catch(() => null);
  return { status: res.status, receipt, signal: body?.signal_hash ?? null, body };
}

const paidCount = (results) => results.filter((r) => r.receipt).length;

// ---------------------------------------------------------------- price ---
const KRAKEN = { bitcoin: "XBTUSD", ethereum: "ETHUSD", solana: "SOLUSD" };
const ALLOW_PCT = 0.5, BLOCK_PCT = 2, OFFMARKET_PCT = 1;

export async function priceCheck(pay, { asset, quote = null, quorum = 3, down = false } = {}) {
  if (!KRAKEN[asset]) throw new Error(`asset must be one of: ${Object.keys(KRAKEN).join(", ")}`);
  const voters = [
    { name: "TxLens", id: "6121", endpoint: "/crypto-price", payload: { coin_id: asset }, parse: (r) => r.price_usd },
    { name: "CoinGecko", id: "3171", endpoint: "/query", payload: { ids: asset, vs_currencies: "usd" }, parse: (r) => r[asset]?.usd },
    { name: "Kraken", id: down ? "999999999" : "4683", endpoint: "/query", payload: { pair: KRAKEN[asset] },
      parse: (r) => { const p = Object.values(r.result || {})[0]; return p && parseFloat(p.c[0]); } },
  ];
  const results = await Promise.all(voters.map(async (v) => {
    try {
      const { status, receipt, signal, body } = await ask(pay, v.id, "GET", v.endpoint, v.payload);
      if (status !== 200 || !body) return { name: v.name, ok: false, error: `HTTP ${status}` };
      const price = Number(v.parse(body.result));
      if (!Number.isFinite(price) || price <= 0) return { name: v.name, ok: false, error: "unparseable answer" };
      return { name: v.name, ok: true, price, cost_usd: body.cost_usd ?? PRICE_PER_ANSWER_USD, receipt, signal };
    } catch (e) { return { name: v.name, ok: false, error: String(e.message).slice(0, 120) }; }
  }));
  const good = results.filter((r) => r.ok);
  const ps = good.map((r) => r.price).sort((a, b) => a - b);
  const median = ps.length ? (ps.length % 2 ? ps[(ps.length - 1) / 2] : (ps[ps.length / 2 - 1] + ps[ps.length / 2]) / 2) : null;
  const spread = ps.length >= 2 ? ((ps.at(-1) - ps[0]) / median) * 100 : null;
  let verdict, reason;
  if (good.length < quorum) { verdict = "HOLD"; reason = `only ${good.length}/3 sources answered - no quorum`; }
  else if (spread > BLOCK_PCT) { verdict = "BLOCK"; reason = `sources disagree by ${spread.toFixed(2)}%`; }
  else if (spread > ALLOW_PCT) { verdict = "HOLD"; reason = `sources disagree by ${spread.toFixed(2)}%`; }
  else { verdict = "ALLOW"; reason = `${good.length}/3 sources agree within ${spread.toFixed(2)}%`; }
  if (median && good.length < 3 && verdict === "ALLOW") reason += " (degraded: a source failed, not charged)";
  let quoteDeviationPct = null;
  if (quote != null && median) {
    quoteDeviationPct = (Math.abs(quote - median) / median) * 100;
    if (quoteDeviationPct > OFFMARKET_PCT) { verdict = "BLOCK"; reason = `quoted ${quote} is ${quoteDeviationPct.toFixed(2)}% off the median ${median.toFixed(2)}`; }
  }
  const paid = paidCount(results);
  return { check: "price", asset, quote, verdict, reason, median, spread_pct: spread, quote_deviation_pct: quoteDeviationPct,
    paid_answers: paid, cost_usd: paid * PRICE_PER_ANSWER_USD, results };
}

// ------------------------------------------------------------ sanctions ---
// F5: the exact-name list miners (OFAC SDN, UN Consolidated) are queried
// with canonical case variants of the name, not just the string as typed:
// a listed name typed in a different case must not clear. The canonical
// form is trimmed with collapsed whitespace; the variants are the canonical
// form, its lowercase form, and its Title Case form (deduped). Counterproof
// does fuzzy matching already, so it gets the single canonical form.
// Worst-case extra cost: +2 asks per list (+$0.04 per screen) when all
// three variants differ; usually +1 per list (+$0.02).
function titleCase(name) {
  return name.split(" ").map((w) => (w ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : w)).join(" ");
}

function caseVariants(name) {
  const out = [];
  for (const v of [name, name.toLowerCase(), titleCase(name)]) {
    if (v && !out.includes(v)) out.push(v);
  }
  return out;
}

const LIST_BASE = (name) =>
  name === "OFAC SDN wallet list" ? "OFAC SDN wallet"
  : name.startsWith("OFAC") ? "OFAC SDN" : name.startsWith("UN") ? "UN Consolidated" : "Counterproof";

// ------------------------------------------------------- wallet screen --
// Added 2026-12-02 after PYTHON's cross-test case in Telegraph #hackathon:
// a clean name ("Brightline Data Services") paired with an OFAC-listed
// Solana wallet. Name-only screening cleared it; the wallet is the risk.
// This leg screens a wallet address against OFAC's published SDN digital
// currency addresses (data/sdn-crypto-addresses.json, extracted from
// SDN_ADVANCED.XML — see tools/extract-sdn-addresses.py). It is a local,
// deterministic exact-match check: no miner, no payment, no receipt hash.
// The evidence for a HIT is the SDN entry itself (party + FixedRef), and
// the list file carries its source URL, retrieval date and the sha256 of
// the OFAC source file. EVM hex addresses match case-insensitively;
// base58 addresses (Solana, BTC) are case-sensitive and match verbatim.
// Fail-closed: if the list cannot be loaded, the leg reports ok:false and
// the screen HOLDs instead of clearing a wallet it never checked.
let sdnWalletList = null; // { meta, byKey: Map<normalized, entry> }
function loadSdnWalletList() {
  if (sdnWalletList) return sdnWalletList;
  const here = dirname(fileURLToPath(import.meta.url));
  const raw = readFileSync(join(here, "..", "data", "sdn-crypto-addresses.json"), "utf8");
  const data = JSON.parse(raw);
  const byKey = new Map();
  for (const [addr, entry] of Object.entries(data.addresses || {})) {
    byKey.set(normalizeWallet(addr), { address: addr, ...entry });
  }
  if (!byKey.size) throw new Error("SDN wallet list is empty");
  sdnWalletList = { meta: { retrieved: data.retrieved, count: data.count, source: data.source }, byKey };
  return sdnWalletList;
}

function normalizeWallet(w) {
  const t = String(w).trim();
  return /^0x[0-9a-fA-F]+$/.test(t) ? t.toLowerCase() : t;
}

export function walletScreen(wallet) {
  const w = typeof wallet === "string" ? wallet.trim() : "";
  if (!w) return { name: "OFAC SDN wallet list", ok: false, error: "empty wallet" };
  let list;
  try { list = loadSdnWalletList(); }
  catch (e) { return { name: "OFAC SDN wallet list", ok: false, error: `wallet list unavailable: ${String(e.message).slice(0, 100)}` }; }
  const hit = list.byKey.get(normalizeWallet(w));
  if (hit) {
    return { name: "OFAC SDN wallet list", ok: true, verdict: "HIT", receipt: null,
      detail: `${hit.address} is an OFAC SDN digital currency address (${hit.currency.replace("Digital Currency Address - ", "")}) of ${hit.party}, SDN entry ${hit.fixedRef}` };
  }
  return { name: "OFAC SDN wallet list", ok: true, verdict: "CLEAR", receipt: null,
    detail: `no exact match among ${list.meta.count} OFAC SDN digital currency addresses (list retrieved ${list.meta.retrieved})` };
}

export async function sanctionsScreen(pay, { entity: rawEntity, wallet = null, down = false, askTimeoutMs = 60000 } = {}) {
  const entity = typeof rawEntity === "string" ? rawEntity.trim().replace(/\s+/g, " ") : "";
  const walletStr = typeof wallet === "string" && wallet.trim() ? wallet.trim() : null;
  if (!entity && !walletStr) throw new Error("entity (name) or wallet is required");
  const variants = entity ? caseVariants(entity) : [];
  const lists = [];
  if (entity) {
    for (const v of variants) {
      const tag = v === entity ? "" : v === entity.toLowerCase() ? " (lowercase)" : " (Title Case)";
      lists.push({ name: `OFAC SDN${tag}`, id: "5433", method: "GET", endpoint: "/query", payload: { entity: v },
        parse: (b) => { const h = b.result?.on_list; return h === 1 ? "HIT" : h === 0 ? "CLEAR" : "BAD"; } });
      lists.push({ name: `UN Consolidated${tag}`, id: down ? "999999999" : "2860", method: "GET", endpoint: "/query", payload: { entity: v },
        parse: (b) => { const h = b.result?.on_list; return h === 1 ? "HIT" : h === 0 ? "CLEAR" : "BAD"; } });
    }
    lists.push({ name: "Counterproof (US/UN/EU/UK)", id: "5298", method: "GET", endpoint: "/screen", payload: { q: entity },
      parse: (b) => { const l = b.result?.label; return l === "BLOCK" ? "HIT" : l === "REVIEW" ? "REVIEW" : l === "CLEAR" ? "CLEAR" : "BAD"; } });
  }
  const results = await Promise.all(lists.map(async (l) => {
    try {
      const { status, receipt, signal, body } = await ask(pay, l.id, l.method, l.endpoint, l.payload, askTimeoutMs);
      if (status !== 200 || !body) return { name: l.name, ok: false, error: `HTTP ${status}` };
      const verdict = l.parse(body);
      if (verdict === "BAD") return { name: l.name, ok: false, error: "unparseable answer" };
      return { name: l.name, ok: true, verdict, receipt, signal };
    } catch (e) { return { name: l.name, ok: false, error: String(e.message).slice(0, 120) }; }
  }));
  // Wallet leg (local, deterministic, unpaid): an exact SDN address hit
  // BLOCKs on its own — a clean name does not clear a listed wallet.
  let walletResult = null;
  if (walletStr) {
    walletResult = walletScreen(walletStr);
    results.push(walletResult);
  }
  const answered = results.filter((r) => r.ok);
  const listHits = answered.filter((r) => r.verdict === "HIT" && !r.name.startsWith("Counterproof") && !r.name.startsWith("OFAC SDN wallet"));
  const walletHit = walletResult && walletResult.ok && walletResult.verdict === "HIT" ? walletResult : null;
  const walletFailed = walletResult && !walletResult.ok ? walletResult : null;
  const cp = answered.find((r) => r.name.startsWith("Counterproof"));
  // A list counts as failed only if NONE of its case variants answered.
  // Name lists are only expected when a name was supplied.
  const failedLists = (entity ? ["OFAC SDN", "UN Consolidated", "Counterproof"] : [])
    .filter((base) => !results.some((r) => r.ok && LIST_BASE(r.name) === base));
  const failedNote = failedLists.length ? `${failedLists.join(" + ")} unavailable` : null;
  let verdict, reason;
  if (walletHit) { verdict = "BLOCK"; reason = `wallet is OFAC-listed: ${walletHit.detail}` + (listHits.length ? `; name also listed on: ${listHits.map((h) => h.name).join(", ")}` : !entity ? "" : failedLists.length ? `; name lists unavailable (${failedLists.join(" + ")}) — this verdict rests on the wallet hit alone` : "; the name itself screens clean — the wallet is the risk"); }
  else if (listHits.length) { verdict = "BLOCK"; reason = `listed on: ${listHits.map((h) => h.name).join(", ")}` + (cp && cp.verdict !== "HIT" ? ` (Counterproof second opinion: ${cp.verdict})` : ""); }
  // F7: never say the lists are "clear" when they actually failed — report
  // the failed lists honestly. The verdict stays HOLD (safe); only the
  // reason was misleading.
  else if (cp && cp.verdict === "HIT") { verdict = "HOLD"; reason = `Counterproof flags a possible match (US/UN/EU/UK fuzzy screen); ${failedNote ? `${failedNote} — could not clear` : "OFAC/UN lists clear"} — human review before acting`; }
  else if (cp && cp.verdict === "REVIEW") { verdict = "HOLD"; reason = `Counterproof REVIEW (possible near-match); ${failedNote ? `${failedNote} — could not clear` : "OFAC/UN lists clear"} — human review before acting`; }
  else if (failedLists.length) { verdict = "HOLD"; reason = `${failedLists.join(" + ")} unavailable, cannot clear`; }
  else if (walletFailed) { verdict = "HOLD"; reason = `wallet could not be screened (${walletFailed.error}), cannot clear`; }
  else if (!entity) { verdict = "ALLOW"; reason = `wallet screened: ${walletResult.detail} (exact-match address screening only)`; }
  else { verdict = "ALLOW"; reason = walletStr
    ? `no match on any list for this name (case variants checked) and wallet screened: ${walletResult.detail} (name + exact-match wallet screening, not full KYC)`
    : "no match on any list for this name (case variants checked; name-only screening, no wallet supplied — wallet not screened)"; }
  const paid = paidCount(results);
  return { check: "sanctions", entity: entity || null, wallet: walletStr, entity_variants: variants, verdict, reason, paid_answers: paid, cost_usd: paid * PRICE_PER_ANSWER_USD, results };
}

// ----------------------------------------------------------------- link ---
const BAD = /(suspicious|malicious|phish|malware|unsafe|threat_detected|high)/i;

export async function linkScan(pay, { url, down = false } = {}) {
  if (!url || !/^https?:\/\//i.test(url)) throw new Error("url must start with http:// or https://");
  const voters = [
    { name: "Preflight", id: "6255", method: "GET", endpoint: "/url-safe",
      cls: (r) => ((r.sources || []).some((s) => s.listed) || (r.verdict && !/^(not_listed|safe|clean)$/i.test(r.verdict) && /listed/i.test(r.verdict))) ? "FLAG" : /^(not_listed|safe|clean)$/i.test(r.verdict || "") ? "CLEAN" : "UNKNOWN",
      show: (r) => `verdict=${r.verdict}` },
    { name: "URLSentinel", id: down ? "999999999" : "5001", method: "POST", endpoint: "/scan",
      cls: (r) => /^safe$/i.test(r.verdict) ? "CLEAN" : BAD.test(r.verdict || "") ? "FLAG" : "UNKNOWN", show: (r) => r.verdict },
    { name: "NetWire", id: "5386", method: "GET", endpoint: "/url-scan",
      cls: (r) => r.safe === true ? "CLEAN" : r.safe === false ? "FLAG" : "UNKNOWN", show: (r) => `safe=${r.safe} risk=${r.risk}` },
  ];
  const results = await Promise.all(voters.map(async (v) => {
    try {
      const { status, receipt, signal, body } = await ask(pay, v.id, v.method, v.endpoint, { url });
      if (status !== 200 || !body?.result) return { name: v.name, cls: "FAILED", detail: `HTTP ${status}` };
      return { name: v.name, cls: v.cls(body.result), detail: v.show(body.result), receipt, signal };
    } catch (e) { return { name: v.name, cls: "FAILED", detail: String(e.message).slice(0, 90) }; }
  }));
  const n = (c) => results.filter((r) => r.cls === c).length;
  let verdict, reason;
  if (n("FLAG") >= 2) { verdict = "BLOCK"; reason = `${n("FLAG")}/3 sources flag this URL`; }
  else if (n("FLAG") === 1) { verdict = "HOLD"; reason = "1 source flags this URL, no corroboration: review before proceeding"; }
  else if (n("UNKNOWN") + n("FAILED") > 0) { verdict = "HOLD"; reason = `${n("UNKNOWN") + n("FAILED")} source(s) could not assess, cannot clear`; }
  else { verdict = "ALLOW"; reason = "no flags from 3/3 sources (not on these checks; new phishing sites may not be detectable yet)"; }
  const paid = paidCount(results);
  return { check: "link", url, verdict, reason, paid_answers: paid, cost_usd: paid * PRICE_PER_ANSWER_USD, results };
}

// -------------------------------------------------------- contract audit ---
// Ported from audit.mjs (same miners, thresholds and verdict rules) so the
// MCP server and the CLI aggregators share one audit implementation (F6:
// full_preflight previously had no audit leg at all).
const CHAINS = { ethereum: "1", bsc: "56", base: "8453", arbitrum: "42161", polygon: "137", optimism: "10", sepolia: "11155111" };
// Flags that mean "do not touch this contract" on their own (GoPlus values are "0"/"1" strings).
const CRITICAL = [
  ["is_honeypot", "honeypot"],
  ["cannot_buy", "cannot be bought (honeypot pattern)"],
  ["selfdestruct", "selfdestruct present"],
  ["hidden_owner", "hidden owner"],
  ["can_take_back_ownership", "ownership can be taken back"],
  ["honeypot_with_same_creator", "same creator deployed a honeypot"],
];
// Owner controls that are common on legitimate tokens (USDT has several): reported, never blocking alone.
const NOTES = [
  ["is_mintable", "mintable"], ["is_proxy", "proxy"], ["transfer_pausable", "transfer pausable"],
  ["is_blacklisted", "blacklist function"], ["slippage_modifiable", "slippage modifiable by owner"],
  ["is_anti_whale", "anti-whale limits"], ["trading_cooldown", "trading cooldown"],
];
const MAX_TAX = 0.10; // buy/sell tax above 10% is a critical finding

export async function contractAudit(pay, { address, chain = "ethereum", down = false } = {}) {
  if (!address || !/^0x[0-9a-fA-F]{40}$/.test(address)) throw new Error("address must be a 0x contract address (40 hex chars)");
  const chainName = String(chain).toLowerCase();
  const chainId = CHAINS[chainName] || (/^\d+$/.test(chainName) ? chainName : null);
  if (!chainId) throw new Error(`unknown chain: ${chain}`);
  async function askGoPlus() {
    try {
      const { status, receipt, signal, body } = await ask(pay, "4819", "GET", "/token-security",
        { chain_id: chainId, contract_addresses: address });
      if (status !== 200 || !body?.result) return { name: "GoPlus", ok: false, error: `HTTP ${status} ${JSON.stringify(body)?.slice(0, 100)}` };
      const d = body.result.result?.[address.toLowerCase()];
      if (!d) return { name: "GoPlus", ok: false, error: "no risk data for this address on this chain" };
      const critical = [], notes = [];
      for (const [k, label] of CRITICAL) if (String(d[k]) === "1") critical.push(label);
      const bt = parseFloat(d.buy_tax), st = parseFloat(d.sell_tax);
      if (Number.isFinite(bt) && bt > MAX_TAX) critical.push(`buy tax ${(bt * 100).toFixed(0)}%`);
      if (Number.isFinite(st) && st > MAX_TAX) critical.push(`sell tax ${(st * 100).toFixed(0)}%`);
      if (String(d.is_open_source) === "0") critical.push("source code not open/verified (GoPlus)");
      for (const [k, label] of NOTES) if (String(d[k]) === "1") notes.push(label);
      return { name: "GoPlus", ok: true, critical, notes, receipt, signal,
        detail: `${d.token_name || "unknown token"} (${d.token_symbol || "?"}) holders=${d.holder_count ?? "?"} open_source=${d.is_open_source} honeypot=${d.is_honeypot} buy_tax=${d.buy_tax} sell_tax=${d.sell_tax}` };
    } catch (e) { return { name: "GoPlus", ok: false, error: String(e.message).slice(0, 100) }; }
  }
  async function askSourcify() {
    const id = down ? "999999999" : "4820";
    try {
      const res = await pay(`${DEVNODE}/engine/v1/ask/${id}`, { method: "POST", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(60000),
        body: JSON.stringify({ method: "GET", endpoint: "/contract", payload: { chain_id: chainId, address } }) });
      const receipt = parseReceiptHeader(res.headers.get("x-telegraph-receipt"));
      const text = await res.text();
      let body = null; try { body = JSON.parse(text); } catch {}
      if (res.status === 200 && body?.result) {
        return { name: "Sourcify", ok: true, verified: body.result.match === "match", receipt, signal: body.signal_hash,
          detail: `match=${body.result.match} runtime=${body.result.runtimeMatch} creation=${body.result.creationMatch}` };
      }
      // Sourcify has no record of this contract: the miner surfaces it as an upstream 404. That is an
      // answer (not verified), not a failure, and it is not billed.
      if (/404/.test(text) && /match/.test(text)) return { name: "Sourcify", ok: true, verified: false, receipt, detail: "no verified source on file (upstream 404)" };
      return { name: "Sourcify", ok: false, error: `HTTP ${res.status} ${text.slice(0, 100)}` };
    } catch (e) { return { name: "Sourcify", ok: false, error: String(e.message).slice(0, 100) }; }
  }
  const [g, s] = await Promise.all([askGoPlus(), askSourcify()]);
  let verdict, reason;
  if (g.ok && g.critical.length) { verdict = "BLOCK"; reason = `critical risk flags from GoPlus: ${g.critical.join("; ")}`; }
  else if (g.ok && s.ok && s.verified) {
    verdict = "ALLOW";
    reason = `no critical risk flags from GoPlus and source verified on Sourcify${g.notes.length ? ` (owner controls present: ${g.notes.join(", ")} — common on established tokens, not blocking)` : ""}`;
  } else {
    verdict = "HOLD";
    const gaps = [];
    if (!g.ok) gaps.push(`GoPlus could not assess (${g.error})`);
    if (!s.ok) gaps.push(`Sourcify unavailable (${s.error})`);
    if (s.ok && !s.verified) gaps.push("source not verified on Sourcify");
    reason = gaps.join("; ") + ", cannot clear";
  }
  const paid = paidCount([g, s]);
  return { check: "contract_audit", address, chain: chainName, chainId, verdict, reason,
    paid_answers: paid, cost_usd: paid * PRICE_PER_ANSWER_USD, results: [g, s] };
}

// --------------------------------------------------------- full preflight ---
const RANK = { ALLOW: 0, HOLD: 1, BLOCK: 2 };

export async function fullPreflight(pay, { asset = null, quote = null, counterparty = null, wallet = null, url = null, contract = null, chain = "ethereum", down = false } = {}) {
  if (!asset && !counterparty && !wallet && !url && !contract) {
    throw new Error("at least one of asset, counterparty, wallet, url, contract is required");
  }
  const jobs = [];
  if (asset) jobs.push(priceCheck(pay, { asset, quote, down }));
  if (counterparty || wallet) jobs.push(sanctionsScreen(pay, { entity: counterparty, wallet, down }));
  if (url) jobs.push(linkScan(pay, { url, down }));
  if (contract) jobs.push(contractAudit(pay, { address: contract, chain, down }));
  const checks = await Promise.all(jobs);
  const verdict = checks.reduce((m, c) => (RANK[c.verdict] > RANK[m] ? c.verdict : m), "ALLOW");
  const blockers = checks.filter((c) => c.verdict !== "ALLOW");
  const paid = checks.reduce((s, c) => s + c.paid_answers, 0);
  return { check: "full_preflight", verdict,
    reason: blockers.length ? blockers.map((c) => `${c.check} -> ${c.verdict}: ${c.reason}`).join("; ") : "all checks ALLOW",
    paid_answers: paid, cost_usd: paid * PRICE_PER_ANSWER_USD, checks };
}
