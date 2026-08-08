#!/usr/bin/env python3
"""Static safety and link checks for the public Recompose experience."""
from __future__ import annotations

import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
from datetime import datetime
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
    ROOT / "assets" / "end-to-end-poster.jpg",
    ROOT / "assets" / "recompose-end-to-end.mp4",
    ROOT / "assets" / "recompose-end-to-end.vtt",
    ROOT / "assets" / "hermes-end-to-end-poster.jpg",
    ROOT / "assets" / "recompose-hermes-end-to-end.mp4",
    ROOT / "assets" / "recompose-hermes-end-to-end.vtt",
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
    try:
        briefing_as_of = datetime.fromisoformat(briefing["as_of"].replace("Z", "+00:00"))
    except (KeyError, TypeError, ValueError):
        briefing_as_of = None
        errors.append("briefing fixture as_of timestamp is invalid")
    page_ids = {page.get("id") for page in briefing["pages"]}
    if len(page_ids) != len(briefing["pages"]):
        errors.append("briefing fixture source page IDs are duplicated")
    for page in briefing["pages"]:
        page_id = page.get("id", "<missing>")
        if not page.get("id") or not page.get("title"):
            errors.append(f"briefing fixture source identity missing: {page_id}")
        if page.get("confidence") not in {"high", "medium", "low"}:
            errors.append(f"briefing fixture confidence invalid: {page_id}")
        if not isinstance(page.get("contested"), bool):
            errors.append(f"briefing fixture contested state invalid: {page_id}")
        try:
            updated = datetime.fromisoformat(page["updated"].replace("Z", "+00:00"))
        except (KeyError, TypeError, ValueError):
            updated = None
            errors.append(f"briefing fixture timestamp invalid: {page_id}")
        if briefing_as_of and updated:
            age_hours = (briefing_as_of - updated).total_seconds() / 3600
            if age_hours < 0 or age_hours > briefing["contract"]["freshness_hours"]:
                errors.append(f"briefing fixture freshness contract violated: {page_id}")
        page_ref = page.get("page")
        if not isinstance(page_ref, str) or not re.fullmatch(r"sample/wiki/[a-z0-9-]+\.md", page_ref):
            errors.append(f"briefing fixture page reference invalid: {page_id}")
        elif not (ROOT / "briefing" / page_ref).is_file():
            errors.append(f"briefing fixture page reference missing: {page_id}")
    if not briefing.get("fixture"):
        errors.append("briefing fixture is not explicitly fictional")
    if len(briefing["pages"]) > briefing["contract"]["max_pages"]:
        errors.append("briefing fixture exceeds bounded page count")
    for page_id in briefing["contract"]["required_pages"]:
        if page_id not in page_ids:
            errors.append(f"briefing fixture misses required page: {page_id}")
    composition = briefing.get("composition", {})
    format_ids = [item.get("id") for item in composition.get("formats", [])]
    if format_ids != ["deck", "brief", "war-room"]:
        errors.append("briefing fixture page formats changed or are duplicated")
    if any(not item.get("label") or not item.get("purpose") for item in composition.get("formats", [])):
        errors.append("briefing fixture page format metadata is incomplete")
    if composition.get("default_format") not in format_ids:
        errors.append("briefing fixture default page format is unavailable")
    if composition.get("card_frames") != ["executive", "customer", "technical"]:
        errors.append("briefing fixture selected-card frames changed")
    required_preservation = {"source_ids", "freshness", "confidence", "contested_state"}
    if not required_preservation.issubset(composition.get("preserve", [])):
        errors.append("briefing fixture page recomposition can drop evidence state")
    briefing_html = (ROOT / "briefing" / "index.html").read_text(encoding="utf-8")
    for contract in ("Recompose this page on the fly", "Change only the selected card", "data-format=\"deck\"", "data-format=\"brief\"", "data-format=\"war-room\""):
        if contract.casefold() not in briefing_html.casefold():
            errors.append(f"briefing recomposition control missing: {contract}")

    for relative in (
        "career/sample/wiki/resume.md", "career/sample/wiki/daily-search-2026-08-07.md",
        "career/sample/wiki/match-report.md", "briefing/sample/wiki/pilot-outcomes.md",
        "briefing/sample/wiki/customer-voice.md", "briefing/sample/wiki/risk-register.md",
        "briefing/sample/wiki/expansion-plan.md",
    ):
        text = (ROOT / relative).read_text(encoding="utf-8").casefold()
        if "fictional public fixture" not in text or "fixture: true" not in text:
            errors.append(f"public Wiki fixture marker missing: {relative}")


def verify_five_minute_media(errors: list[str], stem: str, poster_name: str) -> None:
    video = ROOT / "assets" / f"{stem}.mp4"
    poster = ROOT / "assets" / poster_name
    captions = ROOT / "assets" / f"{stem}.vtt"
    if not all(path.is_file() for path in (video, poster, captions)):
        return
    ffprobe = shutil.which("ffprobe")
    ffmpeg = shutil.which("ffmpeg")
    if not ffprobe or not ffmpeg:
        errors.append("ffmpeg and ffprobe are required to verify public media")
        return

    def probe(path: Path) -> dict:
        result = subprocess.run(
            [ffprobe, "-v", "error", "-show_entries", "format=duration:format_tags:stream=codec_name,codec_type,width,height,pix_fmt,r_frame_rate:stream_tags", "-of", "json", str(path)],
            check=False, capture_output=True, text=True,
        )
        if result.returncode:
            errors.append(f"ffprobe rejected {path.relative_to(ROOT)}")
            return {}
        return json.loads(result.stdout)

    video_probe = probe(video)
    metadata_text = json.dumps({
        "format": video_probe.get("format", {}).get("tags", {}),
        "streams": [stream.get("tags", {}) for stream in video_probe.get("streams", [])],
    }, ensure_ascii=False)
    metadata_lowered = metadata_text.casefold()
    for pattern in GENERIC_PRIVATE_PATTERNS:
        if pattern.search(metadata_text):
            errors.append(f"private-data pattern in media metadata: {video.relative_to(ROOT)}")
    for marker in EXTRA_PRIVATE_MARKERS:
        if marker in metadata_lowered:
            errors.append(f"private marker in media metadata: {video.relative_to(ROOT)}")
    streams = video_probe.get("streams", [])
    video_stream = next((stream for stream in streams if stream.get("codec_type") == "video"), {})
    audio_stream = next((stream for stream in streams if stream.get("codec_type") == "audio"), {})
    if abs(float(video_probe.get("format", {}).get("duration", 0)) - 300.0) > 0.05:
        errors.append("end-to-end video duration is not five minutes")
    if (video_stream.get("codec_name"), video_stream.get("width"), video_stream.get("height"), video_stream.get("pix_fmt"), video_stream.get("r_frame_rate")) != ("h264", 1280, 720, "yuv420p", "30/1"):
        errors.append("end-to-end video encoding contract changed")
    if audio_stream.get("codec_name") != "aac":
        errors.append("end-to-end audio encoding contract changed")
    atoms = video.read_bytes()
    if atoms.find(b"moov") < 0 or atoms.find(b"mdat") < 0 or atoms.find(b"moov") > atoms.find(b"mdat"):
        errors.append("end-to-end video is not faststart optimized")
    decode = subprocess.run([ffmpeg, "-v", "error", "-i", str(video), "-f", "null", "-"], check=False, capture_output=True)
    if decode.returncode:
        errors.append("end-to-end video does not decode cleanly")

    poster_probe = probe(poster)
    poster_stream = next(iter(poster_probe.get("streams", [])), {})
    if (poster_stream.get("codec_name"), poster_stream.get("width"), poster_stream.get("height")) != ("mjpeg", 1280, 720):
        errors.append("end-to-end poster must be a 1280x720 JPEG")

    text = captions.read_text(encoding="utf-8")
    cue_pattern = re.compile(r"(?:^|\n\n)\d+\n(\d\d):(\d\d):(\d\d)\.(\d{3}) --> (\d\d):(\d\d):(\d\d)\.(\d{3})\n(.+?)(?=\n\n|\Z)", re.S)
    cues = cue_pattern.findall(text)
    if not text.startswith("WEBVTT\n") or len(cues) < 50:
        errors.append("end-to-end captions are malformed or too sparse")
        return

    def seconds(parts: tuple[str, ...]) -> float:
        return int(parts[0]) * 3600 + int(parts[1]) * 60 + int(parts[2]) + int(parts[3]) / 1000

    previous_end = 0.0
    for cue in cues:
        start, end = seconds(cue[:4]), seconds(cue[4:8])
        lines = cue[8].splitlines()
        if abs(start - previous_end) > 0.05 or end <= start:
            errors.append("end-to-end caption timing is not contiguous and monotonic")
            break
        if len(lines) > 2 or any(len(line) > 54 for line in lines):
            errors.append("end-to-end caption cue exceeds the two-line display contract")
            break
        previous_end = end
    if abs(previous_end - 300.0) > 0.05:
        errors.append("end-to-end captions do not end with the video")


def main() -> None:
    errors: list[str] = []
    verify_wiki_fixture(errors)
    verify_public_allowlist(errors)
    verify_pointed_use_cases(errors)
    for path in REQUIRED:
        if not path.is_file() or path.stat().st_size == 0:
            errors.append(f"required artifact missing or empty: {path.relative_to(ROOT)}")
    verify_five_minute_media(errors, "recompose-end-to-end", "end-to-end-poster.jpg")
    verify_five_minute_media(errors, "recompose-hermes-end-to-end", "hermes-end-to-end-poster.jpg")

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

    landing = (ROOT / "index.html").read_text(encoding="utf-8") if (ROOT / "index.html").is_file() else ""
    captions = (ROOT / "assets" / "recompose-end-to-end.vtt").read_text(encoding="utf-8") if (ROOT / "assets" / "recompose-end-to-end.vtt").is_file() else ""
    hermes_captions = (ROOT / "assets" / "recompose-hermes-end-to-end.vtt").read_text(encoding="utf-8") if (ROOT / "assets" / "recompose-hermes-end-to-end.vtt").is_file() else ""
    captions_normalized = re.sub(r"\s+", " ", captions)
    hermes_captions_normalized = re.sub(r"\s+", " ", hermes_captions)
    for contract in ("recompose-hermes-end-to-end.mp4", "recompose-hermes-end-to-end.vtt", "05:00", "no private Wiki"):
        if contract.casefold() not in landing.casefold():
            errors.append(f"end-to-end landing contract missing: {contract}")
    for contract in ("connects no private Wiki and runs no model", "prewritten illustrative synthesis", "In production", "The synthesis stays withheld"):
        if contract.casefold() not in captions_normalized.casefold():
            errors.append(f"end-to-end truth boundary missing: {contract}")
    if captions.count("-->") < 20:
        errors.append("end-to-end captions do not cover the full narrative")
    for contract in ("real Hermes session invokes a read-only Recompose bridge", "This synthesis is real, not prewritten", "model invocation is explicitly skipped", "Everything shown here is fictional and public-safe", "Private Wiki connectivity remains illustrative", "Hermes is therefore optional", "Recompose remains the trust boundary"):
        if contract.casefold() not in hermes_captions_normalized.casefold():
            errors.append(f"Hermes end-to-end truth boundary missing: {contract}")
    if hermes_captions.count("-->") < 50:
        errors.append("Hermes end-to-end captions do not cover the full narrative")

    if errors:
        raise SystemExit("\n".join(errors))
    print(f"verified {len(HTML_FILES)} HTML pages, {len(REQUIRED)} required artifacts, and {len(scanned)} public text files")


if __name__ == "__main__":
    main()
