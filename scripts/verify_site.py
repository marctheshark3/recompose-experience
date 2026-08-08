#!/usr/bin/env python3
"""Static safety and link checks for the public Recompose experience."""
from __future__ import annotations

import hashlib
import json
import os
import re
import sys
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlparse

REPO = Path(__file__).resolve().parents[1]
ROOT = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else REPO
HTML_FILES = (
    ROOT / "index.html", ROOT / "404.html", ROOT / "demo" / "index.html", ROOT / "ai" / "index.html",
    ROOT / "career" / "index.html", ROOT / "briefing" / "index.html",
)
REQUIRED = (
    ROOT / "assets" / "mark.svg",
    ROOT / "assets" / "demo-poster.jpg",
    ROOT / "assets" / "og.png",
    ROOT / "assets" / "recompose-in-practice.mp4",
    ROOT / "assets" / "recompose-in-practice.vtt",
    ROOT / "assets" / "ai-demo-poster.jpg",
    ROOT / "assets" / "recompose-ai-fabric.mp4",
    ROOT / "assets" / "recompose-ai-fabric.vtt",
    ROOT / "assets" / "use-case.css",
    ROOT / "assets" / "career-poster.jpg",
    ROOT / "assets" / "recompose-career.mp4",
    ROOT / "assets" / "recompose-career.vtt",
    ROOT / "assets" / "briefing-poster.jpg",
    ROOT / "assets" / "recompose-briefing.mp4",
    ROOT / "assets" / "recompose-briefing.vtt",
    ROOT / "demo" / "demo.css",
    ROOT / "demo" / "demo.js",
    ROOT / "demo" / "sample" / "calendar.json",
    ROOT / "demo" / "sample" / "weather.json",
    ROOT / "ai" / "ai.css",
    ROOT / "ai" / "ai.js",
    ROOT / "ai" / "sample" / "wiki" / "manifest.json",
    ROOT / "ai" / "sample" / "wiki" / "query-packet.json",
    ROOT / "ai" / "sample" / "wiki" / "evidence-packet.json",
    ROOT / "ai" / "sample" / "wiki" / "SCHEMA.md",
    ROOT / "ai" / "sample" / "wiki" / "index.md",
    ROOT / "ai" / "sample" / "wiki" / "log.md",
    ROOT / "career" / "career.js",
    ROOT / "career" / "sample" / "data.json",
    ROOT / "career" / "sample" / "wiki" / "resume.md",
    ROOT / "career" / "sample" / "wiki" / "daily-search-2026-08-07.md",
    ROOT / "career" / "sample" / "wiki" / "match-report.md",
    ROOT / "briefing" / "briefing.js",
    ROOT / "briefing" / "sample" / "data.json",
    ROOT / "briefing" / "sample" / "wiki" / "pilot-outcomes.md",
    ROOT / "briefing" / "sample" / "wiki" / "customer-voice.md",
    ROOT / "briefing" / "sample" / "wiki" / "risk-register.md",
    ROOT / "briefing" / "sample" / "wiki" / "expansion-plan.md",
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
RETIRED_COLLIDING_FIXTURE_NAMES = (
    "aster" + " labs",
    "northstar" + " health",
    "quill" + " systems",
)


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


def verify_wiki_fixture(errors: list[str]) -> None:
    wiki_root = ROOT / "ai" / "sample" / "wiki"
    manifest = json.loads((wiki_root / "manifest.json").read_text(encoding="utf-8"))
    page_ids = {page["id"] for page in manifest["pages"]}
    for page in manifest["pages"]:
        for field in ("path", "raw_source"):
            target = wiki_root / page[field]
            if not target.is_file():
                errors.append(f"missing wiki {field}: {page[field]}")
        for linked in page.get("links", []) + page.get("contradictions", []):
            if linked not in page_ids:
                errors.append(f"unknown wiki link from {page['id']}: {linked}")

        raw_target = wiki_root / page["raw_source"]
        if not raw_target.is_file():
            continue
        raw = raw_target.read_text(encoding="utf-8")
        parts = raw.split("---\n", 2)
        match = re.search(r"^sha256:\s*([0-9a-f]{64})$", parts[1] if len(parts) == 3 else "", re.M)
        if not match:
            errors.append(f"missing raw-source hash: {page['raw_source']}")
        elif hashlib.sha256(parts[2].encode()).hexdigest() != match.group(1):
            errors.append(f"raw-source hash drift: {page['raw_source']}")

    query = json.loads((wiki_root / "query-packet.json").read_text(encoding="utf-8"))
    packet = json.loads((wiki_root / query["evidence_packet"]).read_text(encoding="utf-8"))
    source_ids = {source["id"] for source in packet["sources"]}
    for page_id in source_ids:
        if page_id not in page_ids:
            errors.append(f"evidence packet references unknown page: {page_id}")
    for page_id in query["required_pages"]:
        if page_id not in source_ids:
            errors.append(f"evidence packet misses required page: {page_id}")
    contract = query["retrieval_contract"]
    if len(packet["sources"]) > contract["max_pages"]:
        errors.append("evidence packet exceeds page limit")
    if any(source["hop"] > contract["max_hops"] for source in packet["sources"]):
        errors.append("evidence packet exceeds hop limit")
    for source in packet["sources"]:
        raw_target = wiki_root / source["raw_ref"]
        if not raw_target.is_file():
            errors.append(f"evidence raw source missing: {source['raw_ref']}")
        else:
            raw = raw_target.read_text(encoding="utf-8").split("---\n", 2)
            if len(raw) != 3 or hashlib.sha256(raw[2].encode()).hexdigest() != source["raw_sha256"]:
                errors.append(f"evidence provenance hash mismatch: {source['id']}")
    for claim in packet["claim_map"]:
        if not claim["source_ids"] or any(source_id not in source_ids for source_id in claim["source_ids"]):
            errors.append(f"unresolved claim citations: {claim['claim_id']}")


def verify_public_allowlist(errors: list[str]) -> None:
    if ROOT == REPO:
        return
    expected = {
        Path(line.strip()) for line in (REPO / "public-files.txt").read_text(encoding="utf-8").splitlines()
        if line.strip() and not line.lstrip().startswith("#")
    }
    actual = {path.relative_to(ROOT) for path in ROOT.rglob("*") if path.is_file()}
    for path in sorted(actual - expected):
        errors.append(f"unallowlisted artifact file: {path}")
    for path in sorted(expected - actual):
        errors.append(f"allowlisted artifact missing: {path}")


def verify_pointed_use_cases(errors: list[str]) -> None:
    career = json.loads((ROOT / "career" / "sample" / "data.json").read_text(encoding="utf-8"))
    if not career.get("fixture") or not career["contract"].get("resume_required"):
        errors.append("career fixture contract is not explicitly fictional and resume-gated")
    if len(career["jobs"]) > career["contract"]["max_jobs"]:
        errors.append("career fixture exceeds bounded job count")
    if len({job["id"] for job in career["jobs"]}) != len(career["jobs"]):
        errors.append("career fixture has duplicate job ids")

    briefing = json.loads((ROOT / "briefing" / "sample" / "data.json").read_text(encoding="utf-8"))
    page_ids = {page["id"] for page in briefing["pages"]}
    if not briefing.get("fixture"):
        errors.append("briefing fixture is not explicitly fictional")
    if len(briefing["pages"]) > briefing["contract"]["max_pages"]:
        errors.append("briefing fixture exceeds bounded page count")
    for page_id in briefing["contract"]["required_pages"]:
        if page_id not in page_ids:
            errors.append(f"briefing fixture misses required page: {page_id}")

    for relative in (
        "career/sample/wiki/resume.md", "career/sample/wiki/daily-search-2026-08-07.md",
        "career/sample/wiki/match-report.md", "briefing/sample/wiki/pilot-outcomes.md",
        "briefing/sample/wiki/customer-voice.md", "briefing/sample/wiki/risk-register.md",
        "briefing/sample/wiki/expansion-plan.md",
    ):
        text = (ROOT / relative).read_text(encoding="utf-8").casefold()
        if "fictional public fixture" not in text or "fixture: true" not in text:
            errors.append(f"public Wiki fixture marker missing: {relative}")


def main() -> None:
    errors: list[str] = []
    verify_wiki_fixture(errors)
    verify_public_allowlist(errors)
    verify_pointed_use_cases(errors)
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
        for name in RETIRED_COLLIDING_FIXTURE_NAMES:
            if name in lowered:
                errors.append(f"retired real-world name collision in {path.relative_to(ROOT)}")

    demo = (ROOT / "demo" / "index.html").read_text(encoding="utf-8") if (ROOT / "demo" / "index.html").is_file() else ""
    for contract in ("Fictional public fixture", "Expired source", "fail closed", "aria-label=\"Hourly forecast\""):
        if contract.casefold() not in demo.casefold():
            errors.append(f"demo contract missing: {contract}")

    if errors:
        raise SystemExit("\n".join(errors))
    print(f"verified {len(HTML_FILES)} HTML pages, {len(REQUIRED)} required artifacts, and {len(scanned)} public text files")


if __name__ == "__main__":
    main()
