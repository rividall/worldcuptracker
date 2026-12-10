import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { Team } from "@/api/types";
import { makeApi } from "@/api/futbol";
import { COMPETITIONS, CURRENT_COMPETITION, type Competition } from "@/lib/competitions";

/**
 * /competitions: every tournament this app has followed, in registry order,
 * each with its champion once decided (via the competition's own API: the
 * backend for the live one, bracket.json + teams.json for archives).
 */

function useChampion(competition: Competition): Team | null {
  const [champion, setChampion] = useState<Team | null>(null);
  useEffect(() => {
    let cancelled = false;
    const api = makeApi(competition);
    api
      .getBracket()
      .then(async (bracket) => {
        if (bracket.champion_team_id == null) return;
        const teams = await api.getTeams();
        const team = teams.find((t) => t.id === bracket.champion_team_id) ?? null;
        if (!cancelled) setChampion(team);
      })
      .catch(() => {
        /* no champion to show — the card still links through */
      });
    return () => {
      cancelled = true;
    };
  }, [competition]);
  return champion;
}

function CompetitionCard({ competition }: { competition: Competition }) {
  const champion = useChampion(competition);
  return (
    <li>
      <Link to={`/${competition.slug}/${competition.defaultTab}`} className="comp-card">
        <div className="comp-card-main">
          <span className={`comp-badge ${competition.archived ? "archived" : "live"}`}>
            {competition.archived ? "Archive" : "Live now"}
          </span>
          <h2>{competition.name}</h2>
          <span className="comp-dates">{competition.dates}</span>
        </div>
        {champion && (
          <div className="comp-champion">
            {champion.crest_url && <img src={champion.crest_url} alt="" />}
            <span>🏆 {champion.name}</span>
          </div>
        )}
      </Link>
    </li>
  );
}

export default function Competitions() {
  useEffect(() => {
    document.title = "Competitions";
  }, []);
  const current = CURRENT_COMPETITION;
  return (
    <>
      {/* Same fixed top bar as the tabs, with a way back to the live competition. */}
      <nav className="tab-bar" aria-label="Back">
        <Link className="tab" to={`/${current.slug}/${current.defaultTab}`}>
          ← {current.name}
        </Link>
      </nav>
      <header className="app-header">
        <h1>Competitions</h1>
      </header>
      <main className="app-main">
        <ul className="comp-list">
          {COMPETITIONS.map((c) => (
            <CompetitionCard key={c.slug} competition={c} />
          ))}
        </ul>
      </main>
    </>
  );
}
