"""Verify every chapter 6–11 compound cast in the built game. Seeded encounters, not a playthrough."""
import argparse
import json
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright

PROFILES = [
    'memory_fry', 'recall_scribe', 'archive_maw', 'mnemosyne',
    'northstar_raider', 'southstar_dancer', 'binary_shard', 'fallen_star_twins',
    'fault_ram', 'gate_bastion', 'lattice_marksman', 'atlas_gatekeeper',
    'slag_runner', 'entropy_bladder', 'furnace_mender', 'vulcan_executor',
    'protocol_warden', 'protocol_seer', 'protocol_rewriter', 'null_vanguard',
    'null_knight', 'zero_cantor', 'whiteout_mimic', 'null_regent',
]
EXPECTED_COMPOUNDS = {
    ('recall_scribe', 'three_stops'), ('archive_maw', 'archive_route'), ('mnemosyne', 'mirror_tide'),
    ('northstar_raider', 'north_dive'), ('southstar_dancer', 'south_arc'),
    ('binary_shard', 'polar_split'), ('fallen_star_twins', 'crossing_stars'),
    ('fault_ram', 'ram_wall'), ('atlas_gatekeeper', 'gap_laser'),
    ('slag_runner', 'entropy_zigzag'), ('entropy_bladder', 'slag_bubble'),
    ('furnace_mender', 'overload_transfer'), ('vulcan_executor', 'pressure_lane'),
    ('vulcan_executor', 'overload_mix'), ('protocol_warden', 'guard_mode'),
    ('protocol_seer', 'intersection_scan'), ('protocol_rewriter', 'cadence_broadcast'),
    ('null_vanguard', 'echo_protocol'), ('null_knight', 'axis_break'),
    ('zero_cantor', 'silent_beats'), ('whiteout_mimic', 'thorn_anchor_echo'),
    ('whiteout_mimic', 'solar_memory_echo'), ('null_regent', 'gravity_gate_final'),
    ('null_regent', 'anchor_echo_final'), ('null_regent', 'memory_tide_final'),
}

PREPARE = """({level, profileId, patternId, reduced}) => {
    const g = pixelShootingAdventure;
    g.input.releaseVirtualControls();
    const encounter = [...g.enemies, g.boss].filter(Boolean);
    const source = encounter.find(s => s.attackProfileId === profileId);
    if (!source) throw Error('Encounter lacks ' + profileId);
    g.hostileAttackDirector.clear({sources:encounter, projectiles:g.enemyProjectiles});
    const allies = profileId === 'furnace_mender' ? encounter.filter(s => s !== source).slice(0,2) : [];
    if (profileId === 'furnace_mender' && allies.length !== 2) throw Error('Support scenario needs two real allies');
    g.enemies = source === g.boss ? [] : [source, ...allies];
    g.boss = source === g.boss ? source : null;
    const sources = [...g.enemies, g.boss].filter(Boolean);
    for (const s of sources) {
        delete s.attackState;
        s.familyAbilityEnabled = false;
        s.health = s.maxHealth * 0.25;
        s.attackSignals = {lastDamage:1, shieldAbsorbed:1};
        s.attackInitialDelayMs = s === source ? 0 : 1000000;
    }
    source.x = 600; source.y = 260;
    if (allies.length) allies[1].health = allies[1].maxHealth * 0.5;
    g.player.x = 170; g.player.y = 140;
    g.player.invulnerableMs = 1000000;
    g.playerProjectiles = []; g.gemsOnMap = [];
    g.visualSettings.reduceFlashes = reduced; g.visualSettings.reduceShake = true;
    g.visualSettings.reduceBackgroundMotion = reduced;
    const director = g.hostileAttackDirector;
    director.setBossMode(Boolean(g.boss));
    const frame = {sources, player:g.player, projectiles:g.enemyProjectiles, deltaMs:0,
        timeState:{playerAttackCount:1, actionPulseMs:1}};
    director.update(frame);
    const profile = director.profileLookup(source), state = source.attackState;
    const rotation = profile.phases[state.phaseIndex]?.rotation ?? profile.rotation;
    // Atlas deliberately refuses gap fire without its preceding moving gate.
    // Produce that prerequisite through its actual cast, movement and recovery.
    if (profileId === 'atlas_gatekeeper' && patternId === 'gap_laser') {
        state.rotationIndex = rotation.indexOf('advancing_gate'); state.cooldownMs = 0;
        director.update(frame);
        let prerequisiteSteps = 0;
        while (state.phase !== 'cooldown') {
            g.input.setVirtualMovement(1, prerequisiteSteps < 100 ? 0.5 : -0.5);
            g.update(16); prerequisiteSteps++;
            if (prerequisiteSteps > 1000) throw Error('Atlas gate prerequisite failed');
        }
        if (!g.enemyProjectiles.some(e=>e.hostileAttack && e.primitive==='wall' && e.sourceId===source.id))
            throw Error('Atlas gate expired before its follow-up');
    }
    state.rotationIndex = rotation.indexOf(patternId); state.cooldownMs = 0;
    if (state.rotationIndex < 0) throw Error('Pattern absent from final rotation');
    director.update(frame);
    if (state.phase !== 'telegraph' || state.patternId !== patternId) throw Error('Cast did not begin: '+JSON.stringify({
        profileId, patternId, phase:state.phase, cooldownMs:state.cooldownMs, reserved:director.budget.reserved,
        fullScreenCastId:director.budget.fullScreenCastId, live:g.enemyProjectiles.map(e=>({visual:e.visualKind,castId:e.castId,sourceId:e.sourceId}))}));
    const pattern = profile.patterns[patternId], castId = state.castId;
    const expectedHostId = allies[0]?.id ?? null;
    // The initially selected ally heals during windup while another becomes weaker.
    // A visible, already committed support attack must not silently change host.
    if (allies.length) {
        allies[0].health = allies[0].maxHealth;
        allies[1].health = allies[1].maxHealth * 0.1;
    }
    const seen = new Map();
    const result = {profileId, patternId, level, reduced, expected:pattern.actions.map(a => a.visualKind),
        seen:[], peakEntities:0, peakThreat:0, peakLiveDamage:0, controlsEnabled:false, simulatedWorldMs:0,
        supportIdentityLocked:expectedHostId !== null};
    const startWorldMs = g.worldTimeMs;
    const phaseTrace = [];
    let steps = 0;
    const step = () => {
        const waypoints = [[200,150],[600,150],[600,450],[200,450]];
        const destination = waypoints[Math.floor(steps / 100) % waypoints.length];
        // Exercise the real movement/time/director/physics/collision pipeline with virtual input.
        g.input.setVirtualMovement(Math.sign(destination[0]-g.player.x), Math.sign(destination[1]-g.player.y));
        if (!g.areGameplayControlsEnabled()) throw Error('Battle controls disabled');
        g.update(16); steps++;
        if (phaseTrace.at(-1)?.phase !== source.attackState.phase) phaseTrace.push({
            phase:source.attackState.phase, worldMs:g.worldTimeMs-startWorldMs,
            fired:[...source.attackState.firedActionIndexes],
            entities:g.enemyProjectiles.map(e=>({visual:e.visualKind,action:e.actionIndex})),
            sources:sources.map(s=>({id:s.id,profile:s.attackProfileId,x:s.x,y:s.y,health:s.health,maxHealth:s.maxHealth}))
        });
        const hostiles = g.enemyProjectiles.filter(e => e.hostileAttack);
        if (g.enemyProjectiles.some(e => e.owner === 'enemy' && !e.hostileAttack)) throw Error('Legacy projectile');
        if (hostiles.some(e => ![e.x,e.y,e.width,e.height,e.lifeMs,e.vx,e.vy].every(Number.isFinite)))
            throw Error('Non-finite entity');
        if (source.attackState.disabledReason) throw Error('Source disabled: '+source.attackState.disabledReason);
        const reserved = director.budget.reserved;
        const reservationCosts = [...director.budget.reservations.values()].map(r => r.cost);
        if (!Number.isSafeInteger(reserved) || reserved < 0
            || reservationCosts.some(cost => !Number.isSafeInteger(cost) || cost < 0)
            || reservationCosts.reduce((sum,cost) => sum+cost,0) !== reserved)
            throw Error('Invalid threat reservation ledger');
        const owned = hostiles.filter(e => e.castId === castId);
        for (const entity of owned) {
            if (expectedHostId !== null) {
                const hostId = entity.primitive === 'attachment' ? entity.hostId : entity.targetEntityId;
                if (hostId !== expectedHostId) throw Error('Support host changed after its windup began');
            }
            const expected = pattern.actions[entity.actionIndex]?.visualKind;
            if (entity.visualKind === expected && !seen.has(entity.actionIndex))
                seen.set(entity.actionIndex, {index:entity.actionIndex, visual:entity.visualKind,
                    primitive:entity.primitive, worldMs:g.worldTimeMs-startWorldMs});
        }
        result.peakEntities = Math.max(result.peakEntities, hostiles.length);
        result.peakThreat = Math.max(result.peakThreat, director.budget.reserved);
        const liveDamage = owned.reduce((sum,e) => sum + Math.max(0,e.damagePerHit) * Math.max(0,e.remainingHits),0);
        result.peakLiveDamage = Math.max(result.peakLiveDamage, liveDamage);
        if (hostiles.length > 160 || director.budget.reserved > director.budget.limit) throw Error('Budget exceeded');
        if (!Number.isFinite(liveDamage) || liveDamage > source.damage + 1e-7) throw Error('Live damage budget exceeded');
        // Stop only the next cycle after this cast has naturally finished recovery.
        if (source.attackState.phase === 'cooldown') source.attackState.cooldownMs = 1000000;
        if (steps > 2400) throw Error('Cast failed to finish: '+JSON.stringify({seen:[...seen.keys()], phase:source.attackState.phase, owned:owned.length, phaseTrace}));
        return owned;
    };
    while (seen.size < pattern.actions.length) step();
    const snapshot = g.getSnapshot();
    result.controlsEnabled = snapshot.controls.enabled && !g.paused;
    g.mobileControls.updateState(snapshot.controls); g.ui.updateHud(snapshot); g.renderer.render(snapshot);
    globalThis.__finishCombinationQA = () => {
        let owned;
        do { owned = step(); } while (g.enemyProjectiles.some(e=>e.hostileAttack) || source.attackState.phase !== 'cooldown');
        // Director reconciliation precedes physics cleanup in the production frame.
        // Allow its next normal pass to observe the final expired entity.
        step();
        result.seen = [...seen.values()].sort((a,b) => a.index-b.index);
        result.simulatedWorldMs = g.worldTimeMs-startWorldMs;
        result.remainingCastEntities = owned.length;
        result.reservedAfterExpiry = director.budget.reserved;
        if (director.budget.reserved !== 0) throw Error('Threat not returned after natural expiry');
        g.input.releaseVirtualControls();
        director.clear({sources, projectiles:g.enemyProjectiles});
        director.clear({sources, projectiles:g.enemyProjectiles});
        if (director.budget.reserved || g.enemyProjectiles.some(e => e.hostileAttack)) throw Error('Clear not idempotent');
        return result;
    };
    return {profileId, patternId, count:seen.size};
}"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('url', nargs='?', default='http://127.0.0.1:49512/')
    parser.add_argument('--output', default='output/playwright/hostile-combinations')
    parser.add_argument('--pattern', help='One pattern for local diagnosis; default audits all 25.')
    args = parser.parse_args()
    origin = urlparse(args.url)
    if origin.hostname not in {'localhost', '127.0.0.1', '::1'}:
        parser.error('Only a local preview is allowed.')
    output = Path(args.output).resolve()
    output.mkdir(parents=True, exist_ok=True)
    report = {'kind':'seeded-compound-cast-lifecycle-not-natural-playthrough-or-design-semantic-proof',
              'ok':False, 'checks':[], 'errors':[], 'unexpectedRequests':[], 'isolatedApiRequests':[]}
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome', headless=True)
        report['browserVersion'] = browser.version
        try:
            for width, height, touch in [(1280,800,False), (390,844,True), (844,390,True)]:
                context = browser.new_context(viewport={'width':width, 'height':height},
                                              has_touch=touch, is_mobile=touch, device_scale_factor=1)

                def isolate(route):
                    request = route.request
                    parsed = urlparse(request.url)
                    item = {'method':request.method, 'path':parsed.path}
                    if parsed.netloc == origin.netloc and parsed.path.startswith('/api/'):
                        report['isolatedApiRequests'].append(item)
                        route.fulfill(status=503, content_type='application/json', body='{"error":"QA isolated"}')
                    elif parsed.netloc == origin.netloc and request.method == 'GET':
                        route.continue_()
                    else:
                        report['unexpectedRequests'].append(item)
                        route.abort()

                context.route('**/*', isolate)
                page = context.new_page()
                page.on('pageerror', lambda error: report['errors'].append(str(error)))
                try:
                    page.goto(args.url, wait_until='networkidle')
                    client_scripts = page.locator('script[src]').evaluate_all('(nodes) => nodes.map(n=>n.src).sort()')
                    assert client_scripts, 'No client entry script observed.'
                    assert client_scripts == report.setdefault('clientScripts', client_scripts), 'Build changed during QA.'
                    page.locator('.advanced-entry > summary').click()
                    page.locator('#startNormalBtn').click()
                    page.wait_for_function("() => globalThis.pixelShootingAdventure?.areGameplayControlsEnabled()")
                    page.evaluate('() => { pixelShootingAdventure.frame = () => {}; }')
                    cases = page.evaluate("""ids => ids.flatMap((id,index) => {
                        const profile = pixelShootingAdventure.hostileAttackDirector.profileLookup(id);
                        return Object.values(profile.patterns).filter(p=>p.actions.length>1).map(p=>({
                            // Each chapter's elite room opens with all three minion families.
                            profileId:id, patternId:p.id, level:(profile.boss ? 30 : 29)+Math.floor(index/4)*5
                        }));
                    })""", PROFILES)
                    actual = {(case['profileId'], case['patternId']) for case in cases}
                    assert actual == EXPECTED_COMPOUNDS and len(cases) == len(EXPECTED_COMPOUNDS), (
                        'Compound inventory changed: missing=' + str(EXPECTED_COMPOUNDS-actual)
                        + ', extra=' + str(actual-EXPECTED_COMPOUNDS))
                    if args.pattern:
                        cases = [case for case in cases if case['patternId'] == args.pattern]
                        assert cases, 'Pattern not in compound inventory.'
                    for case in cases:
                        for reduced in [False, True]:
                            stem = f'{width}x{height}-{case["profileId"]}-{case["patternId"]}-{"reduced" if reduced else "normal"}'
                            report['activeCase'] = stem
                            page.evaluate('level => { const g=pixelShootingAdventure; g.level=level; g.spawnLevel(); }', case['level'])
                            page.wait_for_function('() => pixelShootingAdventure.areGameplayControlsEnabled()')
                            page.evaluate(PREPARE, {**case, 'reduced':reduced})
                            # Seeded chapter changes request lazy artwork; RAF is deliberately held.
                            # Wait for those requests and redraw the same world state before capturing.
                            page.wait_for_function("""() => {
                                const r=pixelShootingAdventure.renderer;
                                const images=[...r.battlefieldBackgrounds.images.values(),...r.characterSprites.images.values()];
                                return images.length > 0 && images.every(image=>image.complete && image.naturalWidth>0);
                            }""")
                            page.evaluate('() => { const g=pixelShootingAdventure; g.renderer.render(g.getSnapshot()); }')
                            page.screenshot(path=str(output / f'{stem}.png'), full_page=True)
                            result = page.evaluate('() => globalThis.__finishCombinationQA()')
                            assert result['controlsEnabled']
                            assert [item['visual'] for item in result['seen']] == result['expected']
                            report['checks'].append({**result, 'viewport':[width,height], 'touchEmulation':touch})
                            print(json.dumps({'case':stem, 'ok':True}), flush=True)
                finally:
                    context.close()
            assert not report['errors'] and not report['unexpectedRequests']
            assert len(report['checks']) == (6 if args.pattern else 150)
            report['ok'] = True
        except Exception as error:
            report['failure'] = str(error)
            raise
        finally:
            browser.close()
            (output / 'report.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps({'ok':report['ok'], 'checks':len(report['checks']), 'report':str(output/'report.json')}))


if __name__ == '__main__':
    main()
