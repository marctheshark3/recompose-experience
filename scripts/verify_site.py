#!/usr/bin/env python3
"""Static safety and link checks for the public Recompose experience."""
from __future__ import annotations

import os
import re
import sys
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlparse

REPO = Path(__file__).resolve().parents[1]
ROOT = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else REPO
HTML_FILES = (ROOT / "index.html", ROOT / "404.html", ROOT / "demo" / "index.html")
REQUIRED = (
    ROOT / "assets" / "mark.svg",
    ROOT / "assets" / "demo-poster.jpg",
    ROOT / "assets" / "og.png",
    ROOT / "assets" / "recompose-in-practice.mp4",
    ROOT / "assets" / "recompose-in-practice.vtt",
    ROOT / "demo" / "demo.css",
    ROOT / "demo" / "demo.js",
    ROOT / "demo" / "sample" / "calendar.json",
    ROOT / "demo" / "sample" / "weather.json",
)
TEXT_SUFFIXES = {".html", ".css", ".js", ".json", ".md", ".py", ".txt", ".xml", ".yml", ".yaml", ".vtt"}
SKIP_PARTS = {".git", "_site", "proof", "video", "__pycache__"}
# Constructed from fragments so the scanner can safely inspect its own source.
GENERIC_PRIVATE_PATTERNS = (
    re.compile(re.escape("/" + "home" + "/") + r"[a-z_][a-z0-9_-]*", re.I),
    re.compile(r"(?<!\d)100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])(?:\.\d{1,3}){2}(?!\d)"),
    re.compile(r"(?:[a-z0-9-]+\.)+" + re.escape("ts" + ".net"), re.I),
    re.compile(r"\b(?:10|192\.168|172\.(?:1[6-9]|2\d|3[01]))(?:\.\d{1,3}){2,3}\b"),
    re.compile(r"\b(?:AIza[0-9A-Za-z_-]{30,}|gh[pousr]_[0-9A-Za-z]{30,}|sk-[0-9A-Za-z_-]{20,})\b"),
)
EXTRA_PRIVATE_MARKERS = tuple(filter(None, os.environ.get("RECOMPOSE_PRIVATE_MARKERS", "").casefold().split("::")))


class LocalRefs(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.refs: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        values = dict(attrs)
        for name in ("href", "src"):
            if values.get(name):
                self.refs.append(values[name] or "")


def local_target(page: Path, ref: str) -> Path | None:
    parsed = urlparse(ref)
    if parsed.scheme or parsed.netloc or ref.startswith("#") or ref.startswith("mailto:"):
        return None
    raw = unquote(parsed.path)
    if raw.startswith("/recompose-experience/"):
        target = (ROOT / raw.removeprefix("/recompose-experience/")).resolve()
    else:
        target = (page.parent / raw).resolve()
    if raw.endswith("/"):
        target /= "index.html"
    return target


def text_files() -> list[Path]:
    return [
        path for path in ROOT.rglob("*")
        if path.is_file() and path.suffix.casefold() in TEXT_SUFFIXES and not (set(path.relative_to(ROOT).parts) & SKIP_PARTS)
    ]


def main() -> None:
    errors: list[str] = []
    for path in REQUIRED:
        if not path.is_file() or path.stat().st_size == 0:
            errors.append(f"required artifact missing or empty: {path.relative_to(ROOT)}")

    for page in HTML_FILES:
        if not page.is_file():
            errors.append(f"HTML page missing: {page.relative_to(ROOT)}")
            continue
        text = page.read_text(encoding="utf-8")
        parser = LocalRefs()
        parser.feed(text)
        for ref in parser.refs:
            target = local_target(page, ref)
            if target is not None and not target.exists():
                errors.append(f"broken local ref in {page.relative_to(ROOT)}: {ref}")

    scanned = text_files()
    for path in scanned:
        text = path.read_text(encoding="utf-8")
        lowered = text.casefold()
        for pattern in GENERIC_PRIVATE_PATTERNS:
            if pattern.search(text):
                errors.append(f"private-data pattern in {path.relative_to(ROOT)}: {pattern.pattern}")
        for marker in EXTRA_PRIVATE_MARKERS:
            if marker in lowered:
                errors.append(f"private marker in {path.relative_to(ROOT)}")

    demo = (ROOT / "demo" / "index.html").read_text(encoding="utf-8") if (ROOT / "demo" / "index.html").is_file() else ""
    for contract in ("Fictional public fixture", "Expired source", "fail closed", "aria-label=\"Hourly forecast\""):
        if contract.casefold() not in demo.casefold():
            errors.append(f"demo contract missing: {contract}")

    if errors:
        raise SystemExit("\n".join(errors))
    print(f"verified {len(HTML_FILES)} HTML pages, {len(REQUIRED)} required artifacts, and {len(scanned)} public text files")


if __name__ == "__main__":
    main()
