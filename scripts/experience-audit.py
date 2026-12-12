"""Real built UI and isolated first-party receipts; seeded endings, never real-player evidence."""
import argparse
from collections import Counter
import json
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright

KEY = 'prism-era-experience-v1'
EVENT_FIELDS = {
    'visit': {'firstVisitDay', 'firstPlayDay', 'device', 'network', 'cache'},
    'active_day': {'runId'}, 'ready': {'ms'}, 'first_input': {'ms'},
    'run_start': {'runId', 'mode', 'ruleVersion'}, 'run_minute': {'runId'},
    'run_end': {'runId', 'outcome', 'stage'}, 'restart': {'previousRunId', 'runId'},
    'feedback': {'runId', 'relaxed', 'understood'}, 'rate_limit': {'mode'},
}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('url', nargs='?', default='http://127.0.0.1:49512/')
    parser.add_argument('--enabled-url', required=True, help='Separate private experience-server.mjs fixture')
    parser.add_argument('--output', default='output/playwright/experience')
    args = parser.parse_args()
    for url in [args.url, args.enabled_url]:
        parsed = urlparse(url)
        if parsed.scheme != 'http' or parsed.hostname not in {'localhost', '127.0.0.1', '::1'}:
            parser.error('Only HTTP loopback QA servers are allowed')
    if urlparse(args.url).netloc == urlparse(args.enabled_url).netloc:
        parser.error('Enabled fixture must be separate from the normal preview')
    output = Path(args.output).resolve()
    output.mkdir(parents=True, exist_ok=True)
    report = {'kind': 'isolated-first-party-http-native-ui-seeded-endings-not-human',
              'cases': [], 'errors': [], 'unexpectedRequests': [], 'screenshots': []}

    with sync_playwright() as p:
        browser = p.chromium.launch(channel='chrome', headless=True)
        report['browserVersion'] = browser.version

        def session(url, width=390, height=844, fault=None):
            context = browser.new_context(viewport={'width': width, 'height': height}, has_touch=width < 1000)
            state = {'posts': [], 'gets': 0, 'fail': False, 'responses': [], 'leaderboardGets': 0}
            origin = urlparse(url).netloc

            def route_request(route):
                request = route.request
                target = urlparse(request.url)
                if target.netloc != origin:
                    report['unexpectedRequests'].append({'method': request.method, 'url': request.url})
                    route.abort()
                elif target.path == '/api/leaderboard' and request.method == 'GET':
                    state['leaderboardGets'] += 1
                    route.fulfill(status=503, content_type='application/json', body='{"error":"isolated leaderboard"}')
                elif target.path == '/api/experience' and request.method in {'GET', 'POST'}:
                    if request.method == 'POST':
                        payload = request.post_data_json
                        assert set(payload) == {'version', 'participantId', 'events'}
                        assert payload['version'] == 1 and 1 <= len(payload['events']) <= 16
                        for event in payload['events']:
                            assert set(event) == {'id', 'visitId', 'day', 'type', 'data'}
                            fields = EVENT_FIELDS[event['type']]
                            if event['type'] == 'run_start' and event['data']['mode'] == 'quick':
                                assert event['data']['ruleVersion'] == 'quick-v2'
                                assert isinstance(event['data']['firstPlay'], bool)
                                fields = fields | {'firstPlay'}
                            assert set(event['data']) == fields
                        assert 'cookie' not in request.headers and 'referer' not in request.headers
                        state['posts'].append(payload)
                        if state['fail']:
                            route.fulfill(status=503, content_type='application/json', body='{"error":"QA send failure"}')
                            return
                    else:
                        state['gets'] += 1
                    route.continue_()
                elif request.method == 'GET' and (target.path in {'/', '/index.html'} or target.path.startswith('/assets/')):
                    route.continue_()
                else:
                    report['unexpectedRequests'].append({'method': request.method, 'url': request.url})
                    route.abort()

            context.route('**/*', route_request)
            if fault == 'write':
                context.add_init_script("""(() => {
                    const write = Storage.prototype.setItem;
                    Storage.prototype.setItem = function(key, value) {
                        if (key === 'prism-era-experience-v1') throw new DOMException('QA quota', 'QuotaExceededError');
                        return write.call(this, key, value);
                    };
                })();""")
            if fault == 'corrupt':
                context.add_init_script("localStorage.setItem('prism-era-experience-v1', '{corrupt-experience');")
            if fault == 'privacy':
                context.add_init_script("Object.defineProperty(navigator, 'globalPrivacyControl', {value:true});")
            if fault == 'dnt':
                context.add_init_script("Object.defineProperty(navigator, 'doNotTrack', {value:'1'});")

            def open_page():
                page = context.new_page()
                page.on('pageerror', lambda error: report['errors'].append(error.stack))
                def response_seen(response):
                    if urlparse(response.url).path == '/api/experience' and response.request.method == 'POST':
                        state['responses'].append(response.status)
                page.on('response', response_seen)
                page.goto(url, wait_until='networkidle')
                page.wait_for_function("() => window.pixelShootingAdventure?.state === 'menu'")
                return page
            return context, state, open_page

        def settings(page):
            if not page.locator('#experienceSettings').evaluate('e => e.open'):
                page.locator('#experienceSettings > summary').press('Space')

        def drain(page):
            page.wait_for_function("() => pixelShootingAdventure.experience.enabled && pixelShootingAdventure.experience.status === 'sent' && pixelShootingAdventure.experience.pendingEvents.length === 0")

        def start_and_move(page):
            page.locator('#startQuickBtn').press('Space')
            page.wait_for_function("() => pixelShootingAdventure.state === 'playing' && pixelShootingAdventure.areGameplayControlsEnabled()")
            page.locator('#gameCanvas').focus()
            page.keyboard.down('d')
            page.wait_for_timeout(140)
            page.keyboard.up('d')

        def quit_to_menu(page, result=False):
            if result:
                page.locator('#gameOverQuitBtn').press('Space')
            else:
                page.keyboard.press('Escape')
                page.locator('#quitBtn').wait_for(state='visible')
                page.locator('#quitBtn').press('Space')
            page.wait_for_function("() => pixelShootingAdventure.state === 'menu'")

        def result(page, victory):
            # Only ending is constructed: production engine records and renders it.
            page.evaluate('(victory) => { const g=pixelShootingAdventure; g.skipTutorial(); g.finishQuickRun(victory); }', victory)
            page.locator('#gameOverRestartBtn').wait_for(state='visible')
            assert page.evaluate('document.activeElement.id') == 'gameOverRestartBtn'
            assert not page.locator('#experienceFeedbackPanel').evaluate('e => e.open')
            box = page.locator('#gameOverRestartBtn').bounding_box()
            assert box and box['y'] >= 0 and box['y'] + box['height'] <= page.viewport_size['height']

        def photo(page, name):
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
            page.screenshot(path=str(output / name))
            report['screenshots'].append(name)

        def event_list(state):
            return [event for payload in state['posts'] for event in payload['events']]

        def record(name, state, **details):
            report['cases'].append({'name': name, 'ok': True, 'availabilityGets': state['gets'],
                                    'postAttempts': len(state['posts']), 'postStatuses': state['responses'],
                                    'eventAttempts': dict(Counter(e['type'] for e in event_list(state))),
                                    'isolatedLeaderboardGets': state['leaderboardGets'], **details})
            print(json.dumps({'case': name, 'ok': True}), flush=True)

        try:
            for server_disabled in [False, True]:
                context, state, open_page = session(args.url)
                try:
                    page = open_page()
                    assert not page.locator('#experienceConsent').is_checked()
                    assert not page.locator('#experienceSettings').evaluate('e => e.open')
                    if server_disabled:
                        settings(page)
                        page.locator('#experienceConsent').press('Space')
                        page.wait_for_function("() => pixelShootingAdventure.experience.status === 'unavailable'")
                        assert '没有发送行为数据' in page.locator('#experienceStatus').inner_text()
                        assert not page.locator('#experienceConsent').is_checked()
                    start_and_move(page)
                    result(page, False)
                    assert page.locator('#experienceFeedbackForm').is_hidden()
                    page.locator('#gameOverRestartBtn').press('Space')
                    page.wait_for_function("() => pixelShootingAdventure.state === 'playing'")
                    quit_to_menu(page)
                    assert not state['posts'] and state['gets'] == int(server_disabled)
                    assert page.evaluate('key => localStorage.getItem(key)', KEY) is None
                    record('server-disabled' if server_disabled else 'default-off', state)
                finally:
                    context.close()

            for width, height, victory, fail in [(1280,800,True,False), (390,844,False,False),
                                                  (844,390,False,True), (320,568,True,False)]:
                context, state, open_page = session(args.enabled_url, width, height)
                try:
                    page = open_page()
                    assert state['gets'] == 0 and not state['posts']
                    settings(page)
                    page.locator('#experienceConsent').press('Space')
                    drain(page)
                    profile = json.loads(page.evaluate('key => localStorage.getItem(key)', KEY))
                    assert set(profile) == {'version','consent','participantId','firstVisitDay','firstPlayDay','expiresAt'}
                    start_and_move(page)
                    result(page, victory)
                    drain(page)
                    assert Counter(e['type'] for e in event_list(state)) == Counter({'visit':1,'ready':1,'run_start':1,'first_input':1,'run_end':1})
                    photo(page, f'{width}x{height}-closed-result.png')
                    page.locator('#experienceFeedbackPanel > summary').press('Space')
                    assert page.locator('#experienceUnderstoodField').is_hidden() == victory
                    assert page.locator('#experienceRelaxed').input_value() == ''
                    before = len(state['posts'])
                    page.locator('#experienceFeedbackSubmit').press('Space')
                    assert len(state['posts']) == before, 'blank optional feedback must not send'
                    page.locator('#experienceRelaxed').select_option('3')
                    if not victory:
                        page.locator('#experienceUnderstood').select_option('2')
                    photo(page, f'{width}x{height}-feedback.png')
                    state['fail'] = fail
                    page.locator('#experienceFeedbackSubmit').press('Space')
                    if fail:
                        page.wait_for_function("() => pixelShootingAdventure.experience.status === 'failed'")
                        assert page.locator('#experienceFeedbackRetry').is_visible()
                        assert '尚未发送成功' in page.locator('#experienceFeedbackStatus').inner_text()
                        state['fail'] = False
                        page.locator('#experienceFeedbackRetry').press('Space')
                    drain(page)
                    assert '确认收到' in page.locator('#experienceFeedbackStatus').inner_text()
                    assert page.locator('#experienceFeedbackSubmit').is_disabled()
                    assert page.evaluate('document.activeElement.id') == 'gameOverRestartBtn', 'feedback receipt must return focus to restart'
                    feedback = [event for event in event_list(state) if event['type'] == 'feedback']
                    assert len(feedback) == (2 if fail else 1)
                    assert all(event == feedback[0] for event in feedback)
                    assert feedback[0]['data']['understood'] == (None if victory else 2)
                    page.locator('#gameOverRestartBtn').press('Space')
                    page.wait_for_function("() => pixelShootingAdventure.state === 'playing'")
                    quit_to_menu(page)
                    drain(page)
                    events = event_list(state)
                    starts = [e for e in events if e['type'] == 'run_start']
                    restarts = [e for e in events if e['type'] == 'restart']
                    assert len(starts) == 2 and len(restarts) == 1
                    assert [e['data']['firstPlay'] for e in starts] == [True, False]
                    assert restarts[0]['data'] == {'previousRunId':starts[0]['data']['runId'],'runId':starts[1]['data']['runId']}
                    assert [e['data']['outcome'] for e in events if e['type'] == 'run_end'] == ['victory' if victory else 'death', 'quit']
                    settings(page)
                    page.locator('#experienceConsent').uncheck()
                    before = len(state['posts'])
                    assert page.evaluate('pixelShootingAdventure.experience.pendingEvents.length') == 0
                    start_and_move(page)
                    quit_to_menu(page)
                    assert len(state['posts']) == before
                    assert json.loads(page.evaluate('key => localStorage.getItem(key)', KEY)) == {'version':1,'consent':False}
                    record(f'{width}x{height}-feedback-withdrawal', state, retried=fail)
                finally:
                    context.close()

            for fault in ['write', 'corrupt', 'privacy', 'dnt']:
                context, state, open_page = session(args.enabled_url, fault=fault)
                try:
                    page = open_page()
                    settings(page)
                    # A rejected opt-in immediately restores unchecked. Playwright
                    # check() incorrectly assumes it must remain checked afterwards.
                    page.locator('#experienceConsent').press('Space')
                    expected = 'privacy-blocked' if fault in {'privacy', 'dnt'} else 'storage-error'
                    page.wait_for_function('(status) => pixelShootingAdventure.experience.status === status', arg=expected)
                    assert not page.locator('#experienceConsent').is_checked()
                    assert not state['posts'] and state['gets'] == int(fault == 'write')
                    assert page.evaluate('key => localStorage.getItem(key)', KEY) == ('{corrupt-experience' if fault == 'corrupt' else None)
                    start_and_move(page)
                    quit_to_menu(page)
                    record(f'fail-closed-{fault}', state)
                finally:
                    context.close()

            context, state, open_page = session(args.enabled_url)
            try:
                first = open_page()
                settings(first)
                first.locator('#experienceConsent').press('Space')
                drain(first)
                second = open_page()
                drain(second)
                assert first.evaluate('pixelShootingAdventure.experience.profile.participantId') == second.evaluate('pixelShootingAdventure.experience.profile.participantId')
                first.locator('#experienceConsent').uncheck()
                second.wait_for_function('() => !pixelShootingAdventure.experience.enabled')
                before = len(state['posts'])
                start_and_move(second)
                quit_to_menu(second)
                assert len(state['posts']) == before
                record('cross-tab-withdrawal', state)
            finally:
                context.close()
            context, state, open_page = session(args.enabled_url)
            try:
                page = open_page()
                # Only the metric's UTC clock is shifted; engine/rAF/input remain real.
                # Yesterday -> today is accepted by the real private server window.
                page.evaluate('() => { pixelShootingAdventure.experience.now = () => Date.now() - 86400000; }')
                settings(page)
                page.locator('#experienceConsent').press('Space')
                drain(page)
                start_and_move(page)
                page.evaluate('() => pixelShootingAdventure.skipTutorial()')
                page.wait_for_function('() => pixelShootingAdventure.areGameplayControlsEnabled()')
                page.locator('#gameCanvas').focus()
                page.keyboard.press('Space', delay=120)
                page.wait_for_function('() => pixelShootingAdventure.attackOrdinal > 0')
                drain(page)
                old_events = event_list(state)
                old_run = next(e['data']['runId'] for e in old_events if e['type'] == 'run_start')
                old_visit = next(e['visitId'] for e in old_events if e['type'] == 'visit')
                page.evaluate('() => { pixelShootingAdventure.experience.now = () => Date.now(); document.dispatchEvent(new Event("visibilitychange")); }')
                page.wait_for_timeout(160)
                drain(page)
                assert not any(e['type'] == 'active_day' for e in event_list(state)), 'foreground-only/old shot is not next-day play'
                page.keyboard.press('Escape')
                page.wait_for_function('() => pixelShootingAdventure.paused')
                page.keyboard.press('d')
                page.wait_for_timeout(100)
                assert not any(e['type'] == 'active_day' for e in event_list(state)), 'paused input is not play'
                page.keyboard.press('Escape')
                page.locator('#gameCanvas').focus()
                page.keyboard.press('d', delay=120)
                drain(page)
                active = [e for e in event_list(state) if e['type'] == 'active_day']
                assert len(active) == 1 and active[0]['data'] == {'runId': old_run}
                assert active[0]['visitId'] == old_visit
                assert Counter(e['type'] for e in event_list(state))['visit'] == 1
                assert Counter(e['type'] for e in event_list(state))['run_start'] == 1
                page.keyboard.press('d', delay=100)
                drain(page)
                assert len([e for e in event_list(state) if e['type'] == 'active_day']) == 1
                quit_to_menu(page)
                drain(page)
                assert all(status == 200 for status in state['responses'])
                record('next-day-real-action-not-foreground', state, clock='metric-only-yesterday-to-today',
                       lifecycle='synthetic-visibility-event-real-keyboard-actions')
            finally:
                context.close()
            assert not report['errors'] and not report['unexpectedRequests']
            report['ok'] = True
        except Exception as error:
            report['failure'] = str(error)
            raise
        finally:
            (output / 'report.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
            browser.close()


if __name__ == '__main__':
    main()
