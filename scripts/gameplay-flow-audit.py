"""Local browser journeys using real keyboard input; not human playtest evidence."""
import argparse
import json
import math
import time
from pathlib import Path
from urllib.parse import urlencode, urlparse

from playwright.sync_api import sync_playwright


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("url", nargs="?", default="http://127.0.0.1:49511/")
    parser.add_argument("--output", default="output/playwright/gameplay-flow")
    parser.add_argument("--daily", help="Exercise a dated daily result and real same-browser return instead of the tutorial journey")
    parser.add_argument("--fail-daily-save", action="store_true", help="Inject Storage.setItem failure for daily records only")
    args = parser.parse_args()
    if args.fail_daily_save and not args.daily:
        parser.error("--fail-daily-save requires --daily")
    if urlparse(args.url).hostname not in {"127.0.0.1", "localhost", "::1"}:
        parser.error("Only a local preview is allowed.")
    output = Path(args.output).resolve()
    output.mkdir(parents=True, exist_ok=True)
    report = {"kind": "real-browser-scripted-keyboard-not-human", "daily": args.daily,
              "dailySaveFaultInjected": args.fail_daily_save, "steps": [], "errors": []}
    daily_key = 'prism-era-daily-records-daily-v2'

    def challenge_url(day, rules='daily-v2'):
        return urlparse(args.url)._replace(query=urlencode({'daily': day, 'rules': rules}), fragment='').geturl()

    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel="chrome", headless=True)
        context = browser.new_context(viewport={"width": 1280, "height": 800})
        context.route('**/api/**', lambda route: route.fulfill(status=503,
                      content_type='application/json', body='{"error":"QA isolated"}'))
        report["browserVersion"] = browser.version
        if args.fail_daily_save:
            # Fault injection stays at the browser storage boundary; no game
            # score, health, result method, or update loop is replaced.
            context.add_init_script("""(() => {
                const write = Storage.prototype.setItem;
                Storage.prototype.setItem = function(key, value) {
                    if (key === 'prism-era-daily-records-daily-v2') throw new DOMException('QA quota fault', 'QuotaExceededError');
                    return write.call(this, key, value);
                };
            })();""")
        page = context.new_page()
        page.on("pageerror", lambda error: report["errors"].append(str(error)))
        posts = []
        page.on("request", lambda request: posts.append(request.url) if request.method == "POST" else None)
        held = set()

        def keys(next_keys):
            for key in held - next_keys:
                page.keyboard.up(key)
            for key in next_keys - held:
                page.keyboard.down(key)
            held.clear()
            held.update(next_keys)

        def state():
            return page.evaluate("""() => {
                const g = globalThis.pixelShootingAdventure;
                return {state:g.state, runStage:g.runStage, paused:g.paused, health:g.player.health, score:g.score,
                    boss:g.boss ? {x:g.boss.x,y:g.boss.y,health:g.boss.health} : null,
                    player:{x:g.player.x,y:g.player.y}, tutorial:structuredClone(g.tutorial),
                    quick:g.quickRun ? {stage:g.quickRun.stage, awaitingChoice:g.quickRun.awaitingChoice} : null,
                    timeRelic:g.timeRelicChoiceOpen ? {draft:[...g.timeRelicDraft]} : null,
                    threats:g.enemies.map(e=>({x:e.x,y:e.y})).concat(g.boss?[{x:g.boss.x,y:g.boss.y}]:[]),
                    focus:document.activeElement.id, worldTime:g.worldTimeMs, activeMs:g.quickRun?.activeMs,
                    shots:g.attackOrdinal};
            }""")

        def record(label):
            value = state()
            report["steps"].append({"label": label, **value})
            print(json.dumps({"step": label, "state": value["state"], "health": value["health"]}), flush=True)

        def check_dialog(panel_id, initial_focus=None):
            panel = page.locator(f"#{panel_id}")
            panel.wait_for(state="visible")
            assert panel.evaluate("e => e.contains(document.activeElement)")
            if initial_focus:
                assert state()["focus"] == initial_focus
            stops = panel.evaluate("""e => [...e.querySelectorAll('button, [href], input, select, textarea, summary, [tabindex]')]
                .filter(n => !n.disabled && n.tabIndex >= 0 && n.getClientRects().length && !n.closest('.hidden,[hidden],[inert]')).length""")
            assert stops > 0
            for key in ["Tab", "Shift+Tab"]:
                for _ in range(stops + 1):
                    page.keyboard.press(key)
                    assert panel.evaluate("e => e.contains(document.activeElement)")
            assert page.locator("#gameCanvas").evaluate("e => !!e.closest('[inert]')")
            frozen = state()
            page.keyboard.down("ArrowRight")
            page.wait_for_timeout(160)
            page.keyboard.up("ArrowRight")
            current = state()
            assert current["worldTime"] == frozen["worldTime"]
            assert current["player"] == frozen["player"]
            assert current['activeMs'] == frozen['activeMs'], 'choice and result dialogs must not count play time'
            report.setdefault("dialogs", []).append({"panel": panel_id, "keyboardStops": stops})

        try:
            page.goto(challenge_url(args.daily) if args.daily else args.url, wait_until="networkidle")
            page.wait_for_function("() => globalThis.pixelShootingAdventure?.state === 'menu'")
            report["initialControls"] = page.locator("#menu button:visible").all_text_contents()
            page.screenshot(path=str(output / "initial.png"))
            if args.daily:
                assert '还没有' in page.locator('#dailyBest').inner_text()
                page.locator('#startDailyBtn').press('Space')
                page.wait_for_function("() => pixelShootingAdventure.areGameplayControlsEnabled()")
                assert state()['tutorial']['active'] is False
                record('daily-fixed-start')
            else:
                page.locator("#startQuickBtn").press("Space")
                page.wait_for_function("() => pixelShootingAdventure.areGameplayControlsEnabled() && pixelShootingAdventure.tutorial?.step === 'move'")
                assert state()["focus"] == "gameCanvas"
                keys({"ArrowRight"})
                page.wait_for_function("() => globalThis.pixelShootingAdventure.tutorial.step === 'freeze'")
                keys(set())
                page.wait_for_function("() => globalThis.pixelShootingAdventure.tutorial.step === 'shoot'")
                record("move-and-release")
                keys({"Space"})
                page.wait_for_function("() => globalThis.pixelShootingAdventure.tutorial.step === 'dodge'")
                keys(set())
                page.wait_for_function("() => globalThis.pixelShootingAdventure.tutorial.practice?.phase === 'warning'")
                frozen = state()
                page.wait_for_timeout(400)
                assert state()["worldTime"] == frozen["worldTime"]
                assert state()["tutorial"]["practice"]["telegraph"] == frozen["tutorial"]["practice"]["telegraph"]
                record("practice-danger-frozen")
                keys({"ArrowUp"})
                page.wait_for_function("() => globalThis.pixelShootingAdventure.tutorial.practice?.offLane === true")
                keys({"Space"})
                page.wait_for_function("() => globalThis.pixelShootingAdventure.tutorial.active === false")
                keys(set())
                page.wait_for_function("() => pixelShootingAdventure.areGameplayControlsEnabled()")
                record("four-tutorial-steps-complete")
                assert state()["health"] == 100
                page.screenshot(path=str(output / "tutorial-complete.png"))

            # evaluate only reads; all game-state changes come from keyboard input.
            # It exercises the live rAF loop; its elapsed time is not a human baseline.
            start = time.monotonic()
            choices = []
            boss_seen = False
            while time.monotonic() - start < 180:
                current = state()
                if current["quick"]["stage"] == 4 and current["boss"] is not None:
                    boss_seen = True
                if current["state"] != "playing":
                    break
                if current["timeRelic"]:
                    keys(set())
                    check_dialog("timeRelicChoicePanel")
                    relic = current["timeRelic"]["draft"][0]
                    page.locator(f'[data-time-relic="{relic}"]').press("Space")
                    page.wait_for_function("() => !globalThis.pixelShootingAdventure.timeRelicChoiceOpen")
                    record(f"time-relic-{current['quick']['stage']}")
                    continue
                if current["quick"]["awaitingChoice"]:
                    keys(set())
                    check_dialog("quickChoicePanel")
                    stage = current["quick"]["stage"]
                    option = ["power", "pierce", "vitality"][stage - 1]
                    page.locator(f'[data-quick-upgrade="{option}"]').press("Space")
                    choices.append(option)
                    page.wait_for_function("() => pixelShootingAdventure.areGameplayControlsEnabled()")
                    record(f"upgrade-{stage}")
                    continue
                x, y = current["player"]["x"], current["player"]["y"]
                angle = (time.monotonic() - start) * 0.5
                dx, dy = math.cos(angle), math.sin(angle)
                for enemy in current["threats"]:
                    ex, ey = x - enemy["x"], y - enemy["y"]
                    distance = max(1, math.hypot(ex, ey))
                    if distance < 150:
                        dx += ex / distance * 2
                        dy += ey / distance * 2
                if x < 80:
                    dx += 3
                if x > 700:
                    dx -= 3
                if y < 70:
                    dy += 3
                if y > 510:
                    dy -= 3
                next_keys = {"Space"}
                if abs(dx) > 0.25:
                    next_keys.add("ArrowRight" if dx > 0 else "ArrowLeft")
                if abs(dy) > 0.25:
                    next_keys.add("ArrowDown" if dy > 0 else "ArrowUp")
                keys(next_keys)
                page.wait_for_timeout(100)
            keys(set())
            record("round-ended")
            report["choices"] = choices
            report["bossSeen"] = boss_seen
            report["elapsedScriptSeconds"] = round(time.monotonic() - start, 2)
            page.screenshot(path=str(output / "round-ended.png"))
            assert state()["state"] == "gameover", "the input-driven round must reach a result"
            if args.daily:
                # This variant verifies persistence of either genuine terminal
                # outcome, not a human completion rate or the tutorial journey.
                assert state()['runStage'] in {'quick_victory', 'quick_failed'}
                assert state()['runStage'] == 'quick_victory' or state()['health'] == 0
            else:
                assert choices == ["power", "pierce", "vitality"], "all three inter-wave choices must be exercised"
                assert boss_seen, "the final Boss must appear during live play"
                assert state()["runStage"] == "quick_victory", "an early death is not a full-run pass"
                assert state()["boss"] is None, "the final Boss must have been defeated"
            report["resultTitle"] = page.locator("#gameOverTitle").inner_text()
            report['keepsakeNotice'] = page.locator('#resultRewardNotice').text_content()
            if state()['runStage'] == 'quick_victory':
                assert ('棱镜旅人' if args.daily else '时间学徒') in report['keepsakeNotice']
                assert '仅外观' in report['keepsakeNotice']
            else:
                assert not report['keepsakeNotice'], 'an unfinished challenge must not unlock a victory badge'
            check_dialog("gameOverMenu", "gameOverRestartBtn")
            if args.daily:
                report['dailyScore'] = state()['score']
                report['dailyOutcome'] = state()['runStage']
                report['dailyResultText'] = page.locator('#finalStats').inner_text()
                raw = page.evaluate('key => localStorage.getItem(key)', daily_key)
                report['dailyArchive'] = json.loads(raw) if raw else None
                if args.fail_daily_save:
                    assert raw is None
                    assert '保存失败' in report['dailyResultText']
                    assert f"本页最佳 {report['dailyScore']}" in report['dailyResultText']
                else:
                    assert '已保存' in report['dailyResultText']
                    assert report['dailyArchive'] == {'version': 1, 'records': [{
                        'day': args.daily, 'ruleVersion': 'daily-v2', 'bestScore': report['dailyScore'],
                        'completed': report['dailyOutcome'] == 'quick_victory'}]}
                # Close the document, not just its modal. A new page has a new
                # engine and must reconstruct the best from real localStorage.
                page.close()
                page = context.new_page()
                page.on('pageerror', lambda error: report['errors'].append(str(error)))
                page.on('request', lambda request: posts.append(request.url) if request.method == 'POST' else None)
                page.goto(challenge_url(args.daily), wait_until='networkidle')
                page.wait_for_function("() => pixelShootingAdventure.state === 'menu'")
                restored = page.locator('#dailyBest').inner_text()
                report['reopenedBestText'] = restored
                assert ('还没有' in restored) if args.fail_daily_save else (f"本机最佳 {report['dailyScore']}" in restored)
                assert page.evaluate('pixelShootingAdventure.quickProgress.runs') == 0
                page.set_viewport_size({'width': 390, 'height': 844})
                page.locator('#dailyBest').scroll_into_view_if_needed()
                assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
                page.screenshot(path=str(output / 'daily-reopened-mobile.png'))
                other_day = '2026-01-02' if args.daily == '2026-01-01' else '2026-01-01'
                page.goto(challenge_url(other_day), wait_until='networkidle')
                assert '还没有' in page.locator('#dailyBest').inner_text()
                page.goto(challenge_url(args.daily, 'unsupported'), wait_until='networkidle')
                assert page.locator('#startDailyBtn').is_disabled()
                assert page.locator('#startQuickBtn').is_enabled()
                assert not page.locator('#dailyBest').inner_text()
                page.goto(challenge_url(args.daily), wait_until='networkidle')
                page.locator('#startDailyBtn').press('Space')
            else:
                page.locator("#gameOverRestartBtn").press("Space")
            page.wait_for_function("() => globalThis.pixelShootingAdventure.state === 'playing'")
            assert state()["quick"]["stage"] == 1
            assert state()["focus"] == "gameCanvas"
            if args.daily:
                assert page.evaluate('pixelShootingAdventure.quickRun.challenge') == {'day': args.daily, 'ruleVersion': 'daily-v2'}
            record('same-day-new-visit-start' if args.daily else 'direct-restart')
            page.keyboard.press("Escape")
            page.locator("#quitBtn").wait_for(state="visible")
            page.locator("#quitBtn").press("Space")
            page.wait_for_function("() => globalThis.pixelShootingAdventure.state === 'menu'")
            assert state()["focus"] == "startQuickBtn"
            assert not posts, "local quick flow must never post a ticket or score"
            assert not report["errors"]
            report["ok"] = True
        except Exception as error:
            report["failure"] = str(error)
            try:
                record("failure-state")
                page.screenshot(path=str(output / "failure.png"))
            except Exception:
                pass
            raise
        finally:
            try:
                keys(set())
            finally:
                (output / "report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
                browser.close()
    print(json.dumps({"ok": True, "output": str(output)}), flush=True)


if __name__ == "__main__":
    main()
