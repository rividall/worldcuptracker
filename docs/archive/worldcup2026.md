# World Cup 2026 — Archive Record

**Status:** Finished · archived 2026-12-10
**Live archive:** https://futbol.buenalynch.com/worldcup2026
**Snapshot files:** [`frontend/public/archive/worldcup2026/`](../../frontend/public/archive/worldcup2026/) (see `manifest.json`)
**Dates:** June 11 – July 19, 2026 · USA / Canada / Mexico · 48 teams, 12 groups, 104 matches

This is the human-readable summary of the frozen snapshot. The snapshot itself holds every API response that the app served at the end of the tournament: groups, all 104 matches, the bracket, stats, and the 48 team pages, with their crests stored locally. The app renders it read-only at `/worldcup2026`. All figures below come from that snapshot (source: football-data.org, competition `WC`).

## Champion: 🏆 Spain

**Final** (Jul 19): Spain 1–0 Argentina (a.e.t.)

| Round | Matches |
|---|---|
| Semi-finals | France 0–2 Spain · England 1–2 Argentina |
| Third place | France 4–6 England |
| Quarter-finals | France 2–0 Morocco · Spain 2–1 Belgium · Norway 1–2 England (a.e.t.) · Argentina 3–1 Switzerland (a.e.t.) |

**Group winners:** A Mexico · B Switzerland · C Brazil · D USA · E Germany · F Netherlands · G Belgium · H Spain · I France · J Argentina · K Colombia · L England

## Cup numbers

| Stat | Value |
|---|---|
| Goals | 308 (2.96 per match) |
| Matches | 104 / 104 played |
| Extra time / shootouts | 5 / 4 |
| Clean sheets | 55 |
| Best attack | France — 20 goals |
| Best defense | Spain — 1 goal conceded |
| Most clean sheets | Spain — 7 |
| Biggest win | Germany 7–1 Curaçao (Jun 14) |
| Highest-scoring match | France 4–6 England (third place, 10 goals) |

## Top scorers

| Player | Team | Goals | Assists |
|---|---|---|---|
| Kylian Mbappé | FRA | 10 | 4 |
| Lionel Messi | ARG | 8 | 4 |
| Jude Bellingham | ENG | 7 | 1 |
| Erling Haaland | NOR | 7 | — |
| Ousmane Dembélé | FRA | 6 | 2 |

Top assists: Mbappé 4, Messi 4, Saka 3.

## How this was archived

1. `make snapshot SLUG=worldcup2026 NAME="World Cup 2026"`, run against the live API on 2026-12-10. The output was verified file by file against an independent first capture taken the same day: 53 files, identical apart from the crest URLs.
2. `worldcup2026` was marked `archived: true` in `frontend/src/lib/competitions.ts`.
3. Belt and braces: a `make backup-db` pg_dump of the live database, taken before it is reset for the Champions League. The dump stays on the server in `backups/`. *(Server step, still pending at the time of writing; see the runbook.)*

Full process: [competition-archive-deployment.md](../research/competition-archive-deployment.md).
