"""Local startup regression: delayed/failed modules and JavaScript disabled."""
import argparse
import base64
import json
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright


def capture(page, path):
    # The intentionally held module also holds document.fonts.ready. Capture
    # the visible pending page without Playwright's post-load font wait.
    session = page.context.new_cdp_session(page)
    try:
        shot = session.send('Page.captureScreenshot', {'format': 'png'})
        path.write_bytes(base64.b64decode(shot['data']))
    finally:
        session.detach()


def assert_locked(page):
    expect(page.locator('#startupStatus')).to_be_visible()
    expect(page.get_by_role('link', name='刷新重试')).to_be_visible()
    for control in page.locator('#entryControls button, #entryControls input, #entryControls select').all():
        expect(control).to_be_disabled()


def start_and_move(page):
    page.locator('#startQuickBtn').click()
    page.wait_for_function("() => globalThis.pixelShootingAdventure?.state === 'playing'")
    expect(page.locator('#startupStatus')).to_be_hidden()
    expect(page.locator('#gameCanvas')).to_be_focused()
    x = page.evaluate('globalThis.pixelShootingAdventure.player.x')
    page.keyboard.down('ArrowRight')
    page.wait_for_function('x => globalThis.pixelShootingAdventure.player.x > x', arg=x)
    page.keyboard.up('ArrowRight')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('url', nargs='?', default='http://127.0.0.1:49512/')
    parser.add_argument('--output', default='output/playwright/startup-readiness')
    args = parser.parse_args()
    if urlparse(args.url).hostname not in {'127.0.0.1', 'localhost', '::1'}:
        parser.error('Only local previews are permitted; no public gameplay or scores.')
    output = Path(args.output).resolve()
    output.mkdir(parents=True, exist_ok=True)
    report = {'kind': 'desktop-browser-startup-regression-not-real-device', 'scenarios': []}
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel='chrome', headless=True)
        try:
            recon = browser.new_page()
            recon.goto(args.url, wait_until='networkidle')
            recon.wait_for_function('() => Boolean(globalThis.pixelShootingAdventure)')
            expect(recon.locator('#startQuickBtn')).to_be_enabled()
            recon.close()
            for scenario in ['delayed-module', 'failed-module-reload', 'javascript-disabled']:
                result = {'scenario': scenario, 'posts': [], 'errors': []}
                report['scenarios'].append(result)
                context = browser.new_context(java_script_enabled=scenario != 'javascript-disabled', viewport={'width': 390, 'height': 844})
                page = context.new_page()
                page.set_default_timeout(10_000)
                page.on('pageerror', lambda error, r=result: r['errors'].append(str(error)))
                page.on('request', lambda request, r=result: r['posts'].append(request.url) if request.method == 'POST' else None)
                held = []
                hold_modules = scenario == 'delayed-module'

                def intercept(route):
                    if route.request.resource_type != 'script' or (scenario == 'delayed-module' and not hold_modules):
                        route.continue_()
                    elif scenario == 'delayed-module':
                        held.append(route)
                    else:
                        route.abort('failed')

                try:
                    if scenario != 'javascript-disabled':
                        page.route('**/*', intercept)
                    page.goto(args.url, wait_until='commit')
                    expect(page.locator('#startQuickBtn')).to_be_visible()
                    assert_locked(page)
                    # Native disabled form controls cannot take keyboard focus.
                    page.get_by_role('link', name='刷新重试').focus()
                    page.keyboard.press('Tab')
                    assert page.locator(':focus').get_attribute('id') != 'startQuickBtn'
                    capture(page, output / f'{scenario}-pending.png')
                    if scenario == 'delayed-module':
                        assert held, 'the actual app module must have been intercepted'
                        result['heldModuleCount'] = len(held)
                        hold_modules = False
                        while held:
                            held.pop().continue_()
                        page.unroute('**/*', intercept)
                        start_and_move(page)
                    elif scenario == 'failed-module-reload':
                        page.wait_for_load_state('networkidle')
                        assert_locked(page)
                        page.unroute('**/*', intercept)
                        page.get_by_role('link', name='刷新重试').click()
                        start_and_move(page)
                    else:
                        expect(page.locator('noscript p')).to_be_visible()
                        expect(page.locator('noscript p')).to_contain_text('需要 JavaScript')
                    assert not result['posts'], 'startup must not issue ranked tickets or scores'
                    assert not result['errors'], result['errors']
                    result['ok'] = True
                    capture(page, output / f'{scenario}-result.png')
                    print(json.dumps({'scenario': scenario, 'ok': True}), flush=True)
                except Exception as error:
                    result['failure'] = str(error)
                    try:
                        capture(page, output / f'{scenario}-failure.png')
                    except Exception as capture_error:
                        result['captureFailure'] = str(capture_error)
                    raise
                finally:
                    for route in held:
                        try:
                            route.abort()
                        except Exception:
                            pass  # Already released or the context is shutting down.
                    context.close()
            report['ok'] = True
        finally:
            (output / 'report.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
            browser.close()


if __name__ == '__main__':
    main()
