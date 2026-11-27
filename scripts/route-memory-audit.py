"""Native keyboard routes with real RAF/AI/physics; seeded chapter encounters, not a full playthrough or phone test."""
import argparse
import json
import math
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright


CASES = {'swim': (29, 'memory_fry'), 'archive': (29, 'archive_maw'), 'tide': (30, 'mnemosyne')}
PREPARE = """({level,profileId,reduced}) => {
    const g=pixelShootingAdventure; g.level=level; g.spawnLevel();
    const encounter=[...g.enemies,...g.pendingEnemyWaves.flat(),g.boss].filter(Boolean);
    g.pendingEnemyWaves=[];
    const source=encounter.find(s=>s.attackProfileId===profileId);
    if(!source) throw Error('Encounter lacks '+profileId);
    const boss=source===g.boss, director=g.hostileAttackDirector;
    director.clear({sources:encounter,projectiles:g.enemyProjectiles});
    g.enemies=boss?[]:[source]; g.boss=boss?source:null; director.setBossMode(boss);
    delete source.attackState;
    source.attackInitialDelayMs=1000000; source.health=source.maxHealth*0.25;
    source.familyAbilityEnabled=false; source.x=640; source.y=280;
    g.player.x=170; g.player.y=140; g.player.invulnerableMs=1000000;
    g.playerProjectiles=[]; g.gemsOnMap=[];
    g.visualSettings.reduceShake=true; g.visualSettings.reduceFlashes=reduced;
    g.visualSettings.reduceBackgroundMotion=reduced;
    const q=globalThis.__routeQA={source,samples:[],releases:[],casts:[],errors:[],seen:new Set(),movement:[],motionCounts:new Map()};
    const copy=points=>(points??[]).map(p=>({x:p.x,y:p.y}));
    const center=p=>({x:p.x+(p.width??0)/2,y:p.y+(p.height??0)/2});
    const original=director.update;
    // Passive observation at the real director boundary, before normal physics.
    // No history/path/cast injection or clock substitution occurs here.
    director.update=function(frame) {
        const previous=source.attackState?.history.at(-1), player=center(frame.player);
        const result=original.call(this,frame), state=source.attackState;
        if(!state) return result;
        if(state.history.at(-1)!==previous) q.samples.push({player,worldMs:g.worldTimeMs});
        const observed=q.samples.slice(-8).map(s=>s.player);
        if(JSON.stringify(state.history)!==JSON.stringify(observed)) q.errors.push('History differs from actual sampled centers');
        if(state.history.length>8 || state.history.some(p=>![p.x,p.y].every(Number.isFinite))) q.errors.push('Unbounded/non-finite history');
        if(state.phase==='telegraph' && q.casts.at(-1)?.castId!==state.castId)
            q.casts.push({castId:state.castId,pattern:state.patternId,history:copy(state.history),worldMs:g.worldTimeMs,
                areaTargets:(source.attackTelegraphs??[]).filter(w=>w.actionIndex===1).map(w=>w.targetSnapshot)});
        for(const e of g.enemyProjectiles.filter(e=>e.hostileAttack && e.sourceId===source.id)) {
            if(!q.seen.has(e.attackEntityId)) {
                q.seen.add(e.attackEntityId);
                q.releases.push({id:e.attackEntityId,castId:e.castId,visual:e.visualKind,primitive:e.primitive,
                    actionIndex:e.actionIndex,history:copy(state.history),path:copy(e.path),target:e.targetSnapshot,
                    center:center(e),order:e.order,provider:e.targetEntityId??null,worldMs:g.worldTimeMs});
            }
            const count=q.motionCounts.get(e.attackEntityId)??0;
            if(e.path?.length && count<12) {
                q.motionCounts.set(e.attackEntityId,count+1);
                q.movement.push({id:e.attackEntityId,center:center(e),segmentIndex:e.segmentIndex,
                    pathCompleted:e.pathCompleted,worldMs:g.worldTimeMs});
            }
        }
        return result;
    };
}"""


def walk_until(page, predicate, leg=0, max_legs=24):
    # Native keys traverse an interior rectangle, never fake a route by assigning coordinates.
    legs = [('ArrowRight', 'p.x+p.width/2>=600'), ('ArrowDown', 'p.y+p.height/2>=450'),
            ('ArrowLeft', 'p.x+p.width/2<=180'), ('ArrowUp', 'p.y+p.height/2<=150')]
    for _ in range(max_legs):
        if page.evaluate('() => '+predicate):
            return leg
        key, boundary = legs[leg % len(legs)]
        page.keyboard.down(key)
        try:
            page.wait_for_function('() => {const p=pixelShootingAdventure.player; return ('+predicate+') || ('+boundary+');}', timeout=20000)
        finally:
            page.keyboard.up(key)
        if page.evaluate('() => '+predicate):
            return leg
        leg += 1
    raise AssertionError('Natural route did not reach the expected attack stage: '+predicate)


def same_points(actual, expected, label):
    assert len(actual) == len(expected), f'{label}: {actual} != {expected}'
    assert all(abs(a['x']-b['x'])<1e-7 and abs(a['y']-b['y'])<1e-7
               for a,b in zip(actual,expected)), f'{label}: {actual} != {expected}'


def check_route_motion(entity, result):
    moves = [m for m in result['movement'] if m['id']==entity['id']]
    assert len(moves)>=4 and moves[-1]['center']!=moves[0]['center'], 'Replay path exists but entity did not move'
    for move in moves:
        if move['pathCompleted']:
            continue
        index = move['segmentIndex']
        start = entity['center'] if index==0 else entity['path'][index-1]
        end = entity['path'][index]
        dx,dy = end['x']-start['x'],end['y']-start['y']
        px,py = move['center']['x']-start['x'],move['center']['y']-start['y']
        length = math.hypot(dx,dy)
        if length<1e-7:
            assert math.hypot(px,py)<1e-5
        else:
            assert abs(px*dy-py*dx)/length<1e-5, 'Actual movement left its recorded route segment'
            assert -1e-5 <= (px*dx+py*dy)/length <= length+1e-5, 'Actual movement overshot its segment without advancing'


def check_result(kind, result):
    assert not result['errors'], result['errors']
    assert len(result['samples']) >= 10
    releases = result['releases']
    if kind == 'swim':
        charge = next(e for e in releases if e['visual']=='memory_route_charge')
        same_points(charge['path'],charge['history'],'Swim copies actual prior route at release')
        assert charge['path']
        check_route_motion(charge,result)
    elif kind == 'archive':
        assert len(result['casts'])>=2
        for cast in result['casts'][:2]:
            mines = [e for e in releases if e['visual']=='memory_route_mines' and e['castId']==cast['castId']]
            zones = [e for e in releases if e['visual']=='ordered_memory_blast' and e['castId']==cast['castId']]
            assert len(mines)==len(zones)==3
            assert zones[0]['history']!=mines[0]['history'], 'Fixture must keep moving between releases'
            same_points([z['center'] for z in zones],[m['center'] for m in mines], 'Delayed explosions stay on original mines')
            same_points(cast['areaTargets'],cast['history'][-3:],'Each new cast previews its own route, not the previous mines')
            assert [z['order'] for z in zones]==[0,1,2]
            assert [z['provider'] for z in zones]==[m['id'] for m in mines], 'Mine identities/order changed'
    else:
        recorded = next(e for e in releases if e['visual']=='recording_wave')
        reverse = next(e for e in releases if e['visual']=='reverse_memory_wave')
        mirrors = [e for e in releases if e['visual']=='memory_mirror_wave']
        assert recorded['path'] and len(recorded['path'])<=8
        same_points(recorded['path'],recorded['history'],'Recording uses actual sampled route')
        assert reverse['history']!=recorded['history'] and mirrors[0]['history']!=recorded['history'], 'Fixture must produce a new live route'
        same_points(reverse['path'],list(reversed(recorded['path'])),'Reverse reuses original recording')
        check_route_motion(reverse,result)
        reflected = [{'x':800-p['x'],'y':p['y']} for p in recorded['path']]
        for mirror in mirrors:
            same_points(mirror['path'],reflected,'Mirror replays reflected original recording')
            same_points([mirror['target']],[reflected[-1]],'Mirror aim uses the same recording endpoint')
            check_route_motion(mirror,result)
        assert [c['pattern'] for c in result['casts']][:3]==['record_tide','reverse_tide','mirror_tide']


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('url',nargs='?',default='http://127.0.0.1:49512/')
    parser.add_argument('--output',default='output/playwright/route-memory')
    parser.add_argument('--case',choices=CASES,help='One route family for diagnosis.')
    parser.add_argument('--single',action='store_true',help='Only desktop/normal; not the full 18-case matrix.')
    args = parser.parse_args()
    origin = urlparse(args.url)
    if origin.hostname not in {'localhost','127.0.0.1','::1'}:
        parser.error('Only a local preview is allowed.')
    output = Path(args.output).resolve()
    output.mkdir(parents=True,exist_ok=True)
    report = {'kind':'native-keyboard-natural-route-sampling-and-casts-with-seeded-encounter',
              'ok':False,'checks':[],'errors':[],'unexpectedRequests':[],'isolatedApiRequests':[]}
    cases = {args.case:CASES[args.case]} if args.case else CASES
    profiles = [(1280,800,False)] if args.single else [(1280,800,False),(390,844,True),(844,390,True)]
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome',headless=True)
        report['browserVersion'] = browser.version
        try:
            for width,height,touch in profiles:
                for reduced in ([False] if args.single else [False,True]):
                    for kind,(level,profile_id) in cases.items():
                        stem = f'{width}x{height}-{kind}-{"reduced" if reduced else "normal"}'
                        context = browser.new_context(viewport={'width':width,'height':height},has_touch=touch,is_mobile=touch)
                        def isolate(route):
                            req=route.request; parsed=urlparse(req.url)
                            item={'method':req.method,'path':parsed.path}
                            if parsed.netloc==origin.netloc and parsed.path.startswith('/api/'):
                                report['isolatedApiRequests'].append(item)
                                route.fulfill(status=503,content_type='application/json',body='{"error":"QA isolated"}')
                            elif parsed.netloc==origin.netloc and req.method=='GET':
                                route.continue_()
                            else:
                                report['unexpectedRequests'].append(item); route.abort()
                        context.route('**/*',isolate)
                        page=context.new_page()
                        page.on('pageerror',lambda error:report['errors'].append(str(error)))
                        result={'case':stem,'viewport':[width,height],'touchLayoutEmulation':touch,'input':'native-keyboard','ok':False}
                        try:
                            page.goto(args.url,wait_until='networkidle')
                            scripts=page.locator('script[src]').evaluate_all('(nodes)=>nodes.map(n=>n.src).sort()')
                            assert scripts and scripts==report.setdefault('clientScripts',scripts), 'Entry missing/build changed'
                            page.locator('.advanced-entry > summary').click()
                            page.locator('#startNormalBtn').click()
                            page.wait_for_function("() => globalThis.pixelShootingAdventure?.state==='playing' && pixelShootingAdventure.areGameplayControlsEnabled()")
                            page.evaluate(PREPARE,{'level':level,'profileId':profile_id,'reduced':reduced})
                            page.wait_for_function('() => pixelShootingAdventure.areGameplayControlsEnabled()')
                            page.locator('#gameCanvas').focus()
                            leg=walk_until(page,'__routeQA.samples.length>=10')
                            page.wait_for_function('() => !pixelShootingAdventure.hostileAttackDirector.playerWasMoving')
                            page.wait_for_function('() => !pixelShootingAdventure.afterglowActive')
                            frozen=page.evaluate('() => ({history:__routeQA.source.attackState.history,worldMs:pixelShootingAdventure.worldTimeMs})')
                            page.wait_for_timeout(180)
                            assert frozen==page.evaluate('() => ({history:__routeQA.source.attackState.history,worldMs:pixelShootingAdventure.worldTimeMs})'), 'Idle world changed route history'
                            page.evaluate('() => { __routeQA.source.attackState.cooldownMs=0; }')
                            wanted={'swim':'memory_route_charge','archive':'ordered_memory_blast','tide':'memory_mirror_wave'}[kind]
                            leg=walk_until(page,f'__routeQA.releases.some(e=>e.visual==="{wanted}")',leg)
                            if kind=='swim':
                                leg=walk_until(page,'__routeQA.movement.length>3',leg)
                            elif kind=='tide':
                                leg=walk_until(page,'__routeQA.releases.filter(e=>e.visual==="memory_mirror_wave").every(e=>(__routeQA.motionCounts.get(e.id)??0)>=4)',leg)
                            elif kind=='archive':
                                leg=walk_until(page,'__routeQA.releases.filter(e=>e.visual==="ordered_memory_blast").length>=6',leg)
                            page.wait_for_function('() => !pixelShootingAdventure.hostileAttackDirector.playerWasMoving')
                            page.wait_for_function("""() => {const r=pixelShootingAdventure.renderer;
                                const images=[...r.battlefieldBackgrounds.images.values(),...r.characterSprites.images.values()];
                                return images.length>0 && images.every(i=>i.complete && i.naturalWidth>0);} """)
                            page.screenshot(path=str(output/f'{stem}.png'),full_page=True)
                            result.update(page.evaluate('() => {const q=__routeQA; return {samples:q.samples,releases:q.releases,casts:q.casts,errors:q.errors,movement:q.movement};}'))
                            check_result(kind,result)
                            result['idleHistoryFrozen']=True
                            result['ok']=True
                        except Exception as error:
                            result['failure']=str(error)
                            if page.evaluate('() => Boolean(globalThis.__routeQA)'):
                                result['diagnostic']=page.evaluate('() => {const q=__routeQA;return {samples:q.samples,releases:q.releases,casts:q.casts,errors:q.errors,phase:q.source.attackState?.phase};}')
                        finally:
                            context.close()
                            report['checks'].append(result)
                            print(json.dumps({'case':stem,'ok':result['ok'],'failure':result.get('failure')}),flush=True)
            expected_checks=len(cases)*len(profiles)*(1 if args.single else 2)
            report['ok']=len(report['checks'])==expected_checks and all(c['ok'] for c in report['checks']) and not report['errors'] and not report['unexpectedRequests']
        finally:
            browser.close()
            (output/'report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
    print(json.dumps({'ok':report['ok'],'checks':len(report['checks']),'report':str(output/'report.json')}))
    if not report['ok']:
        raise SystemExit(1)


if __name__=='__main__':
    main()
