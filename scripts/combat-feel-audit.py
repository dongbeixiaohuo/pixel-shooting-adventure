"""Local, isolated input checks plus explicitly seeded presentation screenshots."""
import argparse
import json
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('url', nargs='?', default='http://127.0.0.1:49521/')
    parser.add_argument('--output', default='output/playwright/combat-feel')
    args = parser.parse_args()
    if urlparse(args.url).hostname not in {'localhost', '127.0.0.1', '::1'}:
        parser.error('Only local previews are allowed')
    output = Path(args.output).resolve()
    output.mkdir(parents=True, exist_ok=True)
    report = {'checks': [], 'errors': [], 'writes': [], 'kind': 'isolated-input-and-seeded-visual-not-natural-completion'}
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='chrome', headless=True)
        try:
            for width, height in [(1440, 1000), (390, 844), (844, 390)]:
                context = browser.new_context(viewport={'width': width, 'height': height}, locale='zh-CN', service_workers='block')
                def isolate(route):
                    if route.request.method not in ('GET', 'HEAD', 'OPTIONS'):
                        report['writes'].append(route.request.url)
                        route.abort('blockedbyclient')
                    else:
                        route.continue_()
                context.route('**/*', isolate)
                page = context.new_page()
                page.on('pageerror', lambda err: report['errors'].append(str(err)))
                page.goto(args.url.rstrip('/') + '/tests/browser-fixtures/combat-feel.html', wait_until='networkidle')
                page.wait_for_function('!!window.combatFeelPreview')
                assert page.locator('[data-weapon]').count() == 3
                assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1')
                for weapon in ['scatter_fang', 'pierce_lance', 'chrono_cannon']:
                    page.locator(f'[data-weapon="{weapon}"]').click()
                    page.wait_for_load_state('networkidle')
                    page.locator('#gameCanvas').focus()
                    page.keyboard.down('Space')
                    page.wait_for_timeout(1700)
                    page.keyboard.up('Space')
                    state = page.evaluate('''() => {
                        const g = window.combatFeelPreview;
                        return {weapon:g.activeWeaponId, shots:g.attackOrdinal, score:g.score,
                          hurt:g.enemies.some(e=>e.health<e.maxHealth), health:g.player.health,
                          damage:g.getActiveWeaponStats().damage};
                    }''')
                    assert state['weapon'] == weapon and state['shots'] > 0, state
                    assert state['score'] > 0 or state['hurt'], state
                    assert state['health'] == 100, state
                    # Pause and seed one impact at a known age: screenshots are not represented as natural play.
                    page.evaluate('''() => {
                        const g=window.combatFeelPreview;
                        g.setPaused(true); g.ui.showPause(false); g.weaponEffects.clear();
                        const target=g.enemies[0] ?? {x:400,y:270,width:24,height:24,health:1};
                        g.renderImpactEffect({kind:'weapon_hit',target,projectile:{weaponId:g.activeWeaponId,
                          attackId:'screenshot',direction:{x:1,y:0},damage:8}});
                        g.renderer.render(g.getSnapshot());
                    }''')
                    page.screenshot(path=str(output / f'{width}x{height}-{weapon}.png'), full_page=True)
                    report['checks'].append({'viewport': [width,height], 'kind': 'real-input-and-seeded-impact', **state})
                    print(f'PASS {width} {weapon}', flush=True)
                page.locator('#feelCounter').click()
                # Place a harmless near-miss threat, but earn the window via actual input/collision logic.
                page.evaluate('''() => {
                    const g=window.combatFeelPreview, p=g.player;
                    for (const e of g.enemies) { e.speed=0; e.attackInitialDelayMs=60000; }
                    g.enemyProjectiles=[{owner:'enemy',x:p.x+p.width+6,y:p.y+10,width:8,height:8,
                      vx:0,vy:0,damage:20,ageMs:0,lifeMs:5000}];
                }''')
                page.locator('#gameCanvas').focus()
                page.keyboard.down('ArrowDown')
                page.wait_for_function('combatFeelPreview.perfectDodges === 1', timeout=2000)
                page.keyboard.up('ArrowDown')
                assert page.evaluate('combatFeelPreview.player.health === 100 && combatFeelPreview.player.counterWindowMs > 0')
                page.keyboard.down('Space')
                page.wait_for_function("combatFeelPreview.weaponEffects.items.some(e=>e.kind==='counter_release')", timeout=2000)
                page.keyboard.up('Space')
                report['checks'].append({'viewport':[width,height], 'kind':'seeded-threat-real-input-earned-counter'})
                page.locator('#feelCounterDemo').click()
                page.evaluate('''() => {
                    const g=window.combatFeelPreview;
                    g.player.counterWindowMs=900; g.setPaused(true); g.ui.showPause(false);
                    g.renderer.render(g.getSnapshot());
                }''')
                page.screenshot(path=str(output / f'{width}x{height}-counter-ready.png'), full_page=True)
                # Freeze means freeze: presentation cannot advance while the explicit pause gate is active.
                before = page.evaluate('({world:combatFeelPreview.worldTimeMs, window:combatFeelPreview.player.counterWindowMs})')
                page.wait_for_timeout(150)
                assert page.evaluate('({world:combatFeelPreview.worldTimeMs, window:combatFeelPreview.player.counterWindowMs})') == before
                page.locator('#feelQuick').click()
                assert page.evaluate('combatFeelPreview.quickRun.combatPacing && combatFeelPreview.enemies.length === 4')
                page.locator('#gameCanvas').focus()
                page.keyboard.down('ArrowUp')
                page.keyboard.down('Space')
                page.wait_for_timeout(1400)
                page.keyboard.up('Space')
                page.keyboard.up('ArrowUp')
                assert page.evaluate('combatFeelPreview.worldTimeMs > 0 && combatFeelPreview.quickRun.activeMs > 0')
                page.screenshot(path=str(output / f'{width}x{height}-quick.png'), full_page=True)
                assert page.evaluate('localStorage.length') == 0
                report['checks'].append({'viewport':[width,height], 'kind':'counter-pause-and-quick-input'})
                context.close()
            assert not report['errors'], report['errors']
            assert not report['writes'], report['writes']
        finally:
            browser.close()
            (output / 'report.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
    print(f'PASS {len(report["checks"])} checks; no page errors, network writes or persistent saves', flush=True)


if __name__ == '__main__':
    main()
