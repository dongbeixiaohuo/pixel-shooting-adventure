"""Local built-game beam geometry/render QA using seeded casts, not a human campaign playthrough."""
import argparse
import json
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright


CASES = [(5, 'rhythm_gatekeeper', 'vine_cross', 2),
         (15, 'solar_sniper_array', 'solar_lines', 3),
         (35, 'fallen_star_twins', 'crossing_stars', 2),
         (45, 'vulcan_executor', 'overload_mix', 1)]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('url', nargs='?', default='http://127.0.0.1:49511/')
    parser.add_argument('--output', default='output/playwright/beam-warnings')
    args = parser.parse_args()
    if urlparse(args.url).hostname not in {'127.0.0.1', 'localhost', '::1'}:
        parser.error('Only a local preview is allowed.')
    output = Path(args.output).resolve()
    output.mkdir(parents=True, exist_ok=True)
    report = {'kind': 'seeded-built-game-casts-not-full-playthrough', 'checks': [],
              'errors': [], 'isolatedApiRequests': [], 'ok': False}
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel='chrome', headless=True)
        report['browserVersion'] = browser.version
        try:
            for width, height in [(1280, 800), (390, 844), (844, 390)]:
                context = browser.new_context(viewport={'width': width, 'height': height})

                def isolate(route):
                    report['isolatedApiRequests'].append({'method': route.request.method,
                                                         'path': urlparse(route.request.url).path})
                    route.fulfill(status=503, content_type='application/json', body='{"error":"QA isolated"}')

                context.route('**/api/**', isolate)
                page = context.new_page()
                page.on('pageerror', lambda error: report['errors'].append(str(error)))
                try:
                    page.goto(args.url, wait_until='networkidle')
                    # These controls were discovered from the rendered entry page.
                    if not page.locator('.advanced-entry').evaluate('(element) => element.open'):
                        page.locator('.advanced-entry > summary').click()
                    page.locator('#startNormalBtn').click()
                    page.wait_for_function("() => globalThis.pixelShootingAdventure?.state === 'playing'")
                    page.evaluate('() => { pixelShootingAdventure.paused = true; }')
                    for level, profile_id, pattern_id, expected in CASES:
                        prefix = f'{width}x{height}-{pattern_id}'
                        for reduced in [False, True]:
                            stem = f'{prefix}-{"reduced" if reduced else "normal"}'
                            warning = page.evaluate("""({level, profileId, patternId, reduced}) => {
                                const g = pixelShootingAdventure;
                                g.level = level;
                                g.spawnLevel();
                                const boss = g.boss;
                                if (boss?.attackProfileId !== profileId) throw Error('Unexpected actual boss');
                                g.hostileAttackDirector.clear({sources:[...g.enemies,boss], projectiles:g.enemyProjectiles});
                                g.enemies = [];
                                g.player.x = 170; g.player.y = 140;
                                boss.x = 660; boss.y = 260; boss.health = 1;
                                delete boss.attackState;
                                const director = g.hostileAttackDirector;
                                const frame = {sources:[boss], player:g.player, projectiles:g.enemyProjectiles, deltaMs:0};
                                director.update(frame);
                                const profile = director.profileLookup(boss);
                                const rotation = profile.phases[boss.attackState.phaseIndex]?.rotation ?? profile.rotation;
                                boss.attackState.rotationIndex = rotation.indexOf(patternId);
                                boss.attackState.cooldownMs = 0;
                                director.update(frame);
                                const pattern = profile.patterns[patternId];
                                if (boss.attackState.phase !== 'telegraph' || boss.attackState.patternId !== patternId)
                                    throw Error('Actual cast did not start');
                                director.update({...frame, deltaMs:pattern.telegraphMs - 1});
                                g.visualSettings.reduceFlashes = reduced;
                                g.visualSettings.reduceShake = true;
                                g.renderer.render(g.getSnapshot());
                                globalThis.__beamWarningQA = {frame, pattern, warnings:structuredClone(boss.attackTelegraphs)};
                                return {profileId, patternId, warnings:structuredClone(boss.attackTelegraphs),
                                    expectedDelay:Math.max(...pattern.actions.filter(a=>a.primitive==='beam').map(a=>a.atMs))};
                            }""", {'level': level, 'profileId': profile_id, 'patternId': pattern_id, 'reduced': reduced})
                            beams = [w for w in warning['warnings'] if 'dangerWidth' in w]
                            assert len(beams) == expected
                            assert all(w['width'] <= 2 and w['dangerWidth'] > 0 for w in beams)
                            # The production renderer is used unchanged; retain actual Canvas traces
                            # for one draw to verify stroke/fill policy, then restore native methods.
                            traces = page.evaluate("""() => {
                                const g = pixelShootingAdventure, ctx = g.renderer.ctx;
                                const strokes = [], fills = [];
                                const stroke = ctx.stroke, fill = ctx.fill;
                                ctx.stroke = function(...args) { strokes.push({width:this.lineWidth, alpha:this.globalAlpha,
                                    shadow:this.shadowBlur, color:this.strokeStyle}); return stroke.apply(this,args); };
                                ctx.fill = function(...args) { fills.push(this.fillStyle); return fill.apply(this,args); };
                                try { for (const warning of g.boss.attackTelegraphs)
                                    g.renderer.hostileProjectileRenderer.drawTelegraph(warning,
                                        {reducedEffects:g.visualSettings.reduceFlashes});
                                } finally { ctx.stroke = stroke; ctx.fill = fill; }
                                g.renderer.render(g.getSnapshot());
                                return {strokes, fills};
                            }""")
                            assert traces['strokes'] and all(s['width'] <= 4 and s['shadow'] == 0 for s in traces['strokes'])
                            expected_dark = expected + sum(
                                bool(w.get('visualKind')) and w['kind'] in {'line', 'lane', 'path'}
                                for w in warning['warnings'])
                            assert sum(s['color'] == '#07131d' for s in traces['strokes']) == expected_dark
                            assert len(traces['fills']) >= expected
                            warning_path = output / f'{stem}-warning.png'
                            page.locator('#gameCanvas').screenshot(path=str(warning_path))
                            released = page.evaluate("""() => {
                                const g = pixelShootingAdventure, qa = __beamWarningQA;
                                g.hostileAttackDirector.update({...qa.frame, deltaMs:1});
                                const pending = structuredClone(g.boss.attackTelegraphs);
                                const delay = Math.max(...qa.pattern.actions.filter(a=>a.primitive==='beam').map(a=>a.atMs));
                                if (delay > 0) g.hostileAttackDirector.update({...qa.frame, deltaMs:delay});
                                const beams = g.enemyProjectiles.filter(e=>e.primitive==='beam');
                                g.renderer.render(g.getSnapshot());
                                return {pending, after:g.boss.attackTelegraphs,
                                    shapes:beams.flatMap(e=>e.collisionShapes),
                                    damage:beams.reduce((sum,e)=>sum+e.damage,0), phase:g.boss.attackState.phase,
                                    threatReserved:g.hostileAttackDirector.budget.reserved,
                                    threatLimit:g.hostileAttackDirector.budget.limit};
                            }""")
                            assert len(released['shapes']) == expected
                            for shape in released['shapes']:
                                assert any(all(abs(w[k] - shape[k]) < 0.001 for k in ['x1', 'y1', 'x2', 'y2'])
                                           and w['dangerWidth'] == shape['width'] for w in beams)
                            if warning['expectedDelay'] > 0:
                                assert len(released['pending']) == expected
                            assert not released['after']
                            assert released['threatReserved'] <= released['threatLimit']
                            active_path = output / f'{stem}-active.png'
                            page.locator('#gameCanvas').screenshot(path=str(active_path))
                            report['checks'].append({'viewport': [width, height], 'reduced': reduced,
                                **warning, **released, 'traces': traces, 'warningImage': str(warning_path),
                                'activeImage': str(active_path)})
                            print(json.dumps({'case': stem, 'beamCount': expected, 'ok': True}), flush=True)
                finally:
                    context.close()
            assert not report['errors']
            assert len(report['checks']) == 24
            report['ok'] = True
        finally:
            browser.close()
            (output / 'report.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps({'ok': report['ok'], 'checks': len(report['checks']), 'report': str(output / 'report.json')}))


if __name__ == '__main__':
    main()
