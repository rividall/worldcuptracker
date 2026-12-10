"""Champions League league-phase payloads flow through the sync and the API.

Payload shapes copied from a live /competitions/CL response (2026-12-10): one
standings block labelled "League phase" (which overflowed the old String(2)
group_name column) and LEAGUE_STAGE matches with `group: null` + `matchday`.
"""

from app.services.sync import _sync_matches, _sync_standings
from tests.conftest import test_session

RMA = {"id": 86, "name": "Real Madrid CF", "tla": "RMA", "crest": "https://crests.football-data.org/86.png"}
FCB = {"id": 81, "name": "FC Barcelona", "tla": "FCB", "crest": "https://crests.football-data.org/81.svg"}


def _row(position: int, team: dict, points: int) -> dict:
    return {
        "position": position, "team": team, "playedGames": 6, "form": None,
        "won": points // 3, "draw": 0, "lost": 6 - points // 3, "points": points,
        "goalsFor": 10, "goalsAgainst": 5, "goalDifference": 5,
    }


STANDINGS = {
    "standings": [
        {
            "stage": "LEAGUE_STAGE", "type": "TOTAL", "group": "League phase",
            "table": [_row(1, RMA, 18), _row(2, FCB, 15)],
        }
    ]
}

MATCHES = {
    "matches": [
        {
            "id": 999001, "utcDate": "2026-09-16T19:00:00Z", "status": "FINISHED",
            "matchday": 1, "stage": "LEAGUE_STAGE", "group": None,
            "lastUpdated": "2026-09-16T21:00:00Z",
            "homeTeam": RMA, "awayTeam": FCB,
            "score": {"winner": "HOME_TEAM", "duration": "REGULAR",
                      "fullTime": {"home": 2, "away": 1}},
        },
        {
            "id": 999002, "utcDate": "2027-01-20T20:00:00Z", "status": "TIMED",
            "matchday": 7, "stage": "LEAGUE_STAGE", "group": None,
            "lastUpdated": "2026-12-01T00:00:00Z",
            "homeTeam": FCB, "awayTeam": RMA,
            "score": {"winner": None, "duration": "REGULAR",
                      "fullTime": {"home": None, "away": None}},
        },
    ]
}


async def _sync():
    async with test_session() as session:
        await _sync_standings(session, STANDINGS)
        await _sync_matches(session, MATCHES)
        await session.commit()


async def test_league_phase_standings_become_one_group(client):
    await _sync()
    groups = (await client.get("/api/v1/groups")).json()
    assert [g["name"] for g in groups] == ["League phase"]
    assert [r["team"]["tla"] for r in groups[0]["standings"]] == ["RMA", "FCB"]


async def test_league_matches_carry_matchday(client):
    await _sync()
    matches = (await client.get("/api/v1/matches?stage=LEAGUE_STAGE")).json()
    assert [(m["id"], m["matchday"]) for m in matches] == [(999001, 1), (999002, 7)]
    assert matches[0]["group_name"] is None


async def test_league_competition_has_empty_bracket(client):
    """No knockout fixtures yet (football-data lists only the league phase)."""
    await _sync()
    bracket = (await client.get("/api/v1/bracket")).json()
    assert all(r["matches"] == [] for r in bracket["rounds"])
    assert bracket["champion_team_id"] is None


async def test_unlabelled_league_table_still_syncs(client):
    """Finished seasons come with `group: null` (CL 2025/26) plus HOME/AWAY splits."""
    payload = {
        "standings": [
            {"stage": "LEAGUE_STAGE", "type": "TOTAL", "group": None, "table": [_row(1, RMA, 18), _row(2, FCB, 15)]},
            {"stage": "LEAGUE_STAGE", "type": "HOME", "group": None, "table": [_row(1, FCB, 9), _row(2, RMA, 9)]},
        ]
    }
    async with test_session() as session:
        await _sync_standings(session, payload)
        await session.commit()
    groups = (await client.get("/api/v1/groups")).json()
    assert [g["name"] for g in groups] == ["League phase"]
    assert [r["team"]["tla"] for r in groups[0]["standings"]] == ["RMA", "FCB"]  # TOTAL, not HOME
