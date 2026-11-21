// paid-preflight/server.mjs — paid preflights for third parties via x402.
//
// A buyer POSTs a preflight request. The server answers 402 (pay $0.15 test
// USDC on Ethereum Sepolia), verifies + settles the payment through a
// SELF-HOSTED x402 facilitator (the public x402.org facilitator does NOT
// support eip155:11155111 — see README), runs the guard with the operator
// burner wallet, and returns verdict + miner receipts.
//
// Pricing: $0.15 flat per core preflight (price + sanctions + link = 9 paid
// miner answers x $0.01 = $0.09 cost, $0.06 margin). Settle-after-verdict:
// the buyer is only charged if a verdict is actually produced. If the guard
// crashes before producing a verdict, the payment is never settled and the
// buyer keeps their money (the signed authorization simply expires unused).
// F3 (2026-11-21): the payment is RE-VERIFIED immediately before settlement,
// so a buyer who empties or revokes funds while the guard runs cannot keep
// the verdict unpaid — a failed re-verification returns 402 with no verdict
// and no settlement. Residual: the operator still spends ~$0.09 of miner
// cost on such a request; the per-IP rate limit + concurrency cap below
// bound how fast that grief can repeat, and the attacker gains no verdict.
// Full closure would need settle-before-run or an escrow hold, which would
// change the "no verdict = no charge" promise — not taken here.
//
// The guard runs in-process via the shared checks module (same code the MCP
// server and CLIs use). It used to spawn preflight.mjs and regex its stdout
// (audit F1/F2: attacker-controlled input echoed to stdout could supply a
// fake ALLOW and fake receipts). That path is gone.
//
//   node --env-file=.env server.mjs            # from paid-preflight/
//   Env: EVM_PRIVATE_KEY (burner, operator + facilitator signer — NEVER commit)
//        PAYTO_ADDRESS   (revenue wallet; default: burner address)
//        PORT            (default 3000)
//        SEPOLIA_RPC_URL (default https://ethereum-sepolia-rpc.publicnode.com)
//
// TESTNET ONLY. NOT LIVE until hosted somewhere with the key in env only.

import { createServer } from "node:http";
import { appendFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { createPay, fullPreflight, isValidReceiptHash } from "../mcp-server/checks.mjs";
import { createPublicClient, createWalletClient, http, publicActions } from "viem";
import { sepolia } from "viem/chains";
import { privateKeyToAccount } from "viem/accounts";
import { x402ResourceServer } from "@x402/core/server";
import { x402HTTPResourceServer } from "@x402/core/http";
import { x402Facilitator } from "@x402/core/facilitator";
import { registerExactEvmScheme as registerServerScheme } from "@x402/evm/exact/server";
import { registerExactEvmScheme as registerFacilitatorScheme } from "@x402/evm/exact/facilitator";
import { toFacilitatorEvmSigner } from "@x402/evm";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const NETWORK = "eip155:11155111"; // Ethereum Sepolia
const USDC = "0xcc194e1a843B658526D0D5C431f670028582Ae17"; // Telegraph test USDC (6 decimals)
const PRICE_ATOMIC = "150000"; // $0.15
const PRICE_USD = 0.15;
const MINER_COST_USD = 0.09; // 9 paid answers x $0.01 (price 3 + sanctions 3 + link 3)
const PORT = Number(process.env.PORT || 3000);
const RPC_URL = process.env.SEPOLIA_RPC_URL || "https://ethereum-sepolia-rpc.publicnode.com";

if (!process.env.EVM_PRIVATE_KEY) {
  console.error("EVM_PRIVATE_KEY is required (burner wallet key, env only — never commit it).");
  process.exit(1);
}
const operator = privateKeyToAccount(process.env.EVM_PRIVATE_KEY);
const payTo = process.env.PAYTO_ADDRESS || operator.address;
if (!/^0x[0-9a-fA-F]{40}$/.test(payTo)) {
  console.error("PAYTO_ADDRESS is not a valid address:", payTo);
  process.exit(1);
}

// --- Self-hosted facilitator (in-process) ---------------------------------
// The public facilitator at x402.org does not list eip155:11155111 in its
// supported kinds, so verify/settle for Sepolia must run locally. The
// facilitator signer submits the buyer's EIP-3009 authorization on-chain and
// pays its gas (Sepolia gas is ~0 gwei at time of writing — effectively free
// on testnet; on mainnet this would be a real per-settlement cost).
const publicClient = createPublicClient({ chain: sepolia, transport: http(RPC_URL) });
const walletClient = createWalletClient({ account: operator, chain: sepolia, transport: http(RPC_URL) }).extend(publicActions);
const facilitator = new x402Facilitator();
registerFacilitatorScheme(facilitator, {
  signer: toFacilitatorEvmSigner(walletClient),
  networks: NETWORK,
});

// --- Resource server -------------------------------------------------------
const resourceServer = new x402ResourceServer(facilitator);
registerServerScheme(resourceServer, { networks: [NETWORK] });
const httpServer = new x402HTTPResourceServer(resourceServer, {
  "POST /v1/preflight": {
    accepts: {
      scheme: "exact",
      network: NETWORK,
      payTo,
      price: { amount: PRICE_ATOMIC, asset: USDC },
      maxTimeoutSeconds: 300,
      // EIP-712 domain of the test USDC, verified against the token's on-chain
      // DOMAIN_SEPARATOR (name "USD Coin", version "2" reproduces it exactly
      // on chain 11155111). The buyer client needs these to sign the EIP-3009
      // authorization; without them it refuses to create a payment payload.
      extra: { name: "USD Coin", version: "2" },
    },
    description: "tgp-guard core preflight: price + sanctions + link, one ALLOW/HOLD/BLOCK verdict with miner receipts",
    mimeType: "application/json",
  },
});
await httpServer.initialize();
console.log(`facilitator kinds: ${JSON.stringify(facilitator.getSupported().kinds)}`);
console.log(`paid-preflight listening on :${PORT} — price $${PRICE_USD.toFixed(2)} test USDC, payTo ${payTo}`);

// --- Guard runner (in-process, shared checks module) ----------------------
// Same verdict logic as the CLI preflight and the MCP server. Returns
// structured results only — no child process, no stdout parsing (F1/F2).
const GUARD_TIMEOUT_MS = 120000;
const CHECK_LABELS = { price: "price check", sanctions: "sanctions screen", link: "link check", contract_audit: "contract audit" };
async function runGuard({ asset, quote, counterparty, url }) {
  try {
    const pay = createPay();
    const full = await Promise.race([
      fullPreflight(pay, { asset, quote: quote ?? null, counterparty, url }),
      new Promise((_, reject) => setTimeout(() => reject(new Error("guard timed out after 120s")), GUARD_TIMEOUT_MS)),
    ]);
    const receipts = full.checks
      .flatMap((c) => (c.results || []).filter((r) => r.receipt).map((r) => r.receipt))
      .filter(isValidReceiptHash);
    return {
      ok: true,
      verdict: full.verdict,
      checks: full.checks.map((c) => `${c.verdict} ${CHECK_LABELS[c.check] || c.check}`),
      receipts,
      minerAnswers: receipts.length,
      minerCostUsd: +(receipts.length * 0.01).toFixed(2),
      raw: JSON.stringify(full),
      error: null,
    };
  } catch (e) {
    return {
      ok: false, verdict: null, checks: [], receipts: [],
      minerAnswers: 0, minerCostUsd: 0, raw: "",
      error: String(e?.message || e).slice(0, 200),
    };
  }
}

function validate(body) {
  if (!body || typeof body !== "object") return "body must be a JSON object";
  if (!["bitcoin", "ethereum", "solana"].includes(body.asset)) return "asset must be bitcoin, ethereum or solana";
  if (typeof body.counterparty !== "string" || !body.counterparty.trim() || body.counterparty.length > 200)
    return "counterparty must be a non-empty string (max 200 chars)";
  try {
    const u = new URL(body.url);
    if (!["http:", "https:"].includes(u.protocol)) throw new Error("bad protocol");
  } catch {
    return "url must be a valid http(s) URL";
  }
  if (body.quote !== undefined && !(typeof body.quote === "number" && body.quote > 0)) return "quote, if given, must be a positive number";
  return null;
}

// F4 (2026-11-21): abuse guards. The request body is capped (a preflight
// request is a few hundred bytes; anything over 64 KB is rejected before it
// is buffered), POST /v1/preflight is rate-limited per IP, and guard runs
// are concurrency-capped — each run spawns 9 paid miner asks, so an
// unbounded flood would spend the operator's money as well as its memory.
const MAX_BODY_BYTES = 65536; // 64 KB
const MAX_PREFLIGHTS_PER_MINUTE = 10;
const RATE_WINDOW_MS = 60000;
const MAX_CONCURRENT_GUARDS = 2;
const rateHits = new Map(); // ip -> [timestamps]
let activeGuards = 0;

function rateLimited(ip) {
  const now = Date.now();
  const hits = (rateHits.get(ip) || []).filter((t) => now - t < RATE_WINDOW_MS);
  if (hits.length >= MAX_PREFLIGHTS_PER_MINUTE) { rateHits.set(ip, hits); return true; }
  hits.push(now);
  rateHits.set(ip, hits);
  return false;
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let tooLarge = false;
    req.on("data", (c) => {
      total += c.length;
      // Over the cap: stop buffering (no OOM) but keep draining so the
      // handler can still answer 413 on this socket. Only a body 10x the
      // cap gets the socket destroyed outright — an abusive client gets no
      // response, a merely-oversized one gets its 413.
      if (total > MAX_BODY_BYTES * 10) {
        req.destroy();
        reject(new Error("body too large"));
        return;
      }
      if (total > MAX_BODY_BYTES) { tooLarge = true; return; }
      chunks.push(c);
    });
    req.on("end", () => {
      if (tooLarge) return reject(new Error("body too large"));
      const raw = Buffer.concat(chunks).toString();
      if (!raw) return resolve(null);
      try { resolve(JSON.parse(raw)); } catch { reject(new Error("invalid JSON")); }
    });
    req.on("error", reject);
  });
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "127.0.0.1"}`);
  try {
    if (req.method === "GET" && url.pathname === "/health") {
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ ok: true, network: NETWORK, priceUsd: PRICE_USD, payTo, testnetOnly: true, live: false }));
    }
    if (req.method === "GET" && url.pathname === "/pricing") {
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({
        endpoint: "POST /v1/preflight",
        priceUsd: PRICE_USD,
        asset: USDC,
        network: NETWORK,
        minerCostUsd: MINER_COST_USD,
        marginUsd: +(PRICE_USD - MINER_COST_USD).toFixed(2),
        breakdown: "price check 3 answers + sanctions screen 3 + link check 3 = 9 x $0.01",
        note: "Buyer pays only when a verdict is produced. Guard crash before verdict = no settlement, no charge.",
      }));
    }
    if (req.method !== "POST" || url.pathname !== "/v1/preflight") {
      res.writeHead(404, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ error: "not found — POST /v1/preflight, GET /health, GET /pricing" }));
    }

    const clientIp = req.socket?.remoteAddress || "unknown";
    if (rateLimited(clientIp)) {
      res.writeHead(429, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ error: "rate limit exceeded — max 10 preflights per minute per IP, try again shortly" }));
    }

    let body;
    try { body = await readBody(req); } catch (e) {
      const tooLarge = String(e?.message || e).includes("body too large");
      res.writeHead(tooLarge ? 413 : 400, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ error: tooLarge ? "request body too large (max 64 KB)" : "invalid JSON body" }));
    }
    // Validate BEFORE any payment flow, so nobody pays for a bad request.
    const bad = validate(body);
    if (bad) {
      res.writeHead(400, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ error: bad }));
    }

    const adapter = {
      getHeader: (n) => req.headers[n.toLowerCase()],
      getMethod: () => req.method,
      getPath: () => url.pathname,
      getUrl: () => url.pathname,
      getAcceptHeader: () => req.headers.accept || "",
      getUserAgent: () => req.headers["user-agent"] || "",
      getBody: () => body,
    };
    const result = await httpServer.processHTTPRequest({ adapter, path: url.pathname, method: req.method });
    if (result.type === "payment-error") {
      const r = result.response;
      res.writeHead(r.status || 402, { "Content-Type": "application/json", ...(r.headers || {}) });
      return res.end(typeof r.body === "string" ? r.body : JSON.stringify(r.body ?? {}));
    }
    if (result.type !== "payment-verified") {
      res.writeHead(500, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ error: "unexpected payment state" }));
    }

    // Payment verified — run the guard, THEN re-verify and settle.
    // No verdict = no settle. Concurrency is capped before the guard runs.
    if (activeGuards >= MAX_CONCURRENT_GUARDS) {
      res.writeHead(503, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ error: "server busy — too many preflights running, retry shortly (you were NOT charged: payment was verified but never settled)" }));
    }
    activeGuards++;
    let guard;
    try {
      guard = await runGuard(body);
    } finally {
      activeGuards--;
    }
    if (!guard.ok) {
      console.error("guard failed before verdict; payment NOT settled:", guard.error);
      res.writeHead(502, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ error: "guard failed before producing a verdict — you were NOT charged (payment was verified but never settled)", detail: guard.error }));
    }
    // F3: re-verify immediately before settlement. A buyer who emptied or
    // revoked funds while the guard ran must not keep the verdict unpaid.
    let recheck = null;
    try {
      recheck = await facilitator.verify(result.paymentPayload, result.paymentRequirements);
    } catch (e) {
      console.error("pre-settle re-verify threw; payment NOT settled:", String(e?.message || e).slice(0, 200));
    }
    if (!recheck || recheck.isValid !== true) {
      console.error("pre-settle re-verify failed; payment NOT settled, verdict withheld:", JSON.stringify(recheck)?.slice(0, 300));
      res.writeHead(402, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ error: "payment could not be re-verified before settlement — you were NOT charged and no verdict is returned", detail: recheck?.invalidReason || recheck?.reason || "verification failed" }));
    }
    const settled = await httpServer.processSettlement(result.paymentPayload, result.paymentRequirements);
    // processSettlement returns the SettleResponse FLAT (ProcessSettleSuccessResponse
    // = SettleResponse & { success: true, headers, requirements }): transaction,
    // success and headers live on the top level, NOT under .settleResponse/.response.
    // (First live run read the nested shape and reported paymentTx null even though
    // the settlement had landed on-chain — fixed 2026-11-12, see README.)
    const settleTx = settled?.transaction || null;
    const settleOk = settled?.success === true;
    if (!settleOk) {
      console.error("settlement failed after verdict; buyer NOT charged:", JSON.stringify(settled)?.slice(0, 300));
      res.writeHead(502, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ error: "verdict was produced but payment settlement failed — you were NOT charged", verdict: guard.verdict, checks: guard.checks, receipts: guard.receipts }));
    }
    const payload = {
      verdict: guard.verdict,
      checks: guard.checks,
      receipts: guard.receipts,
      minerAnswers: guard.minerAnswers,
      minerCostUsd: guard.minerCostUsd,
      priceUsd: PRICE_USD,
      marginUsd: +(PRICE_USD - guard.minerCostUsd).toFixed(2),
      paymentTx: settleTx,
      settled: settleOk,
      network: NETWORK,
      testnetOnly: true,
    };
    appendFileSync(join(ROOT, "paid-preflight", "paid-log.jsonl"),
      JSON.stringify({ ts: new Date().toISOString(), request: body, ...payload }) + "\n");
    res.writeHead(200, {
      "Content-Type": "application/json",
      ...(settled?.headers || {}),
    });
    return res.end(JSON.stringify(payload));
  } catch (e) {
    console.error("server error:", e);
    if (!res.headersSent) {
      res.writeHead(500, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: String(e?.message || e).slice(0, 300) }));
    }
  }
});

server.listen(PORT, "127.0.0.1");
