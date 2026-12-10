import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { CompetitionContext } from "@/lib/competition";

/**
 * Fetch on mount, then re-fetch every `interval` ms while the tab is visible.
 * Also re-fetches immediately when the tab becomes visible again.
 *
 * `interval` may be a number, or a function of the latest data — e.g. return a
 * short interval when a match is live and a long one otherwise. When the derived
 * interval changes, the timer resets to the new cadence.
 *
 * Archived competitions are frozen snapshots that never change, so inside one
 * the hook fetches once and never re-polls.
 */
export function usePolling<T>(
  fetcher: () => Promise<T>,
  interval: number | ((data: T | null) => number),
) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const archived = useContext(CompetitionContext)?.competition.archived ?? false;
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  const intervalMs = typeof interval === "function" ? interval(data) : interval;

  const refresh = useCallback(async () => {
    try {
      const result = await fetcherRef.current();
      setData(result);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Request failed");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
    if (archived) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") refresh();
    }, intervalMs);
    const onVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh, intervalMs, archived]);

  return { data, error, loading, refresh };
}
