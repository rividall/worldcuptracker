import { useEffect, useRef, useState } from "react";
import type { Bracket, Match, Tie } from "@/api/types";
import { anyLive, FINISHED_STATUS, IDLE_POLL_MS, isLive, LIVE_POLL_MS } from "@/api/types";
import LiveBadge from "@/components/LiveBadge";
import RadialBracket from "@/components/RadialBracket";
import { useKickoffFormatter } from "@/lib/timezone";
import { usePolling } from "@/hooks/usePolling";
import { useApi, useCompetition } from "@/lib/competition";

/** Every tie/match the page can show: the tree, CL play-offs, third place. */
function bracketMatches(b: Bracket): Tie[] {
  const matches: Tie[] = b.rounds.flatMap((r) => r.matches);
  if (b.playoffs) matches.push(...b.playoffs.matches);
  if (b.third_place) matches.push(b.third_place);
  return matches;
}

function bracketHasLive(b: Bracket): boolean {
  return anyLive(bracketMatches(b));
}

// The match a viewer most wants open by default: a live one if any, else the
// soonest upcoming knockout match. A two-legged tie carries its live/next leg's
// status and date, so ties work here unchanged.
function nextBracketMatch(b: Bracket): Tie | null {
  const matches = bracketMatches(b);
  const live = matches.find(isLive);
  if (live) return live;
  const upcoming = matches
    .filter((m) => m.status !== FINISHED_STATUS)
    .sort((a, c) => new Date(a.utc_date).getTime() - new Date(c.utc_date).getTime());
  return upcoming[0] ?? null;
}

const STAGE_LABELS: Record<string, string> = {
  PLAYOFFS: "Knockout play-off",
  LAST_32: "Round of 32",
  LAST_16: "Round of 16",
  QUARTER_FINALS: "Quarter-final",
  SEMI_FINALS: "Semi-final",
  THIRD_PLACE: "Third place",
  FINAL: "Final",
};

const KICKOFF_OPTS: Intl.DateTimeFormatOptions = {
  weekday: "short",
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZoneName: "short",
};

function scoreText(m: Match): string {
  return m.score.home !== null ? `${m.score.home}–${m.score.away}` : "vs";
}

/** One leg of a two-legged tie, in the detail panel. */
function LegRow({ leg, index, kickoffFormat }: { leg: Match; index: number; kickoffFormat: Intl.DateTimeFormat }) {
  const note =
    leg.score.duration === "PENALTY_SHOOTOUT"
      ? ` · pens ${leg.score.penalties_home}–${leg.score.penalties_away}`
      : leg.score.duration === "EXTRA_TIME"
        ? " · a.e.t."
        : "";
  return (
    <li className={`detail-leg${isLive(leg) ? " is-live" : ""}`}>
      <span className="detail-leg-label">{index === 0 ? "1st leg" : "2nd leg"}</span>
      <span className="detail-leg-match">
        {leg.home_team?.tla ?? "TBD"} {scoreText(leg)} {leg.away_team?.tla ?? "TBD"}
        {note}
      </span>
      <span className="detail-leg-time">
        {isLive(leg) ? <LiveBadge /> : kickoffFormat.format(new Date(leg.utc_date))}
      </span>
    </li>
  );
}

function MatchDetail({
  match,
  onClose,
  isNext,
}: {
  match: Tie;
  onClose: () => void;
  isNext: boolean;
}) {
  const kickoffFormat = useKickoffFormatter(KICKOFF_OPTS);
  const legs = match.legs && match.legs.length > 1 ? match.legs : null;
  const winner =
    match.winner_team_id === match.home_team?.id
      ? match.home_team
      : match.winner_team_id === match.away_team?.id
        ? match.away_team
        : null;
  return (
    <div className="match-detail" role="dialog" aria-label="Match details">
      <header>
        <span className="stage-label">{STAGE_LABELS[match.stage] ?? match.stage}</span>
        {isNext && !isLive(match) && <span className="next-up">Next up</span>}
        {isLive(match) && <LiveBadge />}
        <button className="close-btn" onClick={onClose} aria-label="Close">
          ×
        </button>
      </header>
      <div className="detail-teams">
        <span className="detail-team">
          {match.home_team?.crest_url && <img src={match.home_team.crest_url} alt="" />}
          {match.home_team?.name ?? "TBD"}
        </span>
        <span className="detail-score">
          {scoreText(match)}
          {legs && match.score.home !== null && <small className="detail-agg">agg.</small>}
        </span>
        <span className="detail-team">
          {match.away_team?.crest_url && <img src={match.away_team.crest_url} alt="" />}
          {match.away_team?.name ?? "TBD"}
        </span>
      </div>
      {legs ? (
        <>
          <ul className="detail-legs">
            {legs.map((leg, i) => (
              <LegRow key={leg.id} leg={leg} index={i} kickoffFormat={kickoffFormat} />
            ))}
          </ul>
          {winner && (
            <p className="detail-note">
              {winner.name} through
              {match.score.duration === "PENALTY_SHOOTOUT" && match.score.home === match.score.away
                ? ` on penalties (${match.score.penalties_home}–${match.score.penalties_away})`
                : " on aggregate"}
            </p>
          )}
        </>
      ) : (
        <>
          {match.score.duration === "PENALTY_SHOOTOUT" && (
            <p className="detail-note">
              After penalties: {match.score.penalties_home}–{match.score.penalties_away}
            </p>
          )}
          {match.score.duration === "EXTRA_TIME" && <p className="detail-note">After extra time</p>}
          <p className="detail-kickoff">{kickoffFormat.format(new Date(match.utc_date))}</p>
        </>
      )}
    </div>
  );
}

/** Compact tappable tie, for matches outside the radial tree (third place, CL play-offs). */
function TieChip({ tie, label, onSelect }: { tie: Tie; label?: string; onSelect: (t: Tie) => void }) {
  const side = (team: Tie["home_team"]) => (
    <span className={team && tie.winner_team_id === team.id ? "chip-team won" : "chip-team"}>
      {team?.crest_url && <img src={team.crest_url} alt="" className="crest-sm" />}
      {team?.tla ?? "TBD"}
    </span>
  );
  return (
    <button className={`tie-chip${isLive(tie) ? " is-live" : ""}`} onClick={() => onSelect(tie)}>
      {label && <span className="stage-label">{label}</span>}
      {side(tie.home_team)}
      <span className="chip-score">{scoreText(tie)}</span>
      {side(tie.away_team)}
    </button>
  );
}

export default function EliminationPhase() {
  const { getBracket } = useApi();
  const competition = useCompetition();
  const { data: bracket, error, loading } = usePolling(getBracket, (data) =>
    data && bracketHasLive(data) ? LIVE_POLL_MS : IDLE_POLL_MS,
  );
  const [selected, setSelected] = useState<Tie | null>(null);
  // Open the next/upcoming match by default, once, on first load. After that the
  // viewer is in control (tapping nodes, or closing the popover).
  const defaulted = useRef(false);
  useEffect(() => {
    if (defaulted.current || !bracket) return;
    const next = nextBracketMatch(bracket);
    if (next) {
      setSelected(next);
      defaulted.current = true;
    }
  }, [bracket]);

  if (loading) return <p className="state-msg">Loading bracket…</p>;
  if (error) return <p className="state-msg error">Couldn't load bracket: {error}</p>;

  const hasTree = !!bracket && bracket.rounds.some((round) => round.matches.length > 0);
  const playoffs = bracket?.playoffs?.matches ?? [];
  if (!bracket || (!hasTree && playoffs.length === 0))
    return (
      <p className="state-msg">
        {competition.format === "league"
          ? "The knockout bracket appears once the league phase is over and the draw is made."
          : "No knockout data yet — first sync pending."}
      </p>
    );

  const nextMatch = nextBracketMatch(bracket);

  return (
    <div className="elimination-phase">
      {hasTree ? (
        <RadialBracket bracket={bracket} onSelect={setSelected} label={`${competition.name} knockout bracket`} />
      ) : (
        <p className="state-msg">The Round of 16 bracket appears once the draw is made.</p>
      )}
      {bracket.third_place && (
        <div className="tie-chips">
          <TieChip tie={bracket.third_place} label="Third place" onSelect={setSelected} />
        </div>
      )}
      {playoffs.length > 0 && (
        <section className="playoffs" aria-label="Knockout play-offs">
          <h2 className="section-label">Knockout play-offs</h2>
          <div className="tie-chips">
            {playoffs.map((tie) => (
              <TieChip key={tie.id} tie={tie} onSelect={setSelected} />
            ))}
          </div>
        </section>
      )}
      {selected && (
        <MatchDetail
          match={selected}
          onClose={() => setSelected(null)}
          isNext={selected.id === nextMatch?.id}
        />
      )}
    </div>
  );
}
