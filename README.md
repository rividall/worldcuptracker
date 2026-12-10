# futbol

Follow football tournaments: swipeable group standings (or a league table), a radial knockout bracket where winners advance inward toward the trophy at the center, My Team and Cup Numbers. Match results auto-sync from football-data.org.

**Competitions:** each lives at its own URL. The current one is **Champions League 26/27** (`/champions2027`, live). Finished ones are frozen archives: **World Cup 2026** (`/worldcup2026`, won by Spain; see the [archive record](docs/archive/worldcup2026.md)). The header title is the competition menu.

## Tech Stack

| Layer       | Technology                                              |
| ----------- | ------------------------------------------------------- |
| Backend     | FastAPI (Python 3.11) + SQLAlchemy 2 (async) + Alembic  |
| Frontend    | React 18 + TypeScript + Vite                            |
| State       | React state/context (no external state lib yet)         |
| Auth        | None — public read-only app                             |
| Database    | PostgreSQL 16 (Docker, internal only)                   |
| Data source | football-data.org API (one live competition — `FOOTBALL_DATA_COMPETITION`, hourly sync) |
| Archives    | Static JSON snapshots in `frontend/public/archive/<slug>/` (`make snapshot`) |
| Deploy      | Docker Compose on cepelynvault + Cloudflare Tunnel      |

<!--
  Add rows as your stack grows. Examples:
  | i18n        | react-i18next (10 EU languages)                         |
  | Messaging   | Matrix/Synapse (self-hosted homeserver)                  |
  | Backups     | prodrigestivill/postgres-backup-local (Docker sidecar)   |
-->

## Local Development

```bash
make dev        # db + backend in Docker (detached) + Vite with hot reload → http://localhost:5173
make rebuild    # after backend (Python/Dockerfile) changes: rebuild + restart db + backend
make stop       # stop db + backend (Ctrl-C only stops Vite)
make frontend   # Vite only, when db + backend are already up
```

Same workflow as the other projects (plantkeeper, todoTrack, adminPanel). The frontend container isn't used locally; it only runs on the server (nginx serving the build). `docker-compose.dev.yml` publishes the backend on `127.0.0.1:8006` for Vite's `/api` proxy and is loaded only by the local targets, so the backend stays unexposed on the server. Swagger UI: http://localhost:8006/docs while the backend is up.

## Server & Deployment

This project runs on the home server infrastructure documented in [docs/SERVER-INFRASTRUCTURE.md](docs/SERVER-INFRASTRUCTURE.md). Key deployment facts:

| Setting               | Value                                          |
| --------------------- | ---------------------------------------------- |
| Host machine          | `cepelynvault`                                 |
| Subdomain             | futbol.buenalynch.com (until the move: worldcup.buenalynch.com) |
| Container port        | 3007 (frontend), 8006 (backend)                |
| Tunnel                | `buenalynch` (mini PC)                         |
| Compose file          | `./docker-compose.yml` (`docker-compose.dev.yml` = local only) |
| Data volumes          | `pgdata` (postgres data), `uploads`            |

**How traffic reaches this service:**
```
User browser
  → futbol.buenalynch.com (Cloudflare DNS, CNAME → tunnel UUID)
  → Cloudflare edge (TLS termination)
  → Tunnel to cepelynvault
  → cloudflared forwards to localhost:3007
  → Docker container serves the response
```

## Project Structure

```
futbol/                        # repo: worldcuptracker (folder name kept)
├── backend/
│   ├── app/
│   │   ├── main.py            # FastAPI app, health endpoint, lifespan (migrations + hourly sync)
│   │   ├── core/              # config, database, security helpers
│   │   ├── models/            # SQLAlchemy models (teams, matches, standings, scorers, sync_runs)
│   │   ├── schemas/           # Pydantic schemas
│   │   ├── routers/           # groups, matches, bracket, meta, teams, stats
│   │   └── services/          # football-data.org fetcher, sync scheduler, bracket + ties derivation
│   ├── alembic/               # migrations (0003 = league phase: matchday + wide group_name)
│   ├── tests/
│   ├── requirements.txt
│   └── Dockerfile
├── frontend/
│   ├── public/archive/<slug>/ # frozen competition snapshots (JSON + crests), served at /archive/<slug>/
│   ├── src/
│   │   ├── api/client.ts      # typed fetch wrapper
│   │   ├── components/        # CompetitionLayout/Picker, GroupCard, RadialBracket, TabBar, TimezonePicker, ...
│   │   ├── lib/               # competitions.ts (registry) + competition.tsx (context/useApi), time zones
│   │   ├── pages/             # GroupPhase, LeaguePhase, EliminationPhase, MyTeam, CupNumbers, Competitions
│   │   └── App.tsx
│   ├── nginx.conf             # SPA fallback + /api proxy to backend
│   └── Dockerfile
├── scripts/
│   └── snapshot_competition.py # freezes a competition into frontend/public/archive/<slug>/
├── docker-compose.yml
├── docker-compose.dev.yml     # local-only overlay for make dev (publishes backend on 127.0.0.1:8006)
├── Makefile                   # dev/deploy + snapshot, backup-db, reset-data
├── .env.example
├── docs/
│   ├── SERVER-INFRASTRUCTURE.md  # This app's ports, subdomain, containers
│   ├── API.md                    # Complete API endpoint reference
│   ├── TODO.md                   # Future features & pending tasks
│   ├── PROGRESS.md               # Implementation progress checklist
│   ├── STYLEGUIDE.md             # Visual design cheatsheet
│   ├── archive/                  # Human-readable record of each finished competition
│   └── research/                 # Package research, analysis & deployment guides
└── ...
```

<!--
  Keep this tree updated as the project grows. This is the map.
  Anyone reading the project for the first time will use this to orient themselves.
-->

## Architecture Notes

- **Backend pattern**: Routers → Services → Models. Routers handle HTTP, services contain business logic (including the football-data.org fetcher), models define the schema.
- **Data flow**: A background task in the FastAPI lifespan calls the sync service on a **dynamic interval** — every `FETCH_INTERVAL_MINUTES` (default 60), dropping to `LIVE_FETCH_INTERVAL_MINUTES` (default 2) while any match is live or in its kickoff window. The sync service pulls standings, matches, and scorers from football-data.org (competition `WC`), upserts into Postgres, and records a row in `sync_runs`. The frontend only ever talks to our own API — never to football-data.org directly, and it polls faster (45s vs 15 min) during live windows to match.
- **Rate limits**: football-data.org free tier allows 10 requests/minute. Each sync uses 3 requests; even the 2-min live cadence (~90 req/hour) is far within limits. Never fetch from the external API in request handlers.
- **Competitions**: the backend mirrors ONE competition (`FOOTBALL_DATA_COMPETITION`). The frontend registry `frontend/src/lib/competitions.ts` maps URL slugs to competitions (`/:slug/<tab>`); the live one reads `/api/v1`, archived ones read frozen static JSON from `/archive/<slug>/`, never polled. Formats: `groups` (World Cup) and `league` (Champions League: 36-team table + matchday swipe). Switching competitions = snapshot → archive flag → backup + reset DB → change env. Runbook: [competition-archive-deployment.md](docs/research/competition-archive-deployment.md).
- **Ties**: knockout entries are ties (`app/services/ties.py`). A World Cup tie is one match; a Champions League tie is two legs with an aggregate score and winner. The bracket's rounds come from the stages present in the data.
- **Bracket is derived**: knockout structure is computed from `matches` rows (stage + winner), not stored as a separate entity.
- **No auth**: this is a public scoreboard. There are no users, logins, or admin panel hooks.
- **Database**: Production uses local `postgres:16-alpine` Docker container, internal only (no host port on the server).
- **API**: All routes under `/api/v1/`.
- **Deployment**: Docker Compose on cepelynvault, exposed via Cloudflare Tunnel. No reverse proxy in front, no local SSL.

## API Documentation

**Current Status:** 8 endpoints across 6 domains (groups, matches, bracket, meta, teams, stats) + health — all implemented

**Resources:**
- [API Reference](docs/API.md) - Complete endpoint list with examples
- [Swagger UI](http://localhost:8006/docs) - Interactive docs (after `make dev` / `make up`)

<!--
  Update the endpoint/domain count as the API grows.
-->

## Development Progress

See [docs/PROGRESS.md](docs/PROGRESS.md) for the full implementation checklist.

**Current status**:
- ✅ **Phase 1 complete** -- football-data.org fetcher, hourly sync, Group phase tab with swipe
- ✅ **Phase 2 complete** -- Radial elimination bracket (SVG, trophy at center)
- ✅ **Phase 3 complete** -- Live badges, last-updated indicator, sync retries (live-window fast-sync deferred)
- ✅ **Deployed** -- Docker + Cloudflare Tunnel at worldcup.buenalynch.com (moving to futbol.buenalynch.com)
- ✅ **My Team tab** -- Team picker (localStorage-remembered) → standing, matches, form, summary stats, and tournament scorers/assisters (new `scorers` sync + `/api/v1/teams` endpoints)
- ✅ **Cup Numbers tab** -- Tournament-wide stats: totals (goals, goals/match, shootouts, extra-time, clean sheets), top scorers, top assists, and team/match superlatives (`/api/v1/stats`)
- ✅ **Timezone picker** -- Header picker (Spain / Chile / device zone), localStorage-remembered
- ✅ **Competition archive + multi-competition routing** (2026-12-10) -- World Cup 2026 frozen at `/worldcup2026`; header competition menu; Champions League league phase (League tab, migration 0003). Server switch to CL pending (runbook)
- ✅ **CL knockouts** (2026-12-10) -- two-legged ties (aggregate, penalties), play-offs list, data-sized radial bracket, MyTeam on aggregate; `/competitions` page. Tested on the real 2025/26 season

## Documentation

All documentation starts on this README and lives in .md files for robustness. Your memory WILL fail, and AI WILL compress and forget certain stuff. That is why every step from research, architecture, structure, installation, development and deployment must absolutely live in the DOCS.

Before coding, read this and all documents. New library/package? Check docs/research/. New feature? Update PROGRESS.md and flag any open items to the user. Setup or deployment changes? Create or update a -deployment.md file in docs/research/. API change? Update API.md. UI changes? Follow STYLEGUIDE.md patterns. **Deploying to the server?** Read SERVER-INFRASTRUCTURE.md first.

- [SERVER-INFRASTRUCTURE.md](docs/SERVER-INFRASTRUCTURE.md) -- Server topology, tunnels, domains, containers, port map. **Read before any deployment decision.**
- [API.md](docs/API.md) -- Complete API endpoint reference
- [STYLEGUIDE.md](docs/STYLEGUIDE.md) -- Colors, typography, component patterns
- [PROGRESS.md](docs/PROGRESS.md) -- What's built, what's next. Go-to place to track all features developed and in development.
- [TODO.md](docs/TODO.md) -- Future features and pending tasks. All TODOs must be added here always, no questions asked, no "I will add it in a minute" excuses. We do not trust AI context. It gets shrunk at weird intervals, and we don't trust it retains all TODOs. So just document it there.
- [Package Research Guide](docs/research/RESEARCH.md) -- Index of all research, analysis & deployment docs. Explains the 3-stage pipeline (research -> analysis -> deployment) and how to evaluate packages for consistency and interoperability.
  - [Analysis docs](docs/research/) -- Package/Library specific docs generated using the above guide, rationale behind choosing the pack/lib.
  - [Deployment docs](docs/research/) -- Deployment instructions and bug/troubleshooting docs for any feature that has passed the Analysis stage.

### After deploying a feature, update docs in this order:

1. **README.md** -- Tech Stack table, Project Structure tree, Architecture Notes, Development Progress, Server & Deployment table
2. **[PROGRESS.md](docs/PROGRESS.md)** -- Check off completed items, add new sub-items if needed
3. **[TODO.md](docs/TODO.md)** -- when finding TODOs already completed.
4. **[API.md](docs/API.md)** -- If endpoints were added, changed, or removed
5. **[SERVER-INFRASTRUCTURE.md](docs/SERVER-INFRASTRUCTURE.md)** -- If ports, subdomains, containers, tunnel ingress rules, or cron jobs changed
6. **[docs/research/RESEARCH.md](docs/research/RESEARCH.md)** -- If new analysis or deployment docs were created, update the tables
7. **Relevant deployment doc** in docs/research/ -- Update status, add known issues, troubleshooting

This is not optional. Context gets compressed, memory gets lost, sessions end. The docs are the only thing that survives. Update them before you consider a feature "done".

PS: Remember the mantra: "Every piece of code created must conform to the documentation and libraries we are using. Creating code without first looking at the libraries doc pages on their repos is super risky, and leads to spaghettification of code. Unacceptable and totally avoidable. Always read the docs!"
