import { useLocation, useNavigate } from "react-router-dom";
import { useCompetition } from "@/lib/competition";
import { COMPETITIONS, findCompetition, tabsFor } from "@/lib/competitions";

const ALL = "__all"; // the "All competitions…" option

/**
 * The page title doubles as the competition menu: current + archived
 * competitions, plus "All competitions…" → /competitions. Switching keeps the
 * viewer on the same tab when the target competition has it (bracket →
 * bracket), else lands on its default tab.
 */
export default function CompetitionPicker() {
  const competition = useCompetition();
  const navigate = useNavigate();
  const { pathname } = useLocation();

  const onChange = (slug: string) => {
    if (slug === ALL) return navigate("/competitions");
    const target = findCompetition(slug);
    if (!target) return;
    const tab = pathname.split("/")[2];
    const keepTab = tabsFor(target).some((t) => t.path === tab);
    navigate(`/${target.slug}/${keepTab ? tab : target.defaultTab}`);
  };

  return (
    <h1 className="comp-picker">
      <select
        className="comp-picker-select"
        value={competition.slug}
        onChange={(e) => onChange(e.target.value)}
        aria-label="Competition"
      >
        {COMPETITIONS.map((c) => (
          <option key={c.slug} value={c.slug}>
            {c.name}
            {c.archived ? " · archive" : ""}
          </option>
        ))}
        <option value={ALL}>All competitions…</option>
      </select>
    </h1>
  );
}
