/**
 * Competition registry — every tournament this app has followed or follows.
 *
 * Each competition lives at its own URL: futbol.buenalynch.com/<slug>/<tab>.
 *
 * - The ONE live competition (`archived: false`) reads from our backend
 *   (`/api/v1`), which mirrors `FOOTBALL_DATA_COMPETITION` from football-data.org.
 * - Archived competitions are frozen static snapshots in
 *   `frontend/public/archive/<slug>/` (written by `make snapshot`), served as
 *   plain JSON files and never polled. They survive any backend/DB change.
 *
 * Switching to a new competition: snapshot the old one, flip it to
 * `archived: true`, add the new entry. Full runbook:
 * docs/research/competition-archive-deployment.md
 */

/** "groups" = lettered groups → knockout (World Cup). "league" = one big table → knockout (UCL). */
export type CompetitionFormat = "groups" | "league";

export interface Competition {
  /** URL segment, e.g. "worldcup2026" → /worldcup2026/bracket */
  slug: string;
  /** Header title / menu label */
  name: string;
  format: CompetitionFormat;
  /** true → served from the static snapshot at /archive/<slug>/, never polled */
  archived: boolean;
  /** Tab opened when landing on /<slug> */
  defaultTab: string;
  /** Shown on the /competitions page, e.g. "Jun 11 – Jul 19, 2026" */
  dates: string;
}

export const COMPETITIONS: Competition[] = [
  {
    slug: "champions2027",
    name: "Champions League 26/27",
    format: "league",
    archived: false,
    defaultTab: "league",
    dates: "Sep 2026 – May 2027",
  },
  {
    slug: "worldcup2026",
    name: "World Cup 2026",
    format: "groups",
    archived: true,
    defaultTab: "bracket",
    dates: "Jun 11 – Jul 19, 2026",
  },
];

/** The competition `/` and legacy un-prefixed links (/bracket, /groups…) land on. */
export const CURRENT_COMPETITION: Competition =
  COMPETITIONS.find((c) => !c.archived) ?? COMPETITIONS[0];

export function findCompetition(slug: string | undefined): Competition | undefined {
  return COMPETITIONS.find((c) => c.slug === slug);
}

/** Base URL of an archived competition's static JSON snapshot. */
export function archiveBase(c: Competition): string {
  return `/archive/${c.slug}`;
}

export interface Tab {
  path: string;
  label: string;
}

/** The standings tab differs by format; the rest are shared. */
export function tabsFor(c: Competition): Tab[] {
  const standings: Tab =
    c.format === "league" ? { path: "league", label: "League" } : { path: "groups", label: "Groups" };
  return [
    standings,
    { path: "bracket", label: "Bracket" },
    { path: "team", label: "My Team" },
    { path: "numbers", label: c.format === "league" ? "Numbers" : "Cup Numbers" },
  ];
}

/** Every tab path that has ever existed — legacy /<tab> links redirect into the current competition. */
export const LEGACY_TABS = ["groups", "league", "bracket", "team", "numbers"];
