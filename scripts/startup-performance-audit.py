"""Local cold/warm startup lab: real first input, not a physical-device benchmark."""
import argparse
import json
import statistics
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright


PROFILES = {
    "desktop": {"cpuSlowdown": 1, "latencyMs": 0, "downloadBytesPerSecond": -1, "uploadBytesPerSecond": -1},
    "constrained": {"cpuSlowdown": 4, "latencyMs": 150, "downloadBytesPerSecond": 200_000, "uploadBytesPerSecond": 93_750},
}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("url", nargs="?", default="http://127.0.0.1:49512/")
    parser.add_argument("--profile", choices=[*PROFILES, "all"], default="all")
    parser.add_argument("--cache", choices=["cold", "warm", "both"], default="both")
    parser.add_argument("--runs", type=int, choices=range(1, 6), default=3)
    parser.add_argument("--output", default="output/playwright/startup-performance")
    args = parser.parse_args()
    if urlparse(args.url).hostname not in {"127.0.0.1", "localhost", "::1"}:
        parser.error("Only local preview URLs are allowed; this is not a WAN/CDN measurement.")
    output = Path(args.output).resolve()
    output.mkdir(parents=True, exist_ok=True)
    report = {"kind": "local-production-build-browser-emulation-not-real-device", "runs": []}
    profiles = list(PROFILES) if args.profile == "all" else [args.profile]
    caches = ["cold", "warm"] if args.cache == "both" else [args.cache]
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel="chrome", headless=True)
        report["browserVersion"] = browser.version
        try:
            # Reconnaissance is outside every timed sample. Identify controls only
            # after the actual page is idle; timed samples must not wait for idle.
            recon = browser.new_page(viewport={"width": 1280, "height": 800})
            recon.goto(args.url, wait_until="networkidle")
            recon.wait_for_function("() => globalThis.pixelShootingAdventure?.state === 'menu'")
            report["primaryControl"] = recon.locator("#startQuickBtn").inner_text()
            assert recon.locator("#startQuickBtn").is_visible()
            report["icon"] = recon.evaluate("""async () => {
                const link = document.querySelector('link[rel="icon"]');
                if (!link) throw Error('Missing browser icon');
                const response = await fetch(link.href);
                if (!response.ok) throw Error('Browser icon failed to load');
                const bytes = await response.arrayBuffer(), image = new Image();
                image.src = link.href; await image.decode();
                const canvas = document.createElement('canvas'); canvas.width=32; canvas.height=32;
                const ctx = canvas.getContext('2d'); ctx.drawImage(image,0,0,32,32);
                const rgba = ctx.getImageData(0,0,32,32).data, colors = new Set();
                for (let i=0;i<rgba.length;i+=4) colors.add(`${rgba[i]},${rgba[i+1]},${rgba[i+2]},${rgba[i+3]}`);
                return {url:link.href,bytes:bytes.byteLength,type:response.headers.get('content-type'),
                    width:image.naturalWidth,height:image.naturalHeight,colors:colors.size};
            }""")
            assert 0 < report["icon"]["bytes"] <= 4096
            assert report["icon"]["type"].split(';')[0] == "image/png"
            assert report["icon"]["width"] == report["icon"]["height"] == 32
            assert report["icon"]["colors"] >= 4, "The small browser icon must decode to a non-blank glyph"
            recon.close()

            for profile_name in profiles:
                profile = PROFILES[profile_name]
                for cache in caches:
                    for index in range(args.runs):
                        sample = {"profile": profile_name, "conditions": profile, "cache": cache, "index": index + 1, "errors": []}
                        report["runs"].append(sample)
                        context = browser.new_context(viewport={"width": 1280, "height": 800})
                        page = context.new_page()
                        page.set_default_timeout(20_000)
                        page.on("pageerror", lambda error, current=sample: current["errors"].append(str(error)))
                        cdp = context.new_cdp_session(page)
                        cdp.send("Network.enable")
                        cdp.send("Network.clearBrowserCache")
                        cdp.send("Emulation.setCPUThrottlingRate", {"rate": profile["cpuSlowdown"]})
                        cdp.send("Network.emulateNetworkConditionsByRule", {"matchedNetworkConditions": [{
                            "urlPattern": "", "latency": profile["latencyMs"],
                            "downloadThroughput": profile["downloadBytesPerSecond"],
                            "uploadThroughput": profile["uploadBytesPerSecond"],
                        }]})
                        requests = {}

                        def requested(event):
                            request = event["request"]
                            parsed = urlparse(request["url"])
                            if parsed.scheme not in {"http", "https"}:
                                return
                            requests[event["requestId"]] = {"path": parsed.path,
                                "method": request["method"], "receivedBytes": 0, "cacheHit": False}

                        def received(event):
                            if event["requestId"] in requests:
                                requests[event["requestId"]]["receivedBytes"] += event.get("encodedDataLength", 0)

                        def responded(event):
                            if event["requestId"] not in requests:
                                return
                            response = event["response"]
                            headers = {key.lower(): value for key, value in response.get("headers", {}).items()}
                            requests[event["requestId"]].update({"status": response["status"],
                                "encoding": headers.get("content-encoding", "identity"),
                                "contentType": headers.get("content-type", ""),
                                "cacheControl": headers.get("cache-control", ""),
                                "cacheHit": requests[event["requestId"]]["cacheHit"] or response.get("fromDiskCache", False)})

                        def finished(event):
                            if event["requestId"] in requests:
                                requests[event["requestId"]]["totalEncodedBytes"] = event.get("encodedDataLength", 0)

                        def cached(event):
                            if event["requestId"] in requests:
                                requests[event["requestId"]]["cacheHit"] = True

                        def failed(event):
                            if event["requestId"] in requests:
                                requests[event["requestId"]].update(cancelled=event.get("canceled", False), failure=event.get("errorText", "failed"))

                        cdp.on("Network.requestWillBeSent", requested)
                        cdp.on("Network.dataReceived", received)
                        cdp.on("Network.responseReceived", responded)
                        cdp.on("Network.loadingFinished", finished)
                        cdp.on("Network.requestServedFromCache", cached)
                        cdp.on("Network.loadingFailed", failed)
                        try:
                            if cache == "warm":
                                page.goto(args.url, wait_until="networkidle")
                                page.goto("about:blank")
                            requests.clear()
                            page.goto(args.url, wait_until="commit")
                            # Click the first visibly enabled primary action without
                            # waiting for the app module. A dead early button is a failure.
                            page.locator("#startQuickBtn").click()
                            sample["startClickMs"] = page.evaluate("performance.now()")
                            page.wait_for_function("() => globalThis.pixelShootingAdventure?.state === 'playing'")
                            sample["playingMs"] = page.evaluate("performance.now()")
                            initial_x = page.evaluate("globalThis.pixelShootingAdventure.player.x")
                            page.keyboard.down("ArrowRight")
                            page.wait_for_function("x => globalThis.pixelShootingAdventure.player.x > x", arg=initial_x)
                            page.keyboard.up("ArrowRight")
                            sample["firstEffectiveInputMs"] = page.evaluate("performance.now()")
                            sample["wireBytesObservedAtInput"] = sum(max(r["receivedBytes"], r.get("totalEncodedBytes", 0)) for r in requests.values())
                            sample["requestsStartedAtInput"] = len(requests)
                            page.screenshot(path=str(output / f"{profile_name}-{cache}-{index + 1}.png"))
                            page.wait_for_load_state("networkidle")
                            sample["navigation"] = page.evaluate("""() => { const n = performance.getEntriesByType('navigation')[0];
                                return {responseStart:n.responseStart, domContentLoaded:n.domContentLoadedEventEnd,
                                    load:n.loadEventEnd, transferBytes:n.transferSize}; }""")
                            sample["cacheHits"] = sum(r["cacheHit"] for r in requests.values())
                            sample["cacheRevalidations"] = sum(r.get("status") == 304 for r in requests.values())
                            sample["pendingRequestsAtReport"] = sum("totalEncodedBytes" not in r and "failure" not in r for r in requests.values())
                            assert not any(r["method"] == "POST" for r in requests.values()), "quick startup must not post tickets or scores"
                            assert not any("favicon" in r["path"] and r["path"] != urlparse(report["icon"]["url"]).path
                                           for r in requests.values()), "Startup requested a different / old full-size icon"
                            assert not sample["errors"]
                            sample["ok"] = True
                            print(json.dumps({key: sample[key] for key in ["profile", "cache", "index", "firstEffectiveInputMs", "cacheHits"]}), flush=True)
                        except Exception as error:
                            sample["failure"] = str(error)
                            sample["lastState"] = page.evaluate("() => ({state:globalThis.pixelShootingAdventure?.state ?? 'module-not-ready', nowMs:performance.now()})")
                            page.screenshot(path=str(output / f"{profile_name}-{cache}-{index + 1}-failure.png"))
                            raise
                        finally:
                            sample["requests"] = sorted(requests.values(), key=lambda r: r.get("totalEncodedBytes", 0), reverse=True)
                            context.close()
            report["mediansMs"] = {f"{p}-{c}": round(statistics.median(r["firstEffectiveInputMs"] for r in report["runs"] if r["profile"] == p and r["cache"] == c), 2)
                for p in profiles for c in caches}
            report["ok"] = True
        finally:
            (output / "report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
            browser.close()
    print(json.dumps({"ok": True, "mediansMs": report["mediansMs"]}), flush=True)


if __name__ == "__main__":
    main()
