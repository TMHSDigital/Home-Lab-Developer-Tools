"""List changes that affect the shipped Home Lab plugin since a Git revision."""

import json
import subprocess
import sys


def package_runtime_changed(before, after):
    """Ignore development dependencies; treat unreadable manifests as shipped."""
    try:
        old = json.loads(before)
        new = json.loads(after)
        old.pop("devDependencies", None)
        new.pop("devDependencies", None)
        return old != new
    except (ValueError, TypeError, AttributeError):
        return True


def git(*args):
    return subprocess.check_output(["git", *args], text=True)


def shipped_changes(base):
    paths = git("diff", "--name-only", "-z", base, "HEAD").split("\0")
    shipped = []
    for path in paths:
        if not path.startswith(("mcp-server/", "skills/", "rules/", ".cursor-plugin/")):
            continue
        # The demo is not in the npm package, so changing it needs no release.
        if (path.startswith("mcp-server/demo/") or "/__tests__/" in path or path.endswith(".test.ts")
                or path in ("mcp-server/package-lock.json", "mcp-server/tsconfig.test.json")):
            continue
        if path == "mcp-server/package.json":
            try:
                before = git("show", f"{base}:{path}")
                after = git("show", f"HEAD:{path}")
                if not package_runtime_changed(before, after):
                    continue
            except subprocess.CalledProcessError:
                pass  # A newly added or removed manifest affects the release.
        shipped.append(path)
    return shipped


if __name__ == "__main__":
    for path in shipped_changes(sys.argv[1]):
        print(path)
