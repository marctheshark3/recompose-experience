#!/usr/bin/env python3
"""Build the explicit GitHub Pages artifact; repository tooling never ships."""
from __future__ import annotations

import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT / "_site"
FILES = ("index.html", "404.html", "robots.txt", "sitemap.xml", ".nojekyll")
DIRECTORIES = ("assets", "demo")


def main() -> None:
    if DEST.exists():
        shutil.rmtree(DEST)
    DEST.mkdir()
    for name in FILES:
        shutil.copy2(ROOT / name, DEST / name)
    for name in DIRECTORIES:
        shutil.copytree(ROOT / name, DEST / name)
    print(f"built {DEST} from {len(FILES)} files and {len(DIRECTORIES)} public directories")


if __name__ == "__main__":
    main()
