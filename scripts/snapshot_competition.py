#!/usr/bin/env python3
"""Freeze a competition into a static archive served at futbol.buenalynch.com/<slug>.

Reads every endpoint the frontend uses from a running futbol API and writes
the responses as plain JSON into frontend/public/archive/<slug>/, mirroring the
API paths (/teams/760 -> teams/760.json). Team crests are downloaded too and
rewritten to local URLs, so the archive keeps working even if football-data.org
changes or drops its crest URLs. Then the frontend's competition registry
(frontend/src/lib/competitions.ts) marks the slug `archived: true` and reads the
files instead of the live backend.

Stdlib only — runs anywhere with python3. Usually via `make snapshot SLUG=...`.

    python3 scripts/snapshot_competition.py --slug worldcup2026 --name "World Cup 2026"
    python3 scripts/snapshot_competition.py --slug champions2027 --name "Champions League 26/27" \\
        --source http://localhost:3007/api/v1

Archives are meant to be frozen: an existing archive is never overwritten
unless --force is given.

Keep PATHS in step with frontend/src/api/futbol.ts (makeApi).
"""

from __future__ import annotations

import argparse
import json
import shutil
import sys
import tempfile
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
ARCHIVE_ROOT = REPO / "frontend" / "public" / "archive"
DEFAULT_SOURCE = "https://futbol.buenalynch.com/api/v1"
USER_AGENT = "futbol-snapshot/1.0"

# Every collection endpoint makeApi() reads. /teams/<id> is added per team.
PATHS = ["/groups", "/matches", "/bracket", "/stats", "/teams", "/meta/last-sync"]
CREST_KEYS = ("crest_url", "team_crest")


def fetch(url: str) -> bytes:
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(request, timeout=30) as response:
        return response.read()


def fetch_json(url: str):
    return json.loads(fetch(url))


def collect_crests(node, found: set[str]) -> None:
    if isinstance(node, dict):
        for key, value in node.items():
            if key in CREST_KEYS and isinstance(value, str) and value.startswith("http"):
                found.add(value)
            else:
                collect_crests(value, found)
    elif isinstance(node, list):
        for item in node:
            collect_crests(item, found)


def rewrite_crests(node, mapping: dict[str, str]):
    if isinstance(node, dict):
        return {
            k: (mapping.get(v, v) if k in CREST_KEYS and isinstance(v, str) else rewrite_crests(v, mapping))
            for k, v in node.items()
        }
    if isinstance(node, list):
        return [rewrite_crests(item, mapping) for item in node]
    return node


def write_json(path: Path, data) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--slug", required=True, help="URL segment, e.g. worldcup2026")
    parser.add_argument("--name", required=True, help='Display name, e.g. "World Cup 2026"')
    parser.add_argument("--source", default=DEFAULT_SOURCE, help=f"API base URL (default {DEFAULT_SOURCE})")
    parser.add_argument("--force", action="store_true", help="Overwrite an existing archive")
    args = parser.parse_args()

    source = args.source.rstrip("/")
    target = ARCHIVE_ROOT / args.slug
    if target.exists() and not args.force:
        print(f"✗ {target.relative_to(REPO)} already exists — archives are frozen. Use --force to overwrite.")
        return 1

    # 1. API responses
    responses: dict[str, object] = {}
    for path in PATHS:
        print(f"  GET {path}")
        responses[path] = fetch_json(source + path)
    for team in responses["/teams"]:  # type: ignore[union-attr]
        responses[f"/teams/{team['id']}"] = fetch_json(f"{source}/teams/{team['id']}")
    print(f"  GET /teams/<id> × {len(responses['/teams'])}")  # type: ignore[arg-type]

    with tempfile.TemporaryDirectory() as tmp:
        staging = Path(tmp) / args.slug

        # 2. Crests → local files, URLs rewritten to /archive/<slug>/crests/<file>
        crest_urls: set[str] = set()
        collect_crests(responses, crest_urls)
        mapping: dict[str, str] = {}
        for url in sorted(crest_urls):
            filename = Path(urllib.parse.urlparse(url).path).name or "crest"
            if any(m.endswith(f"/{filename}") for m in mapping.values()):
                filename = f"{len(mapping)}-{filename}"  # same basename from another host/path
            try:
                data = fetch(url)
            except Exception as error:  # noqa: BLE001 — keep the remote URL as a fallback
                print(f"  ! crest {url} failed ({error}); keeping remote URL")
                continue
            (staging / "crests").mkdir(parents=True, exist_ok=True)
            (staging / "crests" / filename).write_bytes(data)
            mapping[url] = f"/archive/{args.slug}/crests/{filename}"
        print(f"  crests: {len(mapping)}/{len(crest_urls)} saved locally")

        # 3. JSON files mirroring the API paths
        for path, data in responses.items():
            write_json(staging / f"{path.lstrip('/')}.json", rewrite_crests(data, mapping))

        # 4. Manifest — what this archive is and where it came from
        matches = responses["/matches"]
        bracket = responses["/bracket"]
        champion_id = bracket.get("champion_team_id")  # type: ignore[union-attr]
        champion = next((t for t in responses["/teams"] if t["id"] == champion_id), None)  # type: ignore[union-attr]
        write_json(
            staging / "manifest.json",
            {
                "slug": args.slug,
                "name": args.name,
                "source": source,
                "taken_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
                "matches_total": len(matches),  # type: ignore[arg-type]
                "matches_finished": sum(1 for m in matches if m["status"] == "FINISHED"),  # type: ignore[union-attr]
                "teams": len(responses["/teams"]),  # type: ignore[arg-type]
                "champion": champion["name"] if champion else None,
            },
        )

        if target.exists():
            shutil.rmtree(target)
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.move(str(staging), target)

    print(f"✓ Archived {args.name} → {target.relative_to(REPO)}")
    print("  Next: set `archived: true` for this slug in frontend/src/lib/competitions.ts, commit, deploy.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
