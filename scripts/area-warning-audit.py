"""Local built-game area/charge warning QA; seeded encounters, not a human campaign playthrough."""
import argparse
import json
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright


CASES = [(3, 'thorn_hound', 'leap_sprout'), (8, 'bark_colossus', 'growth_rings'),
         (18, 'heat_auditor', 'tax_ring'), (28, 'archive_maw', 'archive_route'),
         (35, 'fallen_star_twins', 'north_tide'), (38, 'fault_ram', 'ram_wall'),
         (43, 'slag_runner', 'entropy_zigzag'), (53, 'zero_cantor', 'silent_beats')]
WALL_CASES = [(5, 'rhythm_gatekeeper', 'thorn_wall'), (20, 'helion', 'debt_clear'),
              (38, 'fault_ram', 'ram_wall'), (38, 'gate_bastion', 'three_gates'),
              (40, 'atlas_gatekeeper', 'advancing_gate'), (40, 'atlas_gatekeeper', 'return_gate'),
              (50, 'null_vanguard', 'gate_protocol'), (55, 'null_regent', 'gravity_gate_final')]
SEMANTIC_CASES = [(35, 'fallen_star_twins', 'north_tide'), (35, 'fallen_star_twins', 'south_tide'),
                  (55, 'null_regent', 'gravity_gate_final'), (30, 'mnemosyne', 'mirror_tide'),
                  (53, 'whiteout_mimic', 'solar_memory_echo'), (55, 'null_regent', 'memory_tide_final')]


def check_area_semantics(page, output, stem):
    pending = page.evaluate("""() => {
        const qa = __areaWarningQA;
        qa.semanticAction = qa.pattern.actions.find(a => ['half_field','ordered_lanes','lane'].includes(a.params.shape));
        qa.semanticActionIndex = qa.pattern.actions.indexOf(qa.semanticAction);
        return {patternId:qa.pattern.id, params:qa.semanticAction.params, axisDirection:qa.axisDirection,
            history:structuredClone(qa.source.attackState.history),
            warnings:structuredClone(qa.source.attackTelegraphs.filter(w => w.actionIndex === qa.semanticActionIndex))};
    }""")
    params = pending['params']
    ordered = params['shape'] == 'ordered_lanes'
    axis = params['shape'] == 'lane'
    if axis:
        # Independent oracle for the fixture's final windup origin (430, 325).
        expected = [[{'type': 'rect', 'x': 0, 'y': 265, 'width': 800, 'height': 120}]] if pending['axisDirection'] in {'left', 'right'} else [
            [{'type': 'rect', 'x': 370, 'y': 0, 'width': 120, 'height': 600}]]
    elif ordered:
        expected = [[{'type': 'rect', 'x': 0, 'y': max(0, point['y'] - params['radius']), 'width': 800,
                      'height': min(600, point['y'] + params['radius']) - max(0, point['y'] - params['radius'])}]
                    for point in pending['history']]
        assert len(expected) == 3
    else:
        expected = [[{'type': 'rect', 'x': 0, 'y': 300 if pending['patternId'] == 'south_tide' else 0,
                      'width': 800, 'height': 300}]]
    page.screenshot(path=str(output / f'{stem}-cast.png'))
    assert [w['shapes'] for w in pending['warnings']] == expected, 'Cast does not warn the designed half/lanes'
    placed = page.evaluate("""() => {
        const g = pixelShootingAdventure, qa = __areaWarningQA;
        g.hostileAttackDirector.update({...qa.frame, deltaMs:1});
        const charge = g.enemyProjectiles.find(e => e.visualKind === 'null_axis_cut');
        qa.releasedCharge = charge ? {vx:charge.vx,vy:charge.vy} : null;
        const readZones = () => g.enemyProjectiles.filter(e => e.zoneShape === qa.semanticAction.params.shape);
        let steps = 0;
        while (!readZones().length && steps++ < 100) { g.time.queueActionTime(16); g.update(16); }
        qa.zones = readZones();
        if (!qa.zones.length) throw Error('No semantic zones were released');
        qa.elapsed = qa.zones[0].ageMs;
        globalThis.__readSemanticQA = () => {
            const r = g.renderer.hostileProjectileRenderer, ctx = g.renderer.ctx;
            const originals = Object.fromEntries(['stroke','fill','strokeRect','fillRect'].map(k => [k,ctx[k]]));
            const nativeWarning = r.drawTelegraph, nativeAttack = r.drawAttack;
            const warnings = qa.zones.map(z => z.attackTelegraph).filter(Boolean), strokes = [], fills = [];
            const seenWarnings = new Set(), seenAttacks = new Set();
            let tracing = null;
            for (const key of Object.keys(originals)) ctx[key] = function(...args) {
                if (tracing) {
                    const entry = {phase:tracing,method:key,args,width:this.lineWidth,shadow:this.shadowBlur,
                        color:key.startsWith('fill') ? this.fillStyle : this.strokeStyle,
                        pattern:key.startsWith('fill') && typeof this.fillStyle !== 'string', alpha:this.globalAlpha};
                    (key.startsWith('fill') ? fills : strokes).push(entry);
                }
                return originals[key].apply(this,args);
            };
            r.drawTelegraph = function(w,...args) {
                tracing = warnings.includes(w) ? 'warning' : null;
                try { const result = nativeWarning.call(this,w,...args);
                    if (tracing && result) seenWarnings.add(w); return result;
                } finally { tracing = null; }
            };
            r.drawAttack = function(e,...args) {
                tracing = qa.zones.includes(e) ? 'active' : null;
                try { const result = nativeAttack.call(this,e,...args);
                    if (tracing && result) seenAttacks.add(e); return result;
                } finally { tracing = null; }
            };
            try { __renderCombatQA(); }
            finally { Object.assign(ctx,originals); r.drawTelegraph=nativeWarning; r.drawAttack=nativeAttack; }
            return {elapsed:qa.elapsed, renderedWarnings:seenWarnings.size,renderedAttacks:seenAttacks.size,strokes,fills,
                releasedCharge:qa.releasedCharge, liveCharges:g.enemyProjectiles.filter(e=>e.primitive==='charge').length,
                zones:qa.zones.map(z => ({ageMs:z.ageMs,pulseOffsetMs:z.pulseOffsetMs,damage:z.damage,
                    remainingHits:z.remainingHits,collides:z.collides,expired:z.expired===true,
                    present:g.enemyProjectiles.includes(z),shapes:structuredClone(z.collisionShapes),
                    warning:structuredClone(z.attackTelegraph)})),
                controls:{paused:g.paused,enabled:g.areGameplayControlsEnabled(),
                    coarse:matchMedia('(any-pointer: coarse)').matches,
                    fireVisible:document.querySelector('[data-input-code="Space"]').getClientRects().length>0},
                threatReserved:g.hostileAttackDirector.budget.reserved,threatLimit:g.hostileAttackDirector.budget.limit};
        };
        return __readSemanticQA();
    }""")
    assert len(placed['zones']) == len(expected)
    assert [z['warning']['shapes'] for z in placed['zones']] == expected
    assert placed['renderedWarnings'] == len(expected) and placed['renderedAttacks'] == 0
    if axis:
        vectors = {'right': (430, 0), 'left': (-430, 0), 'down': (0, 430), 'up': (0, -430)}
        vx, vy = vectors[pending['axisDirection']]
        assert abs(placed['releasedCharge']['vx'] - vx) < 1e-9
        assert abs(placed['releasedCharge']['vy'] - vy) < 1e-9
    beat = params['pulseMs']
    if ordered:
        assert [z['pulseOffsetMs'] for z in placed['zones']] == [beat, beat * 2, beat * 3]
    page.screenshot(path=str(output / f'{stem}-arming.png'))
    samples = [placed]
    ages = [beat - 1, beat, beat * 2 - 1, beat * 2, beat * 3 - 1, beat * 3, beat * 4 - 1, beat * 4] if ordered else [beat - 1, beat]
    if axis:
        ages += [params['activeMs'] - 1, params['activeMs']]
    for age in ages:
        sample = page.evaluate("""age => {
            const g = pixelShootingAdventure, qa = __areaWarningQA;
            while (qa.elapsed < age) {
                const step = Math.min(16,age-qa.elapsed);
                g.time.queueActionTime(step); g.update(step); qa.elapsed += step;
            }
            return __readSemanticQA();
        }""", age)
        active_index = age // beat - 1 if ordered else (0 if age >= beat else -1)
        expected_active = [active_index] if 0 <= active_index < len(expected) else []
        if axis:
            expected_active = [0] if beat <= age < params['activeMs'] else []
            assert sample['liveCharges'] == 0, 'the floor must outlive its preceding charge'
        assert [i for i, z in enumerate(sample['zones']) if z['collides'] and not z['expired'] and z['present']] == expected_active
        assert sample['renderedAttacks'] == len(expected_active)
        for i in expected_active:
            assert sample['zones'][i]['shapes'] == expected[i]
            assert sample['zones'][i]['warning'] is None and sample['zones'][i]['damage'] > 0
        if ordered:
            assert sample['renderedWarnings'] == sum(age < (i + 1) * beat for i in range(3))
        if age % beat == 0 and expected_active:
            page.screenshot(path=str(output / f'{stem}-active-{active_index + 1}.png'))
        samples.append(sample)
    for sample in samples:
        assert not sample['controls']['paused'] and sample['controls']['enabled']
        assert sample['controls']['fireVisible'] == sample['controls']['coarse']
        assert sample['threatReserved'] <= sample['threatLimit']
        assert all(s['width'] <= 4 and s['shadow'] == 0 for s in sample['strokes'])
        assert all(f['pattern'] or (f['phase'] == 'warning' and f['color'] == '#b86cff' and 0 < f['alpha'] < 0.14)
                   or (f['phase'] == 'active' and f['color'] == 'rgba(184, 108, 255, 0.18)'
                       and f['alpha'] == 0.24) for f in sample['fills'])
        assert sum(f['phase'] == 'warning' and not f['pattern'] for f in sample['fills']) >= sample['renderedWarnings']
        assert sum(f['phase'] == 'active' and not f['pattern'] for f in sample['fills']) >= sample['renderedAttacks']
    return {'pending': pending, 'expectedShapes': expected, 'samples': samples}


def check_wall_cast(page, output, stem):
    pending = page.evaluate("""() => {
        const g = pixelShootingAdventure, qa = __areaWarningQA;
        qa.wallActionIndex = qa.pattern.actions.findIndex(action => action.primitive === 'wall');
        const action = qa.pattern.actions[qa.wallActionIndex];
        if (action.atMs > 0) {
            g.hostileAttackDirector.update({...qa.frame, deltaMs:1});
            qa.source.x += 25;
            g.hostileAttackDirector.update({...qa.frame, deltaMs:action.atMs-1});
        }
        const warnings = qa.source.attackTelegraphs.filter(w => w.actionIndex === qa.wallActionIndex);
        const renderer = g.renderer.hostileProjectileRenderer, native = renderer.drawTelegraph;
        const ctx = g.renderer.ctx, original = Object.fromEntries(
            ['beginPath','moveTo','lineTo','stroke','fill'].map(key => [key,ctx[key]]));
        const seen = new Set(), strokes = [], fills = [];
        let tracing = false, path = [];
        ctx.beginPath = function(...args) { path = []; return original.beginPath.apply(this,args); };
        for (const key of ['moveTo','lineTo']) ctx[key] = function(x,y,...args) {
            if (tracing) path.push({x,y}); return original[key].call(this,x,y,...args);
        };
        ctx.stroke = function(...args) {
            if (tracing) strokes.push({width:this.lineWidth,shadow:this.shadowBlur,
                color:this.strokeStyle,path:structuredClone(path)});
            return original.stroke.apply(this,args);
        };
        ctx.fill = function(...args) {
            if (tracing) fills.push(this.fillStyle); return original.fill.apply(this,args);
        };
        renderer.drawTelegraph = function(w, ...args) {
            tracing = warnings.includes(w);
            try { const result = native.call(this,w,...args);
                if (tracing && result) seen.add(w); return result;
            } finally { tracing = false; }
        };
        try { __renderCombatQA(); }
        finally { renderer.drawTelegraph = native; Object.assign(ctx,original); }
        const canvas = g.renderer.canvas.getBoundingClientRect();
        const overlays = [...document.querySelectorAll(
            '.hud, .battle-guidance > *, #messageLine, .mobile-stick, .mobile-control-button')]
            .flatMap(e => {
                let rects = [e.getBoundingClientRect()];
                if (e.matches('#rankedRunStatus, #quickProgress')) {
                    const range = document.createRange(); range.selectNodeContents(e);
                    rects = [...range.getClientRects()];
                }
                return rects.map(rect => ({element:e.id || e.className,rect}));
            })
            .filter(({rect:r}) => r.width > 0 && r.height > 0)
            .map(({element,rect:r}) => ({element,left:r.left,top:r.top,right:r.right,bottom:r.bottom}));
        const cues = strokes.filter(s => s.color !== '#07131d' && s.path.length === 3)
            .map(s => ({points:s.path,screen:s.path.map(p => ({x:canvas.left+p.x/800*canvas.width,
                y:canvas.top+p.y/600*canvas.height}))}));
        qa.wallWarnings = structuredClone(warnings);
        return {warnings:qa.wallWarnings, rendered:seen.size, strokes, fills, cues, overlays,
            canvas:{left:canvas.left,top:canvas.top,width:canvas.width,height:canvas.height},
            delayMs:action.atMs, controls:{paused:g.paused,enabled:g.areGameplayControlsEnabled(),
                coarse:matchMedia('(any-pointer: coarse)').matches,
                fireVisible:document.querySelector('[data-input-code="Space"]').getClientRects().length > 0}};
    }""")
    assert pending['warnings'] and pending['rendered'] == len(pending['warnings'])
    assert not pending['controls']['paused'] and pending['controls']['enabled']
    assert pending['controls']['fireVisible'] == pending['controls']['coarse']
    assert pending['strokes'] and all(s['width'] <= 4 and s['shadow'] == 0 for s in pending['strokes'])
    assert any(s['color'] == '#07131d' for s in pending['strokes'])
    assert len(pending['fills']) >= sum(len(w.get('shapes', [])) for w in pending['warnings'])
    page.locator('#gameCanvas').screenshot(path=str(output / f'{stem}-pending.png'))
    page.screenshot(path=str(output / f'{stem}-page.png'))
    expected_cues = sum(len(w.get('entryCue', {}).get('paths', []))
                        for w in pending['warnings'] if w.get('entryCue'))
    if len(pending['cues']) != expected_cues:
        (output / f'{stem}-failure.json').write_text(
            json.dumps(pending, ensure_ascii=False, indent=2), encoding='utf-8')
    assert len(pending['cues']) == expected_cues, f'{stem}: {len(pending["cues"])}/{expected_cues} entry cues visible'
    for cue in pending['cues']:
        left, right = min(p['x'] for p in cue['screen'])-2, max(p['x'] for p in cue['screen'])+2
        top, bottom = min(p['y'] for p in cue['screen'])-2, max(p['y'] for p in cue['screen'])+2
        assert all(right <= r['left'] or left >= r['right'] or bottom <= r['top'] or top >= r['bottom']
                   for r in pending['overlays']), f'Entry cue hidden by combat UI: {stem} {cue}'
    released = page.evaluate("""() => {
        const g = pixelShootingAdventure, qa = __areaWarningQA;
        g.hostileAttackDirector.update({...qa.frame, deltaMs:1});
        const walls = g.enemyProjectiles.filter(e => e.primitive === 'wall');
        qa.walls = walls;
        if (walls.length !== qa.wallWarnings.length) throw Error('Wall count differs from its warning');
        walls.forEach((wall,index) => {
            if (JSON.stringify(wall.collisionShapes) !== JSON.stringify(qa.wallWarnings[index].shapes))
                throw Error('Actual wall spawn differs from its last visible warning');
        });
        qa.readWalls = () => walls.map(w => ({x:w.x,y:w.y,width:w.width,height:w.height,
            direction:w.direction,speed:w.speed,ageMs:w.ageMs,lifeMs:w.lifeMs,gapCenter:w.gapCenter,
            gapSize:w.gapSize,attached:w.attachedToSource,expired:w.expired===true,
            present:g.enemyProjectiles.includes(w),collides:w.collides,shapes:structuredClone(w.collisionShapes)}));
        __renderCombatQA();
        return {walls:qa.readWalls(), sourceWarnings:structuredClone(qa.source.attackTelegraphs)};
    }""")
    assert not any(w['kind'] == 'wall' for w in released['sourceWarnings'])
    for index, wall in enumerate(released['walls']):
        assert wall['present'] and wall['collides'] and not wall['expired']
        warning = pending['warnings'][index]
        assert warning['safeGap'] == wall['gapSize'] and warning['direction'] == wall['direction']
        if not wall['attached']:
            assert warning['entryCue']['paths']
            horizontal = wall['direction'] in {'left', 'right'}
            for path in warning['entryCue']['paths']:
                for point in path:
                    assert 0 <= point['x'] <= 800 and 0 <= point['y'] <= 600
                    cross = point['y'] if horizontal else point['x']
                    assert cross <= wall['gapCenter'] - wall['gapSize']/2 or cross >= wall['gapCenter'] + wall['gapSize']/2
    page.locator('#gameCanvas').screenshot(path=str(output / f'{stem}-release.png'))
    entered = page.evaluate("""() => {
        const g = pixelShootingAdventure, qa = __areaWarningQA;
        const travelMs = Math.max(480,...qa.walls.map(w => {
            if (w.attachedToSource) return 480;
            const horizontal = w.direction === 'left' || w.direction === 'right';
            const pos = horizontal ? w.x : w.y, extent = horizontal ? 800 : 600;
            const distance = pos < 0 ? -pos : pos + w.thickness - extent;
            return Math.ceil(distance / w.speed * 1000) + 100;
        }));
        if (travelMs > 2200) throw Error('Unexpected wall entry duration');
        for (let elapsed = 0; elapsed < travelMs;) {
            const step = Math.min(16,travelMs-elapsed);
            g.time.queueActionTime(step); g.update(step); elapsed += step;
        }
        __renderCombatQA();
        return {travelMs, walls:qa.readWalls(), threatReserved:g.hostileAttackDirector.budget.reserved,
            threatLimit:g.hostileAttackDirector.budget.limit};
    }""")
    assert entered['threatReserved'] <= entered['threatLimit']
    for before, after in zip(released['walls'], entered['walls']):
        assert after['present'] and after['collides'] and not after['expired']
        assert after['gapCenter'] == before['gapCenter'] and after['gapSize'] == before['gapSize']
        if not before['attached']:
            horizontal = before['direction'] in {'left', 'right'}
            axis, extent = ('x', 800) if horizontal else ('y', 600)
            thickness = before['width'] if horizontal else before['height']
            sign = -1 if before['direction'] in {'left', 'up'} else 1
            assert abs(after[axis] - before[axis] - sign * before['speed'] * entered['travelMs']/1000) < 0.001
            assert 0 <= after[axis] and after[axis] + thickness <= extent
    page.locator('#gameCanvas').screenshot(path=str(output / f'{stem}-entered.png'))
    return {'pending': pending, 'released': released, 'entered': entered}


def check_wall_following_cast(page, output, stem):
    placed = page.evaluate("""() => {
        const g = pixelShootingAdventure, qa = __areaWarningQA;
        g.hostileAttackDirector.update({...qa.frame, deltaMs:1});
        // Seed the final delayed-release boundary; subsequent movement is the real game update.
        g.hostileAttackDirector.update({...qa.frame, deltaMs:239});
        const warning = structuredClone(qa.source.attackTelegraphs.find(w => w.actionIndex === 1));
        if (!warning?.points || warning.counterKind !== 'dodge') throw Error('Missing push warning');
        g.hostileAttackDirector.update({...qa.frame, deltaMs:1});
        const wall = g.enemyProjectiles.find(e => e.primitive === 'wall');
        const charge = g.enemyProjectiles.find(e => e.primitive === 'charge');
        if (!wall || !charge) throw Error('The actual encounter did not release both wall and body');
        if (Math.hypot(charge.x + charge.width/2 - warning.points[0].x,
            charge.y + charge.height/2 - warning.points[0].y) > 0.001)
            throw Error('Push origin differs from its last warning');
        if (charge.width !== warning.dangerWidth) throw Error('Push warning width differs from damage');
        qa.wall = wall; qa.charge = charge; qa.wallStart = {x:wall.x,y:wall.y}; qa.pushWarning = warning;
        qa.readPush = () => ({wall:{x:wall.x,y:wall.y,ageMs:wall.ageMs,speed:wall.speed,
                width:wall.width,gapCenter:wall.gapCenter,gapSize:wall.gapSize},
            charge:{x:charge.x,y:charge.y,width:charge.width,height:charge.height,
                ageMs:charge.ageMs,lifeMs:charge.lifeMs,expired:charge.expired === true,
                present:g.enemyProjectiles.includes(charge),collides:charge.collides,
                shapes:structuredClone(charge.collisionShapes)},
            sourceCenter:{x:qa.source.x+qa.source.width/2,y:qa.source.y+qa.source.height/2},
            warnings:structuredClone(qa.source.attackTelegraphs),
            threatReserved:g.hostileAttackDirector.budget.reserved,
            threatLimit:g.hostileAttackDirector.budget.limit});
        g.time.queueActionTime(16); g.update(16); __renderCombatQA();
        return {warning, wallStart:qa.wallStart, playerWidth:g.player.width, ...qa.readPush()};
    }""")
    charge, wall = placed['charge'], placed['wall']
    assert charge['present'] and charge['collides'] and not charge['expired']
    assert charge['shapes'] and charge['ageMs'] == 16
    assert abs(placed['sourceCenter']['x'] - charge['x'] - charge['width'] / 2) < 0.001
    assert abs(placed['sourceCenter']['y'] - charge['y'] - charge['height'] / 2) < 0.001
    assert abs(wall['x'] - placed['wallStart']['x'] + 350 * 0.016) < 0.001
    assert charge['x'] - wall['x'] - wall['width'] >= placed['playerWidth']
    assert wall['gapSize'] >= placed['playerWidth']
    assert not placed['warnings']
    page.locator('#gameCanvas').screenshot(path=str(output / f'{stem}-arming.png'))
    active = page.evaluate("""() => {
        const g = pixelShootingAdventure, qa = __areaWarningQA;
        let steps = 0;
        while (qa.charge.ageMs < 700 && steps++ < 100) {
            const step = Math.min(16,700-qa.charge.ageMs);
            g.time.queueActionTime(step); g.update(step);
            if (qa.charge.expired || !g.enemyProjectiles.includes(qa.charge))
                throw Error('The real game update dropped the push before its lifetime');
            if (Math.hypot(qa.source.x+qa.source.width/2-qa.charge.x-qa.charge.width/2,
                qa.source.y+qa.source.height/2-qa.charge.y-qa.charge.height/2) > 0.001)
                throw Error('The visible source left the damaging body');
        }
        if (qa.charge.ageMs !== 700) throw Error('The real game did not advance the push');
        __renderCombatQA();
        return {steps,...qa.readPush()};
    }""")
    assert active['charge']['lifeMs'] == 20 and active['charge']['collides']
    assert abs(active['wall']['x'] - placed['wallStart']['x'] + 350 * 0.7) < 0.001
    assert active['threatReserved'] <= active['threatLimit']
    page.locator('#gameCanvas').screenshot(path=str(output / f'{stem}-active.png'))
    finished = page.evaluate("""() => {
        const g = pixelShootingAdventure;
        g.time.queueActionTime(50); g.update(50);
        return __areaWarningQA.readPush();
    }""")
    endpoint = placed['warning']['points'][-1]
    assert finished['charge']['expired'] and not finished['charge']['present']
    assert finished['charge']['ageMs'] == 720
    assert abs(finished['wall']['x'] - placed['wallStart']['x'] + 350 * 0.72 + 105 * 0.03) < 0.001
    assert abs(finished['sourceCenter']['x'] - endpoint['x']) < 0.001
    assert abs(finished['sourceCenter']['y'] - endpoint['y']) < 0.001
    return {'placed': placed, 'active': active, 'finished': finished}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('url', nargs='?', default='http://127.0.0.1:49511/')
    parser.add_argument('--output')
    suite = parser.add_mutually_exclusive_group()
    suite.add_argument('--walls', action='store_true', help='Audit all authored wall actions and visible entry cues.')
    suite.add_argument('--semantics', action='store_true', help='Audit north/south halves and all three ordered history lanes.')
    suite.add_argument('--axis', action='store_true', help='Audit all four axis-cut directions and their delayed return lanes.')
    parser.add_argument('--touch', action='store_true', help='Use portrait/landscape touch emulation, not real phone hardware.')
    parser.add_argument('--pattern', help='Narrow a local reproduction to one authored pattern.')
    parser.add_argument('--viewport', choices=['1280x800', '390x844', '844x390'], help='Narrow a local reproduction to one viewport.')
    args = parser.parse_args()
    if urlparse(args.url).hostname not in {'127.0.0.1', 'localhost', '::1'}:
        parser.error('Only a local preview is allowed.')
    cases = WALL_CASES if args.walls else SEMANTIC_CASES if args.semantics else CASES
    if args.axis:
        cases = [(53, 'null_knight', 'axis_break', direction) for direction in ['right', 'down', 'left', 'up']]
    if args.pattern:
        cases = [case for case in cases if case[2] == args.pattern]
        if not cases:
            parser.error('Pattern is not in the selected audit suite.')
    default_output = 'output/playwright/wall-warnings' if args.walls else 'output/playwright/area-warnings'
    if args.semantics:
        default_output = 'output/playwright/area-semantics'
    if args.axis:
        default_output = 'output/playwright/axis-warnings'
    output = Path(args.output or (default_output + ('-touch' if args.touch else ''))).resolve()
    output.mkdir(parents=True, exist_ok=True)
    report = {'kind': 'seeded-built-game-casts-with-real-update-not-full-playthrough',
              'inputMode': 'touch-emulation' if args.touch else 'mouse-keyboard',
              'contexts': [], 'checks': [], 'errors': [], 'isolatedApiRequests': [], 'ok': False}
    viewports = [(390, 844), (844, 390)] if args.touch else [(1280, 800), (390, 844), (844, 390)]
    if args.viewport:
        viewports = [tuple(map(int, args.viewport.split('x')))]
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel='chrome', headless=True)
        report['browserVersion'] = browser.version
        try:
            for width, height in viewports:
                context = browser.new_context(viewport={'width': width, 'height': height},
                                              has_touch=args.touch, is_mobile=args.touch, device_scale_factor=1)

                def isolate(route):
                    report['isolatedApiRequests'].append({'method': route.request.method,
                                                         'path': urlparse(route.request.url).path})
                    route.fulfill(status=503, content_type='application/json', body='{"error":"QA isolated"}')

                context.route('**/api/**', isolate)
                page = context.new_page()
                page.on('pageerror', lambda error: report['errors'].append(str(error)))
                try:
                    page.goto(args.url, wait_until='networkidle')
                    # Verified from the rendered entry DOM after networkidle.
                    if not page.locator('.advanced-entry').evaluate('(e) => e.open'):
                        control = page.locator('.advanced-entry > summary')
                        control.tap() if args.touch else control.click()
                    control = page.locator('#startNormalBtn')
                    control.tap() if args.touch else control.click()
                    page.wait_for_function("() => globalThis.pixelShootingAdventure?.state === 'playing'")
                    page.wait_for_function('() => pixelShootingAdventure.areGameplayControlsEnabled()')
                    if args.touch:
                        page.wait_for_function("() => document.getElementById('gameShell').dataset.mobileControls === 'true'")
                    environment = page.evaluate("""() => ({touchPoints:navigator.maxTouchPoints,
                        coarse:matchMedia('(any-pointer: coarse)').matches,
                        mobileControls:document.getElementById('gameShell').dataset.mobileControls})""")
                    assert environment['coarse'] == args.touch
                    report['contexts'].append({'viewport': [width, height], **environment})
                    page.evaluate("""() => {
                        const g = pixelShootingAdventure;
                        // Hold only the scheduled game frame at its entry boundary. Keep
                        // playing/paused/control state and all update/render/UI methods real.
                        g.frame = () => {};
                        globalThis.__renderCombatQA = () => {
                            const snapshot = g.getSnapshot();
                            if (g.paused || !snapshot.controls.enabled) throw Error('QA disabled actual battle controls');
                            g.mobileControls.updateState(snapshot.controls);
                            g.ui.updateHud(snapshot);
                            g.renderer.render(snapshot);
                        };
                    }""")
                    for level, profile_id, pattern_id, *variant in cases:
                        axis_direction = variant[0] if variant else None
                        for reduced in [False, True]:
                            stem = f'{width}x{height}-{pattern_id}-{"reduced" if reduced else "normal"}'
                            if axis_direction:
                                stem += f'-{axis_direction}'
                            report['activeCase'] = stem
                            warning = page.evaluate("""({level, profileId, patternId, reduced, axisDirection}) => {
                                const g = pixelShootingAdventure;
                                g.level = level; g.spawnLevel();
                                // Search the authored encounter across the active wave, deferred supply wave and later waves.
                                const candidates = [...g.enemies, g.boss,
                                    ...(g.pendingSupplyEncounter?.enemies ?? []), g.pendingSupplyEncounter?.boss,
                                    ...g.pendingEnemyWaves.flat()];
                                const source = candidates.find(s => s?.attackProfileId === profileId);
                                if (!source) throw Error('Actual encounter lacks ' + profileId);
                                g.hostileAttackDirector.clear({sources:[...g.enemies,g.boss].filter(Boolean),
                                    projectiles:g.enemyProjectiles});
                                const isBoss = source === g.boss || source === g.pendingSupplyEncounter?.boss;
                                g.supplyAltars = []; g.pendingSupplyEncounter = null; g.pendingEnemyWaves = [];
                                g.enemies = isBoss ? [] : [source]; g.boss = isBoss ? source : null;
                                source.x = 600; source.y = 260; source.health = 1;
                                source.familyAbilityEnabled = false;
                                g.player.x = 170; g.player.y = 140; g.player.invulnerableMs = 100000;
                                if (axisDirection) {
                                    const vector = {right:[200,80],left:[-200,80],down:[80,200],up:[80,-200]}[axisDirection];
                                    source.x = 400 - source.width/2; source.y = 300 - source.height/2;
                                    g.player.x = 400 + vector[0] - g.player.width/2;
                                    g.player.y = 300 + vector[1] - g.player.height/2;
                                }
                                g.playerProjectiles = []; g.gemsOnMap = [];
                                delete source.attackState;
                                const director = g.hostileAttackDirector;
                                director.setBossMode(true);
                                const frame = {sources:[source], player:g.player, projectiles:g.enemyProjectiles,
                                    deltaMs:0, timeState:{playerAttackCount:1,actionPulseMs:1}};
                                director.update(frame);
                                const profile = director.profileLookup(source), state = source.attackState;
                                if (patternId === 'archive_route')
                                    state.history = [{x:180,y:150},{x:320,y:260},{x:460,y:380}];
                                const rotation = profile.phases[state.phaseIndex]?.rotation ?? profile.rotation;
                                state.rotationIndex = rotation.indexOf(patternId); state.cooldownMs = 0;
                                director.update(frame);
                                if (state.phase !== 'telegraph' || state.patternId !== patternId)
                                    throw Error('Actual cast did not start');
                                const pattern = profile.patterns[patternId];
                                if (axisDirection) {
                                    source.x += 30; source.y += 25;
                                    g.player.x = 100; g.player.y = 100;
                                }
                                if (pattern.actions.some(a => a.params.shape === 'ordered_lanes')) {
                                    // Recorded history fixture: this audits replay, not player-history sampling.
                                    state.history = [{x:180,y:80},{x:360,y:280},{x:600,y:580}];
                                    state.historySampleMs = pattern.telegraphMs + Math.max(...pattern.actions.map(a => a.atMs)) + 250;
                                }
                                director.update({...frame, deltaMs:pattern.telegraphMs - 1});
                                g.visualSettings.reduceFlashes = reduced; g.visualSettings.reduceShake = true;
                                globalThis.__areaWarningQA = {source, frame, pattern, axisDirection};
                                return {profileId, patternId, warnings:structuredClone(source.attackTelegraphs)};
                            }""", {'level': level, 'profileId': profile_id, 'patternId': pattern_id, 'reduced': reduced, 'axisDirection': axis_direction})
                            page.wait_for_function("""() => {
                                const r = pixelShootingAdventure.renderer;
                                const images = [...r.battlefieldBackgrounds.images.values(),...r.characterSprites.images.values()];
                                return images.length > 0 && images.every(i => i.complete && i.naturalWidth > 0);
                            }""")
                            page.evaluate('() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))')
                            page.wait_for_function('() => pixelShootingAdventure.areGameplayControlsEnabled()')
                            # Images can finish while the scheduled frame is held; draw the loaded scene before capturing it.
                            page.evaluate('() => __renderCombatQA()')
                            if args.semantics or args.axis:
                                result = check_area_semantics(page, output, stem)
                                report['checks'].append({'viewport': [width, height], 'reduced': reduced,
                                                        **warning, **result, 'imagePrefix': stem})
                                print(json.dumps({'case': stem, 'ok': True}), flush=True)
                                continue
                            if args.walls:
                                assert any(w['kind'] == 'wall' and w.get('shapes') for w in warning['warnings'])
                                wall_result = check_wall_cast(page, output, stem)
                                report['checks'].append({'viewport': [width, height], 'reduced': reduced,
                                                        **warning, **wall_result, 'imagePrefix': stem})
                                print(json.dumps({'case': stem, 'ok': True}), flush=True)
                                continue
                            if pattern_id == 'leap_sprout':
                                assert not any(w.get('visualKind') == 'sprout_line' for w in warning['warnings'])
                            elif pattern_id == 'ram_wall':
                                assert any(w['kind'] == 'path' and w['counterKind'] == 'dodge'
                                           for w in warning['warnings'])
                            else:
                                assert any(w['kind'] == 'area' for w in warning['warnings'])
                            if pattern_id in {'leap_sprout', 'entropy_zigzag'}:
                                assert any(w['kind'] == 'path' and w['dangerWidth'] > 0 for w in warning['warnings'])
                            if pattern_id == 'silent_beats':
                                assert len(warning['warnings']) == 3
                            page.locator('#gameCanvas').screenshot(path=str(output / f'{stem}-cast.png'))
                            if pattern_id == 'ram_wall':
                                push = check_wall_following_cast(page, output, stem)
                                report['checks'].append({'viewport': [width, height], 'reduced': reduced,
                                                        **warning, **push, 'imagePrefix': stem})
                                print(json.dumps({'case': stem, 'ok': True}), flush=True)
                                continue
                            placed = page.evaluate("""() => {
                                const g = pixelShootingAdventure, qa = __areaWarningQA;
                                g.hostileAttackDirector.update({...qa.frame, deltaMs:1});
                                // Drive the real GameEngine update/motion path until the first floor exists.
                                let steps = 0;
                                while (!g.enemyProjectiles.some(e=>e.primitive==='zone') && steps++ < 100) {
                                    g.time.queueActionTime(16); g.update(16);
                                }
                                const zones = g.enemyProjectiles.filter(e=>e.primitive==='zone');
                                const archive = qa.pattern.id === 'archive_route';
                                const zone = archive ? zones.at(-1) : zones[0];
                                if (archive && (zones.length !== 3 || !zones.every(z => z.attackTelegraph)
                                    || zone.pulseOffsetMs !== 1200)) throw Error('Missing third archived beat');
                                if (!zone?.attackTelegraph || zone.collides) throw Error('Missing floor arming warning');
                                const warning = structuredClone(zone.attackTelegraph);
                                const renderer = g.renderer.hostileProjectileRenderer, native = renderer.drawTelegraph;
                                let rendered = false;
                                renderer.drawTelegraph = function(w, ...args) {
                                    const result = native.call(this,w,...args);
                                    if (w === zone.attackTelegraph) rendered = result;
                                    return result;
                                };
                                try { __renderCombatQA(); } finally { renderer.drawTelegraph = native; }
                                const ctx = g.renderer.ctx, stroke = ctx.stroke, fill = ctx.fill;
                                const strokes = [], fills = [];
                                ctx.stroke = function(...args) { strokes.push({width:this.lineWidth,shadow:this.shadowBlur,
                                    color:this.strokeStyle}); return stroke.apply(this,args); };
                                ctx.fill = function(...args) { fills.push(this.fillStyle); return fill.apply(this,args); };
                                try { renderer.drawTelegraph(zone.attackTelegraph); }
                                finally { ctx.stroke = stroke; ctx.fill = fill; }
                                __renderCombatQA();
                                qa.zone = zone;
                                return {warning, rendered, strokes, fills, zoneAgeMs:zone.ageMs,
                                    pulseOffsetMs:zone.pulseOffsetMs, damage:zone.damage, collides:zone.collides,
                                    zoneCount:zones.length, visualKind:zone.visualKind};
                            }""")
                            assert placed['rendered'] and not placed['collides']
                            assert placed['strokes'] and all(s['shadow'] == 0 for s in placed['strokes'])
                            if pattern_id == 'leap_sprout':
                                assert placed['visualKind'] == 'sprout_line' and placed['pulseOffsetMs'] == 400
                                assert placed['warning']['chargeMs'] == 400 and placed['zoneAgeMs'] < 400
                                assert any(s['color'] == '#463124' and s['width'] == placed['warning']['shapes'][0]['width']
                                           for s in placed['strokes'])
                            else:
                                assert all(s['width'] <= 4 for s in placed['strokes'])
                                assert any(s['color'] == '#07131d' for s in placed['strokes'])
                                assert len(placed['fills']) >= len(placed['warning']['shapes'])
                            if pattern_id == 'archive_route':
                                assert placed['zoneCount'] == 3 and placed['pulseOffsetMs'] == 1200
                            page.locator('#gameCanvas').screenshot(path=str(output / f'{stem}-arming.png'))
                            active = page.evaluate("""() => {
                                const g = pixelShootingAdventure, zone = __areaWarningQA.zone;
                                const remaining = zone.pulseOffsetMs - zone.ageMs;
                                // Small real updates, with an exact final boundary, retain normal AI and collisions.
                                let elapsed = 0;
                                while (elapsed < remaining) {
                                    const step = Math.min(16,remaining-elapsed);
                                    g.time.queueActionTime(step); g.update(step); elapsed += step;
                                }
                                __renderCombatQA();
                                return {shapes:structuredClone(zone.collisionShapes), collides:zone.collides,
                                    expired:zone.expired===true, warning:zone.attackTelegraph, damage:zone.damage,
                                    sourceWarnings:structuredClone(__areaWarningQA.source.attackTelegraphs),
                                    threatReserved:g.hostileAttackDirector.budget.reserved,
                                    threatLimit:g.hostileAttackDirector.budget.limit};
                            }""")
                            assert active['collides'] and not active['expired'] and active['damage'] > 0
                            assert active['warning'] is None
                            assert active['shapes'] == placed['warning']['shapes']
                            assert active['threatReserved'] <= active['threatLimit']
                            page.locator('#gameCanvas').screenshot(path=str(output / f'{stem}-active.png'))
                            report['checks'].append({'viewport': [width, height], 'reduced': reduced,
                                                     **warning, 'placed': placed, 'active': active, 'imagePrefix': stem})
                            print(json.dumps({'case': stem, 'ok': True}), flush=True)
                finally:
                    context.close()
            assert not report['errors']
            assert len(report['checks']) == len(cases) * len(viewports) * 2
            report.pop('activeCase', None)
            report['ok'] = True
        finally:
            browser.close()
            (output / 'report.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps({'ok': report['ok'], 'checks': len(report['checks']), 'report': str(output / 'report.json')}))


if __name__ == '__main__':
    main()
