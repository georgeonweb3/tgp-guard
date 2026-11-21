// ask.mjs — paid ask against the Telegraph devnode.
//
// Two modes:
//
//   node --env-file=.env ask.mjs --auto <intent> '<params-json>'
//       Auto-routed ask via POST /engine/v1/ask. The node picks the
//       best-ranked miner for the intent. Paid from the burner's Telegraph
//       escrow balance (scheme "escrow", personal_sign). PRIMARY.
//
//   node --env-file=.env ask.mjs <minerId> <method> <endpoint> '<payload-json>'
//       Miner-specific ask via POST /engine/v1/ask/<id>. Tries escrow first;
//       if escrow fails, falls back to the x402 exact path (public
//       facilitator) — the pre-2026-11-19 behaviour. FALLBACK ONLY: the
//       public facilitator has timed out on settle 19+ times
//       (facilitator.x402.rs/settle context deadline exceeded, Gainsay case);
//       prefer --auto.
//
// How escrow payment works (reverse-engineered from the node's own 402
// responses, 2026-11-19): the unsigned POST returns 402 with an `accepts`
// array; the entry with scheme "escrow" carries a message template. The
// client fills it (ALL addresses lowercase), personal_signs it with the
// burner key, and retries with header
//   X-PAYMENT: base64({x402Version: 2, scheme: "escrow",
//                      network: "eip155:11155111",
//                      payload: {authorization: {from, to, value, nonce,
//                                                validAfter, validBefore},
//                                signature}})
// The node verifies the signature, checks the escrow balance, and charges
// the ask in the next ledger block. A failed ask is never billed.
//
// Spend guards (unchanged): $0.01 max per payment (10000 atomic test USDC
// on Sepolia, eip155:11155111). The client refuses any 402 whose escrow
// amount exceeds that. Nothing is approved, nothing else is signed.
// Fund escrow with: node --env-file=.env fund-escrow.mjs [amount-usdc]

import { x402Client, wrapFetchWithPayment } from "@x402/fetch";
import { registerExactEvmScheme } from "@x402/evm/exact/client";
import { privateKeyToAccount } from "viem/accounts";
import { randomBytes } from "node:crypto";

const N = "https://devnode.telegraphprotocol.com";
const NETWORK = "eip155:11155111";
const USDC_SEPOLIA = "0xcc194e1a843B658526D0D5C431f670028582Ae17";
const MAX_PER_PAYMENT_ATOMIC = 10000n; // $0.01 test USDC, hard cap per ask

if (!process.env.EVM_PRIVATE_KEY) {
  console.error("EVM_PRIVATE_KEY is required (burner Sepolia key, env only — never commit it).");
  process.exit(1);
}
const signer = privateKeyToAccount(process.env.EVM_PRIVATE_KEY);
const from = signer.address;

// --- escrow payment --------------------------------------------------------
// Returns { status, text, receipt, paid } where paid means the ask was
// served under an accepted escrow authorization. Throws only on transport
// errors; a 402 refusal is returned, not thrown.
async function escrowAsk(url, bodyObj, resource) {
  const body = JSON.stringify(bodyObj);
  const unsigned = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
    signal: AbortSignal.timeout(60000),
  });
  const unsignedText = await unsigned.text();
  if (unsigned.status !== 402) {
    return { status: unsigned.status, text: unsignedText, receipt: unsigned.headers.get("x-telegraph-receipt"), paid: false, escrowError: null };
  }
  let data = null;
  try { data = JSON.parse(unsignedText); } catch { /* fall through */ }
  const esc = data?.accepts?.find((a) => a.scheme === "escrow");
  if (!esc) return { status: 402, text: unsignedText, receipt: null, paid: false, escrowError: "402 without an escrow option" };
  const amount = esc.amount ?? "10000";
  // F8: a non-numeric escrow amount used to throw uncaught from BigInt().
  // Refuse cleanly instead — never sign an amount we cannot parse.
  let amountValue;
  try { amountValue = BigInt(amount); } catch {
    return { status: 402, text: unsignedText, receipt: null, paid: false, escrowError: `escrow amount ${JSON.stringify(amount)} is not a valid number — refusing to sign` };
  }
  if (amountValue > MAX_PER_PAYMENT_ATOMIC) {
    return { status: 402, text: unsignedText, receipt: null, paid: false, escrowError: `escrow amount ${amount} exceeds $${Number(MAX_PER_PAYMENT_ATOMIC) / 1e6} cap — refusing to sign` };
  }
  // F8: a 402 escrow option without payTo used to throw uncaught from
  // payTo.toLowerCase() below. Refuse cleanly instead.
  const payTo = esc.payTo;
  if (!payTo || typeof payTo !== "string") {
    return { status: 402, text: unsignedText, receipt: null, paid: false, escrowError: "402 escrow option is missing payTo — refusing to sign" };
  }
  const network = esc.network || NETWORK;
  const res = esc.extra?.resource || resource;
  const now = Math.floor(Date.now() / 1000);
  const validAfter = now;
  const validBefore = now + Math.min(60, esc.maxTimeoutSeconds ?? 60);
  const nonce = "0x" + randomBytes(32).toString("hex");
  // The node rebuilds this message from the authorization fields; every
  // address must be lowercase or the signature will not match.
  const message = [
    "Telegraph Escrow Payment",
    "",
    `Wallet: ${from.toLowerCase()}`,
    `Pay To: ${payTo.toLowerCase()}`,
    `Network: ${network}`,
    `Amount: ${amount} uUSDC`,
    `Resource: ${res}`,
    `Nonce: ${nonce}`,
    `Valid After: ${validAfter}`,
    `Valid Before: ${validBefore}`,
  ].join("\n");
  const signature = await signer.signMessage({ message });
  const payment = {
    x402Version: 2,
    scheme: "escrow",
    network,
    payload: {
      authorization: {
        from,
        to: payTo,
        value: String(amount),
        nonce,
        validAfter: String(validAfter),
        validBefore: String(validBefore),
      },
      signature,
    },
  };
  const paid = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-PAYMENT": Buffer.from(JSON.stringify(payment)).toString("base64"),
    },
    body,
    signal: AbortSignal.timeout(180000),
  });
  const text = await paid.text();
  let reason = null;
  try {
    const j = JSON.parse(text);
    if (j.reason) reason = j.reason;
  } catch { /* not JSON */ }
  return { status: paid.status, text, receipt: paid.headers.get("x-telegraph-receipt"), paid: paid.status === 200, escrowError: reason };
}

// --- legacy x402 exact path (fallback) -------------------------------------
function legacyPay() {
  const client = new x402Client();
  client.setSpendControls({ allowedAssets: [{ network: NETWORK, asset: USDC_SEPOLIA, maxAmountPerPayment: "10000" }] });
  registerExactEvmScheme(client, { signer });
  return wrapFetchWithPayment(fetch, client);
}

function printResult(status, receiptHeader, text) {
  console.log("STATUS", status);
  if (receiptHeader) {
    try { console.log("RECEIPT", Buffer.from(receiptHeader, "base64").toString()); }
    catch { console.log("RECEIPT (undecoded)", receiptHeader); }
  }
  console.log(text);
}

const args = process.argv.slice(2);

if (args[0] === "--auto") {
  // Auto-routed ask, escrow only (no miner id, so no exact fallback exists).
  const intent = args[1];
  // F8: invalid --auto params JSON used to throw uncaught. Fail cleanly.
  let params;
  try { params = JSON.parse(args[2] || "{}"); } catch {
    console.error(`invalid JSON in --auto params: ${String(args[2] || "").slice(0, 100)}`);
    process.exit(1);
  }
  if (!intent) { console.error("usage: ask.mjs --auto <intent> '<params-json>'"); process.exit(1); }
  const r = await escrowAsk(`${N}/engine/v1/ask`, { intent, params }, "/v1/ask");
  if (!r.paid) {
    console.error(`escrow ask failed: ${r.escrowError || `HTTP ${r.status}`}`);
    if (!r.escrowError && r.status === 402) console.error("hint: fund escrow with: node --env-file=.env fund-escrow.mjs 1");
    printResult(r.status, r.receipt, r.text);
    process.exit(1);
  }
  printResult(r.status, r.receipt, r.text);
  process.exit(0);
}

const [id, method, endpoint, payload] = args;
if (!id || !method || !endpoint) {
  console.error("usage: ask.mjs [--auto <intent> '<params-json>'] | <minerId> <method> <endpoint> '<payload-json>'");
  process.exit(1);
}
const url = `${N}/engine/v1/ask/${id}`;
// F8: invalid miner-mode payload JSON used to throw uncaught. Fail cleanly.
let payloadObj;
try { payloadObj = JSON.parse(payload || "{}"); } catch {
  console.error(`invalid JSON in payload: ${String(payload || "").slice(0, 100)}`);
  process.exit(1);
}
const reqBody = { method, endpoint, payload: payloadObj };
const esc = await escrowAsk(url, reqBody, `/v1/ask/${id}`);
if (esc.paid) {
  printResult(esc.status, esc.receipt, esc.text);
  process.exit(0);
}
console.error(`escrow failed (${esc.escrowError || `HTTP ${esc.status}`}) — falling back to x402 exact (public facilitator).`);
const f = legacyPay();
// F8: the legacy x402 fallback fetch had no timeout and could hang
// indefinitely. Bound it to 120s like the escrow path's paid fetch.
const res = await f(url, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(reqBody),
  signal: AbortSignal.timeout(120000),
});
printResult(res.status, res.headers.get("x-telegraph-receipt"), await res.text());
process.exit(res.status === 200 ? 0 : 1);
