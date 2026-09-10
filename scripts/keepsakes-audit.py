"""Built-game cosmetic menus and persistence; terminal states are seeded, not a human playthrough."""
import argparse
import json
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('url', nargs='?', default='http://127.0.0.1:49512/')
    parser.add_argument('--output', default='output/playwright/keepsakes')
    args = parser.parse_args()
    if urlparse(args.url).hostname not in {'127.0.0.1', 'localhost', '::1'}:
        parser.error('Only a local preview is allowed')
    output = Path(args.output).resolve()
    output.mkdir(parents=True, exist_ok=True)
    report = {'kind': 'seeded-terminal-real-ui-storage-not-human', 'cases': [], 'errors': [], 'requests': [], 'isolatedApiRequests': 0}
    key = 'prism-era-keepsakes-v1'
    cases = [(1280, 800, None), (390, 844, None), (844, 390, None), (320, 568, None),
             (390, 844, 'write'), (390, 844, 'corrupt')]
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='chrome', headless=True)
        report['browserVersion'] = browser.version

        def isolate(route):
            report['isolatedApiRequests'] += 1
            route.fulfill(status=503, content_type='application/json', body='{"error":"QA isolated"}')

        try:
            for width, height, fault in cases:
                stem = f'{width}x{height}-{fault or "saved"}'
                context = browser.new_context(viewport={'width': width, 'height': height}, has_touch=width < 1000)
                context.route('**/api/**', isolate)
                if fault == 'write':
                    context.add_init_script("""(() => {
                        const write = Storage.prototype.setItem;
                        globalThis.__keepsakeQAFail = true;
                        Storage.prototype.setItem = function(key, value) {
                            if (key === 'prism-era-keepsakes-v1' && globalThis.__keepsakeQAFail)
                                throw new DOMException('QA quota', 'QuotaExceededError');
                            return write.call(this, key, value);
                        };
                    })();""")
                if fault == 'corrupt':
                    context.add_init_script("""if (localStorage.getItem('prism-era-keepsakes-v1') === null)
                        localStorage.setItem('prism-era-keepsakes-v1', '{corrupt-keepsake');""")
                posts = []

                def open_page():
                    page = context.new_page()
                    page.on('pageerror', lambda error: report['errors'].append(str(error)))
                    def request_seen(request):
                        report['requests'].append({'method': request.method, 'url': request.url})
                        if request.method == 'POST':
                            posts.append(request.url)
                    page.on('request', request_seen)
                    page.goto(args.url, wait_until='networkidle')
                    page.wait_for_function("() => pixelShootingAdventure?.state === 'menu'")
                    return page

                page = open_page()
                try:
                    assert not page.locator('#keepsakesPanel').evaluate('e => e.open')
                    assert page.locator('#keepsakeSelect').input_value() == ''
                    assert page.locator('#keepsake-first_clear').is_disabled()
                    page.locator('#startQuickBtn').press('Space')
                    page.wait_for_function("() => pixelShootingAdventure.state === 'playing'")
                    # Seed only the ending condition; keep the actual engine result,
                    # storage, UI, and restart code. Full keyboard journey is a separate QA.
                    grant = page.evaluate("""() => {
                        const g = pixelShootingAdventure;
                        g.skipTutorial();
                        const before = JSON.stringify({profile:g.profile, progression:g.progression, name:g.currentPlayerName});
                        g.finishQuickRun(true);
                        return {unchanged:before === JSON.stringify({profile:g.profile, progression:g.progression, name:g.currentPlayerName}),
                            state:g.state, keepsakes:g.getKeepsakesView(), notice:g.getResultFeedback(true).rewardNotice};
                    }""")
                    assert grant['unchanged'] and grant['state'] == 'gameover'
                    assert '时间学徒' in page.locator('#resultRewardNotice').inner_text()
                    assert ('尚未保存' in grant['notice']) == bool(fault)
                    assert page.locator('#resultKeepsake').is_hidden(), 'unlock must not auto-equip'
                    assert page.evaluate('document.activeElement.id') == 'gameOverRestartBtn'
                    box = page.locator('#gameOverRestartBtn').bounding_box()
                    assert box and 0 <= box['y'] and box['y'] + box['height'] <= height
                    page.screenshot(path=str(output / f'{stem}-result.png'))
                    page.locator('#gameOverRestartBtn').press('Space')
                    page.wait_for_function("() => pixelShootingAdventure.state === 'playing'")
                    assert page.evaluate('pixelShootingAdventure.getResultFeedback().rewardNotice') == ''
                    page.keyboard.press('Escape')
                    page.locator('#quitBtn').wait_for(state='visible')
                    page.locator('#quitBtn').press('Space')
                    page.wait_for_function("() => pixelShootingAdventure.state === 'menu'")
                    page.locator('#keepsakesPanel > summary').press('Space')
                    select = page.locator('#keepsakeSelect')
                    select.focus()
                    select.press('ArrowDown')
                    select.press('Enter')
                    select.press('Escape')  # Close the native popup before checking the visible badge.
                    assert select.input_value() == 'first_clear'
                    assert page.locator('#menuKeepsake').inner_text() == '◇ 时间学徒'
                    assert page.locator('#keepsake-steady_hunter').is_disabled()
                    if fault == 'write':
                        assert '尚未保存' in page.locator('#keepsakeSaveStatus').inner_text()
                        page.evaluate('globalThis.__keepsakeQAFail = false')
                        page.locator('#retryKeepsakesBtn').press('Space')
                        assert page.locator('#retryKeepsakesBtn').is_hidden()
                        assert page.evaluate('document.activeElement.id') == 'keepsakeSelect'
                    if fault == 'corrupt':
                        assert page.evaluate('key => localStorage.getItem(key)', key) == '{corrupt-keepsake'
                        assert '原数据已保留' in page.locator('#keepsakeSaveStatus').inner_text()
                    else:
                        assert json.loads(page.evaluate('key => localStorage.getItem(key)', key)) == {
                            'version': 1, 'unlocked': ['first_clear'], 'selected': 'first_clear'}
                    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
                    assert select.evaluate('e => e.getBoundingClientRect().right <= innerWidth')
                    page.screenshot(path=str(output / f'{stem}-menu.png'))
                    page.close()
                    page = open_page()
                    if fault == 'corrupt':
                        assert page.evaluate('key => localStorage.getItem(key)', key) == '{corrupt-keepsake'
                    else:
                        page.locator('#keepsakesPanel > summary').press('Space')
                        assert page.locator('#keepsakeSelect').input_value() == 'first_clear'
                        assert page.locator('#menuKeepsake').inner_text() == '◇ 时间学徒'
                        if fault == 'write':
                            # The init script reinstalls the fault in each new document;
                            # clear it explicitly before testing a subsequent saved choice.
                            page.evaluate('globalThis.__keepsakeQAFail = false')
                        page.locator('#keepsakeSelect').select_option('')
                        assert page.locator('#menuKeepsake').inner_text() == '暂未佩戴徽章'
                        assert json.loads(page.evaluate('key => localStorage.getItem(key)', key))['selected'] == ''
                    assert not posts, 'cosmetics and quick play must never POST'
                    report['cases'].append({'size': [width, height], 'fault': fault, 'grant': grant, 'reopened': True, 'ok': True})
                    print(json.dumps({'case': stem, 'ok': True}), flush=True)
                except Exception as error:
                    report['failure'] = {'case': stem, 'error': str(error)}
                    page.screenshot(path=str(output / f'{stem}-failure.png'))
                    raise
                finally:
                    context.close()
            assert not report['errors']
            # The existing menu reads the leaderboard. Do not call that "no API";
            # allow only that GET plus local static assets, never new telemetry.
            origin = urlparse(args.url).netloc
            unexpected = [request for request in report['requests'] if request['method'] != 'GET'
                          or urlparse(request['url']).netloc != origin
                          or not (urlparse(request['url']).path in {'/', '/index.html', '/api/leaderboard'}
                                  or urlparse(request['url']).path.startswith('/assets/'))]
            assert not unexpected, f'Unexpected requests: {unexpected}'
            report['requestAllowlistPassed'] = True
            report['ok'] = True
        finally:
            (output / 'report.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
            browser.close()


if __name__ == '__main__':
    main()
