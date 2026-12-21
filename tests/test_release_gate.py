"""Regression tests for release manifest comparisons."""

import importlib.util
import json
from pathlib import Path

spec = importlib.util.spec_from_file_location(
    "shipped_changes", Path(__file__).resolve().parents[1] / "scripts" / "shipped_changes.py"
)
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


def test_development_dependency_changes_do_not_ship():
    before = {"dependencies": {"runtime": "1"}, "devDependencies": {"tool": "1"}}
    after = {"dependencies": {"runtime": "1"}, "devDependencies": {"tool": "2"}}
    assert not module.package_runtime_changed(json.dumps(before), json.dumps(after))


def test_runtime_dependency_changes_ship():
    before = {"dependencies": {"runtime": "1"}, "devDependencies": {"tool": "1"}}
    after = {"dependencies": {"runtime": "2"}, "devDependencies": {"tool": "1"}}
    assert module.package_runtime_changed(json.dumps(before), json.dumps(after))
    assert module.package_runtime_changed("invalid", json.dumps(after))
