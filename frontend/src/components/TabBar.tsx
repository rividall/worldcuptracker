import { NavLink } from "react-router-dom";
import { useCompetition } from "@/lib/competition";
import { tabsFor } from "@/lib/competitions";

export default function TabBar() {
  const competition = useCompetition();
  return (
    <nav className="tab-bar" aria-label="Tournament phases">
      {tabsFor(competition).map((tab) => (
        <NavLink
          key={tab.path}
          to={`/${competition.slug}/${tab.path}`}
          className={({ isActive }) => (isActive ? "tab active" : "tab")}
        >
          {tab.label}
        </NavLink>
      ))}
    </nav>
  );
}
