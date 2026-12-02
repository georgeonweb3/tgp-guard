# tgp-guard — verified third-party use log

Sprint #2, Telegraph Hackathon Season II (final Dec 1, 2026 23:59 UTC). Workstream 1: offer free live preflight checks to other Telegraph builders in the Discord #hackers channel; every run is real (paid x402 answers on Sepolia test USDC, burner wallet only, max $0.01 per payment) and logged here with its receipt hash(es).

Offer posted: **not yet — draft only.** The #hackers post still needs the parent agent's browser to publish (see `discord-offer-draft.md` for the exact text). Third-party takers so far: **0**.

## The offer (as drafted 2026-11-12)

> Hey hackers — quick offer while I'm building tgp-guard, a preflight guard for agents on Telegraph: I'll run a free live check on anything you're about to touch.
>
> Drop a contract address, a link, or a counterparty name in this thread and I'll run the real guard on it — sanctions screen (OFAC / UN / EU / UK via Counterproof), link safety, or contract audit — and post the verdict + the on-chain receipt hash back here.
>
> Costs you nothing. It runs on Sepolia test USDC, ~$0.06–0.09 of test funds per full preflight, paid from my burner. No wallet connect, no sign-up, no DM needed — just reply here.
>
> Demo: https://georgeonweb3.github.io/tgp-guard/

## Third-party runs

| # | Who | What was checked | Verdict | Receipt hash(es) | Thread reply |
|---|-----|------------------|---------|------------------|--------------|
| 1 | **Sadiq (Counterproof, spoon / impostor67)** — requested by DM 2026-11-15 12:28 WAT | Sanctions screen: "Lazarus Group" (OFAC SDN / UN Consolidated / Counterproof) — Sadiq's target was the Ronin-bridge wallet 0x098B716B8Aaf21512996dC57EB0615e2383E2f96, OFAC-listed | **BLOCK** — listed on: OFAC SDN | `0x160dd86afb716d42c7c0d0f94dc7409a90f81298ccc40103d2dfce8f6334080b`, `0x62639a11cca68b48c58fc22440431f32b3b2fa35648ab42ee383938a951d7649`, `0x9c3ba486c93132d9e3d1b63d5d9452b5663a45c406aa5e95e08bb6930d8f2b1b` | DM reply SENT 12:34 WAT with verdict + all 3 receipts, https://discord.com/channels/@me/1568831078465282058 |

*First real third-party run: 2026-11-15 ~12:30 WAT, 3 paid answers, ~$0.03 test USDC. Command: `node preflight.mjs --counterparty "Lazarus Group"`. Raw logs: `evidence/preflight-log.jsonl`, `evidence/screen-log.jsonl`. Note: the guard screens the NAME "Lazarus Group" (name-based); the wallet address was verified independently against the OFAC SDN record (added 14 Apr 2022, LAZARUS GROUP, DPRK3) — the BLOCK and the address agree. Sadiq asked for the receipt hashes so he can confirm the sanctions answer on Counterproof's side.*

## Self-test (NOT third-party use — pipeline readiness check only)

Run 2026-11-12 10:30 UTC by Muse (subagent) to verify the pipeline works before real replies arrive. Command: `node preflight.mjs --counterparty "Maple Street Coffee Roasters" --url https://georgeonweb3.github.io/tgp-guard/`. Raw logs: `evidence/preflight-log.jsonl`, `evidence/screen-log.jsonl`, `evidence/url-log.jsonl`.

| # | Who | What was checked | Verdict | Receipt hash(es) | Thread reply |
|---|-----|------------------|---------|------------------|--------------|
| S1 | **SELF-TEST** (Muse, not a third party) | Sanctions screen: "Maple Street Coffee Roasters" (OFAC SDN / UN Consolidated / Counterproof) | **ALLOW** — no match on any list | `0xccad7c6f645657365730b18cfef916ff2992a7795429689b9b1885dc9aa20758`, `0xd1a672565db982693749b158e4d834583ba581ef8b16f5e580445d51e014c3e0`, `0xa5e9c263f2e44cc3e57703741285e6c45e2eed65ad00278fd9154eb6118189a2` | n/a (self-test) |
| S1 | **SELF-TEST** (Muse, not a third party) | Link check: https://georgeonweb3.github.io/tgp-guard/ (Preflight / URLSentinel / NetWire) | **ALLOW** — no flags from 3/3 sources | `0xf030afe53ea3a0b52151175503f59a602089eb4b4e2caa83fafcaf50c42a65b9`, `0x864813a13e297bfa7e498c2f2236d5cbc93577e0ba966903edbcc847194644b2`, `0x22cfb15ca281605657692f63ba65af6ce24b8decdf1aef6714981d240da92910` | n/a (self-test) |

Overall self-test: **PREFLIGHT: ALLOW**, 6 paid answers, ~$0.06 test USDC.

## Unsolicited samples (NOT third-party use — unrequested demos, 2026-11-15)

Run by Muse on George's "Do both" instruction (2026-11-15 ~12:00 WAT) as show-don't-ask demos on rivals' own public artifacts. Nobody asked for these. They must NOT be counted as third-party use or adoption. Raw logs: `evidence/preflight-log.jsonl`.

| # | Target (whose artifact) | What was checked | Verdict | Receipt hash(es) | Thread reply |
|---|------------------------|------------------|---------|------------------|--------------|
| U1 | vetted's PEPE example memo (https://vetted-8olr.onrender.com/m/2026-11-10-ce5fbfda-2fd) | Contract audit: PEPE 0x69825081… on ethereum (GoPlus + Sourcify) | **ALLOW** — no critical risk flags; owner controls present (pausable transfers, blacklist, anti-whale limits — common on established tokens, not blocking) | `0x4739831dd34a6b5289ff7c39dfac15e263245e5e38a5efd6c46d9cc24ea45269`, `0x564c158ddf2e9e8486da3b8fcfa83e71608e548198dc5d842538c6c82b027237` | not posted yet |
| U1 | vetted's PEPE example memo | Link check: vetted memo URL (Preflight / URLSentinel / NetWire) | **ALLOW** — no flags from 3/3 sources | `0x9fb92dc3273cf7a86dca83686738a5bb1d218aebc2d95b21a00abcdc9c488f63`, `0x037a812e70efeea51c5c094e33583b5cf26f4551fde0f5633704f61623f45cbb`, `0xdd77167b3ae5281baa478bcc6e3d8325f91b3bcfe2f384d52d5a466ca3d17943` | not posted yet |
| U1 | vetted's PEPE example memo | Price check: pepe | **HOLD** — price miner only covers bitcoin, ethereum, solana; PEPE not priceable | (no paid answers — leg rejected before purchase) | not posted yet |
| U1 overall | | | **PREFLIGHT: HOLD** (fail-closed on the unpriceable leg), 5 paid answers, ~$0.05 test USDC | | |
| U2 | Listings Desk demo (https://leaderlight.vercel.app/) + sanctions name | Link check: Leaderlight demo URL | **ALLOW** — no flags from 3/3 sources | `0xf74d8f132690422cf4056f11338227776d25cc679a7592f9c42de49edb4ed448`, `0x430a36d8fd6a50119a0ef85adf0360837cb8fba2c65685a9b7016242fcaa63c4`, `0xca8b1a5ccd935d248d3bcb0b56344e58e7c60ce3b09cb6f2f8eb94cf175d0143` | not posted yet |
| U2 | Listings Desk demo + sanctions name | Sanctions screen: "Viktor Bout" (OFAC SDN / UN Consolidated / Counterproof) | **HOLD** — Counterproof REVIEW (possible near-match); OFAC/UN lists clear — human review before acting | `0x34f6f56e21bf052af5ca96d97c1ce1e282241931153bf9660d13da1a8e9cb66d`, `0x721490b3515a4d1f041cc6a9d8ac218552eb0fd527fd94ac8ff0a9165990e0ab`, `0xa6f1a736b4f11bbd6840c39b547462adc6e1d6e54f136cb38ca923b7a87ad703` | not posted yet |
| U2 overall | | | **PREFLIGHT: HOLD** (fail-closed on the Counterproof REVIEW), 6 paid answers, ~$0.06 test USDC | | |

Note on U2: the OFAC/UN legs returned clear on exact-name match for "Viktor Bout" while Counterproof flagged a REVIEW near-match. The HOLD is the correct fail-closed outcome and shows the second-opinion path working, but the exact-name-only screening limitation stands (already documented on the demo page).

## Update 2026-12-02 — Sadiq and TOLU replies worked, PYTHON cross-test

- **Sadiq (spoon), reply received 2026-11-24 10:08 WAT:** Counterproof fixed the bare-surname miss ("Laden" now returns REVIEW asking for a full name instead of CLEAR; common surnames still clear). Sadiq asked for the Lazarus wallet address to confirm the block on Counterproof's side. **Answered 2026-12-02 10:08 WAT** (https://discord.com/channels/@me/1568831078465282058/1577612329804365855): address 0x098B716B8Aaf21512996dC57EB0615e2383E2f96 + the three 2026-11-15 receipts; Laden re-test promised. Independent confirmation on tgp-guard's side, 2026-12-02: the new OFAC SDN wallet leg BLOCKs that address (SDN entry 27307, Lazarus Group) — see evidence/crosstest-2026-12-02-wallet-screens.txt. Sadiq's Counterproof-side confirmation still pending his reply.
- **TOLUweb3, reply received 2026-11-23 17:27 WAT:** full Siemens viewing-key cross-run — private run, 6/6 receipts verified, sanctions no match on two screens (Counterproof 0xaaee5c79… + registry checks); his own miner's false CLEAR corrected to FLAG ("Siemens AG" finds 8 adverse items from 6 sources). Verdicts agree with tgp-guard's Siemens run on sanctions; neither side fully clean (tgp-guard held on an uncorroborated URL flag, his on news). **Answered 2026-12-02 10:30 WAT** (https://discord.com/channels/@me/1571484900891037716/1577617831955013686): loop closed, run logged here as a genuine third-party cross-test, his miner (tacitum-adverse-media, registration id 5307) being tested with "Siemens AG" as invited.
- **PYTHON, cross-test offer 2026-12-02 00:40 WAT in #hackathon; case received 10:36 WAT:** "Brightline Data Services" + Solana wallet 6wjqWWra8ombzaw6VHrG5xpQ972jCYF6bbHiFCbWmr4U (OFAC SDN entry 58287). Verified at OFAC's SDN_ADVANCED.XML: wallet listed (SHPS / Shelbit Exchange), name clean. tgp-guard's name-only screening would have missed it; the OFAC SDN wallet leg shipped the same day and BLOCKs it. Full write-up: evidence/crosstest-2026-12-02-python-brightline.md. PYTHON's miners (touchstone-checked 6256, touchstone-validators 6307) being run in return; results to be posted in #hackathon.
