#!/usr/bin/env python3
"""Browser smoke test for whole-page and selected-card recomposition.

Requires a built site served over HTTP and a WebDriver-compatible Firefox server.
"""
from __future__ import annotations

import argparse
import json
import time
from urllib.request import Request, urlopen


def webdriver_call(driver: str, method: str, path: str, payload: dict | None = None):
    body = None if payload is None else json.dumps(payload).encode()
    request = Request(
        f"{driver.rstrip('/')}{path}",
        data=body,
        method=method,
        headers={"Content-Type": "application/json"},
    )
    with urlopen(request, timeout=15) as response:
        return json.load(response)["value"]


def execute(driver: str, session_id: str, script: str):
    return webdriver_call(
        driver,
        "POST",
        f"/session/{session_id}/execute/sync",
        {"script": script, "args": []},
    )


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--site", default="http://127.0.0.1:8190/briefing/")
    parser.add_argument("--driver", default="http://127.0.0.1:4444")
    args = parser.parse_args()

    capabilities = {
        "capabilities": {
            "alwaysMatch": {
                "browserName": "firefox",
                "moz:firefoxOptions": {"args": ["-headless"]},
            }
        }
    }
    session_id = webdriver_call(args.driver, "POST", "/session", capabilities)["sessionId"]
    checks: list[tuple[str, bool]] = []

    def navigate(query: str = "") -> None:
        suffix = f"?{query}" if query else ""
        webdriver_call(args.driver, "POST", f"/session/{session_id}/url", {"url": f"{args.site}{suffix}"})
        time.sleep(0.7)

    def check(name: str, script: str) -> None:
        checks.append((name, bool(execute(args.driver, session_id, script))))

    try:
        navigate("qa=initial")
        check(
            "controls gated before composition",
            'return document.getElementById("recompose-page").disabled && Array.from(document.getElementsByClassName("format-button")).every((button) => button.disabled);',
        )
        execute(args.driver, session_id, 'document.getElementById("compose-brief").click(); return true;')
        time.sleep(0.7)
        execute(args.driver, session_id, 'document.querySelector("[data-slide=decision]").click(); return true;')
        execute(args.driver, session_id, 'document.getElementsByClassName("format-button")[1].click(); return true;')
        check(
            "whole page switches to one-page brief and selects its outcome card",
            'return document.getElementById("format-state").textContent === "One-page brief" && document.querySelector("[data-slide=outcome]").classList.contains("active") && document.querySelectorAll(".one-page-format .format-section").length === 3 && document.querySelectorAll("#source-list .source-item").length === 4 && document.activeElement.matches(".format-hero h2");',
        )
        execute(args.driver, session_id, 'window.__briefRoot = document.querySelector(".one-page-format"); document.querySelector("[data-format=brief]").click(); return true;')
        check(
            "active format confirmation skips a no-op rebuild",
            'return window.__briefRoot === document.querySelector(".one-page-format") && document.activeElement.matches(".format-hero h2") && document.getElementById("format-result").textContent.includes("Page format confirmed");',
        )
        execute(args.driver, session_id, 'window.__nonSelectedNodes = Array.from(document.querySelectorAll(".format-section:not([data-card=outcome])")); window.__nonSelectedBefore = window.__nonSelectedNodes.map((node) => node.textContent).join("|"); return true;')
        execute(args.driver, session_id, 'document.querySelectorAll("[data-frame]")[1].click(); return true;')
        check(
            "selected card reframes without changing page format",
            'const nodes = Array.from(document.querySelectorAll(".format-section:not([data-card=outcome])")); return document.getElementById("frame-state").textContent === "Customer" && document.getElementById("format-state").textContent === "One-page brief" && document.body.innerText.includes("Faster handoffs worked") && window.__nonSelectedBefore === nodes.map((node) => node.textContent).join("|") && window.__nonSelectedNodes.every((node, index) => node === nodes[index]) && document.querySelector("[data-card=outcome]").contains(document.activeElement);',
        )
        execute(
            args.driver,
            session_id,
            'document.getElementById("format-prompt").value = "Build a delivery war room"; document.getElementById("recompose-page").click(); return true;',
        )
        check(
            "format prompt switches to war room",
            'return document.getElementById("format-state").textContent === "Delivery war room" && document.querySelectorAll(".war-room-format .war-card").length === 4;',
        )
        execute(args.driver, session_id, 'window.__warRoomNodes = Array.from(document.querySelectorAll(".war-card:not([data-card=outcome])")); window.__warRoomStable = window.__warRoomNodes.map((node) => node.textContent).join("|"); document.querySelector("[data-frame=technical]").click(); return true;')
        check(
            "war-room card reframes without rebuilding unrelated cards",
            'const nodes = Array.from(document.querySelectorAll(".war-card:not([data-card=outcome])")); return document.getElementById("format-state").textContent === "Delivery war room" && document.getElementById("frame-state").textContent === "Technical" && window.__warRoomStable === nodes.map((node) => node.textContent).join("|") && window.__warRoomNodes.every((node, index) => node === nodes[index]) && document.querySelector("[data-card=outcome]").contains(document.activeElement);',
        )
        execute(
            args.driver,
            session_id,
            'document.getElementById("format-prompt").value = "Turn this into a one-page delivery brief"; document.getElementById("recompose-page").click(); return true;',
        )
        check(
            "explicit one-page intent outranks generic delivery wording",
            'return document.getElementById("format-state").textContent === "One-page brief";',
        )
        execute(
            args.driver,
            session_id,
            'document.getElementById("format-prompt").value = "Build a galactic lattice"; document.getElementById("recompose-page").click(); return true;',
        )
        check(
            "unsupported format fails closed",
            'return document.getElementById("format-result").textContent.includes("Unsupported format") && document.getElementById("format-state").textContent === "One-page brief";',
        )

        navigate("state=stale-brief&qa=stale-brief")
        check(
            "stale brief withholds outcome and decision sections",
            'return document.getElementById("format-state").textContent === "One-page brief" && document.querySelectorAll(".inline-withheld").length === 2 && !document.body.innerText.includes("22% faster case resolution");',
        )
        check(
            "stale outcome disables audience reframing",
            'return Array.from(document.querySelectorAll("[data-frame]")).every((button) => button.disabled) && document.getElementById("frame-state").textContent === "Outcome card withheld";',
        )

        navigate("state=stale-war-room&qa=stale")
        check(
            "stale war room withholds outcomes, metrics, and plan",
            'return document.body.innerText.includes("Outcome card withheld") && document.body.innerText.includes("Metrics withheld") && document.body.innerText.includes("Expansion plan withheld") && !document.body.innerText.includes("Add two teams over 30 days");',
        )
        check(
            "stale war room preserves inspectable evidence",
            'return document.querySelectorAll("#source-list .source-item").length === 4 && document.body.innerText.includes("Name one support owner");',
        )
    finally:
        webdriver_call(args.driver, "DELETE", f"/session/{session_id}")

    for name, passed in checks:
        print(f"{'PASS' if passed else 'FAIL'}  {name}")
    failures = [name for name, passed in checks if not passed]
    if failures:
        print(f"{len(failures)} runtime check(s) failed")
        return 1
    print(f"verified {len(checks)} briefing runtime behaviors")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
