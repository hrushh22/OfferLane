import argparse
import json
import os
import sys
from datetime import UTC, datetime
from pathlib import Path

import httpx

from feed.pipeline import Board, run


def main() -> int:
    root = Path(__file__).resolve().parents[1]
    parser = argparse.ArgumentParser(description="Build the job feed.")
    parser.add_argument("--companies", type=Path, default=root / "companies.json")
    parser.add_argument("--state", type=Path, required=True, help="folder holding the previous run's state")
    parser.add_argument("--out", type=Path, required=True, help="folder for the feed shards")
    args = parser.parse_args()
    boards = [Board(**entry) for entry in json.loads(args.companies.read_text())]
    agent = os.environ.get("CRAWLER_USER_AGENT") or "job-feed-crawler/0.1"
    with httpx.Client(timeout=30, follow_redirects=True, headers={"User-Agent": agent}) as client:
        summary = run(boards, args.state, args.out, client, datetime.now(UTC))
    summary.pop("checked")
    print(json.dumps(summary, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
