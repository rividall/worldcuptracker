import { createContext, useContext, useMemo, type ReactNode } from "react";
import { makeApi, type CompetitionApi } from "@/api/futbol";
import type { Competition } from "@/lib/competitions";

interface CompetitionContextValue {
  competition: Competition;
  api: CompetitionApi;
}

export const CompetitionContext = createContext<CompetitionContextValue | null>(null);

/**
 * Provides the competition being viewed (from the /<slug> URL segment) and an
 * API bound to it — live backend or frozen archive. Mount it with
 * `key={competition.slug}` so switching competitions remounts every page and
 * nothing fetched for one competition leaks into another.
 */
export function CompetitionProvider({
  competition,
  children,
}: {
  competition: Competition;
  children: ReactNode;
}) {
  const value = useMemo(() => ({ competition, api: makeApi(competition) }), [competition]);
  return <CompetitionContext.Provider value={value}>{children}</CompetitionContext.Provider>;
}

function useCompetitionContext(): CompetitionContextValue {
  const ctx = useContext(CompetitionContext);
  if (!ctx) throw new Error("useCompetition must be used inside <CompetitionProvider>");
  return ctx;
}

export function useCompetition(): Competition {
  return useCompetitionContext().competition;
}

export function useApi(): CompetitionApi {
  return useCompetitionContext().api;
}
