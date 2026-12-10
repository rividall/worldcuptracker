import { apiGet, fetchJson } from "@/api/client";
import type {
  Bracket,
  CupNumbers,
  Group,
  LastSync,
  Match,
  TeamDetail,
  TeamListItem,
} from "@/api/types";
import { archiveBase, type Competition } from "@/lib/competitions";

/**
 * Data access for one competition. Pages get it via `useApi()` (lib/competition.tsx).
 *
 * Live competition → our backend (`/api/v1/<path>`).
 * Archived competition → the frozen snapshot (`/archive/<slug>/<path>.json`),
 * written by scripts/snapshot_competition.py with exactly these paths.
 * Keep the two in step: a new endpoint used here must also be added to the
 * snapshot script's path list, or archived competitions will 404 on it.
 */
export function makeApi(competition: Competition) {
  const get = <T>(path: string): Promise<T> =>
    competition.archived
      ? fetchJson<T>(`${archiveBase(competition)}${path}.json`)
      : apiGet<T>(path);

  return {
    getGroups: () => get<Group[]>("/groups"),
    getMatches: () => get<Match[]>("/matches"),
    getBracket: () => get<Bracket>("/bracket"),
    getLastSync: () => get<LastSync>("/meta/last-sync"),
    getTeams: () => get<TeamListItem[]>("/teams"),
    getTeam: (teamId: number) => get<TeamDetail>(`/teams/${teamId}`),
    getCupNumbers: () => get<CupNumbers>("/stats"),
  };
}

export type CompetitionApi = ReturnType<typeof makeApi>;
