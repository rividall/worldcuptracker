import { useEffect, useMemo, useRef, useState } from "react";
import type { Match, Standing } from "@/api/types";
import { anyLive, FINISHED_STATUS, IDLE_POLL_MS, LIVE_POLL_MS } from "@/api/types";
import { KICKOFF_OPTS, MatchRow, StandingsTable } from "@/components/GroupCard";
import { usePolling } from "@/hooks/usePolling";
import { useApi } from "@/lib/competition";
import { useKickoffFormatter } from "@/lib/timezone";

/**
 * Champions League league phase (2024+ format): one 36-team table, then the
 * fixtures swipeable matchday by matchday (same carousel pattern as the group
 * swipe: touch-native scroll-snap + arrow keys).
 */

// Top 8 → straight to the Round of 16; 9–24 → knockout play-offs; 25–36 out.
const ZONES = [
  { max: 8, className: "zone-direct", label: "Round of 16" },
  { max: 24, className: "zone-playoff", label: "Knockout play-offs" },
];

const zoneClass = (row: Standing) => ZONES.find((z) => row.position <= z.max)?.className ?? "";

function byMatchday(matches: Match[]): [number, Match[]][] {
  const days = new Map<number, Match[]>();
  for (const m of matches) {
    if (m.stage !== "LEAGUE_STAGE" || m.matchday == null) continue;
    (days.get(m.matchday) ?? days.set(m.matchday, []).get(m.matchday)!).push(m);
  }
  return [...days.entries()].sort(([a], [b]) => a - b);
}

/** First matchday with anything left to play; the last one once all are done. */
function currentMatchdayIndex(days: [number, Match[]][]): number {
  const index = days.findIndex(([, ms]) => ms.some((m) => m.status !== FINISHED_STATUS));
  return index === -1 ? days.length - 1 : index;
}

export default function LeaguePhase() {
  const { getGroups, getMatches } = useApi();
  const matchesQuery = usePolling(getMatches, (data) => (data && anyLive(data) ? LIVE_POLL_MS : IDLE_POLL_MS));
  const live = matchesQuery.data ? anyLive(matchesQuery.data) : false;
  // Standings move when matches are live, so follow the matches' cadence.
  const tableQuery = usePolling(getGroups, () => (live ? LIVE_POLL_MS : IDLE_POLL_MS));
  const kickoffFormat = useKickoffFormatter(KICKOFF_OPTS);

  const days = useMemo(() => byMatchday(matchesQuery.data ?? []), [matchesQuery.data]);
  const [active, setActive] = useState(0);
  const trackRef = useRef<HTMLDivElement>(null);
  const positioned = useRef(false);

  const scrollTo = (index: number, smooth = true) => {
    const track = trackRef.current;
    if (!track || days.length === 0) return;
    const clamped = Math.max(0, Math.min(days.length - 1, index));
    track.scrollTo({ left: clamped * track.clientWidth, behavior: smooth ? "smooth" : "auto" });
    setActive(clamped);
  };

  // Open on the current matchday, once.
  useEffect(() => {
    // Wait until the carousel is mounted (it renders after the table loads).
    if (positioned.current || days.length === 0 || !trackRef.current) return;
    positioned.current = true;
    scrollTo(currentMatchdayIndex(days), false);
  });

  const onScroll = () => {
    const track = trackRef.current;
    if (track) setActive(Math.round(track.scrollLeft / track.clientWidth));
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "ArrowLeft") scrollTo(active - 1);
      if (event.key === "ArrowRight") scrollTo(active + 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (tableQuery.loading) return <p className="state-msg">Loading league…</p>;
  if (tableQuery.error) return <p className="state-msg error">Couldn't load league: {tableQuery.error}</p>;
  const table = tableQuery.data?.[0];
  if (!table) return <p className="state-msg">No league data yet — first sync pending.</p>;

  return (
    <div className="league-phase">
      <article className="group-card" aria-label={table.name}>
        <h2>{table.name}</h2>
        <StandingsTable standings={table.standings} rowClass={zoneClass} />
        <ul className="zone-legend">
          {ZONES.map((z) => (
            <li key={z.className}>
              <span className={`zone-swatch ${z.className}`} aria-hidden="true" />
              {z.label}
            </li>
          ))}
        </ul>
      </article>

      {days.length > 0 && (
        <section className="matchdays" aria-label="Fixtures by matchday">
          <div className="carousel" ref={trackRef} onScroll={onScroll}>
            {days.map(([day, matches]) => (
              <div className="carousel-item" key={day}>
                <article className="group-card" aria-label={`Matchday ${day}`}>
                  <h2>Matchday {day}</h2>
                  <ul className="match-list">
                    {matches.map((match) => (
                      <MatchRow key={match.id} match={match} kickoffFormat={kickoffFormat} />
                    ))}
                  </ul>
                </article>
              </div>
            ))}
          </div>
          <div className="carousel-nav">
            <button
              className="nav-btn"
              onClick={() => scrollTo(active - 1)}
              disabled={active === 0}
              aria-label="Previous matchday"
            >
              ‹
            </button>
            <div className="dots" role="tablist" aria-label="Matchdays">
              {days.map(([day], index) => (
                <button
                  key={day}
                  className={`dot${index === active ? " active" : ""}`}
                  onClick={() => scrollTo(index)}
                  aria-label={`Matchday ${day}`}
                >
                  {day}
                </button>
              ))}
            </div>
            <button
              className="nav-btn"
              onClick={() => scrollTo(active + 1)}
              disabled={active === days.length - 1}
              aria-label="Next matchday"
            >
              ›
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
