# Telegraph Hackathon Season II — tgp-guard vs the field

Comparison date: **2026-11-12** (Season II runs 1 Nov – 1 Dec 2026; final submission **Dec 1, 23:59 UTC**).
Prize context (official rules, hackathon.telegraphprotocol.com/rules): **$10,000 total — $7,000 main competition, $3,000 reserved for separate December challenges. Apps & Agents track: $3,000.** Every Apps entry must be real, working and independently testable, and must make at least one genuinely autonomous machine-to-machine purchase through Telegraph, then use the intelligence for a meaningful task.

## Method

Same approach as the Hermes comparison: read each entry's repo, live app, demo video and docs; rank on verified evidence, not claims. Re-verified on 2026-11-12:

- Live apps opened and read: Counterproof, Praman Desk, Receipts Desk, tgp-guard demo page (all returned live content).
- Repos read via `gh` (README + recent commits): PulseGuard, DiligenceDesk, KYA Gateway, Veritexagent, Receipts Desk, por-attest, Praman Desk, Oracle Arena, Counterproof adapter.
- KYA Gateway's hosted demo returned **HTTP 403** to the text fetcher — not confirmed live or dead from here; recorded as unverified, not as dead.
- PulseGuard's demo host failed DNS/connection — recorded as dead.
- anjoman.ai listings are login-gated and not enumerable from the public web; tgp-guard's own listing is "In review" there.
- Four entries (vetted, Listings Desk, Countersign, TOLUweb3) have **no public repo or app URL findable on the open web**; what is known about them comes from the Telegraph Discord #showcase read on 2026-11-11. They are ranked on that basis and flagged as such — if their public links surface at the Nov 20 community showcase, re-rank them.

The field is still open: entries can appear or improve until Dec 1, and the Nov 20 community showcase will surface more. This is a snapshot, not a final table.

## The baseline: tgp-guard (George Agbe)

- Pre-flight guard for autonomous agents. Buys independent Telegraph checks (price TxLens/CoinGecko/Kraken; sanctions OFAC SDN + UN; link scan URL Sentinel/NetWire; contract audit GoPlus/Sourcify), returns ALLOW / HOLD / BLOCK with a receipt per check. Settles Sepolia test USDC, $0.01 per payment, escrow-credited on failure.
- Missions 14 (primary) + 01 + 02, each with its own live-tested flow: full preflight ALLOW, 9 paid answers, ~$0.09; pre-swap check ALLOW, 8 paid answers, ~$0.08; stablecoin acceptance ALLOW, 6 paid answers, ~$0.06 (USDT reserve attestation bought from por-attest miner 27741).
- Link-scan voter fix shipped live; Counterproof miner 731002 wired in as a second sanctions opinion, with a documented live disagreement (OFAC-listed "Laden" BLOCK vs Counterproof CLEAR).
- Demo page with replayable real runs: https://georgeonweb3.github.io/tgp-guard/ (re-verified live 2026-11-12). Repo: https://github.com/georgeonweb3/tgp-guard. Demo video 2:23. #showcase thread live. anjoman.ai listing submitted, "In review". X updates #1 and #2 both reposted by @Telegraphprotoc.

## Ranked table — Apps & Agents track

| # | Entry | Builder | Missions | Live product? | Real paid Telegraph calls w/ receipts? | Demo video? | Docs? | Verdict vs tgp-guard |
|---|---|---|---|---|---|---|---|---|
| 1 | vetted | unknown | 01 + 14 | Yes — Telegram bot @VettedCheckingBot + web app | Yes — paid Sepolia receipt | Unknown | Unknown | **STRONGER** |
| 2 | **tgp-guard** | **George Agbe** | **14 / 01 / 02** | **Yes — demo page, replayable runs** | **Yes — 9 + 8 + 6 paid answers, receipts in repo** | **Yes, 2:23** | **Yes — README, SUBMISSION.md, run logs** | **baseline** |
| 3 | Counterproof | Sadiq | 01 / 04 / 08 + Miner | Yes — app verified live today | Yes — miner #5138 ranked #1; app buys second opinions | Yes | Yes | **COMPARABLE** |
| 4 | Praman Desk | antikunpiece | app + Miner #5186 | Yes — app verified live today | Yes — live intents at $0.01; 57 signed eval rows | Unknown | Yes — extensive | **COMPARABLE** |
| 5 | Receipts Desk | jey | 01 / 04 (diligence + flight refund) | Yes — app verified live today | Yes — 29 paid calls | Yes — real paid run on X | Yes — README, 69 tests | **COMPARABLE** (just behind) |
| 6 | KYA Gateway | superirale | 07 | Claimed hosted demo; fetch returned 403, unverified | One real paid purchase (Nov 8, SETTLED) + one unpaid probe | None found | Yes — best in field (PRD, judge runbook, integration log) | **WEAKER** |
| 7 | DiligenceDesk | srihariakula | 04 Legal | No — repo only, no hosted demo | None evidenced publicly; README admits "what is real vs stand-in" | None found | Yes — README only | **WEAKER** |
| 8 | Countersign | Anthony | unknown | Claimed live app + repo; no public URL found | 6 paid calls → REVIEW (per #showcase) | Unknown | Unknown | **WEAKER** |
| 9 | Listings Desk | maahin | 01 | No public surface found; 3 miners | "Live with paid Telegraph chains" (per #showcase) | Unknown | Unknown | **WEAKER** |
| 10 | Oracle Arena | Sarah | 10 + 07 | GitHub Pages live, but README calls it an "interactive concept mockup" | None evidenced; daemon feed it reads is free | None found | README only | **WEAKER** |
| 11 | Veritexagent | faiqali-max | unknown | No — repo only | None evidenced | None found | Title-only README | **WEAKER** |
| 12 | AlphaPulse Swarm | unknown | unknown | No public surface found | None evidenced | None found | Repo only (per #showcase) | **WEAKER** |
| — | TOLUweb3 | TOLUweb3 | 03 (privacy) | No — pitch stage | None | None | None | **Not an entry yet** |
| — | PulseGuard | UtkuBuba | preflight (S1-era) | Demo host dead (DNS/connection refused) | Season I-era; no S2 activity (repo untouched since Sep 6) | Unknown | README | **Not a Season II entry** |

## Verdicts per rival

**vetted — STRONGER.** The one entry that can beat tgp-guard. It is the Mission 01 worked example made real: an autonomous listings desk returning a signed listing risk memo with a cost line, plus a revenue mechanic tgp-guard has no equivalent of — signed memos sold via x402 at $0.25, ~40s per memo, PEPE example scored 81/100, paid Sepolia receipt. Caveat: all of this is Discord-#showcase evidence; no public repo or app URL could be found on the open web to re-verify, so its lead rests on claims the judges can check in Discord but I could not check here. If its public surface stays invisible, judges may discount it for testability.

**Counterproof — COMPARABLE.** The closest direct rival and the strongest single-lane entry. Its app (verified live today) is more polished and interactive than tgp-guard's demo page: sanctions + ownership + wallet screening, sealed SHA-256 audit packs, watchlist, in-browser pack verifier. Its sanctions miner #5138 is ranked #1, and it ships an npm package (counterproof-mcp) plus a video. Why not stronger: it is one check class deep (sanctions) where tgp-guard is four checks wide with three mission flows; and its app's Telegraph purchases are second-opinion calls, not the core flow. Honest read: tied with tgp-guard on evidence, ahead on polish, behind on breadth.

**Praman Desk — COMPARABLE.** The broadest infrastructure in the field: live app (verified today, full vendor-verification form + 1-click agent spend simulation), its own Diamond miner #5186 across 7 intents, 57 signed evaluation rows across 8 intents, commits as recent as Nov 11 including stress benchmarks. Why not stronger: its flagship `verifyVendorPrimary` does NOT sanctions-screen (flagged by Sadiq) — a genuine hole in a compliance desk — and its scope is so broad (miner + evaluator + app + procurement) that it invites Ahmed Ali's "spreading the same functionality across labels" discount. Also no demo video found.

**Receipts Desk — COMPARABLE, a notch behind tgp-guard.** Live app verified today, clean and focused (sanctions diligence pack + flight refund claim), demo video of a real paid run on X, 69 tests, 29 paid calls. Why behind: 13 of those 29 paid calls returned HTTP 500 and were still charged — an honest but real reliability mark against it — and it has no replayable-receipts demo page and no official Telegraph amplification. Two use cases, both real; less evidence per use case than tgp-guard's three flows.

**KYA Gateway — WEAKER.** Best documentation in the field (PRD, judge runbook, and a telegraph-integration.md that honestly separates observed from assumed), and a genuinely careful x402 implementation with per-call and daily caps and settlement verification. But the demonstrated usage is one real paid purchase (Nov 8, SETTLED) plus one unpaid probe; the merchant checkout in the demo is explicitly simulated; the repo is a single-day build (Nov 8) with no activity since; and its hosted demo returned 403 to the fetcher, so it could not be confirmed live. Docs are not a product. One more paid run and a working demo would move it up fast.

**DiligenceDesk — WEAKER.** Strong design on paper: autonomous KYB agent buying four intents (registry, sanctions, filings, document authenticity), GO / REVIEW / STOP verdicts, signed packs, spend panel, budget guards, and the same fail-closed instinct as tgp-guard ("missing data never turns into a false GO"). But it is a single-day repo (all commits Oct 23, nothing since), no hosted demo, no video, and no public evidence of a live paid call — its own README frames the spend panel as showing "what is real vs stand-in". A judge has nothing to click.

**Countersign — WEAKER.** Per the #showcase read it is live with a repo and 6 paid calls ending in REVIEW, which is real but thin next to tgp-guard's 23 paid answers across three flows. No public repo or app URL could be found to re-verify anything, and web search for it returns a different Countersign (an AssemblyAI voice-agent hackathon entry) — do not conflate the two.

**Listings Desk — WEAKER.** Three miners for Mission 01 and "live with paid Telegraph chains" per #showcase, but no public repo or app surface found, and it was still wiring its live flow on Nov 11. It may also be a Miners-track entry rather than Apps & Agents, which would put it in a different prize pool entirely. Unverifiable as an Apps entry from the public web.

**Oracle Arena — WEAKER.** Live GitHub Pages site, but its own README describes the main artifact as an "interactive concept mockup" (a Claude artifact), last commit Nov 5, no paid Telegraph calls evidenced anywhere. The Telegraph daemon feed it visualises is free to read, so the core "agents buying intelligence" claim is unproven. Pixel-art presentation is charming; it is not a working purchase flow.

**Veritexagent — WEAKER.** A text-and-facts verification agent whose entire public footprint is a repo with a title-only README (created Sep 7, last touched Oct 22). No demo, no missions stated, no evidence of a paid call. Barely an entry on current evidence.

**AlphaPulse Swarm — WEAKER.** Repo-only per the #showcase read, and no repo by that name surfaces in GitHub search. Nothing verifiable from the public web.

**TOLUweb3 — not an entry yet.** Pitch-stage privacy-focused counterparty-assessment agent (Mission 03). No repo, app or paid calls. The one entry whose *idea* matters to tgp-guard: privacy/viewing-key framing is the single story gap in tgp-guard's pitch (see below). If TOLUweb3 ships, it competes on narrative, not on evidence — yet.

**PulseGuard — not a Season II entry.** The closest conceptual rival (EVM transaction preflight from live balance/price/gas miners) — but the repo was created and last touched Sep 6, 2026 (Season I), and its demo host is dead. It is a stale Season I project, not part of this season's field. Worth knowing about only because a judge who remembers Season I might compare the two preflights; tgp-guard is the live one.

## Also in the field, different tracks (not direct rivals for the $3,000 Apps pool)

Miners and Evaluators compete per Intent, not against Apps entries. Notable: **ChainSight (#302, Bsh54)** — one miner serving 113 intents; **OathCast (fexx301)** — weather miner, S2 work; **AndradeClaudio** — CODE_REVIEW crash test (63% vs 2% of planted bugs explained); **joeljose/telegraph-evalpool** and **Ritapossible/AdversarialEval** — evaluator track; **sadiqkhzn/counterproof-sanctions-adapter** — evaluation adapter for SANCTIONS_SCREENING_MATCH; **Praman's miner #5186** and **Counterproof's miner #5138** also compete here. tgp-guard *buys* from these miners, so their strength helps it rather than threatening it.

## Honest overall read

**tgp-guard realistically stands top 3 in Apps & Agents, most likely top 2 on demonstrated live evidence.** Only vetted is ahead of it, and vetted's lead is on paper (Discord-only evidence, no public surface I could re-verify). On evidence a judge can check from the public web without Discord access, tgp-guard is arguably the strongest entry in the field: the only one with a public page replaying real paid runs with receipt hashes, the only one with three mission flows each live-tested, and the only one with two official @Telegraphprotoc reposts.

**Real edges:**
- Only public replayable demo of real paid runs (receipt hashes on the page, "nothing here is simulated").
- Breadth with proof: 4 check classes, 3 mission flows, 23 paid answers across them — the multi-mission claim survives Ahmed Ali's discount because each mission has its own working use case.
- Honest limitations documented on the demo page itself (Counterproof-only HOLD path untested, exact-name-only screening) — judges explicitly reward this; most rivals hide their gaps.
- Ecosystem play: tgp-guard *buys* from rivals' miners (Counterproof 731002, por-attest 27741) and credits them, which reads as a network citizen, not a solo demo.
- Official amplification: two @Telegraphprotoc reposts; organic reach counts in judging.

**Real gaps:**
- No interactive app. Counterproof, Praman and Receipts Desk all let a judge type something in and get an answer; tgp-guard's demo is a replay page, and testing it means cloning a repo and funding a burner wallet. That is the single biggest testability gap.
- No revenue or adoption mechanic. vetted sells memos at $0.25; the rules count "verified third-party use, retention, integrations, or independently funded customer activity" under adoption, and tgp-guard has none yet.
- The privacy story is missing. TOLUweb3's pitch (verify counterparties without exposing your book) is the one framing tgp-guard doesn't answer; its checks send counterparty names and URLs in the clear.
- One documented limitation still open: the Counterproof-only-hit HOLD path is code-reviewed but never live-tested.
- anjoman.ai listing still "In review" — not publicly discoverable there yet.

## Highest-leverage improvements before Dec 1

1. **Make the demo interactive.** Put a working form on the demo page that runs a real preflight in the browser (or at least a guided one-click run against the live flow) so a judge can test without cloning. This closes the biggest gap vs Counterproof/Praman/Receipts Desk and is the one change most likely to move tgp-guard from top 3 to top 1.
2. **Close the Counterproof-only HOLD path live.** Find an EU/UK-only listed name, run it, record the HOLD. It removes the only "honest limitation" left on the demo page and proves the second-opinion path end to end.
3. **Add one privacy line to the story + get the anjoman listing public.** A short note (checks run on minimal inputs; no wallet, book or history exposed) answers TOLUweb3's framing without building anything new, and an approved anjoman listing makes the entry discoverable where judges browse. Pair with the already-scheduled update #3 post and one more build-in-public update before the Nov 20 community showcase.

## Caveats

- Snapshot as of 2026-11-12. The field can change until Dec 1; the Nov 20 community showcase is the next likely moment new entries surface. Re-run this comparison after Nov 20.
- Discord-only entries (vetted, Listings Desk, Countersign, TOLUweb3) are ranked on the 2026-11-11 #showcase read, not on independently re-verified public evidence. If their public links appear, re-rank.
- Miner/evaluator entries are listed separately because they compete in different tracks.

## Addendum — Discord #showcase read, 2026-11-12 ~10:50 WAT

12 threads in #showcase (11 live entry threads + 1 duplicate Listings Desk repost). Two changes to the ranking above:

- **NEW ENTRY: Telegraph Purse (Cipoklean, Mission 09)** — posted Thu Nov 12, 07:47 WAT. Repo https://github.com/cipoklean/telegraph-purse, Sepolia testnet only. No live app, demo video or docs link in the first message; 0 messages. **WEAKER** — repo-only, unverified live. Worth tracking, not a threat on current evidence.
- **vetted DOES have a public live app after all:** https://vetted-8olr.onrender.com/ (example memo https://vetted-8olr.onrender.com/m/2026-11-10-ce5fbfda-2fd), plus Telegram @VettedCheckingBot and X thread https://x.com/manzybuilds/status/2120054603828129895. Still no repo link. This strengthens its #1 position slightly (live app now verifiable), but does not change the order: vetted stays #1, tgp-guard #2.
- **Countersign live link confirmed:** https://countersign.ink/app.html (repo https://github.com/ANThonyRix/Countersign). Still ranked WEAKER on thin evidence.
- **Listings Desk is the most active thread** (26 messages, 4 🔥; Leaderlight demo https://leaderlight.vercel.app/ added Nov 11). Activity is not judging, but it is the organic-reach leader in the forum. Next: Counterproof, 15 messages.
- **No final submission form is open yet** (#h2-start-here: "The final submission form opens later"). Nov 14 first integration checkpoint, Dec 1 final deadline, confirmed in #announcements.

## Addendum 2 — New entry, 2026-11-12 ~11:25 WAT

- **NEW ENTRY: Gainsay · Pecos · Assize (onlyonenftking)** — "H2 build log" posted Nov 12, 10:19 WAT, tagged all three tracks. One builder across Apps (Gainsay: checks Polymarket resolution proposals against final sports scores bought through Telegraph), Providers (Pecos: ERCOT electricity-price miner), Evaluators (Assize: keyless truth sources + Verdict comparator id 359).
- Evidence: live Railway apps (gainsay, pecos-app, assize, verdict-hub), repos github.com/nftkingiii/gainsay and /verdict, two Sepolia paid-call receipts ($0.01 via miner 7331, Timberwolves 117–Rockets 107 verdict "Holds" matching Polymarket; ERCOT HB_WEST $98.50/MWh). Both receipts are the author's own test purchases, not outside usage.
- Gaps: no demo video, no docs, no numbered missions claimed, no replies/reactions yet, and the Evaluators track is partly blocked (7 comparator families pending since Nov 3, open questions to Ahmed Ali unanswered in-thread).
- **Verdict: COMPARABLE, behind tgp-guard.** Real working product with live apps and receipts — stronger than the repo-only entries — but mid-build, no video, no mission framing, no traction. Does not change the order: vetted #1, tgp-guard #2.
