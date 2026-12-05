"""Fails when a package has a licence outside the allow list.

Usage:
    python scripts/check_licences.py npm      # reads package-lock.json
    python scripts/check_licences.py python   # reads the packages installed for this interpreter
"""

import json
import re
import sys
from importlib import metadata
from pathlib import Path

ALLOWED = {
    "0BSD", "Apache-2.0", "BlueOak-1.0.0", "BSD-2-Clause", "BSD-3-Clause", "CC0-1.0", "CC-BY-4.0", "ISC",
    "MIT", "MIT-0", "MPL-2.0", "OFL-1.1", "PSF-2.0", "Python-2.0", "Unlicense", "Zlib",
}  # fmt: skip

# Free-text and classifier spellings seen in Python package metadata.
ALIASES = {
    "mit license": "MIT",
    "apache software license": "Apache-2.0",
    "apache license 2.0": "Apache-2.0",
    "apache 2.0": "Apache-2.0",
    "bsd license": "BSD-3-Clause",
    "bsd": "BSD-3-Clause",
    "3-clause bsd license": "BSD-3-Clause",
    "mozilla public license 2.0 (mpl 2.0)": "MPL-2.0",
    "python software foundation license": "PSF-2.0",
    "isc license (iscl)": "ISC",
}

# name -> licence, for packages whose metadata is missing or unclear. Record the source next to each entry.
OVERRIDES: dict[str, str] = {}

ROOT = Path(__file__).resolve().parents[1]


def normalise(text: str) -> str:
    return ALIASES.get(text.strip().lower(), text.strip())


def allowed(expression: str) -> bool:
    """True if an SPDX expression can be satisfied with allowed licences only."""
    if normalise(expression) in ALLOWED:
        return True
    expression = expression.strip().strip("()")
    if re.search(r"\sOR\s", expression):
        return any(allowed(part) for part in re.split(r"\sOR\s", expression))
    if re.search(r"\sAND\s", expression):
        return all(allowed(part) for part in re.split(r"\sAND\s", expression))
    return normalise(expression) in ALLOWED


def npm_packages():
    lock = json.loads((ROOT / "package-lock.json").read_text())
    for path, info in lock["packages"].items():
        if "node_modules/" not in path or info.get("link"):
            continue
        name = path.rsplit("node_modules/", 1)[1]
        yield name, info.get("license", "")


def python_licence(meta) -> str:
    if meta.get("License-Expression"):
        return meta["License-Expression"]
    classifiers = [
        c.rsplit("::", 1)[1].strip()
        for c in meta.get_all("Classifier") or []
        if c.startswith("License ::") and c.rsplit("::", 1)[1].strip() != "OSI Approved"
    ]
    if classifiers:
        return " OR ".join(normalise(c) for c in classifiers)
    text = (meta.get("License") or "").strip()
    if text.startswith("MIT License") or "Permission is hereby granted, free of charge" in text:
        return "MIT"
    return text.splitlines()[0] if text else ""


def python_packages():
    for dist in metadata.distributions():
        yield dist.metadata["Name"], python_licence(dist.metadata)


def main() -> int:
    kind = sys.argv[1] if len(sys.argv) > 1 else ""
    sources = {"npm": npm_packages, "python": python_packages}
    if kind not in sources:
        print(__doc__)
        return 2
    packages = sorted(set(sources[kind]()))
    bad = [(n, v) for n, v in packages if not allowed(OVERRIDES.get(n, v))]
    for name, licence in bad:
        print(f"not allowed: {name}: {licence or 'no licence recorded'}")
    print(f"{kind}: {len(packages)} packages checked, {len(bad)} not allowed")
    return 1 if bad or not packages else 0


if __name__ == "__main__":
    sys.exit(main())
