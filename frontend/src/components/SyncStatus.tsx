import { usePolling } from "@/hooks/usePolling";
import { useApi, useCompetition } from "@/lib/competition";

function relativeTime(iso: string): string {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  return `${hours} h ago`;
}

function LiveSyncStatus() {
  const { getLastSync } = useApi();
  const { data } = usePolling(getLastSync, 60_000);

  if (!data || !data.last_sync_at) return null;
  return (
    <span className="sync-status" title={data.detail ?? undefined}>
      {data.status === "error" ? "⚠ last sync failed · " : ""}
      Updated {relativeTime(data.last_sync_at)}
    </span>
  );
}

export default function SyncStatus() {
  // Archived competitions are frozen: say so instead of "updated N h ago".
  if (useCompetition().archived)
    return <span className="sync-status archived">Archive · final results</span>;
  return <LiveSyncStatus />;
}
