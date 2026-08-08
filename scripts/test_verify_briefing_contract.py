#!/usr/bin/env python3
"""Mutation checks for the briefing fixture's fail-closed verifier."""
from __future__ import annotations

import json
import shutil
import sys
import tempfile
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(REPO / "scripts"))
import verify_site as VERIFY_SITE  # noqa: E402


def run_case(name: str, mutate, expected: str) -> None:
    with tempfile.TemporaryDirectory() as directory:
        root = Path(directory)
        shutil.copytree(REPO / "career", root / "career")
        shutil.copytree(REPO / "briefing", root / "briefing")
        fixture_path = root / "briefing" / "sample" / "data.json"
        fixture = json.loads(fixture_path.read_text(encoding="utf-8"))
        mutate(fixture)
        fixture_path.write_text(json.dumps(fixture), encoding="utf-8")
        VERIFY_SITE.ROOT = root
        errors: list[str] = []
        VERIFY_SITE.verify_pointed_use_cases(errors)
        if not any(expected in error for error in errors):
            raise AssertionError(f"{name}: expected {expected!r}, got {errors}")
        print(f"PASS  {name}")


def main() -> int:
    run_case(
        "duplicate source ID",
        lambda fixture: fixture["pages"][0].update(id=fixture["pages"][1]["id"]),
        "source page IDs are duplicated",
    )
    run_case(
        "missing confidence",
        lambda fixture: fixture["pages"][0].pop("confidence"),
        "confidence invalid",
    )
    run_case(
        "invalid contested state",
        lambda fixture: fixture["pages"][0].update(contested="false"),
        "contested state invalid",
    )
    run_case(
        "invalid timestamp",
        lambda fixture: fixture["pages"][0].update(updated="not-a-time"),
        "timestamp invalid",
    )
    run_case(
        "stale required source",
        lambda fixture: fixture["pages"][0].update(updated="2026-08-01T00:00:00Z"),
        "freshness contract violated",
    )
    run_case(
        "missing local page reference",
        lambda fixture: fixture["pages"][0].update(page="sample/wiki/missing.md"),
        "page reference missing",
    )
    print("verified 6 briefing contract mutations fail closed")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
