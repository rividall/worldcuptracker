# football-data.org v4 API Integration Analysis

**Date:** 2026-07-03
**Analyzed:** [football-data.org](https://www.football-data.org) REST API v4 (external API, not a package — same analysis treatment)
**License:** Free tier (personal token), 10 requests/minute
**For:** Phase 1 — Data foundation

---

## Executive Summary

**Recommendation:** YES — sole data source for the app.

The v4 API covers the 2026 World Cup completely (competition code `WC`, season 2026): group standings for all 12 groups and all 104 matches including the full knockout tree. Verified live on 2026-07-03 with the project's token. The free tier's 10 req/min limit is irrelevant at our 2 requests/hour sync cadence. The one real limitation: the API does not expose explicit bracket adjacency (which R32 match feeds which R16 match), so bracket structure must be derived (see §5).

---

## 1. Endpoints Used

Base URL: `https://api.football-data.org/v4`
Auth: HTTP header `X-Auth-Token: <token>` (env `FOOTBALL_DATA_API_KEY`)

| Endpoint | Purpose | Calls per sync |
|----------|---------|----------------|
| `GET /competitions/WC/standings` | Group tables A–L | 1 |
| `GET /competitions/WC/matches` | All 104 matches, all stages | 1 |
| `GET /competitions/WC/scorers?limit=100` | Top scorers (goals, **assists**, penalties) — powers the My Team tab | 1 |

**Scorers note (added 2026-07-03):** the `/scorers` endpoint *is* available on the free tier and returns goals, assists, penalties, and matches played per player. It's **tournament-aggregate only** — the per-match `goals`/`bookings` arrays are `null` on the free tier, so we cannot show who scored in a specific match. `assists`/`penalties` are inconsistently populated by the provider. Stored in the `scorers` table, rebuilt each sync.

---

## 2. Verified Response Shapes (live probe 2026-07-03)

### Standings
```json
{
  "season": {"id": 2398, "startDate": "2026-06-11", "endDate": "2026-07-19"},
  "standings": [
    {
      "stage": "ALL", "type": "TOTAL", "group": "Group A",
      "table": [
        {
          "position": 1,
          "team": {"id": 769, "name": "Mexico", "tla": "MEX",
                   "crest": "https://crests.football-data.org/769.svg"},
          "playedGames": 3, "won": 3, "draw": 0, "lost": 0,
          "points": 9, "goalsFor": 6, "goalsAgainst": 2, "goalDifference": 4
        }
      ]
    }
  ]
}
```

### Matches
```json
{
  "matches": [
    {
      "id": 537417, "stage": "LAST_32", "group": null,
      "utcDate": "2026-06-28T19:00:00Z", "status": "FINISHED",
      "homeTeam": {"id": 774, "name": "South Africa", "tla": "RSA", "crest": "..."},
      "awayTeam": {"id": 828, "name": "Canada", "tla": "CAN", "crest": "..."},
      "score": {
        "winner": "AWAY_TEAM", "duration": "REGULAR",
        "fullTime": {"home": 0, "away": 1}, "halfTime": {"home": 0, "away": 0}
      },
      "lastUpdated": "2026-07-02T15:20:12Z"
    }
  ]
}
```

Facts verified against the live tournament:

- **Stages:** `GROUP_STAGE` (72), `LAST_32` (16), `LAST_16` (8), `QUARTER_FINALS` (4), `SEMI_FINALS` (2), `THIRD_PLACE` (1), `FINAL` (1) = 104 matches.
- **Statuses seen:** `FINISHED`, `TIMED`. Docs also define `SCHEDULED`, `IN_PLAY`, `PAUSED`, `POSTPONED`, `SUSPENDED`, `CANCELLED`. Treat `IN_PLAY`/`PAUSED` as live.
- **Group naming is inconsistent:** matches use `"GROUP_A"`, standings use `"Group A"`. Normalize both to the letter (`"A"`).
- **Unresolved knockout slots:** `homeTeam`/`awayTeam` objects present with all-null fields (`id: null`) until qualified. 11 of 32 knockout matches unresolved as of probe date.
- **Extra time / penalties:** `score.duration` ∈ `REGULAR` / `EXTRA_TIME` / `PENALTY_SHOOTOUT`; shootout adds `score.penalties: {home, away}`. `score.winner` (`HOME_TEAM`/`AWAY_TEAM`) is authoritative — use it, not the goal comparison.
- **⚠️ `fullTime` is unreliable for shootouts — use `regularTime + extraTime`:** for a `PENALTY_SHOOTOUT` match `score.fullTime` tries to fold in the shootout, but it does **not** reliably reconcile with the breakdown. Match 537415: `fullTime 4-5`, `regularTime 1-1`, `penalties 3-4` (4 = 1+3, consistent). Match 537428: `fullTime 3-5`, `regularTime 1-1`, `penalties 4-4` (3 ≠ 1+4 — inconsistent; naive `fullTime − penalties` gives a **negative** score). So we store **goals in play** as `regularTime + extraTime` when that breakdown exists (all ET/shootout matches carry it), falling back to `fullTime` for plain matches that don't. The shootout stays in `penalties_home/away`. See `app/services/sync.py:_sync_matches`.
- **`score.winner` can be `null` on a just-finished knockout match:** the feed sometimes reports `status: FINISHED` with `winner: null` and even an impossible penalty tie (537428: `penalties 4-4`) before it settles. We can't derive a winner from that, so `winner_team_id` stays null until the next sync after the provider finalizes it. The radial bracket must therefore **not** dim both teams when there's no winner (only dim the loser once a winner exists) — see `RadialBracket.tsx`.
- **Crests:** SVG URLs on `crests.football-data.org` — hotlink directly, don't proxy or store.

---

## 3. Rate Limits & Sync Design

Free tier: **10 requests/minute** (429 with `Retry-After` when exceeded). Our sync = 3 requests per run (standings + matches + scorers). Cadence is dynamic: hourly (`FETCH_INTERVAL_MINUTES=60`) normally, dropping to every `LIVE_FETCH_INTERVAL_MINUTES` (2) while a match is live/in-window. Worst case = 3 req every 2 min = ~90 req/hour, still far under the 600/hour the limit allows. Zero risk. Rules (also in CLAUDE.md): never call the API from request handlers; only the background sync task touches it; retry with backoff on failure.

---

## 4. Server Infrastructure Impact

None — no new container, port, or subdomain. Backend needs outbound HTTPS to `api.football-data.org` only.

---

## 5. Known Limitation: No Bracket Adjacency

The API does **not** say which match feeds which. Match IDs are *not* in bracket order (verified: R16 match 537377 receives winners of L32 matches 537423/537424, not an adjacent-ID pair).

**Derivation strategy (implemented in `app/services/bracket.py`):**
1. Primary — **link by winner**: if a finished match's `winner_team_id` appears as home/away in a later-round match, that's the feed link. Exact, and coverage grows as the tournament progresses.
2. Positions are assigned top-down from the FINAL (position 0): a parent at position *p* expects children at *2p* and *2p+1*; linked children take their slots, unlinked children fill remaining slots in **bracket-template order** (see below), falling back to ID order.
3. `THIRD_PLACE` is excluded from the tree (rendered as a satellite node).

**Bracket-template override (`bracket.BRACKET_ORDER`).** Winner-linking only reconstructs adjacency for rounds already *played*; for future rounds the API leaves teams null, so we order by match id — which assumes id order == bracket order. That holds for **QF, SF and FINAL** (their ids are in bracket order: QF `537383`/`537384` feed one semi, `537385`/`537386` the other). It is **false for the ROUND OF 16**, whose two middle pairs are numbered into the wrong quarters. Verified against the live QF team assignments (2026-07-04): QF `537383`←R16 `375,376`; `537384`←`379,380`; `537385`←`377,378`; `537386`←`381,382` — i.e. R16 `(379,380)` and `(377,378)` are transposed vs id order. So `BRACKET_ORDER` pins **only `LAST_16`**. Result: France & Spain in one half, Norway·England & Argentina in the other.

> **Correction (2026-07-04):** an earlier version also swapped the quarter-finals (`537384`↔`537385`). That was wrong — derived from reverse-engineering the R16→QF feeders *before* the QFs had real teams — and it crossed the halves (France drawn against the Norway/England winner in the semi). Once the QFs populated, the real feeders proved the QF ids never needed reordering. The QF override was removed; `LAST_16` remains.

Consequence: bracket geometry for fully-unresolved future rounds now follows the fixed template (correct halves) and self-corrects via winner-linking as rounds resolve.

---

## 5b. Champions League (league phase + two-legged ties), verified 2026-12-10

Probed live: `/competitions/CL/{standings,matches}` for the current season, and `?season=2025` / `?season=2024` for the two finished seasons in the new format. **The free tier serves past seasons.** That's how the real 2025/26 knockouts became the test fixture `backend/tests/fixtures/cl_2025_26_knockouts.json`.

- **Stages:** `LEAGUE_STAGE` (144 matches, matchdays 1–8), `PLAYOFFS` (16 = 8 ties), `LAST_16` (16), `QUARTER_FINALS` (8), `SEMI_FINALS` (4), `FINAL` (1, single match). No third-place match. The current season's feed lists **only the league phase** until the draws (season `endDate` 2027-01-27 for now).
- **Standings label quirk:** the current season's table has `group: "League phase"` (12 chars, which overflowed our old `varchar(2)`, hence migration 0003). **Finished seasons send `group: null`** for the same table, plus `HOME`/`AWAY` splits. The sync names an unlabelled `LEAGUE_STAGE` TOTAL table "League phase" (`sync.UNLABELLED_TABLE_NAMES`).
- **Legs:** every leg is its own match. Knockout `matchday` is the leg number (1/2), and the final has `matchday: null`. First legs get ids *k…k+7* and second legs *k+8…k+15*, in the same tie order (e.g. 552052 BEN–RMA ↔ 552060 RMA–BEN).
- **Per-leg `winner` says nothing about the tie.** Juventus–Galatasaray 2nd leg: `winner: HOME_TEAM` (3–2 a.e.t.), yet Juventus went out 5–7 on aggregate. Ties are derived in `app/services/ties.py`: aggregate goals in play (`regularTime + extraTime`, no away goals) → shootout at the end of the last leg → feed winner as a last resort.
- **Shootout scores:** the final (PSG–Arsenal) reports `fullTime` 5–4 with `regularTime` 1–1, `extraTime` 0–0, `penalties` 4–3. So `fullTime` includes the shootout, which confirms the existing sync rule: store `regularTime + extraTime` and keep the shootout separately.
- **Bracket order:** R16 → QF → SF ids are in bracket order (consecutive pairs feed the next round). Verified on 2025/26: QF1 ← R16 552068/552069, … SF1 ← QF1/QF2. No `BRACKET_ORDER` pin needed. Play-off winners are drawn into R16 slots (not id-ordered), so the play-offs stay outside the radial tree and link to their R16 tie by winner.
- **TLA collisions:** FC Bayern München and FC Barcelona both use `FCB`. Always key by team id, never by TLA.

---

## 6. Alternatives Considered

| Source | Verdict |
|--------|---------|
| **football-data.org** | ✅ Free, covers WC 2026 fully, clean JSON, generous enough limits for hourly sync |
| API-Football (api-sports.io) | Richer (lineups, events) but 100 req/day free cap and heavier integration — overkill for scores + standings |
| Scraping (FIFA site) | Fragile, ToS-risky, no stable contract — no |

---

## 7. Conclusion

Use football-data.org v4 as the single source. Two endpoints, hourly, upserted into Postgres; the app serves everything from its own DB. The only engineering of note is bracket-adjacency derivation, documented above and unit-tested.

*Compiled by: Claude (live API probe with project token)*
*Confidence: High — shapes verified against the running tournament*
