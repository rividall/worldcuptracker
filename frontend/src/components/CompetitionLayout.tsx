import { useEffect } from "react";
import { Navigate, Route, Routes, useParams } from "react-router-dom";
import CompetitionPicker from "@/components/CompetitionPicker";
import SyncStatus from "@/components/SyncStatus";
import TabBar from "@/components/TabBar";
import TimezonePicker from "@/components/TimezonePicker";
import { CompetitionProvider } from "@/lib/competition";
import { CURRENT_COMPETITION, findCompetition, tabsFor } from "@/lib/competitions";
import CupNumbers from "@/pages/CupNumbers";
import EliminationPhase from "@/pages/EliminationPhase";
import GroupPhase from "@/pages/GroupPhase";
import LeaguePhase from "@/pages/LeaguePhase";
import MyTeam from "@/pages/MyTeam";

/** Everything under /<slug>/…: header, the competition's tabs, and its pages. */
export default function CompetitionLayout() {
  const { slug } = useParams();
  const competition = findCompetition(slug);

  useEffect(() => {
    if (competition) document.title = competition.name;
  }, [competition]);

  if (!competition) {
    const c = CURRENT_COMPETITION;
    return <Navigate to={`/${c.slug}/${c.defaultTab}`} replace />;
  }

  const base = `/${competition.slug}`;
  const home = <Navigate to={`${base}/${competition.defaultTab}`} replace />;
  const standingsTab = tabsFor(competition)[0].path; // "groups" or "league"
  const otherStandingsTab = standingsTab === "league" ? "groups" : "league";

  return (
    <CompetitionProvider key={competition.slug} competition={competition}>
      <header className="app-header">
        <CompetitionPicker />
        <div className="app-header-right">
          <SyncStatus />
          <TimezonePicker />
        </div>
      </header>
      <main className="app-main">
        <Routes>
          <Route index element={home} />
          <Route
            path={standingsTab}
            element={competition.format === "league" ? <LeaguePhase /> : <GroupPhase />}
          />
          {/* /worldcup2026/league or /champions2027/groups → that competition's standings tab */}
          <Route path={otherStandingsTab} element={<Navigate to={`${base}/${standingsTab}`} replace />} />
          <Route path="bracket" element={<EliminationPhase />} />
          <Route path="team" element={<MyTeam />} />
          <Route path="numbers" element={<CupNumbers />} />
          <Route path="*" element={home} />
        </Routes>
      </main>
      <TabBar />
    </CompetitionProvider>
  );
}
