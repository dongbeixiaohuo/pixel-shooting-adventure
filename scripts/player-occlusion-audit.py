"""Native-keyboard top-edge visibility probe; real DOM rectangles, not a phone or full playthrough test."""
import argparse
import json
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright


READBACK = """() => {
    const canvas=document.querySelector('#gameCanvas'), c=canvas.getBoundingClientRect();
    const p=pixelShootingAdventure.player, sx=c.width/canvas.width, sy=c.height/canvas.height;
    const player={x:c.left+p.x*sx,y:c.top+p.y*sy,width:p.width*sx,height:p.height*sy};
    const overlaps=[];
    for(const element of document.querySelectorAll('.hud, .battle-guidance > *, #messageLine')) {
        const style=getComputedStyle(element), r=element.getBoundingClientRect();
        if(style.display==='none'||style.visibility==='hidden'||Number(style.opacity)===0||!r.width||!r.height) continue;
        const width=Math.min(player.x+player.width,r.right)-Math.max(player.x,r.left);
        const height=Math.min(player.y+player.height,r.bottom)-Math.max(player.y,r.top);
        if(width>0&&height>0) overlaps.push({element:element.id||element.className,
            box:{x:r.x,y:r.y,width:r.width,height:r.height},background:style.backgroundColor,
            opacity:style.opacity,playerBoxOverlapRatio:width*height/(player.width*player.height)});
    }
    return {playerLogical:{x:p.x,y:p.y,width:p.width,height:p.height},playerScreen:player,
        canvas:{x:c.x,y:c.y,width:c.width,height:c.height},overlaps,
        playing:pixelShootingAdventure.state==='playing'};
}"""


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('url',nargs='?',default='http://127.0.0.1:49512/')
    parser.add_argument('--output',default='output/playwright/player-occlusion')
    args=parser.parse_args(); origin=urlparse(args.url)
    if origin.hostname not in {'localhost','127.0.0.1','::1'}: parser.error('Local preview only.')
    output=Path(args.output).resolve(); output.mkdir(parents=True,exist_ok=True)
    report={'ok':False,'checks':[],'errors':[],'unexpectedRequests':[],'isolatedApiRequests':[]}
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel='chrome',headless=True,args=['--mute-audio'])
        report['browserVersion']=browser.version
        try:
            for width,height,touch in [(1280,800,False),(844,390,True),(390,844,True)]:
                result={'case':f'{width}x{height}','touchLayoutEmulation':touch,'ok':False}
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
                    assert scripts and scripts==report.setdefault('clientScripts',scripts),'Build changed'
                    page.locator('.advanced-entry > summary').click(); page.locator('#startNormalBtn').click()
                    page.wait_for_function("() => globalThis.pixelShootingAdventure?.state==='playing'")
                    page.locator('#gameCanvas').focus()
                    for key,predicate in [('ArrowUp','p.y===0'),('ArrowRight','p.x>=300')]:
                        page.keyboard.down(key)
                        try: page.wait_for_function('() => {const p=pixelShootingAdventure.player; return '+predicate+';}',timeout=20000)
                        finally: page.keyboard.up(key)
                    page.wait_for_function('() => !pixelShootingAdventure.hostileAttackDirector.playerWasMoving')
                    result.update(page.evaluate(READBACK))
                    page.screenshot(path=str(output/(result['case']+'.png')),full_page=True)
                    assert result['playing'],'Probe left normal gameplay'
                    assert not result['overlaps'],'Gameplay UI covers the player collision box'
                    result['ok']=True
                except Exception as error: result['failure']=str(error)
                finally:
                    context.close(); report['checks'].append(result)
                    print(json.dumps(result,ensure_ascii=False),flush=True)
            report['ok']=all(c['ok'] for c in report['checks']) and not report['errors'] and not report['unexpectedRequests']
        finally:
            browser.close(); (output/'report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
    if not report['ok']: raise SystemExit(1)


if __name__=='__main__': main()
