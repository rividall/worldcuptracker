# Competition Archive & Switching — Deployment Doc

**Status:** Code complete, including CL two-legged knockouts (2026-12-10) · server switch to Champions League **pending** (steps below)
**Related:** [competitions.ts](../../frontend/src/lib/competitions.ts) · [snapshot_competition.py](../../scripts/snapshot_competition.py) · [World Cup 2026 record](../archive/worldcup2026.md)

## What this is

The app follows **one live competition** at a time: the backend mirrors `FOOTBALL_DATA_COMPETITION` from football-data.org into Postgres. When a competition ends, it gets **frozen into a static snapshot**, and the app moves on to the next one. Every competition has its own URL:

| URL | Source |
|---|---|
| `futbol.buenalynch.com/` | redirects to the current competition's default tab |
| `/champions2027/league` … | **live**: backend `/api/v1/*` |
| `/worldcup2026/bracket` … | **archive**: static JSON at `/archive/worldcup2026/*.json` |
| `/bracket`, `/groups`, `/team`, `/numbers` (old links, iOS home-screen shortcuts) | redirect into the current competition |

The header title is a menu listing every competition (archived ones are marked "· archive").

### Why static snapshots, not a multi-competition DB

Decided with the user on 2026-12-10. An archived competition never changes, so it doesn't need a database. Plain JSON files in git:
- can't be broken by future migrations or a DB reset
- are versioned and reviewable
- need zero backend code for old competitions
- leave the live DB free to mirror exactly one competition, with no `competition_id` on every table

The trade-off: features added later (e.g. a new stat) don't apply to archives automatically. If that's ever wanted, keep the pg_dump from `make backup-db`, restore it into a scratch DB, and re-run the snapshot with `--force`.

## How it works

- **Registry:** `frontend/src/lib/competitions.ts` lists every competition: `slug`, `name`, `format` (`groups` = World Cup style, `league` = UCL style), `archived`, `defaultTab`. The first non-archived entry is the current one.
- **Context:** `CompetitionLayout` (route `/:slug/*`) resolves the slug and mounts `CompetitionProvider key={slug}`, so switching competitions remounts every page. Pages call `useApi()` instead of importing fetchers.
- **API binding:** `makeApi(competition)` in `api/futbol.ts`. Live competitions call `apiGet('/groups')`, which hits `/api/v1/groups`. Archived ones call `fetchJson('/archive/<slug>/groups.json')`.
- **Archived = frozen:** `usePolling` and the MyTeam loader fetch once and never re-poll inside an archived competition. `SyncStatus` shows "Archive · final results".
- **Per-competition state:** the My Team choice is stored per competition (`localStorage futbol.myteam.<slug>`). The timezone stays global (`futbol.timezone`).
- **nginx:** `location /archive/` serves the files with `try_files $uri =404`. It never falls back to `index.html`, so a missing file is a real 404, not HTML parsed as JSON.
- **Snapshot script:** `scripts/snapshot_competition.py` (stdlib only) reads `/groups /matches /bracket /stats /teams /meta/last-sync /teams/<id>`. It downloads all crests into `crests/` and rewrites the URLs, then writes a `manifest.json` (source, timestamp, counts, champion). It refuses to overwrite an existing archive without `--force`. **Its `PATHS` list must match `makeApi()`.**

### Champions League support (added the same day)

- Migration `0003`: widens `group_name` from `varchar(2)` to `varchar(30)` on `teams`, `matches` and `group_standings`, and adds `matches.matchday`. Without this, **a CL sync crashes**: football-data labels the table `"League phase"`, which overflowed the old varchar(2).
- `MatchOut.matchday` (optional). Snapshots taken earlier, like worldcup2026, don't have it.
- **League** tab (`pages/LeaguePhase.tsx`): the 36-team table with zones (1–8 Round of 16 in gold, 9–24 knockout play-offs in faded gold), then fixtures swipeable by matchday. It opens on the next matchday with unplayed games.
- MyTeam understands `LEAGUE_STAGE` and `PLAYOFFS`. The Bracket tab shows an explanatory empty state until knockout fixtures exist.
- Verified on 2026-12-10: real CL sync into Postgres 16 gave `success`, with 36 standings, 144 matches (matchdays 1–8) and 100 scorers.

### Champions League knockouts: two-legged ties (added 2026-12-10, second pass)

- `app/services/ties.py` groups legs into ties: aggregate score, aggregate winner (penalties as tiebreak), and live/next-leg status. A World Cup tie is a single match, so both formats share one code path. Regression check: on the archived World Cup matches, the new code reproduces the archived `bracket.json` exactly (31 ties, same positions, links and winners).
- `/bracket` builds its rounds from the data (`bracket.round_order_for`): `LAST_16 → FINAL` for the CL. Play-offs are a separate `playoffs` round linked to R16 by winner. Team detail returns `ties`.
- `RadialBracket` sizes itself from the data: number of rings, outer slots (16 for the CL, with bigger crests) and node sizes. The World Cup geometry is unchanged.
- Bracket tab: play-off tie chips (aggregate score, winner in gold). The detail panel shows the aggregate plus both legs, with the live leg in red. MyTeam decides "Out" on aggregate and labels matches 1st/2nd leg.
- `/competitions` page (also "All competitions…" in the title menu): a card per competition with dates, Live/Archive badge and champion crest.
- **Tested against the real 2025/26 season** (`FOOTBALL_DATA_SEASON=2025`, see below): 10 tests over the real knockout fixture. Screenshots checked the bracket (PSG champion), the play-offs, a simulated live QF leg, Juventus "Out · Knockout play-offs" (they won the 2nd leg but lost on aggregate), and a full **archived** CL snapshot of that season (League + Bracket tabs). That last one is the exact flow for archiving this season in May 2027.

### Testing with a past season

`FOOTBALL_DATA_SEASON` (backend env, default empty = current season) adds `?season=<year>` to every football-data request. Load a finished season into a scratch DB to exercise knockouts out of season:
```bash
FOOTBALL_DATA_COMPETITION=CL FOOTBALL_DATA_SEASON=2025 DATABASE_URL=<scratch db> \
  python -c "import asyncio; from app.services.sync import run_sync; asyncio.run(run_sync())"
```
**Never set it in production.** The live competition must follow the current season.

## Runbook: switching the server from World Cup 2026 to Champions League

On the dev machine (already done in this change):
1. `make snapshot SLUG=worldcup2026 NAME="World Cup 2026"`, which wrote `frontend/public/archive/worldcup2026/`.
2. `competitions.ts`: worldcup2026 → `archived: true`; added `champions2027` (live, format `league`).
3. Commit and push.

This switch also renames the app from `worldcup` to `futbol` (Docker project, containers, database user/name). The new project name gives a fresh, empty database, so `make reset-data` isn't needed this time; the old `worldcup_pgdata` volume stays behind untouched as a second backup.

On cepelynvault, in `~/repositories/worldcuptracker` (the repo and folder keep their name):
```bash
git pull
make backup-db                       # .env still says worldcup here → dumps the old DB to backups/futbol-<ts>.sql.gz (keep it)
sudo docker compose down             # stops worldcup-db/-backend/-frontend; their volumes are kept
# edit .env:
#   COMPOSE_PROJECT_NAME=futbol
#   POSTGRES_USER=futbol
#   POSTGRES_DB=futbol
#   DATABASE_URL=postgresql+asyncpg://futbol:<same password>@db:5432/futbol
#   FOOTBALL_DATA_COMPETITION=CL
#   ALLOWED_ORIGINS=http://localhost:5173,http://localhost:3007,https://futbol.buenalynch.com,https://worldcup.buenalynch.com
make deploy                          # creates futbol-db/-backend/-frontend on a fresh volume; migrations + immediate CL sync
make logs                            # expect "Sync complete: 144 matches touched, 100 scorers"
```
Then check: `/` lands on `/champions2027/league`, and `/worldcup2026/bracket` shows Spain at the center with the menu reading "World Cup 2026 · archive".

The site is down from `docker compose down` until `make deploy` finishes (a few minutes). The frontend keeps port 3007, so the existing tunnel rule for worldcup.buenalynch.com keeps working without changes.

**Rollback:** `sudo docker compose down`, put the old `worldcup` values (and `WC`) back in `.env`, check out the previous commit, `make deploy`. The `worldcup_*` volumes were never touched.

**Cleanup, once happy:** `sudo docker volume rm worldcup_pgdata worldcup_uploads` (the pg_dump in `backups/` remains).

### Subdomain: worldcup.buenalynch.com → futbol.buenalynch.com

After the switch, whenever convenient (code already allows both hosts in `ALLOWED_ORIGINS`):
1. Cloudflare DNS: CNAME `futbol` → tunnel UUID.
2. `/etc/cloudflared/config.yml`: ingress `futbol.buenalynch.com` → `http://localhost:3007`, then restart cloudflared.
3. Cloudflare redirect rule: `worldcup.buenalynch.com/*` → `https://futbol.buenalynch.com/${1}` (301, keep the path), so old links and home-screen icons keep working. Keep the old ingress rule until the redirect is live.
4. Update lynchAdmin and the Uptime Kuma monitor to the new host.
5. Later, drop `https://worldcup.buenalynch.com` from `ALLOWED_ORIGINS`.

### Next time (Champions League ends ~May 2027)

1. Dev machine: `make snapshot SLUG=champions2027 NAME="Champions League 26/27"`.
2. In `competitions.ts`, set `archived: true` and add the next competition (check its `format`).
3. Server: `make backup-db` → `make deploy` → `make reset-data CONFIRM=yes` → set `FOOTBALL_DATA_COMPETITION` → restart the backend.

## Known issues / limits

- **The current season's knockout fixtures aren't published yet** (draws: late Jan / late Feb 2027). The code was built on the 2025/26 shape. Check the real feed once the play-off draw appears; `ties.py` also pairs TBD legs by leg order in case fixtures show up before the teams.
- Archived competitions taken **before** ties existed (worldcup2026) have no `legs`/`ties`/`playoffs` fields. The frontend treats them as optional, and single-match ties don't need them.
- `snapshot_competition.py` captures the API's current shape. Archives taken before a field existed won't have it (e.g. `matchday` in worldcup2026), so frontend types treat such fields as optional.
- Football-data's free tier may not serve past seasons, so **take the snapshot before resetting the DB**. The pg_dump is the fallback.

## Troubleshooting

| Symptom | Cause / fix |
|---|---|
| Archive page says "Couldn't load … Unexpected token <" | The file is missing and the request hit the SPA fallback. Happens in `vite dev` only; nginx returns 404. Check that the path exists under `public/archive/<slug>/`. |
| Archive crests missing | A crest download failed during snapshot and the script kept the remote URL. Re-run with `--force` while the source is still live. |
| Sync error `value too long for type character varying(2)` | Migration 0003 hasn't run. Startup migration errors are swallowed (`main._run_migrations`), so run it by hand: `sudo docker compose exec backend python -m alembic upgrade head`. |
| `/champions2027` shows World Cup teams | The `.env` competition code wasn't changed, or `COMPOSE_PROJECT_NAME` is still `worldcup` (old volume in use). In a later switch: `make reset-data` wasn't run. |
| Backend can't log in to Postgres after the rename | `POSTGRES_USER`/`POSTGRES_DB` only apply when a volume is first created. Make sure `COMPOSE_PROJECT_NAME=futbol` (fresh volume) and that `DATABASE_URL` uses the same user, password and db name. |
