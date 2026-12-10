"""Two-legged knockout ties, against REAL Champions League 2025/26 data.

The fixture is the full 2025/26 knockout phase as football-data.org serves it
(play-offs → final, 45 matches), pushed through the real sync code, so score
normalisation (regularTime + extraTime) is exercised too.
"""

import json
from datetime import datetime, timezone
from pathlib import Path
from types import SimpleNamespace

from app.services.sync import _sync_matches
from app.services.ties import build_ties
from tests.conftest import test_session

FIXTURE = json.loads((Path(__file__).parent / "fixtures" / "cl_2025_26_knockouts.json").read_text())

PSG, ARS, JUV, GAL, SPO, BODO, RMA, BEN, LIV = 524, 57, 109, 610, 498, 5721, 86, 1903, 64


async def _load():
    async with test_session() as session:
        await _sync_matches(session, FIXTURE)
        await session.commit()


def _tie(bracket: dict, *team_ids: int) -> dict:
    ties = [t for r in bracket["rounds"] for t in r["matches"]]
    ties += bracket["playoffs"]["matches"] if bracket["playoffs"] else []
    return next(t for t in ties if {t["home_team"]["id"], t["away_team"]["id"]} == set(team_ids))


async def test_cl_bracket_shape(client):
    await _load()
    bracket = (await client.get("/api/v1/bracket")).json()
    assert [(r["stage"], len(r["matches"])) for r in bracket["rounds"]] == [
        ("LAST_16", 8), ("QUARTER_FINALS", 4), ("SEMI_FINALS", 2), ("FINAL", 1),
    ]
    assert len(bracket["playoffs"]["matches"]) == 8
    assert bracket["third_place"] is None
    # Final: PSG 1–1 Arsenal a.e.t., 4–3 on penalties.
    assert bracket["champion_team_id"] == PSG


async def test_aggregate_beats_leg_winner(client):
    """Juventus won the 2nd leg 3–2 a.e.t. but lost the tie 5–7 on aggregate."""
    await _load()
    tie = _tie((await client.get("/api/v1/bracket")).json(), JUV, GAL)
    assert tie["home_team"]["id"] == GAL  # orientation follows the first leg (GAL 5–2 JUV)
    assert (tie["score"]["home"], tie["score"]["away"]) == (7, 5)
    assert tie["winner_team_id"] == GAL
    assert tie["status"] == "FINISHED"
    assert [leg["id"] for leg in tie["legs"]] == [552055, 552063]


async def test_comeback_in_extra_time(client):
    """Bodø/Glimt won 3–0 at home; Sporting won 5–0 a.e.t. → Sporting through 5–3."""
    await _load()
    tie = _tie((await client.get("/api/v1/bracket")).json(), BODO, SPO)
    assert (tie["score"]["home"], tie["score"]["away"]) == (3, 5)
    assert tie["winner_team_id"] == SPO
    assert tie["score"]["duration"] == "EXTRA_TIME"


async def test_single_leg_final_is_the_match(client):
    await _load()
    final = (await client.get("/api/v1/bracket")).json()["rounds"][-1]["matches"][0]
    assert final["legs"] is None
    assert (final["score"]["home"], final["score"]["away"]) == (1, 1)
    assert (final["score"]["penalties_home"], final["score"]["penalties_away"]) == (4, 3)


async def test_tree_links_follow_the_real_bracket(client):
    await _load()
    bracket = (await client.get("/api/v1/bracket")).json()
    r16 = {t["id"]: t for t in bracket["rounds"][0]["matches"]}
    qf1 = _tie(bracket, PSG, LIV)
    feeders = {tid for tid, t in r16.items() if t["feeds_into_match_id"] == qf1["id"]}
    assert feeders == {552068, 552069}  # PSG–Chelsea and Galatasaray–Liverpool
    # Positions are a permutation of the slots, ordered top-down from the final.
    assert sorted(t["position"] for t in r16.values()) == list(range(8))


async def test_playoffs_feed_their_r16_tie(client):
    await _load()
    bracket = (await client.get("/api/v1/bracket")).json()
    ben_rma = _tie(bracket, BEN, RMA)
    assert ben_rma["winner_team_id"] == RMA
    rma_r16 = next(t for t in bracket["rounds"][0]["matches"] if RMA in (t["home_team"]["id"], t["away_team"]["id"]))
    assert ben_rma["feeds_into_match_id"] == rma_r16["id"]


async def test_team_detail_carries_ties(client):
    await _load()
    detail = (await client.get(f"/api/v1/teams/{JUV}")).json()
    assert len(detail["ties"]) == 1
    assert detail["ties"][0]["winner_team_id"] == GAL
    psg = (await client.get(f"/api/v1/teams/{PSG}")).json()
    assert [t["stage"] for t in psg["ties"]] == [  # chronological, the road to the trophy
        "PLAYOFFS", "LAST_16", "QUARTER_FINALS", "SEMI_FINALS", "FINAL",
    ]


def _m(id, stage, matchday, home=None, away=None, status="TIMED", hs=None, as_=None):
    return SimpleNamespace(
        id=id, stage=stage, matchday=matchday, home_team_id=home, away_team_id=away,
        status=status, home_score=hs, away_score=as_, penalties_home=None, penalties_away=None,
        duration="REGULAR", winner_team_id=None, group_name=None,
        utc_date=datetime(2027, 2, 10 + id % 10, tzinfo=timezone.utc),
    )


def test_unknown_teams_pair_by_leg_order():
    """Before the draw the feed may list TBD legs: n-th first leg ↔ n-th second leg."""
    matches = [_m(1, "LAST_16", 1), _m(2, "LAST_16", 1), _m(3, "LAST_16", 2), _m(4, "LAST_16", 2)]
    ties = build_ties(matches)
    assert [[leg.id for leg in t.legs] for t in ties] == [[1, 3], [2, 4]]


def test_live_second_leg_drives_status_and_no_winner_yet():
    first = _m(1, "QUARTER_FINALS", 1, home=10, away=20, status="FINISHED", hs=2, as_=0)
    second = _m(2, "QUARTER_FINALS", 2, home=20, away=10, status="IN_PLAY", hs=1, as_=0)
    (tie,) = build_ties([first, second])
    assert tie.status == "IN_PLAY"
    assert (tie.home_score, tie.away_score) == (2, 1)
    assert tie.winner_team_id is None
