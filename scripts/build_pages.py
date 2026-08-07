#!/usr/bin/env python3
"""Build a GitHub Pages artifact from an explicit per-file allowlist."""
from __future__ import annotations

import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT / "_site"
MANIFEST = ROOT / "public-files.txt"


def public_files() -> list[Path]:
    files: list[Path] = []
    seen: set[Path] = set()
    for raw in MANIFEST.read_text(encoding="utf-8").splitlines():
        name = raw.strip()
        if not name or name.startswith("#"):
            continue
        relative = Path(name)
        if relative.is_absolute() or ".." in relative.parts:
            raise SystemExit(f"unsafe public manifest entry: {name}")
        if relative in seen:
            raise SystemExit(f"duplicate public manifest entry: {name}")
        source = ROOT / relative
        if not source.is_file():
            raise SystemExit(f"public manifest entry missing: {name}")
        seen.add(relative)
        files.append(relative)
    return files


def main() -> None:
    files = public_files()
    if DEST.exists():
        shutil.rmtree(DEST)
    DEST.mkdir()
    for relative in files:
        target = DEST / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(ROOT / relative, target)
    print(f"built {DEST} from {len(files)} explicitly allowed files")


if __name__ == "__main__":
    main()
