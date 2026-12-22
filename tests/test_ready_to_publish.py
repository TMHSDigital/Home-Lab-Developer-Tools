"""Nothing half-finished reaches the site, the README or npm."""

import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent


@pytest.mark.parametrize("name", ["README.md", "mcp-server/README.md", "site/lib/parts.mjs"])
def test_no_draft_note_left(name):
    text = (ROOT / name).read_text(encoding="utf-8").lower()
    assert "draft note" not in text, f"{name} still has a draft note. Write the missing paragraph before publishing."


@pytest.mark.skipif(shutil.which("node") is None, reason="needs Node.js")
def test_readme_pictures_match_their_source():
    done = subprocess.run(["node", "site/pictures.mjs", "--check"], cwd=ROOT, capture_output=True, text=True)
    assert done.returncode == 0, done.stderr
