"""Local, scripted real-browser test codes and real combat capture; not human/device evidence."""
import argparse
import base64
import json
import time
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('url', nargs='?', default='http://127.0.0.1:49513/')
    parser.add_argument('--output', default='output/playwright/god-modes')
    args = parser.parse_args()
    if urlparse(args.url).hostname not in {'127.0.0.1', 'localhost'}:
        parser.error('Local preview only')
    output = Path(args.output).resolve()
    output.mkdir(parents=True, exist_ok=True)
    report = {'kind': 'scripted-browser-not-human-or-real-phone', 'checks': [], 'errors': []}
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome', headless=True)
        context = browser.new_context(viewport={'width': 1280, 'height': 900}, record_video_dir=str(output / 'ui-video'))
        context.route('**/api/**', lambda route: route.fulfill(status=503, content_type='application/json', body='{"error":"QA isolated"}'))
        # Passive tee of actual Web Audio output; does not replace cue synthesis or game state.
        context.add_init_script("""(() => {
          window.__audioTaps = new Map();
          const connect = AudioNode.prototype.connect;
          AudioNode.prototype.connect = function(target, ...args) {
            const result = connect.call(this, target, ...args);
            if (target === this.context.destination) {
              let tap = window.__audioTaps.get(this.context);
              if (!tap) { tap = this.context.createMediaStreamDestination(); window.__audioTaps.set(this.context, tap); }
              connect.call(this, tap);
            }
            return result;
          };
        })();""")
        page = context.new_page()
        page.on('pageerror', lambda e: report['errors'].append(str(e)))
        posts = []
        crown_requests = []
        page.on('request', lambda r: posts.append(r.url) if r.method == 'POST' else None)
        page.on('request', lambda r: crown_requests.append(r.url) if 'final-crown-atlas' in r.url else None)
        page.goto(args.url)
        page.wait_for_load_state('networkidle')
        assert page.locator('#startQuickBtn').is_visible()

        def state():
            return page.evaluate("""() => { const g = window.pixelShootingAdventure; return {
              mode: g.mode, state: g.state, paused: g.paused, console: g.testConsoleOpen,
              flags: g.testModes.getView(), hp: g.player.health, weapon: g.activeWeaponId,
              ordinal: g.crownSystem.ordinal, queue: g.crownSystem.pending.length,
              stars: g.playerProjectiles.filter(p => p.crown && !p.beam).length,
              beams: g.playerProjectiles.filter(p => p.crown && p.beam).length,
              upgrade: g.upgradeOpen, choice: g.quickRun?.awaitingChoice,
              attack: g.attackOrdinal, projectiles: g.playerProjectiles.length,
              x: g.player.x, y: g.player.y, rank: g.leaderboardRunStatus,
              shields: g.player.shieldCharges
            }; }""")

        def code(value, via_button=False):
            if not page.locator('#testConsole').is_visible():
                if via_button:
                    page.locator('#pauseTestCodeBtn').click()
                else:
                    page.keyboard.press('F8')
            page.locator('#testCodeInput').wait_for(state='visible')
            assert page.evaluate('document.activeElement.id') == 'testCodeInput'
            page.locator('#testCodeInput').fill(value)
            page.locator('#testCodeInput').press('Enter')
            page.wait_for_function("!window.pixelShootingAdventure.testModes.loading")
            page.wait_for_timeout(80)

        before = page.evaluate('JSON.stringify({...localStorage})')
        assert page.evaluate('window.pixelShootingAdventure.crownAssets == null')
        assert not crown_requests
        code('iddqd')
        assert state()['flags']['god'] and not state()['flags']['tainted']
        # Native form semantics: IME confirmation and held Enter must not toggle.
        page.locator('#testCodeInput').fill('IDKFA')
        page.locator('#testCodeInput').dispatch_event('compositionstart')
        page.locator('#testCodeForm').evaluate('(form) => form.requestSubmit()')
        assert not state()['flags']['crown']
        page.locator('#testCodeInput').dispatch_event('compositionend')
        assert page.locator('#testCodeInput').evaluate("""el => {
          const e = new KeyboardEvent('keydown', {key: 'Enter', repeat: true, bubbles: true, cancelable: true});
          el.dispatchEvent(e); return e.defaultPrevented;
        }""")
        page.route('**/final-crown-atlas.png', lambda route: route.abort())
        code('IDKFA')
        assert not state()['flags']['crown'] and state()['weapon'] == 'basic_knife'
        assert '加载失败' in page.locator('#testCodeStatus').inner_text()
        page.unroute('**/final-crown-atlas.png')
        code(' IDKFA ')
        assert state()['flags']['crown']
        assert len(crown_requests) == 2, crown_requests
        report['checks'].append('Atlas lazy until IDKFA; failed load retries without equipment loss; native IME/repeat guards')
        page.screenshot(path=str(output / 'console-desktop.png'))
        page.keyboard.press('Escape')
        page.locator('#startQuickBtn').click()
        page.locator('#skipTutorialBtn').click()
        page.wait_for_timeout(250)
        assert state()['flags']['tainted'] and state()['hp'] == 100
        assert not posts
        report['checks'].append('Menu arming -> real run, infinite finite HP, no ticket POST, tutorial did not save')
        page.screenshot(path=str(output / 'equipped-desktop.png'))
        page.evaluate("""() => {
          const tracks = [...document.querySelector('canvas').captureStream(30).getVideoTracks()];
          for (const tap of window.__audioTaps.values()) tracks.push(...tap.stream.getAudioTracks());
          window.__crownCapture = new MediaRecorder(new MediaStream(tracks), {mimeType: 'video/webm;codecs=vp9,opus'});
          window.__captureChunks = [];
          window.__crownCapture.ondataavailable = event => window.__captureChunks.push(event.data);
          window.__crownCapture.start(300);
        }""")
        ordinal_seen, cannon_seen, max_stars = set(), False, 0
        page.locator('#gameCanvas').focus()
        page.keyboard.down('Space')
        deadline = time.monotonic() + 14
        while time.monotonic() < deadline:
            current = state()
            ordinal_seen.add(current['ordinal'])
            max_stars = max(max_stars, current['stars'])
            if current['beams'] and not cannon_seen:
                page.screenshot(path=str(output / 'cannon-desktop.png'))
                cannon_seen = True
            if current['choice']:
                page.keyboard.up('Space')
                page.locator('#timeRelicChoices button:visible, #quickChoices button:visible').first.click()
                page.locator('#gameCanvas').focus()
                page.keyboard.down('Space')
            if current['state'] == 'gameover':
                break
            page.wait_for_timeout(25)
        page.keyboard.up('Space')
        assert cannon_seen, state()
        assert max_stars <= 24
        assert {1, 2, 3, 4}.issubset(ordinal_seen), ordinal_seen
        if state()['state'] == 'playing':
            page.keyboard.press('F8')
            paused = state()
            assert paused['paused'] and paused['console']
            page.locator('#testCodeInput').fill('WASDQER')
            page.locator('#testCodeInput').press('Enter')
            assert state()['attack'] == paused['attack']
            assert state()['x'] == paused['x']
            code('IDKFA')
            assert not state()['flags']['crown']
            assert state()['weapon'] == 'basic_knife'
            code('IDDQD')
            assert not state()['flags']['god'] and state()['flags']['tainted']
            page.keyboard.press('Escape')
            assert state()['paused']
            page.locator('#resumeBtn').click()
            page.locator('#gameCanvas').focus()
            page.keyboard.down('Space')
            page.wait_for_timeout(450)
            page.keyboard.up('Space')
            page.screenshot(path=str(output / 'restored-desktop.png'))
            report['checks'].append('Mid-run codes pause/release input; closing stays paused; ordinary weapon restores')
        video = page.evaluate("""() => new Promise(resolve => {
          window.__crownCapture.onstop = () => { const reader = new FileReader();
            reader.onload = () => resolve(reader.result.split(',')[1]);
            reader.readAsDataURL(new Blob(window.__captureChunks, {type:'video/webm'})); };
          window.__crownCapture.stop();
        })""")
        (output / 'crown-demo-with-audio.webm').write_bytes(base64.b64decode(video))
        report['combat'] = {'ordinals': sorted(ordinal_seen), 'cannonSeen': cannon_seen, 'maxStars': max_stars}
        assert page.evaluate('JSON.stringify({...localStorage})') == before
        assert not posts
        report['checks'].append('3+1 real firing and cannon recorded with live Web Audio; no normal storage changes')

        # A fresh touch-emulated viewport exercises the actual mobile entry, not keyboard shortcuts.
        mobile = browser.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
        mobile.route('**/api/**', lambda route: route.fulfill(status=503, content_type='application/json', body='{}'))
        mp = mobile.new_page()
        mp.on('pageerror', lambda e: report['errors'].append(str(e)))
        mp.goto(args.url)
        mp.wait_for_load_state('networkidle')
        mp.locator('#startQuickBtn').click()
        mp.locator('#skipTutorialBtn').click()
        mp.locator('[data-input-code="Escape"]').click()
        mp.locator('#pauseAdjustBtn').click()
        mp.locator('#pauseTestCodeBtn').click()
        mp.locator('#testCodeInput').fill('IDDQD')
        mp.locator('#testCodeSubmit').click()
        mp.locator('#testCodeInput').fill('IDKFA')
        mp.locator('#testCodeSubmit').click()
        mp.wait_for_function('window.pixelShootingAdventure.testModes.crown')
        assert mp.locator('#testCodeSubmit').evaluate("el => getComputedStyle(el).backgroundColor") == 'rgb(0, 239, 162)'
        mp.screenshot(path=str(output / 'console-mobile.png'))
        assert mp.evaluate('document.documentElement.scrollWidth <= innerWidth')
        mp.locator('#closeTestConsole').click()
        if not mp.locator('#pauseOptions').is_visible():
            mp.locator('#pauseAdjustBtn').click()
        mp.locator('#pauseMenu summary').filter(has_text='画面舒适度').click()
        mp.locator('#pauseReduceFlashes').check()
        mp.locator('#pauseReduceShake').check()
        mp.locator('#resumeBtn').click()
        mp.locator('[data-input-code="Space"]').dispatch_event('pointerdown', {'pointerId': 1, 'pointerType': 'touch'})
        mp.wait_for_timeout(450)
        mp.locator('[data-input-code="Space"]').dispatch_event('pointerup', {'pointerId': 1, 'pointerType': 'touch'})
        mp.screenshot(path=str(output / 'equipped-mobile.png'))
        assert mp.evaluate('window.pixelShootingAdventure.getSnapshot().presentation.reduceFlashes')
        assert mp.evaluate('window.pixelShootingAdventure.getSnapshot().presentation.reduceShake')
        mp.set_viewport_size({'width': 844, 'height': 390})
        mp.wait_for_timeout(300)
        mp.screenshot(path=str(output / 'equipped-landscape.png'))
        assert mp.evaluate('document.documentElement.scrollWidth <= innerWidth')
        report['checks'].append('Touch-emulated portrait/landscape, native pause entry, code form within viewport, reduced flashes/shake')
        report['browser'] = browser.version
        assert not report['errors'], report['errors']
        mobile.close()
        context.close()
        browser.close()
    (output / 'report.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps(report, ensure_ascii=False))


if __name__ == '__main__':
    main()
