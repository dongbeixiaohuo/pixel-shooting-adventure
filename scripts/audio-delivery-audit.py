"""Native Chrome audio delivery checks on a local build; not speaker or device QA."""
import argparse
import json
import wave
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright


MENU_PATH = '/assets/audio/music/anchor-zero.wav'
BATTLE_PATH = '/assets/audio/music/world-in-motion.wav'


def wait_for_body(page, requests, path):
    # Poll actual network progress, not a guessed sleep or an injected game state.
    for _ in range(200):
        if any(item['path'] == path and item['bytes'] > 0 for item in requests.values()):
            return
        page.wait_for_timeout(25)
    raise AssertionError(f'No real response body arrived for {path}')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('url', nargs='?', default='http://127.0.0.1:49512/')
    parser.add_argument('--output', default='output/playwright/audio-delivery')
    args = parser.parse_args()
    if urlparse(args.url).hostname not in {'127.0.0.1', 'localhost', '::1'}:
        parser.error('Only local previews are permitted.')
    output = Path(args.output).resolve()
    output.mkdir(parents=True, exist_ok=True)
    # Compare native decoding with the shipped source, not merely duration > 0:
    # a truncated but decodable WAV must not count as a complete music load.
    source = Path(__file__).resolve().parents[1] / BATTLE_PATH.lstrip('/')
    with wave.open(str(source), 'rb') as wav:
        expected_seconds = wav.getnframes() / wav.getframerate()
    report = {'kind': 'local-Chrome-native-audio-not-real-device-or-listening-test',
              'expectedBattleSeconds': expected_seconds, 'scenarios': []}
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel='chrome', headless=True)
        report['browserVersion'] = browser.version
        try:
            for scenario in ['direct-start', 'cancel-mute-retry', 'muted-start']:
                result = {'scenario': scenario, 'errors': [], 'posts': []}
                report['scenarios'].append(result)
                context = browser.new_context(viewport={'width': 1280, 'height': 800})
                page = context.new_page()
                page.set_default_timeout(20_000)
                page.on('pageerror', lambda error, r=result: r['errors'].append(str(error)))
                page.on('request', lambda request, r=result: r['posts'].append(request.url) if request.method == 'POST' else None)
                cdp = context.new_cdp_session(page)
                cdp.send('Network.enable')
                requests = {}

                def requested(event):
                    path = urlparse(event['request']['url']).path
                    if path.startswith('/assets/audio/'):
                        requests[event['requestId']] = {'path': path, 'bytes': 0, 'finished': False, 'cancelled': False}

                def received(event):
                    if event['requestId'] in requests:
                        requests[event['requestId']]['bytes'] += event.get('dataLength', 0)

                def finished(event):
                    if event['requestId'] in requests:
                        requests[event['requestId']]['finished'] = True

                def failed(event):
                    if event['requestId'] in requests:
                        requests[event['requestId']].update(cancelled=event.get('canceled', False), error=event.get('errorText'))

                cdp.on('Network.requestWillBeSent', requested)
                cdp.on('Network.dataReceived', received)
                cdp.on('Network.loadingFinished', finished)
                cdp.on('Network.loadingFailed', failed)
                try:
                    page.goto(args.url, wait_until='networkidle')
                    page.wait_for_function("() => globalThis.pixelShootingAdventure?.state === 'menu'")
                    assert page.locator('#startQuickBtn').is_enabled()
                    assert not requests, 'entering the page alone must not fetch audio'
                    # Apply only after reconnaissance; the lab checks real partial
                    # downloads and native abort/decode, not startup timings.
                    cdp.send('Network.emulateNetworkConditionsByRule', {'matchedNetworkConditions': [{
                        'urlPattern': '', 'latency': 100, 'downloadThroughput': 250_000, 'uploadThroughput': 93_750,
                    }]})
                    if scenario == 'cancel-mute-retry':
                        page.locator('#storyEntry summary').click()
                        wait_for_body(page, requests, MENU_PATH)
                    elif scenario == 'muted-start':
                        page.locator('#menuMusicToggle').uncheck()
                    page.locator('#startQuickBtn').click()
                    page.wait_for_function("() => globalThis.pixelShootingAdventure.state === 'playing'")
                    if scenario == 'cancel-mute-retry':
                        wait_for_body(page, requests, BATTLE_PATH)
                        page.keyboard.press('Escape')
                        page.locator('#pauseMusicToggle').uncheck()
                        page.wait_for_function("() => { const p = pixelShootingAdventure.audio.assetPlayer; return !p.musicEnabled && p.cueLoads.size === 0; }")
                        page.locator('#pauseMusicToggle').check()
                    if scenario != 'muted-start':
                        page.wait_for_function("() => { const p = pixelShootingAdventure.audio.assetPlayer; return p.musicVoice?.key === 'music:battle-verdant' && p.context.state === 'running' && p.buffers.get('music:battle-verdant')?.duration > 0; }")
                    else:
                        page.wait_for_function("() => Boolean(pixelShootingAdventure.audio.assetPlayer.manifest)")
                    result['audio'] = page.evaluate("""() => { const p = pixelShootingAdventure.audio.assetPlayer; return {
                        desired:p.desiredMusic?.key, playing:p.musicVoice?.key ?? null, enabled:p.musicEnabled,
                        buffers:[...p.buffers.keys()], pending:[...p.cueLoads.keys()], context:p.context?.state,
                        decodedSeconds:p.buffers.get('music:battle-verdant')?.duration ?? 0}; }""")
                    assert 'music:menu' not in result['audio']['buffers']
                    assert 'music:menu' not in result['audio']['pending']
                    if scenario != 'muted-start':
                        assert abs(result['audio']['decodedSeconds'] - expected_seconds) <= 0.02, \
                            f"Incomplete battle music: {result['audio']['decodedSeconds']}s; expected {expected_seconds}s"
                    if scenario == 'cancel-mute-retry':
                        assert any(item['path'] == MENU_PATH and item['cancelled'] for item in requests.values())
                        assert any(item['path'] == BATTLE_PATH and item['cancelled'] for item in requests.values())
                        assert sum(item['path'] == BATTLE_PATH for item in requests.values()) == 2
                        page.locator('#resumeBtn').click()
                    elif scenario == 'muted-start':
                        assert not any(item['path'].endswith('.wav') for item in requests.values())
                        assert result['audio']['playing'] is None
                        assert result['audio']['buffers'] == []
                    else:
                        assert not any(item['path'] == MENU_PATH for item in requests.values())
                    assert not result['posts'], 'local quick QA must not issue ranked tickets or scores'
                    assert not result['errors'], result['errors']
                    result['ok'] = True
                    page.screenshot(path=str(output / f'{scenario}.png'))
                    print(json.dumps({'scenario': scenario, 'ok': True, 'audio': result['audio']}), flush=True)
                except Exception as error:
                    result['failure'] = str(error)
                    try:
                        page.screenshot(path=str(output / f'{scenario}-failure.png'))
                    except Exception:
                        pass
                    raise
                finally:
                    result['requests'] = list(requests.values())
                    context.close()
            report['ok'] = True
        finally:
            (output / 'report.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
            browser.close()


if __name__ == '__main__':
    main()
