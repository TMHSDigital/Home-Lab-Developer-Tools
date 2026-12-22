"""Find British spellings in the project's own text, or fix them with --fix.

Usage: python scripts/spelling.py [--fix] [path ...]
"""

from __future__ import annotations

import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

WORDS = {
    "colour": "color", "favour": "favor", "behaviour": "behavior", "neighbour": "neighbor",
    "honour": "honor", "centre": "center", "metre": "meter", "grey": "gray", "licence": "license",
    "catalogue": "catalog", "cancelled": "canceled", "cancelling": "canceling",
    "labelled": "labeled", "labelling": "labeling", "modelled": "modeled", "travelled": "traveled",
    "organis": "organiz", "customis": "customiz", "optimis": "optimiz", "recognis": "recogniz",
    "summaris": "summariz", "initialis": "initializ", "normalis": "normaliz", "serialis": "serializ",
    "synchronis": "synchroniz", "minimis": "minimiz", "maximis": "maximiz", "prioritis": "prioritiz",
    "analyse": "analyze", "analysing": "analyzing", "practise": "practice", "practising": "practicing",
    "defence": "defense", "whilst": "while", "afterwards": "afterward", "towards": "toward",
}
# Whole words only: code names such as confirmCancel... and aria-label...by are left alone.
PATTERN = re.compile("(?<![A-Za-z_])(?:" + "|".join(sorted(WORDS, key=len, reverse=True)) + ")(?!by)", re.IGNORECASE)
SUFFIXES = {".md", ".mdc", ".mjs", ".ts", ".py", ".json", ".yml", ".yaml", ".sh", ".txt"}

# Text by other people, dependency data, and this list itself.
SKIP = ("CODE_OF_CONDUCT.md", "LICENSE", "mcp-server/package-lock.json", "site/fonts/", "scripts/spelling.py")
# TODO after the next server release: remove this line, run with --fix, then
# regenerate mcp-tools.json and the recordings, which quote the server's text.
SKIP += ("mcp-server/src/", "mcp-server/demo/recordings.json", "mcp-tools.json")


def american(word: str) -> str:
    fixed = WORDS[word.lower()]
    return fixed.upper() if word.isupper() else fixed.capitalize() if word[0].isupper() else fixed


def files() -> list[str]:
    out = subprocess.run(
        ["git", "ls-files", "-co", "--exclude-standard"], cwd=ROOT, capture_output=True, text=True, check=True
    ).stdout
    return [f for f in out.splitlines() if Path(f).suffix in SUFFIXES and not f.startswith(SKIP)]


def main(args: list[str]) -> int:
    fix = "--fix" in args
    found = 0
    for name in [a for a in args if a != "--fix"] or files():
        path = ROOT / name
        if not path.is_file():
            continue
        text = path.read_bytes().decode("utf-8")
        for number, line in enumerate(text.splitlines(), 1):
            for match in PATTERN.finditer(line):
                found += 1
                print(f"{name}:{number}: {match.group()} -> {american(match.group())}")
        if fix and PATTERN.search(text):
            path.write_bytes(PATTERN.sub(lambda m: american(m.group()), text).encode("utf-8"))
    return 1 if found and not fix else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
