"""Local campaign save journeys: real first-level input, fresh pages, isolated storage faults."""
import argparse
import json
import math
import time
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright

KEY = 'prism-era-campaign-checkpoint-v1'


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('url', nargs='?', default='http://127.0.0.1:49511/')
    parser.add_argument('--output', default='output/playwright/campaign-save')
    args = parser.parse_args()
    if urlparse(args.url).hostname not in {'127.0.0.1', 'localhost', '::1'}:
        parser.error('Only local previews are allowed.')
    output = Path(args.output).resolve()
    output.mkdir(parents=True, exist_ok=True)
    report = {'kind': 'scripted-keyboard-first-level-and-storage-faults-not-human-or-55-level-playthrough', 'checks': [], 'errors': []}
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='chrome', headless=True)
        report['browserVersion'] = browser.version
        page = None
        try:
            def context():
                ctx = browser.new_context(viewport={'width': 1280, 'height': 800})
                # No ticket/score writes even to the local D1 during this save audit.
                ctx.route('**/api/**', lambda route: route.fulfill(status=503, content_type='application/json', body='{"error":"isolated QA"}'))
                return ctx

            def open_page(ctx):
                tab = ctx.new_page()
                tab.on('pageerror', lambda error: report['errors'].append(str(error)))
                tab.goto(args.url, wait_until='networkidle')
                tab.wait_for_function("() => window.pixelShootingAdventure?.state === 'menu'")
                report.setdefault('initialControls', tab.locator('#menu button:visible').all_text_contents())
                tab.locator('.advanced-entry > summary').press('Space')
                return tab

            def raw(tab):
                return tab.evaluate('key => localStorage.getItem(key)', KEY)

            def state(tab):
                return tab.evaluate("""() => { const g = pixelShootingAdventure; return {
                    state:g.state, level:g.level, upgrade:g.upgradeOpen, score:g.score, health:g.player.health,
                    x:g.player.x, y:g.player.y, enemies:g.enemies.map(e=>({x:e.x,y:e.y})),
                    resumed:g.resumedCampaign, ranked:g.leaderboardRunStatus, gems:{...g.gems},
                    speed:g.progression.speed, name:g.currentPlayerName, worldTimeMs:g.worldTimeMs,
                    focus:document.activeElement.id }; }""")

            def confirm_once(tab, accept):
                def respond(dialog):
                    assert dialog.type == 'confirm' and '替换' in dialog.message
                    dialog.accept() if accept else dialog.dismiss()
                tab.once('dialog', respond)

            ctx = context()
            page = open_page(ctx)
            assert page.locator('#continueCampaignBtn').is_disabled()
            page.locator('#playerNameInput').fill('续玩验收')
            page.locator('#startNormalBtn').press('Space')
            # The attack key is held across frames. Its initial keydown must reach the canvas
            # after the first combat scene has loaded, or the game correctly ignores it.
            page.wait_for_function("() => pixelShootingAdventure.areGameplayControlsEnabled() && document.activeElement.id === 'gameCanvas'")
            assert json.loads(raw(page))['level'] == 1
            held = set()

            def keys(wanted):
                for key in held - wanted:
                    page.keyboard.up(key)
                for key in wanted - held:
                    page.keyboard.down(key)
                held.clear()
                held.update(wanted)

            started = time.monotonic()
            while time.monotonic() - started < 110:
                current = state(page)
                if current['upgrade'] or current['state'] != 'playing':
                    break
                if page.locator('#lootRevealPanel').is_visible():
                    keys(set())
                    page.locator('#closeLootRevealBtn').press('Space')
                    continue
                x, y = current['x'], current['y']
                angle = (time.monotonic() - started) * 0.5
                dx, dy = math.cos(angle), math.sin(angle)
                for enemy in current['enemies']:
                    ex, ey = x - enemy['x'], y - enemy['y']
                    distance = max(1, math.hypot(ex, ey))
                    if distance < 150:
                        dx += ex / distance * 2
                        dy += ey / distance * 2
                dx += 3 if x < 80 else -3 if x > 700 else 0
                dy += 3 if y < 70 else -3 if y > 510 else 0
                wanted = {'Space'}
                if abs(dx) > 0.25:
                    wanted.add('ArrowRight' if dx > 0 else 'ArrowLeft')
                if abs(dy) > 0.25:
                    wanted.add('ArrowDown' if dy > 0 else 'ArrowUp')
                keys(wanted)
                page.wait_for_timeout(100)
            keys(set())
            assert state(page)['upgrade'], 'actual first-level combat must reach the safe upgrade, not a seeded clear'
            assert state(page)['score'] > 0
            page.locator('[data-upgrade="speed"]').press('Space')
            page.locator('#firstUpgradeContinueBtn').press('Space')
            page.wait_for_function('() => pixelShootingAdventure.level === 2')
            point = json.loads(raw(page))
            assert point['level'] == 2 and point['upgradeLevels']['speed'] == 2
            report['entrance'] = {key: point[key] for key in ['level', 'score', 'health', 'gems', 'upgradeLevels']}
            report['firstLevelScriptSeconds'] = round(time.monotonic() - started, 2)
            report['checks'].append('input-driven-first-level-and-upgrade-autosaved')
            page.close()
            page = open_page(ctx)
            assert '第 2 关' in page.locator('#continueCampaignBtn').inner_text()
            for width, height in [(390, 844), (844, 390)]:
                page.set_viewport_size({'width': width, 'height': height})
                page.locator('#continueCampaignBtn').scroll_into_view_if_needed()
                assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
                bounds = page.locator('#continueCampaignBtn').bounding_box()
                assert bounds and bounds['x'] >= 0 and bounds['x'] + bounds['width'] <= width + 1
                assert bounds['y'] >= 0 and bounds['y'] + bounds['height'] <= height + 1
                page.screenshot(path=str(output / f'reopened-{width}x{height}.png'))
            page.set_viewport_size({'width': 1280, 'height': 800})
            posts = []
            page.on('request', lambda request: posts.append(request.url) if request.method == 'POST' else None)
            page.locator('#continueCampaignBtn').press('Space')
            page.wait_for_function('() => pixelShootingAdventure.resumedCampaign === true')
            current = state(page)
            for key in ['level', 'score', 'health', 'gems']:
                assert current[key] == point[key], key
            assert current['speed'] == 224 and current['name'] == '续玩验收'
            assert current['focus'] == 'gameCanvas' and current['ranked'] == 'checkpoint'
            page.keyboard.press('Escape')
            page.locator('#pauseMenu').wait_for(state='visible')
            assert '第 2 关关口已保存' in page.locator('#pauseCampaignSaveStatus').inner_text()
            page.locator('#restartBtn').press('Space')
            assert state(page)['level'] == 2 and state(page)['resumed']
            assert not posts, 'resumed and checkpoint retry must never request a ticket or score write'
            report['checks'].append('close-document-new-engine-restore-build-and-nonranked-retry')
            page.keyboard.press('Escape')
            other = open_page(ctx)
            confirm_once(other, True)
            other.locator('#startNormalBtn').press('Space')
            other.wait_for_function("() => pixelShootingAdventure.state === 'playing'")
            page.wait_for_function("() => document.getElementById('pauseCampaignSaveStatus').textContent.includes('另一页面')")
            assert not page.locator('#retryCampaignSaveBtn').is_visible()
            newer = raw(other)
            page.locator('#quitBtn').press('Space')
            assert raw(page) == newer
            other.close()
            report['checks'].append('real-storage-event-shows-stale-tab-conflict')
            confirm_once(page, False)
            page.locator('#startNormalBtn').press('Space')
            assert state(page)['state'] == 'menu' and raw(page) == newer
            confirm_once(page, True)
            page.locator('#startNormalBtn').press('Space')
            assert state(page)['state'] == 'playing' and json.loads(raw(page))['level'] == 1
            report['checks'].append('native-replacement-cancel-and-confirm')
            ctx.close()

            ctx = context()
            ctx.add_init_script("localStorage.setItem('prism-era-campaign-checkpoint-v1', '{broken');")
            page = open_page(ctx)
            assert page.locator('#continueCampaignBtn').is_disabled()
            assert '损坏' in page.locator('#campaignSaveStatus').inner_text()
            assert page.locator('#startQuickBtn').is_enabled()
            confirm_once(page, False)
            page.locator('#startNormalBtn').press('Space')
            assert raw(page) == '{broken'
            confirm_once(page, True)
            page.locator('#startNormalBtn').press('Space')
            assert json.loads(raw(page))['level'] == 1
            report['checks'].append('corrupt-save-preserved-until-explicit-replacement')
            ctx.close()

            ctx = context()
            ctx.add_init_script("""(() => { window.__campaignWriteFault = true; const write = Storage.prototype.setItem;
                Storage.prototype.setItem = function(key, value) {
                    if (key === 'prism-era-campaign-checkpoint-v1' && window.__campaignWriteFault)
                        throw new DOMException('QA write fault', 'QuotaExceededError');
                    return write.call(this, key, value);
                }; })();""")
            page = open_page(ctx)
            page.locator('#startNormalBtn').press('Space')
            page.keyboard.press('Escape')
            page.locator('#pauseMenu').wait_for(state='visible')
            assert '保存失败' in page.locator('#pauseCampaignSaveStatus').inner_text()
            assert raw(page) is None
            page.locator('#retryCampaignSaveBtn').press('Space')
            assert raw(page) is None and page.locator('#retryCampaignSaveBtn').is_visible()
            page.evaluate('window.__campaignWriteFault = false')
            page.locator('#retryCampaignSaveBtn').press('Space')
            assert json.loads(raw(page))['level'] == 1
            assert state(page)['focus'] == 'resumeBtn'
            assert '已保存' in page.locator('#pauseCampaignSaveStatus').inner_text()
            page.set_viewport_size({'width': 390, 'height': 844})
            page.locator('#pauseCampaignSaveStatus').scroll_into_view_if_needed()
            page.screenshot(path=str(output / 'save-retry-mobile.png'))
            page.close()
            page = open_page(ctx)
            assert page.locator('#continueCampaignBtn').is_enabled()
            report['checks'].append('storage-fault-honest-status-retry-focus-and-new-document-readback')
            ctx.close()

            # Seed only low entrance health, then use a fatal collision and native retry controls.
            # This is a retry-rule fixture, not evidence of naturally reaching a low-health entrance.
            ctx = context()
            page = open_page(ctx)
            low_point = {**point, 'health': 1}
            page.evaluate('value => localStorage.setItem("prism-era-campaign-checkpoint-v1", value)', json.dumps(low_point))
            page.close()
            page = open_page(ctx)
            recovery_posts = []
            page.on('request', lambda request: recovery_posts.append(request.url) if request.method == 'POST' else None)
            page.locator('#continueCampaignBtn').press('Space')
            assert state(page)['health'] == 1
            for width, height in [(1280, 800), (390, 844), (844, 390)]:
                page.set_viewport_size({'width': width, 'height': height})
                page.evaluate("""() => { const g = pixelShootingAdventure;
                    g.player.invulnerableMs = 0; g.player.shieldCharges = 0;
                    g.enemyProjectiles = [{owner:'enemy', x:g.player.x, y:g.player.y,
                        width:8, height:8, damage:g.player.maxHealth + 1}];
                    g.handleEnemyDamage();
                }""")
                assert state(page)['state'] == 'gameover'
                assert '50%' in page.locator('#deathHint').inner_text()
                assert '非排名' in page.locator('#gameOverRestartBtn').inner_text()
                page.locator('#gameOverRestartBtn').scroll_into_view_if_needed()
                bounds = page.locator('#gameOverRestartBtn').bounding_box()
                assert bounds and 0 <= bounds['x'] and bounds['x'] + bounds['width'] <= width + 1
                assert 0 <= bounds['y'] and bounds['y'] + bounds['height'] <= height + 1
                assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
                page.screenshot(path=str(output / f'death-retry-{width}x{height}.png'))
                page.locator('#gameOverRestartBtn').press('Space')
                assert page.evaluate('pixelShootingAdventure.player.health === pixelShootingAdventure.player.maxHealth * 0.5')
                assert page.evaluate('pixelShootingAdventure.progression.health === pixelShootingAdventure.player.health')
                assert json.loads(raw(page))['health'] == 1
                assert state(page)['ranked'] == 'checkpoint'
                page.keyboard.press('Escape')
                page.locator('#pauseMenu').wait_for(state='visible')
                page.locator('#restartBtn').press('Space')
                assert state(page)['health'] == 1, 'active retry must not inherit death recovery'
            assert not recovery_posts
            page.close()
            page = open_page(ctx)
            page.locator('#continueCampaignBtn').press('Space')
            assert state(page)['health'] == 1, 'closing the document must keep the original saved health'
            report['checks'].append('low-health-fixture-native-death-retry-50-percent-three-viewports-no-save-heal')
            ctx.close()
            assert not report['errors']
            report['ok'] = True
        except Exception as error:
            report['failure'] = str(error)
            if page and not page.is_closed():
                page.screenshot(path=str(output / 'failure.png'))
            raise
        finally:
            (output / 'report.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
            browser.close()
    print(json.dumps({'ok': True, 'checks': len(report['checks']), 'output': str(output)}), flush=True)


if __name__ == '__main__':
    main()
