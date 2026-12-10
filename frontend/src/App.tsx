import { BrowserRouter, Navigate, Routes, Route } from "react-router-dom";
import CompetitionLayout from "@/components/CompetitionLayout";
import { CURRENT_COMPETITION, LEGACY_TABS } from "@/lib/competitions";
import { TimeZoneProvider } from "@/lib/timezone";
import Competitions from "@/pages/Competitions";

const current = CURRENT_COMPETITION;

export default function App() {
  return (
    <TimeZoneProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Navigate to={`/${current.slug}/${current.defaultTab}`} replace />} />
          {/* Pre-archive links (/bracket, /groups…) and home-screen shortcuts → current competition. */}
          {LEGACY_TABS.map((tab) => (
            <Route key={tab} path={`/${tab}`} element={<Navigate to={`/${current.slug}/${tab}`} replace />} />
          ))}
          <Route path="/competitions" element={<Competitions />} />
          <Route path="/:slug/*" element={<CompetitionLayout />} />
        </Routes>
      </BrowserRouter>
    </TimeZoneProvider>
  );
}
