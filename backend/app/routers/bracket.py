from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models import Match, Team
from app.routers._serializers import match_out, tie_out
from app.schemas import BracketMatchOut, BracketOut, RoundOut
from app.services.bracket import build_positions, round_order_for
from app.services.ties import build_ties

router = APIRouter(prefix="/api/v1/bracket", tags=["bracket"])

# Knockout stages that aren't part of the league/group phase.
NON_KNOCKOUT = ("GROUP_STAGE", "LEAGUE_STAGE")


@router.get("", response_model=BracketOut)
async def get_bracket(db: AsyncSession = Depends(get_db)) -> BracketOut:
    knockout = (
        (await db.execute(select(Match).where(Match.stage.not_in(NON_KNOCKOUT)))).scalars().all()
    )
    teams = {t.id: t for t in (await db.execute(select(Team))).scalars()}

    # Single matches (World Cup) and two-legged ties (Champions League) alike.
    ties = build_ties(knockout)
    order = round_order_for(ties)
    tree = [t for t in ties if t.stage in order]
    positions, feeds_into = build_positions(tree, order)

    rounds = []
    for stage in order:
        stage_ties = sorted((t for t in tree if t.stage == stage), key=lambda t: positions[t.id])
        rounds.append(
            RoundOut(
                stage=stage,
                matches=[
                    BracketMatchOut(
                        **tie_out(t, teams).model_dump(),
                        position=positions[t.id],
                        feeds_into_match_id=feeds_into[t.id],
                    )
                    for t in stage_ties
                ],
            )
        )

    # CL knockout play-offs: listed beside the tree, linked to the R16 tie their
    # winner was drawn into (known once the R16 fixtures exist).
    playoffs = None
    playoff_ties = [t for t in ties if t.stage == "PLAYOFFS"]
    if playoff_ties:
        first_round = [t for t in tree if t.stage == (order[0] if order else None)]
        playoffs = RoundOut(
            stage="PLAYOFFS",
            matches=[
                BracketMatchOut(
                    **tie_out(t, teams).model_dump(),
                    position=index,
                    feeds_into_match_id=next(
                        (
                            r.id
                            for r in first_round
                            if t.winner_team_id is not None
                            and t.winner_team_id in (r.home_team_id, r.away_team_id)
                        ),
                        None,
                    ),
                )
                for index, t in enumerate(sorted(playoff_ties, key=lambda t: t.id))
            ],
        )

    third = next((m for m in knockout if m.stage == "THIRD_PLACE"), None)
    final = next((t for t in tree if t.stage == "FINAL"), None)
    return BracketOut(
        rounds=rounds,
        third_place=match_out(third, teams) if third else None,
        playoffs=playoffs,
        champion_team_id=final.winner_team_id if final else None,
    )
