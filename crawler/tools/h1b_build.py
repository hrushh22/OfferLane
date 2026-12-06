"""Builds feed/h1b.json from the US Department of Labor's LCA disclosure workbooks.

Offline, run by hand when a new quarter is published:
    uv run --with openpyxl python tools/h1b_build.py LCA_Disclosure_Data_FY2026_Q4.xlsx [more.xlsx ...]

Output maps a normalised employer name to its number of certified H-1B filings, for employers with 10 or more.
Before committing, delete any entry the repository's push guard rejects (see docs/decisions).
"""

import json
import sys
from collections import Counter
from pathlib import Path

import openpyxl

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from feed.enrich import employer_key  # noqa: E402

MIN_FILINGS = 10


def count(path: str, totals: Counter) -> None:
    sheet = openpyxl.load_workbook(path, read_only=True).worksheets[0]
    rows = sheet.iter_rows(values_only=True)
    head = {name: i for i, name in enumerate(next(rows))}
    for row in rows:
        if row[head["VISA_CLASS"]] != "H-1B" or not str(row[head["CASE_STATUS"]]).startswith("Certified"):
            continue
        for column in ("EMPLOYER_NAME", "TRADE_NAME_DBA"):
            key = employer_key(row[head[column]] or "")
            if key:
                totals[key] += 1


if __name__ == "__main__":
    totals: Counter = Counter()
    for file in sys.argv[1:]:
        count(file, totals)
    kept = {k: n for k, n in sorted(totals.items()) if n >= MIN_FILINGS}
    out = Path(__file__).resolve().parents[1] / "feed" / "h1b.json"
    out.write_text(json.dumps(kept, separators=(",", ":")))
    print(f"{len(totals)} employers, {len(kept)} kept, {out.stat().st_size // 1024} KB")
