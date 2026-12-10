import type { Bracket, BracketMatch, Team } from "@/api/types";
import { isLive } from "@/api/types";

/**
 * Radial knockout bracket: team slots on the outer ring, one ring per round
 * advancing inward, trophy/champion at the center. Pure SVG, polar coordinates
 * computed from each match's bracket `position`.
 *
 * Sized from the data: the World Cup 2026 tree has 5 rounds (32 teams outside,
 * LAST_32 → FINAL), the Champions League tree 4 (16 teams, LAST_16 → FINAL;
 * its play-offs are listed beside the bracket). A "match" here may be a
 * two-legged tie: score = aggregate, winner = aggregate winner.
 */

const SIZE = 1000;
const CENTER = SIZE / 2;
const TEAM_RING_RADIUS = 452;
const OUTER_ROUND_RADIUS = 368; // first round's match nodes
const INNER_ROUND_RADIUS = 134; // the semi-finals
// Match node size by distance from the center: FINAL, SF, QF, R16, R32.
const MATCH_NODE_RADII = [46, 28, 25, 23, 21];

/** Ring radius of round `ri` of `n` (the final, ri = n-1, sits at the center). */
function roundRadius(ri: number, n: number): number {
  if (ri === n - 1) return 0;
  if (n <= 2) return OUTER_ROUND_RADIUS;
  return OUTER_ROUND_RADIUS - (ri * (OUTER_ROUND_RADIUS - INNER_ROUND_RADIUS)) / (n - 2);
}

function matchNodeRadius(ri: number, n: number): number {
  return MATCH_NODE_RADII[Math.min(n - 1 - ri, MATCH_NODE_RADII.length - 1)];
}

function polar(radius: number, slots: number, position: number): [number, number] {
  const angle = ((-90 + ((position + 0.5) * 360) / slots) * Math.PI) / 180;
  return [CENTER + radius * Math.cos(angle), CENTER + radius * Math.sin(angle)];
}

function Crest({
  team,
  x,
  y,
  r,
  clipId,
  dim,
}: {
  team: Team | null;
  x: number;
  y: number;
  r: number;
  clipId: string;
  dim?: boolean;
}) {
  return (
    <g className={dim ? "node dim" : "node"}>
      <clipPath id={clipId}>
        <circle cx={x} cy={y} r={r - 2} />
      </clipPath>
      <circle cx={x} cy={y} r={r} className="node-bg" />
      {team?.crest_url ? (
        <image
          href={team.crest_url}
          x={x - r + 2}
          y={y - r + 2}
          width={2 * (r - 2)}
          height={2 * (r - 2)}
          clipPath={`url(#${clipId})`}
          preserveAspectRatio="xMidYMid slice"
        />
      ) : (
        <text x={x} y={y + 4} className="node-tbd">
          {team?.tla ?? "·"}
        </text>
      )}
    </g>
  );
}

interface Props {
  bracket: Bracket;
  onSelect: (match: BracketMatch) => void;
  label: string;
}

export default function RadialBracket({ bracket, onSelect, label }: Props) {
  const rounds = bracket.rounds; // outermost round … FINAL, matches sorted by position
  const n = rounds.length;
  // Slots per round in a full tree (final = 1), so a partly-listed round still
  // lands on the right angles; never fewer than the matches actually listed.
  const slotsFor = (ri: number) => Math.max(2 ** (n - 1 - ri), rounds[ri].matches.length, 1);
  const teamSlots = 2 * slotsFor(0);
  const teamNodeRadius = teamSlots <= 16 ? 34 : 26; // bigger crests when there's room
  const teamById = new Map<number, Team>();
  for (const round of rounds) {
    for (const match of round.matches) {
      if (match.home_team) teamById.set(match.home_team.id, match.home_team);
      if (match.away_team) teamById.set(match.away_team.id, match.away_team);
    }
  }
  const positionOf = new Map<number, [number, number]>();
  rounds.forEach((round, ri) => {
    for (const match of round.matches) {
      positionOf.set(match.id, polar(roundRadius(ri, n), slotsFor(ri), match.position));
    }
  });

  const final = rounds[n - 1]?.matches[0];
  const finalRadius = MATCH_NODE_RADII[0];
  const champion = bracket.champion_team_id
    ? (teamById.get(bracket.champion_team_id) ?? null)
    : null;

  const connectors: React.ReactElement[] = [];
  const nodes: React.ReactElement[] = [];

  rounds.forEach((round, ri) => {
    round.matches.forEach((match) => {
      const [x, y] = polar(roundRadius(ri, n), slotsFor(ri), match.position);

      // Outer ring: team slots + connectors into the first-round match node.
      if (ri === 0) {
        ([
          [match.home_team, 2 * match.position],
          [match.away_team, 2 * match.position + 1],
        ] as const).forEach(([team, slot], side) => {
          const [tx, ty] = polar(TEAM_RING_RADIUS, teamSlots, slot);
          const won = team !== null && match.winner_team_id === team.id;
          // Only dim the loser when there's an actual winner. A finished match
          // with no winner set (the feed hasn't settled the result yet) must
          // not grey out BOTH teams.
          const lost =
            match.status === "FINISHED" &&
            match.winner_team_id !== null &&
            team !== null &&
            match.winner_team_id !== team.id;
          connectors.push(
            <line
              key={`t${match.id}-${side}`}
              x1={tx}
              y1={ty}
              x2={x}
              y2={y}
              className={won ? "link won" : "link"}
            />
          );
          nodes.push(
            <g
              key={`team-${match.id}-${side}`}
              onClick={() => onSelect(match)}
              className="clickable"
            >
              <Crest
                team={team}
                x={tx}
                y={ty}
                r={teamNodeRadius}
                clipId={`clip-t${match.id}-${side}`}
                dim={lost}
              />
            </g>
          );
        });
      }

      // Connector to the next round inward.
      if (match.feeds_into_match_id !== null) {
        const parent = positionOf.get(match.feeds_into_match_id);
        if (parent) {
          connectors.push(
            <line
              key={`m${match.id}`}
              x1={x}
              y1={y}
              x2={parent[0]}
              y2={parent[1]}
              className={match.winner_team_id !== null ? "link won" : "link"}
            />
          );
        }
      }

      // The match node itself (final rendered separately at the center).
      if (ri < n - 1) {
        const winner = match.winner_team_id ? (teamById.get(match.winner_team_id) ?? null) : null;
        nodes.push(
          <g key={`match-${match.id}`} onClick={() => onSelect(match)} className="clickable">
            {isLive(match) && (
              <circle cx={x} cy={y} r={matchNodeRadius(ri, n) + 6} className="pulse" />
            )}
            <Crest
              team={winner}
              x={x}
              y={y}
              r={matchNodeRadius(ri, n)}
              clipId={`clip-m${match.id}`}
            />
          </g>
        );
      }
    });
  });

  return (
    <svg
      viewBox={`0 0 ${SIZE} ${SIZE}`}
      className="radial-bracket"
      role="img"
      aria-label={label}
    >
      <defs>
        <radialGradient id="trophy-glow">
          <stop offset="0%" stopColor="var(--gold)" stopOpacity="0.35" />
          <stop offset="100%" stopColor="var(--gold)" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx={CENTER} cy={CENTER} r={150} fill="url(#trophy-glow)" />
      {connectors}
      {nodes}
      {/* Center: champion crest once decided, trophy until then. */}
      <g
        className="clickable"
        onClick={() => final && onSelect(final)}
        aria-label="Final"
      >
        {final && isLive(final) && (
          <circle cx={CENTER} cy={CENTER} r={finalRadius + 8} className="pulse" />
        )}
        {champion ? (
          <Crest
            team={champion}
            x={CENTER}
            y={CENTER}
            r={finalRadius}
            clipId="clip-champion"
          />
        ) : (
          <text x={CENTER} y={CENTER + 18} className="trophy">
            🏆
          </text>
        )}
      </g>
    </svg>
  );
}
