// crosstest.mjs — intent-style paid ask to a specific Telegraph miner.
//
//   node --env-file=.env crosstest.mjs <minerId> <intent> '<params-json>'
//
// POSTs {"intent": ..., "params": ...} to /engine/v1/ask/<id> — the shape
// TOLUweb3 documented for his miner (7314402) on 2026-11-23. Payment uses
// the same escrow flow as ask.mjs (copied from it, same $0.01 hard cap,
// burner Sepolia key from EVM_PRIVATE_KEY, never committed). A failed ask
// is never billed. Prints STATUS, RECEIPT and the response body; on a
// non-200 the body is printed in full so the node's own error explains
// what shape it expected.

import { privateKeyToAccount } from "viem/accounts";
import { randomBytes } from "node:crypto";

const N = "https://devnode.telegraphprotocol.com";
const NETWORK = "eip155:11155111";
const MAX_PER_PAYMENT_ATOMIC = 10000n; // $0.01 test USDC, hard cap per ask

if (!process.env.EVM_PRIVATE_KEY) {
  console.error("EVM_PRIVATE_KEY is required (burner Sepolia key, env only — never commit it).");
  process.exit(1);
}
const signer = privateKeyToAccount(process.env.EVM_PRIVATE_KEY);
const from = signer.address;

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
  let amountValue;
  try { amountValue = BigInt(amount); } catch {
    return { status: 402, text: unsignedText, receipt: null, paid: false, escrowError: `escrow amount ${JSON.stringify(amount)} is not a valid number — refusing to sign` };
  }
  if (amountValue > MAX_PER_PAYMENT_ATOMIC) {
    return { status: 402, text: unsignedText, receipt: null, paid: false, escrowError: `escrow amount ${amount} exceeds cap — refusing to sign` };
  }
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

const [id, intent, paramsJson] = process.argv.slice(2);
if (!id || !intent) {
  console.error("usage: crosstest.mjs <minerId> <intent> '<params-json>'");
  process.exit(1);
}
let params;
try { params = JSON.parse(paramsJson || "{}"); } catch {
  console.error(`invalid JSON in params: ${String(paramsJson || "").slice(0, 100)}`);
  process.exit(1);
}

console.log(`ASK miner=${id} intent=${intent} params=${JSON.stringify(params)} ts=${new Date().toISOString()}`);
const r = await escrowAsk(`${N}/engine/v1/ask/${id}`, { intent, params }, `/v1/ask/${id}`);
console.log("STATUS", r.status, "PAID", r.paid, r.escrowError ? `ESCROW_ERROR ${r.escrowError}` : "");
if (r.receipt) {
  try { console.log("RECEIPT", Buffer.from(r.receipt, "base64").toString()); }
  catch { console.log("RECEIPT (undecoded)", r.receipt); }
}
console.log(r.text);
process.exit(r.paid ? 0 : 1);
