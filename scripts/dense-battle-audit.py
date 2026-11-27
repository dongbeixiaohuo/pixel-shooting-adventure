"""Muted, maximum-density authored encounters with real input/RAF; not a human, phone, FPS or playthrough benchmark."""
import argparse
import json
from importlib import import_module
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright

walk_until = import_module('route-memory-audit').walk_until


# All survival encounters reaching the current 24-enemy ceiling, plus final boss/adds.
CASES = [(44,'survival',24),(49,'survival',24),(53,'survival',24),(54,'survival',24),(55,'normal',12)]
PREPARE = """({level,mode,count,reduced,topEdge}) => {
    const g=pixelShootingAdventure; g.mode=mode; g.level=level; g.spawnLevel();
    if(g.enemies.length!==count) throw Error('Authored encounter density changed');
    if((level===55)!==Boolean(g.boss)) throw Error('Boss encounter mismatch');
    // No spawned unit is removed, moved, disabled, or given a fabricated attack cooldown.
    // A low-health final boss exercises its combined phase alongside all authored adds.
    if(g.boss) g.boss.health=g.boss.maxHealth*0.25;
    g.player.x=170; g.player.y=topEdge?0:140; g.player.invulnerableMs=1000000;
    g.playerProjectiles=[]; g.visualSettings.reduceFlashes=reduced;
    g.visualSettings.reduceShake=reduced; g.visualSettings.reduceBackgroundMotion=reduced;
    const q=globalThis.__denseQA={startWorldMs:g.worldTimeMs,errors:new Set(),sources:new Set(),
        profiles:new Set(),counters:new Set(),peakEnemies:0,peakHostiles:0,peakThreat:0,
        peakWarnings:0,maxWarningStroke:0,drawnWarnings:0,inWarning:false,frames:0,
        peakOnscreenEnemies:0,peakOnscreenHostileRects:0,boundsSamples:[],checkpoints:[],
        bossAttacked:false,bossPhases:new Set(),bossFirstReleaseMs:null,forceContactFrames:0};
    const playerRect=()=>({x:g.player.x,y:g.player.y,width:g.player.width,height:g.player.height});
    const onscreen=e=>e.x+(e.width??e.w??0)>0 && e.x<800
        && e.y+(e.height??e.h??0)>0 && e.y<600;
    const oldMove=g.movePlayer;
    g.movePlayer=function(...args) {
        const moved=oldMove.apply(this,args); q.afterMove=playerRect(); return moved;
    };
    q.snapshot=()=>({worldMs:g.worldTimeMs-q.startWorldMs,player:playerRect(),
        onscreenEnemies:g.enemies.filter(onscreen).length,
        onscreenHostileRects:g.enemyProjectiles.filter(e=>e.hostileAttack&&onscreen(e)).length,
        bossPhase:g.boss?.attackState?.phaseIndex??null});
    const oldUpdate=g.update;
    g.update=function(deltaMs) {
        const result=oldUpdate.call(this,deltaMs), d=g.hostileAttackDirector;
        const sources=[...g.enemies,g.boss].filter(Boolean);
        const hostiles=g.enemyProjectiles.filter(e=>e.hostileAttack);
        const reservationCosts=[...d.budget.reservations.values()].map(r=>r.cost);
        q.frames++;
        q.peakEnemies=Math.max(q.peakEnemies,g.enemies.length);
        q.peakOnscreenEnemies=Math.max(q.peakOnscreenEnemies,g.enemies.filter(onscreen).length);
        q.peakOnscreenHostileRects=Math.max(q.peakOnscreenHostileRects,hostiles.filter(onscreen).length);
        const player=playerRect();
        if(hostiles.some(e=>e.primitive==='zone' && (e.params.pullY||e.params.pullOppositeCharge)
            && e.collisionShapes?.some(s=>s.type==='rect' && s.x<player.x+player.width
                && s.x+s.width>player.x && s.y<player.y+player.height && s.y+s.height>player.y))) q.forceContactFrames++;
        if(!Object.values(player).every(Number.isFinite)
            || player.x<0 || player.y<0 || player.x+player.width>800 || player.y+player.height>600) {
            q.errors.add('Player outside arena after normal update');
            if(q.boundsSamples.length<8) q.boundsSamples.push({worldMs:g.worldTimeMs,
                afterMove:q.afterMove,afterUpdate:player,
                fields:hostiles.filter(e=>e.params.pullY||e.params.pullOppositeCharge)
                    .map(e=>({visual:e.visualKind,shape:e.zoneShape,pullY:e.params.pullY,
                        oppositePull:e.params.pullOppositeCharge,ageMs:e.ageMs}))});
        }
        if(g.boss?.attackState) q.bossPhases.add(g.boss.attackState.phaseIndex);
        q.peakHostiles=Math.max(q.peakHostiles,hostiles.length);
        q.peakThreat=Math.max(q.peakThreat,d.budget.reserved);
        q.peakWarnings=Math.max(q.peakWarnings,sources.reduce((sum,s)=>sum+(s.attackTelegraphs?.length??0),0));
        if(g.enemyProjectiles.some(e=>e.owner==='enemy'&&!e.hostileAttack)) q.errors.add('Legacy enemy projectile');
        if(hostiles.length>160 || d.budget.reserved>d.budget.limit) q.errors.add('Hostile budget exceeded');
        if(!Number.isSafeInteger(d.budget.reserved) || d.budget.reserved<0
            || reservationCosts.some(c=>!Number.isSafeInteger(c)||c<0)
            || reservationCosts.reduce((a,b)=>a+b,0)!==d.budget.reserved) q.errors.add('Invalid threat ledger');
        for(const s of sources) {
            if(![s.x,s.y,s.health].every(Number.isFinite)) q.errors.add('Invalid source geometry/health');
            if(s.attackState?.disabledReason) q.errors.add(s.attackProfileId+': '+s.attackState.disabledReason);
        }
        for(const e of hostiles) {
            if(![e.x,e.y,e.width,e.height,e.vx,e.vy,e.lifeMs].every(Number.isFinite)) q.errors.add('Invalid hostile geometry');
            q.sources.add(e.sourceId); q.profiles.add(e.profileId); q.counters.add(e.counterKind);
            if(e.sourceId===g.boss?.id) {
                q.bossAttacked=true; q.bossFirstReleaseMs??=g.worldTimeMs-q.startWorldMs;
            }
        }
        return result;
    };
    const renderer=g.renderer.hostileProjectileRenderer, oldWarning=renderer.drawTelegraph;
    renderer.drawTelegraph=function(...args) {
        q.inWarning=true;
        try { const drawn=oldWarning.apply(this,args); if(drawn) q.drawnWarnings++; return drawn; }
        finally { q.inWarning=false; }
    };
    const ctx=renderer.ctx, oldStroke=ctx.stroke;
    ctx.stroke=function(...args) {
        if(q.inWarning) q.maxWarningStroke=Math.max(q.maxWarningStroke,ctx.lineWidth);
        return oldStroke.apply(this,args);
    };
    return {sources:[...g.enemies,g.boss].filter(Boolean).map(s=>({id:s.id,profile:s.attackProfileId})),mode,level,initialEnemies:g.enemies.length};
}"""


def frozen_state(page):
    return page.evaluate("""() => {const g=pixelShootingAdventure; return {worldMs:g.worldTimeMs,
        player:{x:g.player.x,y:g.player.y}, enemies:g.enemies.map(e=>({id:e.id,x:e.x,y:e.y})),
        boss:g.boss?{x:g.boss.x,y:g.boss.y}:null,
        projectiles:g.enemyProjectiles.map(e=>({id:e.attackEntityId,x:e.x,y:e.y,lifeMs:e.lifeMs,ageMs:e.ageMs}))};} """)


def walk_at_top(page, predicate, leg=0):
    """Native diagonal input against the top edge; actual forces/AI stay enabled."""
    page.keyboard.down('ArrowUp')
    try:
        for _ in range(24):
            if page.evaluate('() => '+predicate): return leg
            key,boundary=[('ArrowRight','p.x>=700'),('ArrowLeft','p.x<=80')][leg%2]
            page.keyboard.down(key)
            try:
                page.wait_for_function('() => {const p=pixelShootingAdventure.player; return ('+predicate+') || ('+boundary+');}',timeout=20000)
            finally: page.keyboard.up(key)
            if page.evaluate('() => '+predicate): return leg
            leg+=1
        raise AssertionError('Top-edge route did not reach the required world time')
    finally: page.keyboard.up('ArrowUp')


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('url',nargs='?',default='http://127.0.0.1:49512/')
    parser.add_argument('--output',default='output/playwright/dense-battle')
    parser.add_argument('--level',type=int,choices=[c[0] for c in CASES],help='One authored encounter only.')
    parser.add_argument('--single',action='store_true',help='Desktop/normal only; combine with --level for a bounded CI smoke.')
    parser.add_argument('--top-edge',action='store_true',help='Native input along the top edge to exercise force containment.')
    args=parser.parse_args()
    origin=urlparse(args.url)
    if origin.hostname not in {'localhost','127.0.0.1','::1'}: parser.error('Only a local preview is allowed.')
    output=Path(args.output).resolve(); output.mkdir(parents=True,exist_ok=True)
    report={'kind':'authored-full-encounter-native-keyboard-muted-not-human-phone-or-performance-proof',
            'ok':False,'checks':[],'errors':[],'unexpectedRequests':[],'isolatedApiRequests':[],
            'audioSuppressed':True,'screenshots':[]}
    cases=[c for c in CASES if args.level is None or c[0]==args.level]
    viewports=[(1280,800,False)] if args.single else [(1280,800,False),(390,844,True),(844,390,True)]
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel='chrome',headless=True,args=['--mute-audio'])
        report['browserVersion']=browser.version
        try:
            for width,height,touch in viewports:
                for reduced in ([False] if args.single else [False,True]):
                    for level,mode,count in cases:
                        stem=f'{width}x{height}-{level}-{mode}-{"reduced" if reduced else "normal"}'+('-top-edge' if args.top_edge else '')
                        result={'case':stem,'viewport':[width,height],'touchLayoutEmulation':touch,'reduced':reduced,'ok':False}
                        context=browser.new_context(viewport={'width':width,'height':height},has_touch=touch,is_mobile=touch)
                        def isolate(route):
                            req=route.request; parsed=urlparse(req.url); item={'method':req.method,'path':parsed.path}
                            if parsed.netloc==origin.netloc and parsed.path.startswith('/api/'):
                                report['isolatedApiRequests'].append(item)
                                route.fulfill(status=503,content_type='application/json',body='{"error":"QA isolated"}')
                            elif parsed.netloc==origin.netloc and req.method=='GET': route.continue_()
                            else: report['unexpectedRequests'].append(item); route.abort()
                        context.route('**/*',isolate)
                        page=context.new_page(); page.on('pageerror',lambda error:report['errors'].append(str(error)))
                        try:
                            page.goto(args.url,wait_until='networkidle')
                            scripts=page.locator('script[src]').evaluate_all('(nodes)=>nodes.map(n=>n.src).sort()')
                            assert scripts and scripts==report.setdefault('clientScripts',scripts),'Entry missing/build changed'
                            page.locator('.advanced-entry > summary').click(); page.locator('#startNormalBtn').click()
                            page.wait_for_function("() => globalThis.pixelShootingAdventure?.state==='playing'")
                            result.update(page.evaluate(PREPARE,{'level':level,'mode':mode,'count':count,'reduced':reduced,'topEdge':args.top_edge}))
                            page.wait_for_function('() => pixelShootingAdventure.areGameplayControlsEnabled()')
                            page.locator('#gameCanvas').focus(); leg=0
                            for checkpoint in [4000,8000,12000]:
                                drive=walk_at_top if args.top_edge else walk_until
                                leg=drive(page,f'pixelShootingAdventure.worldTimeMs-__denseQA.startWorldMs>={checkpoint}',leg)
                                page.wait_for_function('() => !pixelShootingAdventure.hostileAttackDirector.playerWasMoving')
                                page.wait_for_function("""() => {const r=pixelShootingAdventure.renderer;
                                    const images=[...r.battlefieldBackgrounds.images.values(),...r.characterSprites.images.values()];
                                    return images.length>0 && images.every(i=>i.complete&&i.naturalWidth>0);} """)
                                name=f'{stem}-{checkpoint}.png'
                                page.evaluate('() => __denseQA.checkpoints.push(__denseQA.snapshot())')
                                page.screenshot(path=str(output/name),full_page=True); report['screenshots'].append(name)
                            before=frozen_state(page); page.wait_for_timeout(180)
                            assert frozen_state(page)==before,'Stopped input did not freeze the dense battlefield'
                            result.update(page.evaluate("""() => {const q=__denseQA,g=pixelShootingAdventure; return {
                                errors:[...q.errors],attackSources:q.sources.size,attackProfiles:[...q.profiles].sort(),
                                counterKinds:[...q.counters].sort(),peakEnemies:q.peakEnemies,peakHostiles:q.peakHostiles,
                                peakThreat:q.peakThreat,peakWarnings:q.peakWarnings,maxWarningStroke:q.maxWarningStroke,
                                drawnWarnings:q.drawnWarnings,frames:q.frames,worldMs:g.worldTimeMs-q.startWorldMs,
                                peakOnscreenEnemies:q.peakOnscreenEnemies,peakOnscreenHostileRects:q.peakOnscreenHostileRects,
                                boundsSamples:q.boundsSamples,checkpoints:q.checkpoints,
                                bossAttacked:q.bossAttacked,bossPhases:[...q.bossPhases],
                                bossFirstReleaseMs:q.bossFirstReleaseMs,forceContactFrames:q.forceContactFrames,
                                controlsEnabled:g.areGameplayControlsEnabled()};} """))
                            assert not result['errors'],result['errors']
                            assert result['peakEnemies']>=count and result['attackSources']>=3,'Insufficient simultaneous-source exercise'
                            assert result['peakHostiles']>=6 and result['drawnWarnings']>0,'Dense attack/warning coverage absent'
                            assert result['peakOnscreenEnemies']>=count//2,'Fewer than half the authored enemies entered the visible arena'
                            assert result['maxWarningStroke']<=4.01,'Warning strokes exceed the authored readability cap'
                            if level==55:
                                assert result['bossAttacked'] and 2 in result['bossPhases'],'Final boss phase/actual attack was not exercised'
                                if args.top_edge: assert result['forceContactFrames']>0,'Top-edge route never met a live pull field'
                            assert result['controlsEnabled'] and result['worldMs']>=12000
                            page.evaluate("""() => {const g=pixelShootingAdventure;
                                g.hostileAttackDirector.clear({sources:[...g.enemies,g.boss].filter(Boolean),projectiles:g.enemyProjectiles});} """)
                            assert page.evaluate('() => pixelShootingAdventure.hostileAttackDirector.budget.reserved')==0
                            result['ok']=True
                        except Exception as error: result['failure']=str(error)
                        finally:
                            context.close(); report['checks'].append(result)
                            print(json.dumps({'case':stem,'ok':result['ok'],'failure':result.get('failure'),
                                'peakHostiles':result.get('peakHostiles'),'warningStroke':result.get('maxWarningStroke')}),flush=True)
            expected=len(cases)*len(viewports)*(1 if args.single else 2)
            report['ok']=len(report['checks'])==expected and all(c['ok'] for c in report['checks']) and not report['errors'] and not report['unexpectedRequests']
        finally:
            browser.close(); (output/'report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
    print(json.dumps({'ok':report['ok'],'checks':len(report['checks']),'report':str(output/'report.json')}))
    if not report['ok']: raise SystemExit(1)


if __name__=='__main__': main()
