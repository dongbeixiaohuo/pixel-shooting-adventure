"""Native-keyboard stop sampling and ordered recall warnings in an isolated built game; not human/device QA."""
import argparse
import json
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright


def position(page):
    return page.evaluate('() => { const p=pixelShootingAdventure.player; return {x:p.x+p.width/2,y:p.y+p.height/2}; }')


def move_and_stop(page, key):
    before = position(page)
    page.keyboard.down(key)
    page.wait_for_function("""p => { const g=pixelShootingAdventure; return Math.hypot(
        g.player.x+g.player.width/2-p.x,g.player.y+g.player.height/2-p.y)>=28; }""", arg=before)
    page.keyboard.up(key)
    page.wait_for_function('() => !pixelShootingAdventure.hostileAttackDirector.playerWasMoving')
    return position(page)


def advance_to(page, at_ms):
    page.keyboard.down('ArrowRight')
    # Exact thresholds are covered by the unit test. Sample after normal frame rounding.
    page.wait_for_function('ms => pixelShootingAdventure.worldTimeMs-globalThis.__recallQA.startWorldMs>=ms', arg=at_ms+40)
    page.keyboard.up('ArrowRight')
    page.wait_for_function('() => !pixelShootingAdventure.hostileAttackDirector.playerWasMoving')


def warnings(page):
    return page.evaluate("""() => { const q=__recallQA, g=pixelShootingAdventure;
        return {worldMs:g.worldTimeMs-q.startWorldMs, phase:q.source.attackState.phase,
            origin:{x:q.source.x+q.source.width/2,y:q.source.y+q.source.height/2},
            warnings:q.source.attackTelegraphs.map(w=>({index:w.actionIndex,x1:w.x1,y1:w.y1,x2:w.x2,y2:w.y2,
                ageMs:w.ageMs,chargeMs:w.chargeMs,width:w.width}))}; }""")


def check_warnings(state, expected_indexes, stops, charge_ms=580):
    assert [w['index'] for w in state['warnings']] == expected_indexes, state
    for warning in state['warnings']:
        expected = stops[warning['index']]
        assert abs(warning['x2']-expected['x']) < 1e-7
        assert abs(warning['y2']-expected['y']) < 1e-7
        assert abs(warning['x1']-state['origin']['x']) < 1e-7
        assert abs(warning['y1']-state['origin']['y']) < 1e-7
        assert warning['width'] <= 4 and warning['chargeMs'] == charge_ms


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('url', nargs='?', default='http://127.0.0.1:49512/')
    parser.add_argument('--output', default='output/playwright/stop-history')
    parser.add_argument('--source', choices=['recall_scribe', 'rift_trial_anchor'], default='recall_scribe')
    args = parser.parse_args()
    origin = urlparse(args.url)
    if origin.hostname not in {'127.0.0.1', 'localhost', '::1'}:
        parser.error('Only a local preview is allowed.')
    output = Path(args.output).resolve()
    output.mkdir(parents=True, exist_ok=True)
    report = {'kind':'native-keyboard-real-frame-stops-with-seeded-enemy-not-a-full-playthrough',
              'source':args.source,
              'fixtureBoundary':'Source/scene/position/initial cooldown and player invulnerability are seeded; input, stops, warnings, firing, movement, world freeze and pause-menu exit are real. Not full campaign, human readability or device QA.',
              'ok':False, 'checks':[], 'errors':[], 'unexpectedRequests':[], 'isolatedApiRequests':[]}
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome', headless=True)
        report['browserVersion'] = browser.version
        try:
            for width,height,touch in [(1280,800,False),(390,844,True),(844,390,True)]:
                for reduced in [False,True]:
                    context = browser.new_context(viewport={'width':width,'height':height},
                                                  has_touch=touch,is_mobile=touch,device_scale_factor=1)

                    def isolate(route):
                        req = route.request
                        parsed = urlparse(req.url)
                        item = {'method':req.method,'path':parsed.path}
                        if parsed.netloc == origin.netloc and parsed.path.startswith('/api/'):
                            report['isolatedApiRequests'].append(item)
                            route.fulfill(status=503,content_type='application/json',body='{"error":"QA isolated"}')
                        elif parsed.netloc == origin.netloc and req.method == 'GET':
                            route.continue_()
                        else:
                            report['unexpectedRequests'].append(item)
                            route.abort()

                    context.route('**/*',isolate)
                    page = context.new_page()
                    page.on('pageerror',lambda error:report['errors'].append(str(error)))
                    try:
                        stem = f'{width}x{height}-{"reduced" if reduced else "normal"}'
                        report['activeCase'] = stem
                        page.goto(args.url,wait_until='networkidle')
                        client_scripts = page.locator('script[src]').evaluate_all('(nodes) => nodes.map(n=>n.src).sort()')
                        assert client_scripts, 'No client entry script observed.'
                        assert client_scripts == report.setdefault('clientScripts', client_scripts), 'Build changed during QA.'
                        page.locator('.advanced-entry > summary').click()
                        page.locator('#startNormalBtn').click()
                        page.wait_for_function("() => globalThis.pixelShootingAdventure?.state==='playing' && pixelShootingAdventure.areGameplayControlsEnabled()")
                        page.evaluate("""options => {
                            const g=pixelShootingAdventure;
                            let source;
                            if(options.source==='rift_trial_anchor') {
                                g.level=55; g.runStage='hidden_trial';
                                g.hiddenTrialRun={stage:3,stageCount:3,stake:800,completed:false};
                                g.spawnHiddenTrialStage(); source=g.boss;
                            } else {
                                g.level=29; g.spawnLevel();
                                source=[...g.enemies,...g.pendingEnemyWaves.flat()].find(s=>s.attackProfileId==='recall_scribe');
                                g.pendingEnemyWaves=[];
                            }
                            if(!source) throw Error('Encounter lacks requested source');
                            g.hostileAttackDirector.clear({sources:[...g.enemies,...(g.boss?[g.boss]:[])],projectiles:g.enemyProjectiles});
                            g.enemies=options.source==='rift_trial_anchor'?[]:[source];
                            g.boss=options.source==='rift_trial_anchor'?source:null; source.x=650; source.y=300;
                            source.attackInitialDelayMs=1000000;
                            if(source.attackState) source.attackState.cooldownMs=1000000;
                            g.player.x=100; g.player.y=200; g.player.invulnerableMs=1000000;
                            g.visualSettings.reduceShake=true; g.visualSettings.reduceFlashes=options.reduced;
                            g.visualSettings.reduceBackgroundMotion=options.reduced;
                            globalThis.__recallQA={source};
                            const update=g.update.bind(g);
                            g.update=(delta)=>{
                                const result=update(delta);
                                if(source.attackState?.phase==='telegraph' && !__recallQA.currentAtCast)
                                    __recallQA.currentAtCast={x:g.player.x+g.player.width/2,y:g.player.y+g.player.height/2};
                                return result;
                            };
                        }""",{'reduced':reduced,'source':args.source})
                        page.wait_for_function('() => pixelShootingAdventure.areGameplayControlsEnabled()')
                        page.locator('#gameCanvas').focus()
                        stops = [move_and_stop(page,key) for key in ['ArrowRight','ArrowDown','ArrowRight']]
                        assert page.evaluate('() => pixelShootingAdventure.hostileAttackDirector.playerStopHistory') == stops
                        page.wait_for_function('() => !pixelShootingAdventure.afterglowActive')
                        before_world = page.evaluate('() => pixelShootingAdventure.worldTimeMs')
                        page.wait_for_timeout(180)
                        assert page.evaluate('() => pixelShootingAdventure.hostileAttackDirector.playerStopHistory') == stops
                        assert page.evaluate('() => pixelShootingAdventure.worldTimeMs') == before_world
                        # Pause while moving through actual Escape controls; release during pause.
                        page.keyboard.down('ArrowRight')
                        page.wait_for_function('() => pixelShootingAdventure.hostileAttackDirector.playerWasMoving')
                        page.keyboard.press('Escape')
                        page.wait_for_function('() => pixelShootingAdventure.paused')
                        page.keyboard.up('ArrowRight')
                        page.locator('#resumeBtn').click()
                        page.wait_for_function('() => !pixelShootingAdventure.paused')
                        page.wait_for_timeout(80)
                        assert page.evaluate('() => pixelShootingAdventure.hostileAttackDirector.playerStopHistory') == stops
                        page.locator('#gameCanvas').focus()
                        page.evaluate('() => { __recallQA.source.attackState.cooldownMs=0; }')
                        page.keyboard.down('ArrowDown')
                        page.wait_for_function("() => __recallQA.source.attackState.phase==='telegraph'")
                        page.keyboard.up('ArrowDown')
                        page.wait_for_function('() => !pixelShootingAdventure.hostileAttackDirector.playerWasMoving')
                        page.evaluate('() => { __recallQA.startWorldMs=pixelShootingAdventure.worldTimeMs-__recallQA.source.attackState.elapsedMs; }')
                        hidden = args.source == 'rift_trial_anchor'
                        targets = [stops[0],stops[2],page.evaluate('() => __recallQA.currentAtCast')] if hidden else stops
                        charge_ms = 820 if hidden else 580
                        samples = [warnings(page)]
                        check_warnings(samples[-1],[0,1,2] if hidden else [0],targets,charge_ms)
                        checkpoints = [(400,[0,1,2]),(820,[])] if hidden else [(180,[0,1]),(360,[0,1,2]),(580,[1,2]),(760,[2]),(940,[])]
                        for at_ms,indexes in checkpoints:
                            advance_to(page,at_ms)
                            samples.append(warnings(page))
                            check_warnings(samples[-1],indexes,targets,charge_ms)
                            if at_ms == (400 if hidden else 360):
                                page.screenshot(path=str(output/f'{stem}-warnings.png'),full_page=True)
                        bolts = page.evaluate("""source => pixelShootingAdventure.enemyProjectiles
                            .filter(e=>e.profileId===source).sort((a,b)=>a.actionIndex-b.actionIndex)
                            .map(e=>({target:e.targetSnapshot,index:e.actionIndex}))""",args.source)
                        assert [b['target'] for b in bolts] == targets
                        page.screenshot(path=str(output/f'{stem}-released.png'),full_page=True)
                        # Exit through the real pause menu while the released volley is live.
                        page.keyboard.press('Escape')
                        page.wait_for_function('() => pixelShootingAdventure.paused')
                        page.locator('#quitBtn').click()
                        page.wait_for_function("() => pixelShootingAdventure.state==='menu'")
                        exit_state = page.evaluate("""() => {
                            const g=pixelShootingAdventure, s=__recallQA.source;
                            return {reservation:g.hostileAttackDirector.budget.reserved,
                                cast:s.attackState?.castId??null, warnings:s.attackTelegraphs?.length??0,
                                enemyProjectiles:g.enemyProjectiles.length, playerProjectiles:g.playerProjectiles.length,
                                stops:g.hostileAttackDirector.playerStopHistory.length};
                        }""")
                        assert exit_state == {'reservation':0,'cast':None,'warnings':0,
                                              'enemyProjectiles':0,'playerProjectiles':0,'stops':0}, exit_state
                        page.evaluate("() => { pixelShootingAdventure.runStage='campaign'; pixelShootingAdventure.level=28; pixelShootingAdventure.spawnLevel(); }")
                        assert page.evaluate('() => pixelShootingAdventure.hostileAttackDirector.playerStopHistory') == []
                        report['checks'].append({'viewport':[width,height],'touchLayoutEmulation':touch,
                            'input':'native-keyboard','reduced':reduced,'stops':stops,'targets':targets,'samples':samples,'bolts':bolts,
                            'exit':exit_state})
                        print(json.dumps({'case':stem,'ok':True}),flush=True)
                    finally:
                        context.close()
            assert len(report['checks']) == 6 and not report['errors'] and not report['unexpectedRequests']
            report['ok'] = True
        except Exception as error:
            report['failure'] = str(error)
            raise
        finally:
            browser.close()
            (output/'report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
    print(json.dumps({'ok':report['ok'],'checks':len(report['checks']),'report':str(output/'report.json')}))


if __name__ == '__main__':
    main()
