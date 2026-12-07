import argparse
import json
import os
import sys
from datetime import UTC, datetime
from pathlib import Path

import httpx

from feed.embed import Embedder
from feed.pipeline import Board, run


def main() -> int:
    root = Path(__file__).resolve().parents[1]
    parser = argparse.ArgumentParser(description="Build the job feed.")
    parser.add_argument("--companies", type=Path, default=root / "companies.json")
    parser.add_argument("--state", type=Path, required=True, help="folder holding the previous run's state")
    parser.add_argument("--out", type=Path, required=True, help="folder for the feed shards")
    parser.add_argument("--models", type=Path, help="folder for the embedding model; without it, no job vectors")
    args = parser.parse_args()
    boards = [Board(**entry) for entry in json.loads(args.companies.read_text())]
    found = args.companies.with_name("discovered.json")
    if found.exists():
        chosen = {b.key for b in boards}
        boards += [
            b
            for b in (Board(**entry, tech_only=True) for entry in json.loads(found.read_text()))
            if b.key not in chosen
        ]
    agent = os.environ.get("CRAWLER_USER_AGENT") or "job-feed-crawler/0.1"
    with httpx.Client(timeout=30, follow_redirects=True, headers={"User-Agent": agent}) as client:
        embed = None
        if args.models:
            try:
                embed = Embedder(client, args.models)
            except Exception as error:  # the feed is still useful without job vectors
                print(f"No job vectors this run: {type(error).__name__}: {error}")
        summary = run(boards, args.state, args.out, client, datetime.now(UTC), embed)
    summary.pop("checked")
    print(json.dumps(summary, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
