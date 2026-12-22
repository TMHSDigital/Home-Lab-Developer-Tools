"""The project's own text uses American spelling."""

import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def test_american_spelling():
    done = subprocess.run([sys.executable, "scripts/spelling.py"], cwd=ROOT, capture_output=True, text=True)
    assert done.returncode == 0, f"Run python scripts/spelling.py --fix:\n{done.stdout}{done.stderr}"
