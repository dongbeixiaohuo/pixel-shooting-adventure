"""Local browser journeys using real keyboard input; not human playtest evidence."""
import argparse
import base64
import json
import math
import time
from pathlib import Path
from urllib.parse import urlencode, urlparse

from playwright.sync_api import sync_playwright


GUARDIANS = ['null_regent', 'solar_sniper_array', 'seventh_anchor']


def check_rush_results(page, output, report, posts):
    """Use the settled round and a second, fresh profile. Never write the host clipboard."""
    assert page.locator('#arcadeMedals span').count() == 4
    assert '时空主宰' in page.locator('#runGrowth').text_content()
    definition = """() => {
        const {formation, breaker: {rush: r}} = pixelShootingAdventure.quickRun;
        return [formation, r.seed, r.room, r.pack, r.reward, r.goal];
    }"""
    roll = page.evaluate(definition)
    assert all(isinstance(n, int) for n in roll), roll
    before = page.evaluate("localStorage.getItem('prism-era-quick-play-v1')")
    original = page.viewport_size
    page.set_viewport_size({'width': 390, 'height': 844})
    page.locator('#watchClip').press('Space')
    page.locator('#quickCinema').wait_for(state='visible')
    report['replayTitle'] = page.locator('#replayTitle').text_content()
    assert report['replayTitle'] == '时空主宰' or report['replayTitle'].endswith('8 连破'), report['replayTitle']
    page.wait_for_timeout(200)
    page.screenshot(path=str(output / 'rush-replay.png'))
    with page.expect_download(timeout=15000) as downloaded:
        page.locator('#saveClip').press('Space')
    video = downloaded.value
    target = output / ('rush-highlight' + Path(video.suggested_filename).suffix)
    video.save_as(target)
    data = base64.b64encode(target.read_bytes()).decode('ascii')
    # Verify a decoded frame, not just the presence of a container header.
    size = page.evaluate("""src => new Promise((resolve, reject) => {
        const v = document.createElement('video');
        const timer = setTimeout(() => reject('No decoded highlight'), 5000);
        v.onloadeddata = () => {clearTimeout(timer); resolve([v.videoWidth, v.videoHeight])};
        v.onerror = () => reject('Unreadable highlight');
        v.src = src;
    })""", f'data:video/{target.suffix[1:]};base64,{data}')
    assert size == [400, 300], size
    report['clipBytes'] = target.stat().st_size
    page.keyboard.press('Escape')
    page.locator('#quickCinema').wait_for(state='hidden')
    assert page.evaluate("document.activeElement.id") == 'watchClip'
    page.evaluate("Object.defineProperty(navigator,'clipboard',{value:undefined,configurable:true})")
    page.locator('#shareRoll').press('Space')
    page.locator('#rollLink').wait_for(state='visible')
    link = page.locator('#rollLink').input_value()
    origin = urlparse(page.url)
    assert link == origin._replace(query='', fragment='').geturl() + page.evaluate(
        "r => '#rift1=' + r[0].toString(36) + '.' + r[1].toString(36)", roll)
    assert before == page.evaluate("localStorage.getItem('prism-era-quick-play-v1')")
    page.set_viewport_size(original)
    friend = page.context.browser.new_context()
    try:
        friend.route('**/api/**', lambda r: r.fulfill(status=503, body='{}'))
        guest = friend.new_page()
        guest.on('pageerror', lambda error: report['errors'].append(str(error)))
        guest.on('request', lambda request: posts.append(request.url) if request.method == 'POST' else None)
        guest.goto(link, wait_until='networkidle')
        assert guest.evaluate("pixelShootingAdventure.state") == 'menu'
        guest.locator('#playRoll').press('Space')
        guest.wait_for_function("pixelShootingAdventure.areGameplayControlsEnabled()")
        assert guest.evaluate(definition) == roll
        assert not guest.evaluate("pixelShootingAdventure.tutorial.active")
        report['sameRoll'] = True
    finally:
        friend.close()
        page.bring_to_front()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("url", nargs="?", default="http://127.0.0.1:49511/")
    parser.add_argument("--output", default="output/playwright/gameplay-flow")
    parser.add_argument("--daily", help="Exercise a dated daily result and real same-browser return instead of the tutorial journey")
    parser.add_argument("--guardian", choices=GUARDIANS, help="Play a returning short run and check the second phase on canvas")
    parser.add_argument("--fail-daily-save", action="store_true", help="Inject Storage.setItem failure for daily records only")
    args = parser.parse_args()
    if args.daily and args.guardian:
        parser.error("--guardian requires a normal short run")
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
        if args.guardian:
            # Seed just the visit history. No character stats, score, timers or attacks are injected.
            progress = json.dumps({"tutorialComplete": True, "runs": GUARDIANS.index(args.guardian)})
            context.add_init_script(f"localStorage.setItem('prism-era-quick-play-v1', '{progress}')")
            report["guardian"] = args.guardian
            report["signatureFrames"] = []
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
                    quick:g.quickRun ? {stage:g.quickRun.stage, awaitingChoice:g.quickRun.awaitingChoice,
                        choices:g.quickRun.choices, charge:g.quickRun.breaker?.charge, rest:g.quickRun.breaker?.rest} : null,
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
            elif args.guardian:
                page.locator('#startQuickBtn').press('Space')
                page.wait_for_function("pixelShootingAdventure.areGameplayControlsEnabled() && document.activeElement.id==='gameCanvas'")
                # A valid attack state alone won't catch a frame that stopped drawing at the ground texture.
                # Copy a narrow strip so repeated readbacks don't change the actual arena's rendering mode.
                page.evaluate("""() => {
                    const canvas = document.getElementById('gameCanvas');
                    const tile = document.createElement('canvas');
                    tile.width = 280; tile.height = 24;
                    const ctx = tile.getContext('2d', {willReadFrequently:true});
                    window.readGuardianTitle = () => {
                        const b = pixelShootingAdventure.boss;
                        if (b?.phase !== 2 || b.attackState?.patternId !== b.signature) return null;
                        ctx.drawImage(canvas,260,29,280,24,0,0,280,24);
                        const data = ctx.getImageData(0,0,280,24).data;
                        let pixels = 0;
                        for(let i=0; i<data.length; i+=4)
                            if(data[i]>168 && data[i+1]>151 && data[i+2]>100) pixels++;
                        return {id:b.visualId,phase:b.attackState.phase,pixels};
                    };
                }""")
                record('returning-start')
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
                    if args.guardian:
                        frame = page.evaluate("readGuardianTitle()")
                        if frame:
                            report["signatureFrames"].append(frame)
                            assert frame['id'] == args.guardian and frame['pixels'] >= 60, frame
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
                    # A late shot or auto-repeat must not confirm a default upgrade.
                    page.keyboard.down("Space")
                    page.keyboard.down("Space")
                    page.keyboard.up("Space")
                    assert state()["quick"]["awaitingChoice"]
                    check_dialog("quickChoicePanel", "quickChoicePanel")
                    stage = current["quick"]["stage"]
                    option = ["power", "pierce", "vitality"][stage - 1]
                    page.locator(f'[data-quick-upgrade="{option}"]').press("Space")
                    choices.append(option)
                    page.wait_for_function("() => pixelShootingAdventure.areGameplayControlsEnabled()")
                    assert state()['quick']['choices'] == choices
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
                if args.guardian and current['quick']['charge'] == 5 and current['quick']['rest'] < 180:
                    next_keys.clear()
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
                if args.guardian:
                    phases = {f['phase'] for f in report['signatureFrames']}
                    assert 'telegraph' in phases and phases.intersection({'release', 'recover'}), phases
                    assert page.locator('#quickSeals [data-owned=true]').get_attribute('data-guardian') == args.guardian
            report["resultTitle"] = page.locator("#gameOverTitle").inner_text()
            report['keepsakeNotice'] = page.locator('#resultRewardNotice').text_content()
            if state()['runStage'] == 'quick_victory':
                assert ('棱镜旅人' if args.daily else '时间学徒') in report['keepsakeNotice']
                assert '仅外观' in report['keepsakeNotice']
            else:
                assert not report['keepsakeNotice'], 'an unfinished challenge must not unlock a victory badge'
            check_dialog("gameOverMenu", "gameOverRestartBtn")
            if args.guardian:
                check_rush_results(page, output, report, posts)
            else:
                assert page.locator('#quickExtras').is_hidden()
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
