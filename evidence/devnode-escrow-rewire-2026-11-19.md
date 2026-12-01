# tgp-guard devnode escrow rewire — test log (2026-11-19)

## What changed
- `ask.mjs` (rewired 12:07 WAT): `--auto <intent> '<params>'` = auto-routed POST
  /engine/v1/ask paid via Telegraph escrow (scheme "escrow", personal_sign).
  Miner-specific mode tries escrow first, falls back to the legacy x402 exact
  path (public facilitator) if escrow fails. Spend guard unchanged: refuses
  any 402 whose escrow amount exceeds 10000 atomic test USDC ($0.01).
- `fund-escrow.mjs` (new): approve diamond + LedgerFacet.depositUSDC(amount).
  Usage: `node --env-file=.env fund-escrow.mjs [amount-usdc]` (default 1).

## Signing key / funding
- Burner signer from `.env` EVM_PRIVATE_KEY: 0x3662D3021dBa91639a181876470AF2375b45dB0D
  (address only; key never printed). NOT the Anjoman account
  0x7e1eeAA3C53500a5a81474CAC52078A7ab02550e (its key is not on disk).
- Escrow funded 12:05 WAT, 1 test USDC: approve tx
  0xbc534dfb9d3676dbed047a86548228ff3bfd19b391ac445e2fcfe8a548708397,
  deposit tx 0x8237fd7b128494d6ecd208a8737b2eb0b5ca837407ccd5140c63f13768e4e3a9
  (block 12168315, 6+ confirmations). Diamond deposit event 0x2da466a7...
  (burner topic, data 0x0f4240 = 1,000,000) + USDC Transfer burner -> diamond
  1,000,000. Burner USDC 17.79 -> 16.79.
- Anjoman escrow (~$0.97, account 0x7e1ee...) is NOT usable by the guard's
  burner and was not touched.

## Escrow payment format (reverse-engineered from the node's 402s)
Header `X-PAYMENT: base64({x402Version: 2, scheme: "escrow",
network: "eip155:11155111", payload: {authorization: {from, to, value,
nonce, validAfter, validBefore}, signature}})`.
Rules enforced by the node, in order: authorization.from must be an address;
authorization.to (NOT payTo) must equal the diamond
0x72a70e949362670Bf8bceAd24eFC5b8f950aa08b; value must be a STRING uUSDC
amount; signature verified against a message the node rebuilds — ALL
addresses in the signed message must be LOWERCASE; nonce = 0x 32-byte hex;
validAfter/validBefore = unix-seconds STRINGS, 60s window.

## End-to-end test — PASSED (after ledger sync delay)
Command: `node --env-file=.env ask.mjs --auto CRYPTO_PRICE_USD '{"coin_id":"bitcoin"}'`
- Attempt 1 (~12:08 WAT): exit 1 — "insufficient escrow for delivery:
  unbilled=0 μUSDC + price=10000 μUSDC > balance=0 μUSDC" (HTTP 402).
- Attempt 2 (~12:13 WAT, ~5 min after deposit): same, balance=0.
- Attempt 3 (~12:20 WAT, after 240s sleep, ~15 min after deposit): same,
  balance=0.
- Attempt 4 (~12:27 WAT, after 600s sleep, ~25 min after deposit): **EXIT 0,
  STATUS 200.** The node's ledger had picked up the deposit by then
  (ledger sync takes ~15-25 min; deposits settle "in the next ledger
  block"). Answer came from the last-resort fallback (miner "openai"):
  my params were wrong — CRYPTO_PRICE_USD takes `symbol`, not `coin_id` —
  so no miner could answer; it returned a stale $27,000 BTC guess,
  cost_usd 0. Signal hash
  0x3beff04b26805e317a0fda9532ec4853abe7dd383e1427f9f21514999b8df808.
  Receipt verified via GET /engine/v1/signal/<hash>: kind direct_result,
  wallet 0x3662d3021dba91639a181876470af2375b45db0d, status success,
  verification {keccak256, payload, verified: true}.
- Attempt 5 (~12:28 WAT, correct params `{"symbol":"BTC"}`): **EXIT 0,
  STATUS 200, real miner.** Miner 32003 "Kraken Spot Price",
  BTC $63,615.90 (live-plausible), delivery "specialist", served_rank 1,
  cost_usd 0.01, duration 347ms. Signal hash
  0x388962c3eac58a26c71f0a975afed77395277f2833d5b418ac68b0ff572457f2.
  Receipt verified: kind direct_result, subnet 32003, wallet burner,
  status success, cost 0.01, verification {keccak256, payload,
  verified: true}.
- Total test spend: $0.01 test USDC (attempt 5; attempt 4 cost 0).
  Burner escrow remaining ~$0.99. Full outputs in /tmp/ask-test4.txt
  and /tmp/ask-test5.txt.

## What remains
- Follow-up (not yet authorised): migrate guard.mjs / preflight.mjs /
  mcp-server/checks.mjs to the same escrow helper.
- Do NOT run mcp-server/smoke-test.mjs as-is: it is live against the
  devnode with real payments on the OLD path.
- Note: escrow deposits take ~15-25 min to appear in the node's ledger;
  fund escrow well before any ask that needs it.
