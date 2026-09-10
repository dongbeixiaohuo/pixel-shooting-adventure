"""Local clock regression; browser boundary injection is not real-device visibility evidence."""
import argparse
import json
import time
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright


def snapshot(page):
    return page.evaluate("""() => {
        const g = pixelShootingAdventure;
        return {now: performance.now(), activeMs: g.quickRun.activeMs, fireMs: g.fireClockMs,
            worldMs: g.worldTimeMs, frameAt: g.lastFrameAt, state: g.state, paused: g.paused, visible: document.visibilityState};
    }""")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('url', nargs='?', default='http://127.0.0.1:49512/')
    parser.add_argument('--output', default='output/playwright/quick-play-time')
    args = parser.parse_args()
    if urlparse(args.url).hostname not in {'127.0.0.1', 'localhost', '::1'}:
        parser.error('Only local previews are permitted.')
    output = Path(args.output).resolve()
    output.mkdir(parents=True, exist_ok=True)
    report = {'kind': 'desktop-browser-time-regression-not-human-or-native-device',
              'checks': [], 'errors': [], 'posts': []}
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel='chrome', headless=True)
        report['browserVersion'] = browser.version
        context = browser.new_context(viewport={'width': 1280, 'height': 800})
        # Test-only scheduling boundary; retain real browser timestamps on release.
        context.add_init_script("""(() => {
            const raf = requestAnimationFrame.bind(window);
            const gate = window.__clockQaFrames = {hold:false, pending:[], release() {
                this.hold = false;
                for (const callback of this.pending.splice(0)) raf(callback);
            }};
            window.requestAnimationFrame = callback => raf(timestamp => {
                if (gate.hold) gate.pending.push(callback);
                else callback(timestamp);
            });
        })();""")
        # This check cannot issue tickets, collect analytics or write any server database.
        context.route('**/api/**', lambda route: route.fulfill(status=503,
                      content_type='application/json', body='{"error":"QA isolated"}'))
        page = context.new_page()
        page.set_default_timeout(10000)
        page.on('pageerror', lambda error: report['errors'].append(str(error)))
        page.on('request', lambda request: report['posts'].append(request.url) if request.method == 'POST' else None)
        try:
            page.goto(args.url, wait_until='networkidle')
            report['entryControls'] = page.locator('#menu button:visible').all_text_contents()
            expect(page.locator('#startQuickBtn')).to_be_enabled()
            page.locator('#startQuickBtn').click()
            page.wait_for_function("() => pixelShootingAdventure.state === 'playing'")
            expect(page.locator('#gameCanvas')).to_be_focused()
            # Bound the stall to this isolated test page. Do not fake RAF timestamps,
            # game update(), score, health, or the monotonic clock.
            stall = page.evaluate("""async () => {
                const g = pixelShootingAdventure;
                const before = {now: performance.now(), activeMs: g.quickRun.activeMs, fireMs: g.fireClockMs};
                while (performance.now() - before.now < 1200) {}
                await new Promise(requestAnimationFrame);
                await new Promise(requestAnimationFrame);
                return {wallMs: performance.now() - before.now, activeMs: g.quickRun.activeMs - before.activeMs,
                    simulatedMs: g.fireClockMs - before.fireMs, worldMs: g.worldTimeMs};
            }""")
            report['checks'].append({'name': 'visible-main-thread-stall-injection', **stall})
            assert stall['activeMs'] >= 1100, stall
            assert abs(stall['activeMs'] - stall['wallMs']) < 200, stall
            assert 0 < stall['simulatedMs'] < 200, stall
            assert stall['worldMs'] == 0, stall

            page.keyboard.press('Escape')
            expect(page.locator('#resumeBtn')).to_be_visible()
            paused = snapshot(page)
            page.wait_for_timeout(1200)
            after_pause = snapshot(page)
            assert after_pause['activeMs'] == paused['activeMs']
            assert after_pause['worldMs'] == paused['worldMs']
            page.locator('#resumeBtn').click()
            resumed = snapshot(page)
            page.wait_for_timeout(1200)
            after_resume = snapshot(page)
            assert abs((after_resume['activeMs'] - resumed['activeMs']) - (after_resume['now'] - resumed['now'])) < 200
            report['checks'].append({'name': 'real-keyboard-pause-and-button-resume',
                                     'paused': paused, 'afterPause': after_pause, 'resumed': resumed, 'afterResume': after_resume})

            # Explicit Document + RAF boundary injection, not native visibility.
            # No game field, frame/update method or monotonic clock is replaced.
            page.evaluate("""() => {
                Object.defineProperty(document, 'visibilityState', {configurable:true, get:()=>'hidden'});
                Object.defineProperty(document, 'hidden', {configurable:true, get:()=>true});
                document.dispatchEvent(new Event('visibilitychange'));
                __clockQaFrames.hold = true;
            }""")
            hidden = snapshot(page)
            page.wait_for_function('() => __clockQaFrames.pending.length > 0', polling=50)
            frozen_start = snapshot(page)
            time.sleep(1.2)
            frozen_end = snapshot(page)
            assert frozen_end['frameAt'] == frozen_start['frameAt'], 'no game RAF may run while the scheduling gate is closed'
            still_hidden = snapshot(page)
            assert still_hidden['activeMs'] == hidden['activeMs']
            page.evaluate("""() => {
                delete document.visibilityState;
                delete document.hidden;
                document.dispatchEvent(new Event('visibilitychange'));
                __clockQaFrames.release();
            }""")
            visible = snapshot(page)
            assert visible['visible'] == 'visible'
            assert visible['activeMs'] - hidden['activeMs'] < 200
            page.wait_for_timeout(1200)
            after_visible = snapshot(page)
            report['checks'].append({'name': 'injected-document-visibility-and-held-raf-boundaries',
                                     'hidden': hidden, 'frozenStart': frozen_start, 'frozenEnd': frozen_end,
                                     'stillHidden': still_hidden, 'visible': visible, 'afterVisible': after_visible})
            assert abs((after_visible['activeMs'] - visible['activeMs']) - (after_visible['now'] - visible['now'])) < 200

            page.keyboard.press('Escape')
            page.locator('#quitBtn').click()
            menu = snapshot(page)
            page.wait_for_timeout(1200)
            assert snapshot(page)['activeMs'] == menu['activeMs']
            page.locator('#startQuickBtn').click()
            fresh = snapshot(page)
            assert fresh['state'] == 'playing'
            assert fresh['activeMs'] < 200
            page.wait_for_timeout(400)
            assert snapshot(page)['activeMs'] > fresh['activeMs'] + 250
            report['checks'].append({'name': 'real-quit-menu-and-new-run', 'menu': menu, 'fresh': fresh})
            page.keyboard.press('Escape')
            page.screenshot(path=str(output / 'paused.png'))
            assert not report['posts'], report['posts']
            assert not report['errors'], report['errors']
            report['ok'] = True
        except Exception as error:
            report['failure'] = str(error)
            raise
        finally:
            (output / 'report.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
            browser.close()
    print(json.dumps({'ok': True, 'checks': len(report['checks']), 'output': str(output)}), flush=True)


if __name__ == '__main__':
    main()
