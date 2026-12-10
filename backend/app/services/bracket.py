"""Bracket structure derivation.

football-data.org exposes no bracket adjacency and match IDs are NOT in
bracket order (see docs/research/football-data-analysis.md §5). Strategy:

1. Link by winner: a finished match whose winner appears in a later-round
   match feeds that match. Exact; coverage grows as rounds resolve.
2. Positions assigned top-down from the FINAL (position 0): parent at
   position p expects children at 2p and 2p+1. Linked children take their
   slots; unlinked children fill remaining slots in ID order.

Pure functions over Match-like objects (needs: id, stage, winner_team_id,
home_team_id, away_team_id) so this is unit-testable without a DB. The router
feeds it ties (services/ties.py), which duck-type as matches: a World Cup tie
is one match, a Champions League tie is two legs.
"""

# Every round of a single-elimination tree, outermost first. A competition's
# tree starts at the earliest of these it actually has: LAST_32 for the 2026
# World Cup, LAST_16 for the Champions League (whose PLAYOFFS round sits
# outside the tree: its winners are drawn into R16 slots, not id-ordered).
TREE_STAGES = ["LAST_64", "LAST_32", "LAST_16", "QUARTER_FINALS", "SEMI_FINALS", "FINAL"]

# Kept for callers/tests that mean the World Cup 2026 tree.
ROUND_ORDER = ["LAST_32", "LAST_16", "QUARTER_FINALS", "SEMI_FINALS", "FINAL"]


def round_order_for(matches: list) -> list[str]:
    """The tree's rounds, from the earliest stage present through FINAL."""
    present = {m.stage for m in matches}
    for index, stage in enumerate(TREE_STAGES):
        if stage in present:
            return TREE_STAGES[index:]
    return []

# Fixed 2026 bracket slot order, by football-data match id.
#
# Winner-linking (below) reconstructs adjacency for rounds that have been PLAYED.
# For rounds still to come, football-data leaves teams null and exposes no
# adjacency, so we fall back to ordering by match id — which assumes id order ==
# bracket order. That holds for the QUARTER_FINALS, SEMI_FINALS and FINAL: their
# ids ARE in bracket order (QF 537383/537384 feed one semi, 537385/537386 the
# other). It does NOT hold for the ROUND OF 16, whose two middle pairs are
# numbered into the wrong quarters. Verified against the live QF team
# assignments (2026-07-04): QF 537383←R16 375,376; 537384←379,380; 537385←
# 377,378; 537386←381,382 — i.e. R16 (379,380) and (377,378) are transposed vs
# id order. Pinning the true R16 order keeps France/Spain in one half and
# Norway·England/Argentina in the other; once R16 is played, winner-linking
# confirms the same thing.
#
# (An earlier version also swapped the quarter-finals — that was wrong: it was
# based on reverse-engineering the R16→QF feeders before the QFs had real teams,
# and it crossed the halves. The QF ids never needed reordering.)
BRACKET_ORDER: dict[str, list[int]] = {
    # R16 slots 0..7 in bracket order (middle two pairs swapped vs. id order).
    "LAST_16": [537375, 537376, 537379, 537380, 537377, 537378, 537381, 537382],
}


def _bracket_key(match) -> int:
    """Slot order for a match: the fixed template when known, else match id."""
    order = BRACKET_ORDER.get(match.stage)
    if order and match.id in order:
        return order.index(match.id)
    return match.id


def build_positions(
    matches: list, round_order: list[str] | None = None
) -> tuple[dict[int, int], dict[int, int | None]]:
    """Return (positions, feeds_into) keyed by match id.

    positions: index of each knockout match within its round, bracket order.
    feeds_into: match id of the next-round match this one feeds (or None).
    round_order: the tree's rounds outermost-first (default: derived from data).
    """
    order = round_order if round_order is not None else round_order_for(matches)
    if not order:
        return {}, {}
    rounds = {
        stage: sorted((m for m in matches if m.stage == stage), key=_bracket_key)
        for stage in order
    }

    positions: dict[int, int] = {}
    feeds_into: dict[int, int | None] = {}

    # Final sits at position 0.
    for match in rounds["FINAL"]:
        positions[match.id] = 0
        feeds_into[match.id] = None

    # Walk down: assign child positions from parent positions.
    for round_index in range(len(order) - 1, 0, -1):
        parents = rounds[order[round_index]]
        children = rounds[order[round_index - 1]]
        # Later rounds may not be listed yet (e.g. a CL final fixture before
        # the draw): place any unpositioned parent in id order, and size the
        # child round by whichever is bigger, so every listed match gets a slot.
        for index, parent in enumerate(parents):
            positions.setdefault(parent.id, index)
            feeds_into.setdefault(parent.id, None)
        slot_count = max(2 * len(parents), len(children))
        taken: set[int] = set()
        unlinked: list = []

        # Pass 1: children linked to a parent by winner.
        parent_children: dict[int, list] = {p.id: [] for p in parents}
        for child in children:
            parent = _find_parent(child, parents)
            if parent is not None:
                parent_children[parent.id].append(child)
            else:
                unlinked.append(child)

        for parent in parents:
            base = 2 * positions[parent.id]
            for offset, child in enumerate(sorted(parent_children[parent.id], key=lambda m: m.id)[:2]):
                positions[child.id] = base + offset
                feeds_into[child.id] = parent.id
                taken.add(base + offset)

        # Pass 2: unlinked children fill remaining slots in ID order.
        free_slots = [s for s in range(slot_count) if s not in taken]
        for child, slot in zip(unlinked, free_slots):
            positions[child.id] = slot
            # Feed target implied by geometry: parent at slot // 2.
            parent = next((p for p in parents if positions[p.id] == slot // 2), None)
            feeds_into[child.id] = parent.id if parent else None

    return positions, feeds_into


def _find_parent(child, parents):
    if child.winner_team_id is None:
        return None
    for parent in parents:
        if child.winner_team_id in (parent.home_team_id, parent.away_team_id):
            return parent
    return None
