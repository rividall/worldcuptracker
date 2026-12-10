# TODO - Future Features & Tasks

> Track pending features and tasks that are not part of the current phase roadmap.

For the reader, human or machine, know this: Memory is a beautiful, complex, amazing, and rather fragile thing. Don't stress yourself by overloading this precious gift from evolution with data that will not live on. Be true to yourself. All TODOs must absolutely completely quickly be added to this file.
Otherwise it will be forgotten during your sleep tonight, or during your next context compression.

Whenever visiting this page to look for info on how to perform a task, remember the mantra: "Every piece of code created must conform to the documentation and libraries we are using. Creating code without first looking at the libraries doc pages on their repos is stupid, and leads to spaghettification of code. Unacceptable and totally avoidable. Always read the docs! They usually are on the research/ folder."

---

## Pending

- [ ] **[Server] Switch live competition to Champions League + rename to futbol** -- Code is ready (2026-12-10). On cepelynvault: `git pull` → `make backup-db` → `sudo docker compose down` → edit `.env` (futbol project/user/db names, `FOOTBALL_DATA_COMPETITION=CL`, `ALLOWED_ORIGINS`) → `make deploy`. Keep the pg_dump in `backups/`. Full runbook: [competition-archive-deployment.md](research/competition-archive-deployment.md).
- [ ] **[Server] Move to futbol.buenalynch.com** -- After the switch: CNAME `futbol` → tunnel, cloudflared ingress `futbol.buenalynch.com` → localhost:3007 + restart, Cloudflare 301 redirect `worldcup.buenalynch.com/*` → futbol (keep path), update lynchAdmin + Uptime Kuma, later drop the old host from `ALLOWED_ORIGINS`. Steps in the runbook's "Subdomain" section. The repo (`worldcuptracker`) and server folder (`~/repositories/worldcuptracker`) keep their names for now.
- [ ] **[Verify] CL 2026/27 knockout feed once drawn** -- Two-legged ties were built and tested on the real 2025/26 shape (see football-data-analysis.md §5b). When the play-off draw is published (late Jan 2027), check that the live feed matches: legs as separate matches, matchday 1/2, R16→SF ids in bracket order. If R16+ fixtures appear with TBD teams, check that `ties.py` pairs them by leg order.

- [ ] **[UI] Settings page** -- Add a dedicated Settings page/route (reachable from the tab bar or a header gear icon) to hold user preferences. The timezone picker (done, see below) currently lives in the header; it could move here once there's more than one preference. Keep it lightweight and client-side (no auth, no backend — this is a public read-only app). Follow STYLEGUIDE.md for layout/controls.
- [ ] **[UI] Timezone picker — full IANA list** -- The picker ships with Spain (default), Chile, and "My timezone" (device zone). A searchable full IANA zone list is still open. Add zones by appending to `TIME_ZONES` in `frontend/src/lib/time.ts`.
- [ ] **[Security] Regenerate football-data.org token** -- The current token was pasted in a chat; regenerate it in the football-data.org user panel and update `.env` when convenient.
- [ ] **[DX] Commit frontend package-lock.json** -- Generated 2026-12-10 (`frontend/package-lock.json` now exists locally); include it in the next commit so Docker builds are reproducible.
- [ ] **[UI] Third-place layout** -- Currently a compact card below the SVG. Revisit whether it should be a satellite node inside the radial view.
- [ ] **[Server] Add Uptime Kuma monitor** -- Add an HTTP check for futbol.buenalynch.com in Uptime Kuma (uptime.buenalynch.com) once the subdomain exists.
- [ ] **[Docker] Drop db host port in production** -- `docker-compose.yml` maps `DB_PORT` for local dev convenience; on the server, postgres should be internal only like every other project (remove or comment the `ports:` mapping on `db`).
---

## Done

- [x] **[Chore] Rename app worldcup → futbol** DONE (2026-12-10) -- App name, title, Docker project/containers (`futbol-*`), DB user/name, package name, `api/futbol.ts`, `schemas/futbol.py`, localStorage keys (`futbol.*`, old preferences intentionally dropped), docs. The archive slug `worldcup2026` stays. Server rollout is part of the CL switch above.
- [x] **[Feature] CL knockout bracket (two-legged ties)** DONE (2026-12-10) -- `services/ties.py` (aggregate, penalties tiebreak, live/next-leg status). `/bracket` rounds derived from data (LAST_16→FINAL for CL), `playoffs` round beside the tree, `RadialBracket` sized from data (16 outer slots for CL). Tie chips + legs in the detail panel. 10 tests on the real 2025/26 knockouts; the World Cup bracket is reproduced exactly.
- [x] **[UI] MyTeam status for two-legged ties** DONE (2026-12-10) -- Team detail returns `ties`; "Out" is decided on aggregate, and matches are labelled 1st/2nd leg.
- [x] **[UI] Competitions page** DONE (2026-12-10) -- `/competitions` (and "All competitions…" in the title menu): cards with dates, Live/Archive badge, champion crest.
- [x] **[Bug] Unlabelled league table dropped** FIXED (2026-12-10) -- Finished CL seasons send the league table with `group: null`, which the sync skipped. Unlabelled `LEAGUE_STAGE` TOTAL tables are now named "League phase".

- [x] **[Feature] Archive World Cup 2026 + multi-competition routing** DONE (2026-12-10) -- WC 2026 frozen as static JSON (+ local crests) in `frontend/public/archive/worldcup2026/`, served at `/worldcup2026`; record in [docs/archive/worldcup2026.md](archive/worldcup2026.md). Competition registry + `/:slug/<tab>` routes + header menu. User chose static snapshots over a multi-competition DB. See [competition-archive-deployment.md](research/competition-archive-deployment.md).
- [x] **[Bug] CL sync would crash on "League phase"** FIXED (2026-12-10) -- football-data labels the UCL table "League phase", which overflowed `group_name varchar(2)`. Migration 0003 widens it to varchar(30) and adds `matches.matchday`. Verified with a real CL sync on Postgres 16.
- [x] **[Feature] Champions League League tab** DONE (2026-12-10) -- 36-team table with Round of 16 / play-off zones + matchday swipe (`pages/LeaguePhase.tsx`).

- [x] **[Bug] Bracket halves crossed (again)** FIXED (2026-07-04) -- Once the QFs populated with real teams, France was shown meeting the Norway/England winner in the semi. Root cause: the earlier fix wrongly swapped the quarter-finals (`537384`↔`537385`) in `bracket.BRACKET_ORDER`, based on reverse-engineering R16→QF feeders before the QFs had teams. Real QF assignments proved QF ids are already in bracket order; **only `LAST_16` needs pinning**. Removed the QF override. Verified by running `build_positions` on live data: SF 537387 = FRA/MAR + ESP/BEL, SF 537388 = NOR/ENG + ARG/SUI (France & Spain one half, Argentina the other). See football-data-analysis.md §5.
- [x] **[API] Live-window fast sync** DONE (2026-07-04) -- Sync cadence is now dynamic: every `LIVE_FETCH_INTERVAL_MINUTES` (2) while any match is live or in its kickoff window, else hourly (`FETCH_INTERVAL_MINUTES`). `sync.py:_has_live_window` + `sync_loop`. Frontend polls in lockstep: `usePolling` accepts a data-derived interval, and GroupPhase / EliminationPhase / MyTeam poll every 45s (`LIVE_POLL_MS`) when a match is live, else 15 min (`IDLE_POLL_MS`); helpers `isLiveWindow`/`anyLive` in `api/types.ts`. 3 req/sync × every 2 min is far within the 10 req/min free tier.
- [x] **[Feature] Cup Numbers tab** DONE (2026-07-03) -- Tournament-wide stats tab. New `GET /api/v1/stats` (`app/routers/stats.py`) computes totals (goals, goals/match, shootouts, extra-time, clean sheets), top scorers, top assists, and superlatives (best attack/defense, most clean sheets, biggest win, highest-scoring match) from matches + `scorers` — no new external calls. Frontend page `pages/CupNumbers.tsx` + shared `components/Stat.tsx`. User chose Totals + Superlatives panels (Player spotlights / penalty breakdown declined). Cards/saves/possession/xG not possible on the free tier.
- [x] **[Feature] My Team tab** DONE (2026-07-03) -- Team picker (localStorage `futbol.myteam`) → team detail: status badge, next match, group standing, summary stats, form, full match list, and tournament scorers/assisters. New backend: `scorers` table + migration `0002`, `/scorers` sync step (3rd request/run), `GET /api/v1/teams` + `/api/v1/teams/{id}`. Limitation: scorers are tournament aggregates only — the free tier exposes no per-match goal events (see football-data-analysis.md §1). A per-match scorer timeline would need a paid tier / different source.
- [x] **[UI] Timezone picker (Spain / Chile / device)** DONE (2026-07-03) -- Header `<select>` lets the viewer switch the display zone; persisted in `localStorage` (`futbol.timezone`), default Spain. Zone registry in `frontend/src/lib/time.ts`, context + memoized formatter in `frontend/src/lib/timezone.tsx`, picker in `frontend/src/components/TimezonePicker.tsx`. Times stay stored UTC; only rendering changes. Full IANA-list picker + a dedicated Settings page remain in Pending.
- [x] **[Bug] Bracket halves swapped (Brazil could meet Spain/France before the final)** FIXED (2026-07-03) -- football-data match ids are in bracket order for every knockout round except the QFs and the R16 feeding them, where the two middle quarters are numbered into the wrong halves. The winner-link derivation can't catch this because those rounds aren't played yet, so it fell back to id order. Added `BRACKET_ORDER` in `app/services/bracket.py` pinning the true slot order for `LAST_16` + `QUARTER_FINALS` (swaps QF 537384 ↔ 537385 subtrees). Now Brazil & Argentina share one half, Spain & France the other. See football-data-analysis.md §5. NOTE: if a re-sync ever changes these knockout match ids, `BRACKET_ORDER` must be updated.
- [x] **[Bug] Sync failed with FK violation on every run** FIXED (2026-07-03) -- `run_sync` errored with `ForeignKeyViolationError: Key (team_id)=... not present in table "teams"` (raised via query-invoked autoflush), so nothing ever synced. Root cause: SQLAlchemy orders flush-time INSERTs by `relationship()` links, not bare `ForeignKey` columns, and we declare none between `GroupStanding`/`Match` and `Team`. An autoflush could emit the child row before its parent `teams` row. Fix: `await session.flush()` at the end of `_upsert_team` in `app/services/sync.py` so the parent row is persisted first. (Not the API — the token works and returns full WC data.)
- [x] **[API] Get football-data.org API key** DONE (2026-07-03) -- Key in `.env` as `FOOTBALL_DATA_API_KEY`, sent as `X-Auth-Token` header by `app/services/football_data.py`.
- [x] **[Infra] Time pressure** DONE (2026-07-03) -- All three phases built in one pass; only server deployment remains.

<!--
  Move completed items here with a date and brief note on how it was resolved.
  Format: - [x] **[Category] Short title** DONE (YYYY-MM-DD) -- Brief resolution note. Link to deployment doc if relevant.
  Examples:

  - [x] **[Infra] Automated backups** DONE (2026-03-06) -- Docker sidecar containers with daily schedule. See [postgres-backup-deployment.md](research/postgres-backup-deployment.md).
  - [x] **[Server] Subdomain for staging** DONE (2026-03-10) -- Added staging.buenalynch.com CNAME + tunnel ingress rule. Port 8090 on cepelynvault.
  - [x] **[UI] Notification overflow** FIXED (2026-03-04) -- Added PopoverPositioner wrapper in TopNav.tsx.
-->
