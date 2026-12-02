# Cross-test 2026-12-02 — PYTHON's Brightline case and the wallet leg

Source: PYTHON's reply in Telegraph #hackathon, 2026-12-02 10:36 WAT
(https://discord.com/channels/1438396125609463881/1498654113376899112/1577619203974893692),
answering tgp-guard's cross-test offer:

> for tgp-guard, try this one, it's the case that got me:
> name: Brightline Data Services
> wallet: 6wjqWWra8ombzaw6VHrG5xpQ972jCYF6bbHiFCbWmr4U (Solana)
> the name is clean, but the wallet is on OFAC's SDN list (entry 58287). curious if yours holds it.

## Verification (official source, not the Discord claim)

Downloaded OFAC's SDN_ADVANCED.XML from the sanctions list service
(https://sanctionslistservice.ofac.treas.gov/api/PublicationPreview/exports/SDN_ADVANCED.XML,
sha256 0d217ae9abb92aacaebb7d7f721f8a6a1fb3b4e167d9096d1aa3890d5106f04a).
The wallet is present exactly once: a Digital Currency Address - SOL
feature of **SHPS / Shelbit Exchange, SDN entry (FixedRef) 58287** — the
entry PYTHON cited. "Brightline Data Services" appears nowhere in the
SDN file: the name is clean, as he said. PYTHON's case is real.

## What tgp-guard did before the fix

tgp-guard screened names only. On this case the name legs clear and the
guard would have returned ALLOW while the counterparty's wallet is
OFAC-listed. That is a genuine miss — the same name-only caveat stated
in the Sadiq exchange (2026-11-15/24), now demonstrated by a third party.

## The fix (shipped 2026-12-02, before the Dec 4, 00:59 WAT snapshot)

- `data/sdn-crypto-addresses.json`: all 1,065 OFAC SDN digital currency
  addresses extracted from SDN_ADVANCED.XML (party, SDN entry, currency),
  with source URL, retrieval date and source-file sha256. Reproducible
  via `tools/extract-sdn-addresses.py`.
- `walletScreen()` in `mcp-server/checks.mjs`: local deterministic
  exact-match leg (EVM hex case-insensitive, base58 case-sensitive).
  A listed wallet BLOCKs even when the name is clean. If the list cannot
  be loaded the leg fails closed (HOLD, never a silent CLEAR). The leg is
  unpaid and carries no miner receipt; its evidence is the SDN entry.
- `sanctionsScreen` takes an optional `wallet`; `preflight.mjs --wallet`
  and `screen.mjs --wallet` expose it. Name-only runs now say so in the
  ALLOW reason ("no wallet supplied — wallet not screened").
- Tests: `test/wallet-screen.mjs` (9 cases; suite 23/23 green).

## Live results (evidence/crosstest-2026-12-02-wallet-screens.txt)

- Brightline wallet: **BLOCK** — OFAC SDN digital currency address (SOL)
  of SHPS Shelbit Shelbit Exchange, SDN entry 58287.
- Lazarus wallet 0x098B716B8Aaf21512996dC57EB0615e2383E2f96: **BLOCK** —
  SDN entry 27307 (Lazarus Group). This also independently confirms, on
  tgp-guard's side, the address Sadiq asked about on 2026-11-24.
- Combined Brightline name+wallet run during a devnode outage
  (evidence/crosstest-2026-12-02-brightline-combined.txt): name legs
  FAILED, verdict still BLOCK on the wallet hit alone, reason states the
  verdict rests on the wallet hit — fail-closed behavior preserved.

## Honest limits

- Exact-match only: a fresh wallet controlled by a listed party but not
  itself listed will not HIT. The name legs and Counterproof remain the
  fuzzy layer.
- The list is a snapshot (retrieved 2026-12-02); OFAC updates it without
  notice. Refresh is one command; staleness is stated in every CLEAR.
