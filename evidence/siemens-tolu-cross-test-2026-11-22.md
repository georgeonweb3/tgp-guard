# Siemens cross-test for TOLUweb3 / Tacitum — 2026-11-22

Counterparty: Siemens Aktiengesellschaft (DE, LEI W38RGIO23J3WT1HWRP32, siemens.com)
Requested by: TOLUweb3, Discord DM 2026-11-19 21:09 WAT — he ran the same supplier through Tacitum, wants verdicts and receipts compared side by side.
Run by: tgp-guard, Sepolia test USDC burner, 2026-11-22 ~06:12–06:20 WAT (07:12–07:20 WAT local).
Total spend: $0.23 test USDC across 5 runs (2 full preflights + 1 detailed per-leg run + 2 link retries).

## Headline verdict: HOLD, fail-closed — NOT a Siemens hit

Every leg held on the guard's fail-closed rule, but the substance is miner degradation, not a Siemens finding:

- Sanctions: CLEAR on every list that answered. No hit anywhere.
- Link: 2 of 3 voters CLEAN every time they answered. One voter (URLSentinel) flagged it once as "suspicious", failed with HTTP 402 on the other attempts, never corroborated.
- Price (bitcoin reference): the two answering sources agreed to $0.27 apart. Third source failed with HTTP 402.

Do not report this as "Siemens is risky". Report it as: tgp-guard could not clear it because miners were failing, and the lists/links that did answer cleared it.

## Run 1 — full preflight, 06:12 WAT — HOLD, 5 paid answers, ~$0.05
- Price: HOLD, only 1/3 sources answered, no quorum. Receipt 0xdb6c334ce80bc4d829ab0b419559372541330be15c9e23fc95ea511f271b72cb
- Sanctions: HOLD, OFAC SDN + Counterproof unavailable, cannot clear. Receipts 0x0b483908715637826a1838d78ae352d4462f11b5328fd773fd3187af8b9c0700, 0x62e2595132df0c55245a03675d9dfb0c3b6508063644f2eacaebefab0664b244
- Link: HOLD, 1 source flags this URL, no corroboration. Receipts 0x1db0d719ab294eb85dba0c4abcdc036df822a2a9cf7618a83b7c28cb824178f4, 0x5f0a288e4b2a9c27081dc59dd4763ba06b17f85c6a2f37a20b4eee3e35009790

## Run 2 — full preflight retry, ~06:13 WAT — HOLD, 6 paid answers, ~$0.06
- Price: HOLD, only 1/3 sources answered, no quorum. Receipt 0xc03ed5afcefa172f4bfaf6276086d99b9652ddfe17793a8f0af0d8f6f0ec997f
- Sanctions: HOLD, Counterproof unavailable, cannot clear (OFAC + UN answered this time). Receipts 0xc78ee0777e82d3fe93948210ce002458ec41b063f9b287dfcb896f7c82769c61, 0x5714e643549bb00f3addf58c236bd9eb028d1568c8c6fc50f4f7344b662b2783, 0x475551e63507bdabfb2606f5665a1fe348cc0837280eb9eba8d307dadb773e1d
- Link: HOLD, 1 source flags this URL, no corroboration. Receipts 0x29f1f5148b889b25ad4e5321dfa65419437a19c073ebe02a9b5e83b01afcf82a, 0x6880ca27c7b604c99754418977699b99b69788913df9437a572766939f2aee21

## Run 3 — detailed per-leg run, ~06:15 WAT — $0.08
- Price: HOLD, 2/3 answered, no quorum. TxLens $59,051.73 (receipt 0x507dc92e1e559aee34f48a0134a67c035b0562c0f3c1c9753eed7c09dbb3c450), CoinGecko $59,052 (receipt 0x767e329b12fdf78c37b38616c6b70ba32225a1387db410d72a9523b925bd2fd9), spread 0.00046%. Kraken failed HTTP 402.
- Sanctions: ALLOW. No match on any list, case variants checked. OFAC exact-case variant failed HTTP 402, OFAC lowercase CLEAR (0xaa5cf8f80324037a8b2f89c24560ff1bd9b4539a4d2cd01a63f5e206f0f0921b), UN CLEAR (0xc07994cffa3896454e34dc55fa19f97708671214d5525ce5008b2b0f13c71fa5), UN lowercase CLEAR (0x5e1a3b476200bee5fa4783ca30e86c0314b46ccc38a7b33f693ff37d3d190b51), Counterproof CLEAR (0x144aeb447ecbe563569ae76fdc25ab9753d3d189fd960c9c9771e729fbe22267). Name-only screening, not full KYC.
- Link: HOLD, 1 source could not assess, cannot clear. Preflight CLEAN verdict=Safe (0xbb0fa7171dae87fd1ebfe93fa7c34bbd0e9de2db4ba9e39e4a63165b3a1bf3e7), NetWire CLEAN safe=true risk=no_indicators_found (0x8880d1c48354c2af6d2bdab53910142ad2c8b63bf7c650e8af3e1f486ea3eadc), URLSentinel FAILED HTTP 402.

## Runs 4–5 — link-only retries, ~06:20 WAT — $0.02 each
- Try 1: HOLD, 1 source flags, no corroboration. Preflight FAILED HTTP 402, URLSentinel FLAG "suspicious" (0xdc8037888fd2d1f34782e1d7ca149709ab9fda67857144e6081a979f31bb9ff4), NetWire CLEAN safe=true (0x7d01f58b80edcb3b43b3b6770760da111f20c60085b4ab9473fef805bc3c578d).
- Try 2: HOLD, 1 source could not assess. Preflight CLEAN Safe (0xc642654cc29f2c494e4ab5a397373cadeb77b5a56b694c1efa61a136f5f8ab71), URLSentinel FAILED HTTP 402, NetWire CLEAN safe=true (0xa666797bce710100758e54b2ebe22307b2cc3d168256822ded456da1a008815f).

## Interpretation
- URLSentinel is the only voter ever to flag siemens.com, and it did so once in three attempts, failing 402 on the others. Preflight and NetWire were CLEAN on every attempt they answered. That reads as a flaky / false-positive-prone voter on this URL, not a corroborated risk signal.
- The HTTP 402s across Kraken, OFAC (one variant), Counterproof (run 1–2), URLSentinel and Preflight (one try each) are transient miner settlement failures, the same pattern as the Nov 11 stablecoin runs that cleared on retry. They are why the guard holds instead of allowing.
- Tacitum comparison still owed: Tolu's verdict and receipts for the same supplier have not been shared yet. Ask him for them side by side.

## Tacitum offer noted
Tolu offered tgp-guard use of the Tacitum adverse-media miner for the news side of preflight: NEWS_SEARCH_GENERAL, miner 7314402, $0.01/call, https://anjoman.ai/dashboard/explore/miners/tacitum-adverse-media. Also offered to run any counterparty through Tacitum's private/viewing-key flow and send the memo, receipts and auditor verification. Not yet tested or wired in. Next step is to ask for the call shape / an example query, and for his Siemens verdict first.

Logs: /tmp/siemens-preflight-2026-11-22.log, /tmp/siemens-preflight-retry-2026-11-22.log, /tmp/siemens-detail-2026-11-22.log, /tmp/siemens-link-retry-2026-11-22.log; preflight-log.jsonl entries 2026-11-22T06:12:41Z and retry.
