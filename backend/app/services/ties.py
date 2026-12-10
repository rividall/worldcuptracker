"""Knockout ties: one or two legs between the same two teams.

The World Cup plays every knockout round as a single match; the Champions
League plays two legs (home and away) in every round except the final.
football-data lists each leg as its own match (stage + `matchday` 1/2) and
its per-leg `winner` says nothing about the tie: e.g. CL 2025/26 play-off
Juventus–Galatasaray, 2nd leg Juventus won 3–2 after extra time but went out
5–7 on aggregate. So ties are derived here, from `matches` (CLAUDE.md: the
bracket is derived, not stored):

- Legs pair up by (stage, the two teams). Fixtures whose teams aren't known yet
  pair by order instead: the n-th first leg with the n-th second leg (ids are
  allocated that way: verified on CL 2024/25 and 2025/26).
- Tie winner = more goals on aggregate (in play: regular + extra time; away
  goals no longer count). Level on aggregate → the shootout at the end of the
  last leg; failing that, the feed's winner for the last leg.
- A single-match tie just mirrors its match (incl. its shootout winner), so the
  World Cup bracket is unchanged.

Pure functions over Match-like objects (id, stage, utc_date, status,
home/away_team_id, home/away_score, penalties_home/away, duration,
winner_team_id, matchday): unit-testable without a DB.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime

LIVE_STATUSES = ("IN_PLAY", "PAUSED", "LIVE")
FINISHED = "FINISHED"


@dataclass
class Tie:
    """Duck-types as a Match for bracket.build_positions and the serializers."""

    id: int  # id of the first leg (unique, stable)
    stage: str
    legs: list = field(default_factory=list)  # chronological
    # Orientation follows the first leg: its home team is the tie's "home".
    home_team_id: int | None = None
    away_team_id: int | None = None
    home_score: int | None = None  # aggregate, from home_team_id's side
    away_score: int | None = None
    penalties_home: int | None = None
    penalties_away: int | None = None
    duration: str = "REGULAR"
    status: str = "TIMED"
    utc_date: datetime | None = None
    winner_team_id: int | None = None
    group_name: str | None = None
    matchday: int | None = None

    @property
    def two_legged(self) -> bool:
        return len(self.legs) > 1


def _goals_for(match, team_id: int | None) -> int | None:
    """Goals `team_id` scored in `match` (in play, no shootout); None if unplayed."""
    if match.home_score is None or match.away_score is None or team_id is None:
        return None
    if match.home_team_id == team_id:
        return match.home_score
    if match.away_team_id == team_id:
        return match.away_score
    return None


def _penalties_for(match, team_id: int | None) -> int | None:
    if match.home_team_id == team_id:
        return match.penalties_home
    if match.away_team_id == team_id:
        return match.penalties_away
    return None


def _make_tie(legs: list) -> Tie:
    legs = sorted(legs, key=lambda m: (m.utc_date, m.id))
    first, last = legs[0], legs[-1]
    tie = Tie(
        id=first.id,
        stage=first.stage,
        legs=legs,
        home_team_id=first.home_team_id,
        away_team_id=first.away_team_id,
    )

    if len(legs) == 1:
        # Single match: mirror it exactly (World Cup behaviour).
        for attr in (
            "home_score", "away_score", "penalties_home", "penalties_away",
            "duration", "status", "utc_date", "winner_team_id", "group_name", "matchday",
        ):
            setattr(tie, attr, getattr(first, attr))
        return tie

    home, away = tie.home_team_id, tie.away_team_id
    played = [m for m in legs if m.home_score is not None and m.away_score is not None]
    if played:
        tie.home_score = sum(_goals_for(m, home) or 0 for m in played)
        tie.away_score = sum(_goals_for(m, away) or 0 for m in played)
    tie.penalties_home = _penalties_for(last, home)
    tie.penalties_away = _penalties_for(last, away)
    tie.duration = last.duration or "REGULAR"

    live = next((m for m in legs if m.status in LIVE_STATUSES), None)
    pending = next((m for m in legs if m.status != FINISHED), None)
    if live is not None:
        tie.status, tie.utc_date = live.status, live.utc_date
    elif pending is not None:
        tie.status, tie.utc_date = pending.status, pending.utc_date
    else:
        tie.status, tie.utc_date = FINISHED, last.utc_date

    if tie.status == FINISHED and home is not None and away is not None:
        tie.winner_team_id = _aggregate_winner(tie, last)
    return tie


def _aggregate_winner(tie: Tie, last) -> int | None:
    if tie.home_score is None or tie.away_score is None:
        return last.winner_team_id
    if tie.home_score != tie.away_score:
        return tie.home_team_id if tie.home_score > tie.away_score else tie.away_team_id
    if tie.penalties_home is not None and tie.penalties_away is not None:
        if tie.penalties_home != tie.penalties_away:
            return tie.home_team_id if tie.penalties_home > tie.penalties_away else tie.away_team_id
    return last.winner_team_id


def build_ties(matches: list) -> list[Tie]:
    """Group knockout matches into ties, chronological by first leg."""
    by_stage: dict[str, list] = {}
    for m in matches:
        by_stage.setdefault(m.stage, []).append(m)

    ties: list[Tie] = []
    for stage, stage_matches in by_stage.items():
        paired: dict[frozenset, list] = {}
        unknown: list = []
        for m in stage_matches:
            if m.home_team_id is not None and m.away_team_id is not None:
                paired.setdefault(frozenset((m.home_team_id, m.away_team_id)), []).append(m)
            else:
                unknown.append(m)
        groups = list(paired.values())

        # TBD fixtures: zip first legs with second legs by id when the feed
        # marks legs via matchday; otherwise each match is its own tie.
        firsts = sorted((m for m in unknown if m.matchday == 1), key=lambda m: m.id)
        seconds = sorted((m for m in unknown if m.matchday == 2), key=lambda m: m.id)
        if firsts and len(firsts) == len(seconds):
            groups += [[a, b] for a, b in zip(firsts, seconds)]
            unknown = [m for m in unknown if m.matchday not in (1, 2)]
        groups += [[m] for m in unknown]

        ties += [_make_tie(g) for g in groups]
    return sorted(ties, key=lambda t: (t.legs[0].utc_date, t.id))
