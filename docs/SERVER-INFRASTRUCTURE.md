# futbol -- Server Infrastructure

Last updated: 2026-12-10

## Machine

- **Server**: cepelynvault
- **Tunnel**: buenalynch (mini PC)

## This App

| Service | Port | Container |
|---------|------|-----------|
| Frontend | 3007 | futbol-frontend |
| Backend | 8006 (internal only — NOT exposed to host) | futbol-backend |
| Database | 5432 (internal only, no host port) | futbol-db |

> **Note:** futbol has no admin API and manages no user accounts. The backend port (8006) is
> intentionally **not** exposed to the host machine — it is only reachable from within the Docker
> network. Register futbol in lynchAdmin as `frontend_only` (port 3007) for status-dot tracking.

<!-- Add rows as your stack grows (Redis, worker, etc.) -->

- **Subdomain**: futbol.buenalynch.com (pending; still served at worldcup.buenalynch.com until the move, then a 301 redirect)
- **Compose file**: `~/repositories/worldcuptracker/docker-compose.yml` (repo/folder keep the old name; Docker project is `futbol`)
- **Volumes**: `pgdata` (postgres data), `uploads`

## Notes

Port assignments are managed centrally by the lynch-project-scaffolder skill. If you need to check what other ports are in use across all projects, refer to `_lynchProtocol/SERVER-INFRASTRUCTURE.md` in the parent workspace (not accessible from within this repo).

**Competitions:** the live competition is set by `FOOTBALL_DATA_COMPETITION` in the server `.env` (`WC` → `CL` switch pending, see [competition-archive-deployment.md](research/competition-archive-deployment.md)). Archived competitions are static files inside the frontend image (`/archive/<slug>/`). No new ports, containers or tunnel rules. DB dumps from `make backup-db` go to `~/repositories/worldcuptracker/backups/` (git-ignored).

The backend needs outbound HTTPS to api.football-data.org for the hourly sync (outbound traffic works normally through the tunnel setup; nothing to configure).
