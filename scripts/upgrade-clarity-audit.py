"""Isolated local UI checks; seeded progression is not a natural campaign playthrough."""
import argparse
import json
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('url', nargs='?', default='http://127.0.0.1:49521/')
    parser.add_argument('--output', default='output/playwright/upgrade-clarity')
    args = parser.parse_args()
    if urlparse(args.url).hostname not in {'127.0.0.1', 'localhost', '::1'}:
        parser.error('Only isolated local previews may be used.')
    output = Path(args.output).resolve()
    output.mkdir(parents=True, exist_ok=True)
    report = {'kind': 'isolated-seeded-ui-not-natural-play', 'checks': [], 'blocked_writes': [], 'errors': []}
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='chrome', headless=True)
        try:
            for width, height in [(1440, 960), (390, 844), (844, 390)]:
                context = browser.new_context(viewport={'width': width, 'height': height}, locale='zh-CN', service_workers='block')

                def isolate(route):
                    if route.request.method not in ('GET', 'HEAD', 'OPTIONS'):
                        report['blocked_writes'].append({'method': route.request.method, 'path': urlparse(route.request.url).path})
                        route.abort('blockedbyclient')
                    else:
                        route.continue_()

                context.route('**/*', isolate)
                page = context.new_page()
                page.on('pageerror', lambda error: report['errors'].append(str(error)))
                try:
                    page.goto(args.url, wait_until='networkidle')
                    page.wait_for_function('window.pixelShootingAdventure?.state === "menu"')
                    page.locator('#startNormalBtn').click()
                    page.wait_for_function('window.pixelShootingAdventure.areGameplayControlsEnabled()')

                    def snapshot(name):
                        panel = page.locator('#upgradePanel')
                        panel.wait_for(state='visible')
                        box = panel.locator('.panel').bounding_box()
                        assert box and box['x'] >= -1 and box['y'] >= -1, (name, box)
                        assert box['x'] + box['width'] <= width + 1 and box['y'] + box['height'] <= height + 1, (name, box)
                        footer = panel.locator('.upgrade-footer button:visible').bounding_box()
                        assert footer and footer['y'] >= 0 and footer['y'] + footer['height'] <= height + 1, (name, footer)
                        assert page.locator('#upgradeScroll').evaluate('(n) => n.scrollWidth <= n.clientWidth + 1'), name
                        assert page.locator('#gameCanvas').evaluate('(n) => Boolean(n.closest("[inert]"))'), name
                        page.screenshot(path=str(output / f'{width}x{height}-{name}.png'))
                        report['checks'].append({'viewport': f'{width}x{height}', 'name': name, 'footer': footer, 'text': panel.inner_text()})
                        print(f'PASS {width}x{height} {name}', flush=True)

                    page.keyboard.press('u')
                    page.locator('#upgradePanel').wait_for(state='visible')
                    assert page.locator('#characterUpgradePane [data-upgrade]').count() == 0
                    snapshot('empty')
                    page.keyboard.press('Escape')
                    page.locator('#upgradePanel').wait_for(state='hidden')

                    # Exercise the same first-clear transition as the existing fixture.
                    page.evaluate('''() => {
                      const g = window.pixelShootingAdventure;
                      g.enemies = []; g.boss = null; g.advanceLevelIfClear(0);
                    }''')
                    assert not page.locator('#upgradeTabs').is_visible()
                    assert page.locator('#characterUpgradePane [data-upgrade]').count() == 2
                    snapshot('first-guide')
                    page.locator('[data-upgrade="bulletSize"]').click()
                    assert '已获得：' in page.locator('#upgradeFeedback').inner_text()
                    assert page.evaluate('window.pixelShootingAdventure.progression.bladeSizeMultiplier') == 1.2
                    page.locator('#firstUpgradeContinueBtn').click()
                    assert page.evaluate('window.pixelShootingAdventure.level') == 2

                    page.evaluate('''() => {
                      const g = window.pixelShootingAdventure;
                      g.level = 3; Object.assign(g.gems, {normal:12, ultimate:2, advanced:2});
                      g.grantUpgradeDraft(3); g.openUpgrade();
                    }''')
                    assert page.locator('#characterUpgradePane').is_visible()
                    assert not page.locator('#weaponUpgradePane').is_visible()
                    assert page.locator('#characterUpgradePane [data-upgrade]').count() == 3
                    snapshot('character')
                    page.locator('#characterUpgradeTab').focus()
                    frozen = page.evaluate('window.pixelShootingAdventure.worldTimeMs')
                    page.keyboard.press('ArrowRight')
                    assert page.locator('#weaponUpgradeTab').get_attribute('aria-selected') == 'true'
                    assert page.evaluate('document.activeElement.id') == 'weaponUpgradeTab'
                    assert page.evaluate('window.pixelShootingAdventure.worldTimeMs') == frozen
                    snapshot('weapon')
                    page.locator('[data-upgrade="weapon"]').click()
                    assert page.evaluate('window.pixelShootingAdventure.gems.ultimate') == 0
                    assert page.evaluate('window.pixelShootingAdventure.upgradeDraftCharges') == 1
                    assert '已获得：' in page.locator('#upgradeFeedback').inner_text()
                    page.locator('#characterUpgradeTab').click()
                    assert page.locator('[data-upgrade="shootingSpeed"]').is_disabled()
                    page.locator('#upgradeScroll').evaluate('(n) => n.scrollTop = n.scrollHeight')
                    snapshot('scrolled-return')
                    page.locator('#returnToBattleBtn').click()
                    assert not page.locator('#upgradePanel').is_visible()

                    page.evaluate('''() => {
                      const g = window.pixelShootingAdventure;
                      g.weaponLevels[g.activeWeaponId] = 4; g.gems.ultimate = 2;
                      const key = g.getWeaponUpgradeState().catalyst.id;
                      if (!g.catalysts.includes(key)) g.catalysts.push(key);
                      g.openUpgrade();
                    }''')
                    page.locator('#weaponUpgradeTab').click()
                    snapshot('evolution')
                    page.locator('[data-upgrade="weapon:wind_blade_array"]').click()
                    assert page.evaluate('window.pixelShootingAdventure.gems.ultimate') == 0
                    assert '奥术晶核' not in page.locator('#weaponUpgradePane').inner_text()
                    snapshot('mastery')
                    page.locator('[data-upgrade="mastery:overdrive"]').click()
                    assert page.evaluate('window.pixelShootingAdventure.gems.advanced') == 2
                    assert page.evaluate('window.pixelShootingAdventure.weaponMasteries.basic_knife ?? null') is None
                    page.locator('[data-cancel-mastery]').click()
                    assert page.locator('[data-confirm-mastery]').count() == 0
                    assert page.evaluate('window.pixelShootingAdventure.gems.advanced') == 2
                    page.locator('[data-upgrade="mastery:overdrive"]').click()
                    snapshot('confirm')
                    page.locator('[data-confirm-mastery]').click()
                    assert page.evaluate('window.pixelShootingAdventure.gems.advanced') == 0
                    assert page.evaluate('window.pixelShootingAdventure.weaponMasteries.basic_knife.id') == 'overdrive'
                    assert page.locator('#weaponUpgradePane [data-upgrade]').count() == 0
                    text = page.locator('#weaponUpgradePane').inner_text()
                    assert '武器已完全成长' in text and '锻造准备中' not in text and '奥术晶核' not in text
                    page.locator('#upgradeScroll').evaluate('(n) => n.scrollTop = 0')
                    snapshot('complete')
                    # Verify keyboard focus remains in the modal and return is reachable.
                    page.locator('#returnToBattleBtn').focus()
                    page.keyboard.press('Tab')
                    assert page.evaluate('document.activeElement.id') == 'closeUpgradeBtn'
                    page.keyboard.press('Escape')
                    assert not page.locator('#upgradePanel').is_visible()
                finally:
                    context.close()
            assert not report['errors'], report['errors']
        finally:
            browser.close()
            (output / 'report.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
    print(f'PASS {len(report["checks"])} UI states; no page errors; output: {output}', flush=True)


if __name__ == '__main__':
    main()
