import json,re,sys
from datetime import datetime,timezone
from playwright.sync_api import sync_playwright
src=open('src/data.js').read()
T={m[0]:(int(m[1]),m[2]) for m in re.findall(r"(\w+):\['[^']*','[^']*',(\d+),'([^']*)'",src)}
B={m[0]:(int(m[1]),int(m[2])) for m in re.findall(r"',(4\d{8}),(\d+),(\d+)[\],]",src)}
P=[(m[0],m[1],m[2],m[3],int(m[4])) for m in re.findall(r"\['([^']+)','(\w+)','(\w+)','([\dT:-]+)',(\d+)",src)]
PO=[(m[0],m[2],m[3],m[4],m[5],int(m[6])) for m in re.findall(r"\['(\w\d?)',(\d),'([^']+)','(<?\w+)','(<?\w+)','([\dT:-]+)',(\d+)",src)]
G={}
for i,(b,a,h,t,e) in enumerate(P): G['g%d'%(i+1)]=dict(bowl=b,a=a,h=h,t=t,e=e or 500000+i,s='pre',as_=0,hs=0,d='')
for (i,b,a,h,t,e) in PO: G[i]=dict(bowl=b,a=None if a[0]=='<' else a,h=None if h[0]=='<' else h,t=t,e=e,s='pre',as_=0,hs=0,d='')
G['q1']['a']='UTEX';G['q2']['a']='BYU';G['q3']['a']='UIA';G['q4']['a']='UMIA'
for g in G.values():
    if str(g['e']) in B: g.update(s='final',as_=B[str(g['e'])][0],hs=B[str(g['e'])][1],d='Final')
N={}  # ncaa overrides
NOW=[datetime(2026,12,30,18,5,tzinfo=timezone.utc)]
down={'espn':False,'ncaa':False};calls=[]
def iso(t): return datetime.fromisoformat(t+'-05:00').astimezone(timezone.utc).strftime('%Y-%m-%dT%H:%MZ')
def espn(route):
    calls.append(route.request.url)
    if down['espn']: return route.abort()
    q=re.search(r'dates=(\d+)',route.request.url).group(1); ev=[]
    for g in G.values():
        if g['t'][:10].replace('-','')!=q: continue
        nm,st,c={'pre':('STATUS_SCHEDULED','pre',False),'live':('STATUS_IN_PROGRESS','in',False),'final':('STATUS_FINAL','post',True),'ppd':('STATUS_POSTPONED','post',False)}[g['s']]
        side=lambda ha,c,s,o:dict(homeAway=ha,score=str(s),winner=(g['s']=='final' and s>o),team=dict(id=str(T[c][0]) if c else '-1'))
        ev.append(dict(id=str(g['e']),date=iso(g['t']),competitions=[dict(date=iso(g['t']),timeValid=True,broadcast='ESPN',competitors=[side('home',g['h'],g['hs'],g['as_']),side('away',g['a'],g['as_'],g['hs'])],status=dict(displayClock='4:10',period=4,type=dict(name=nm,state=st,completed=c,shortDetail=g['d'] or 'x')))]))
    route.fulfill(json=dict(events=ev),headers={'access-control-allow-origin':'*'})
def ncaa(route):
    if down['ncaa']: return route.abort()
    out=[]
    for k,g in G.items():
        if not g['a'] or not g['h']: continue
        o={**g,**N.get(k,{})}; f=o['s']=='final'
        out.append(dict(game=dict(away=dict(score=str(o['as_']),names=dict(seo=T[g['a']][1]),winner=f and o['as_']>o['hs']),home=dict(score=str(o['hs']),names=dict(seo=T[g['h']][1]),winner=f and o['hs']>o['as_']),gameState=o['s'],finalMessage='FINAL' if f else '',currentPeriod='4th',contestClock='4:10',network='',startTimeEpoch=str(int(datetime.fromisoformat(g['t']+'-05:00').timestamp())))))
    route.fulfill(json=dict(games=out,fetched=int(NOW[0].timestamp()*1000)),headers={'access-control-allow-origin':'*'})
oc=[]
def odds(route):
    oc.append(route.request.url)
    if down['espn']: return route.fulfill(status=502,json={})
    live='401874427' in route.request.url
    route.fulfill(json=dict(fetched=int(NOW[0].timestamp()*1000),title={'61':-105,'87':330,'2390':920,'251':940,'154':1850,'254':2200,'2294':2200,'252':4500},reach={'61':-230,'87':-102,'2390':260,'251':405,'254':520,'2294':530,'154':690,'252':1225},lines={'401874427':dict(pre=-14,ou=52.5,spread=-6.5,mlH=-266,mlA=193)} if live else {}))
n=0
def ok(name,c):
    global n
    print(('ok   ' if c else 'FAIL ')+name); n+=not c
def ctx(b,w,h,mobile,dark=False):
    c=b.new_context(viewport=dict(width=w,height=h),is_mobile=mobile,has_touch=mobile,device_scale_factor=2 if mobile else 1,color_scheme='dark' if dark else 'light')
    c.route('**/site.api.espn.com/**',espn); c.route('http://pool.test/',lambda r:r.fulfill(body=open('index.html').read(),content_type='text/html')); c.route('**/api/ncaa',ncaa); c.route('**/api/odds*',odds); c.route(re.compile(r'pool\.test/.*\.(png|webmanifest)'),lambda r:r.fulfill(path=r.request.url.split('/')[-1])); c.route(re.compile('fonts|espncdn'),lambda r:r.abort())
    p=c.new_page(); p.errs=[]; p.on('pageerror',lambda e:p.errs.append(str(e))); return p
URL='http://pool.test/'
with sync_playwright() as pw:
    b=pw.chromium.launch()
    G['g27'].update(s='live',as_=17,hs=14,d='8:12 - 3rd')
    p=ctx(b,390,844,True); p.clock.install(time=datetime(2026,12,30,18,5,tzinfo=timezone.utc)); p.goto(URL); p.clock.run_for(2000); p.wait_for_selector('.tk.live')
    p.wait_for_function("document.querySelector('#feed').innerText.includes('Scores current')")
    ok('all remaining games matched to ESPN', '17 of 17' in p.evaluate("document.querySelector('#match').textContent"))
    ok('leaders are confirmed, not projected', p.locator('.lb tbody tr').first.locator('td').nth(2).inner_text().strip()=='27' and p.locator('.lb tbody tr').count()==15 and p.locator('.pod').count()==0)
    ok('live odds requested for the live game',any('live=401874427' in u for u in oc)); ok('live line shown','Live line AUB −6.5' in p.inner_text('.g.live')); ok('live odds drive the model',p.evaluate("BOOK.line.g27.src")=='live')
    ok('odds add up',p.evaluate("Math.abs(OUT.win.reduce((a,b)=>a+b,0)-1)<1e-9"))
    p.click('text=If live scores hold'); ok('projection uses live leader', 'Projected' in p.inner_text('#view'))
    top=p.evaluate("standings(PROJ.winners).filter(r=>r.name=='Brandino38')[0].pts"); ok('projected point goes to Louisville pickers', top==22)
    p.click('text=Confirmed'); p.screenshot(path='/tmp/s1.png')
    col=lambda n:[x.strip() for x in p.locator(f'.lb tbody tr td:nth-child({n})').all_inner_texts()]
    names=lambda:p.evaluate("[...document.querySelectorAll('.lb tbody tr')].map(x=>x.dataset.k)")
    d0=names(); p.click('#th-name'); ok('Home sort covers all 26, not just 15 shown', names()==p.evaluate("ENTRIES.map(e=>e.name).sort((a,b)=>a.toLowerCase()<b.toLowerCase()?-1:1).slice(0,15)"))
    p.click('#th-rank'); ok('Rank restores the standings', names()==d0)
    p.evaluate("go('leaderboard')"); base=names(); ok('26 rows by default',len(base)==26)
    V="const o=OUT,R=Object.fromEntries(ROWS.map(r=>[r.name,r]));"
    for k,ex,d in [('pts','r.pts',-1),('max','r.max',-1),('win','o.alive[r.e.i]?o.win[r.e.i]:-1',-1),('top3','o.top3[r.e.i]',-1)]:
        for step in (d,-d):
            p.click('#th-'+k); good=p.evaluate("([ex,s])=>{const o=OUT,R=Object.fromEntries(ROWS.map(r=>[r.name,r])),f=new Function('r','o','return '+ex),n=[...document.querySelectorAll('.lb tbody tr')].map(x=>f(R[x.dataset.k],o));return n.length===26&&n.every((v,i)=>!i||(v-n[i-1])*s>=0)}",[ex,step])
            ok(f'sort {k} {step}',good and p.get_attribute('th.on','aria-sort')==('ascending' if step>0 else 'descending'))
    p.click('text=More')
    for k,ex,d in [('behind','r.behind',1),('won','r.won',-1),('pct','r.pct',-1),('open','r.open',-1),('tb','r.e.tb',1)]:
        p.click('#th-'+k); ok('sort '+k,p.evaluate("([ex,s])=>{const R=Object.fromEntries(ROWS.map(r=>[r.name,r])),f=new Function('r','return '+ex),n=[...document.querySelectorAll('.lb tbody tr')].map(x=>f(R[x.dataset.k]));return n.every((v,i)=>!i||(v-n[i-1])*s>=0)}",[ex,d]))
    sl=p.evaluate("document.querySelector('.scrollx').scrollLeft"); ok('sideways scroll kept',sl>0)
    p.click('text=Less'); ok('hidden-column sort clears on Less',names()==base)
    p.click('#th-win'); p.wait_for_timeout(600); p.screenshot(path='/tmp/sort1.png'); p.click('#th-max'); p.wait_for_timeout(600); p.screenshot(path='/tmp/sort2.png'); p.click('#th-rank'); p.evaluate("go('overview')")
    calls.clear(); [ (p.clock.run_for(5000),p.wait_for_timeout(60)) for _ in range(13)]; ok(f'polls about every 30 s while live ({len(calls)} in 65 s)', len(calls)==2)
    # overtime final without any page reload
    G['g27'].update(s='final',as_=30,hs=31,d='Final/OT'); p.clock.run_for(31000); p.wait_for_timeout(400)
    ok('overtime final updates standings with no reload', p.evaluate("State.winners.g27")=='AUBU' and p.locator('.lb tbody tr').first.locator('td').nth(2).inner_text().strip()=='28')
    ok('final confirmed by both sources', p.evaluate("State.recs.g27.checked")==True)
    ok('What if stays separate', p.evaluate("UI.wi={g28:'PAST'};wiWinners().g28=='PAST' && !State.winners.g28"))
    # disagreement
    G['g28'].update(s='final',as_=20,hs=24,d='Final'); N['g28']=dict(s='final',as_=27,hs=24); NOW[0]=datetime(2026,12,30,23,20,tzinfo=timezone.utc); p.clock.set_system_time(NOW[0]); p.evaluate("refresh()"); p.wait_for_timeout(500)
    ok('disagreement held back with a notice', p.evaluate("!State.winners.g28") and p.locator('.alert').count()==1)
    N.clear(); p.evaluate("Feed.ncaaTry=0;refresh(true)"); p.wait_for_timeout(500); ok('clears once sources agree', p.evaluate("State.winners.g28")=='UKEN' and p.locator('.alert').count()==0)
    # outage
    down.update(espn=True); G['q4'].update(s='live',as_=7,hs=3,d='2:00 - 1st'); NOW[0]=datetime(2026,12,31,1,0,tzinfo=timezone.utc); p.clock.set_system_time(NOW[0]); p.evaluate("Feed.ncaaTry=0;refresh()"); p.wait_for_timeout(500)
    ok('ESPN outage: backup named', 'backup' in p.inner_text('#feed')); ok('backup feed shows the live game', p.evaluate("State.recs.q4.status")=='live')
    down.update(ncaa=True); p.evaluate("Feed.ncaaTry=0;Feed.ncaaOk=0;refresh()"); p.wait_for_timeout(500); ok('both down: says so, keeps results', 'interrupted' in p.inner_text('#feed') and p.locator('.lb tbody tr').first.locator('td').nth(2).inner_text().strip() in('28','29'))
    p.reload(); p.clock.run_for(1500); p.wait_for_timeout(400); ok('cached results survive a reload during an outage', p.evaluate("State.winners.g28")=='UKEN')
    down.update(espn=False,ncaa=False); p.evaluate("refresh(true)"); p.wait_for_timeout(500); ok('recovers', 'current' in p.inner_text('#feed'))
    ok('no script errors',not p.errs) or print(p.errs)
    # finish everything
    for k,g in G.items():
        if k[0]=='g' and g['s']!='final': g.update(s='final',as_=10,hs=20,d='Final')
    for k,a,h in [('q1','UTEX','WFU'),('q2','BYU','UGA'),('q3','UIA','NODA'),('q4','UMIA','UU'),('s1','WFU','UGA'),('s2','UU','NODA'),('f','UGA','NODA')]: G[k].update(s='final',a=a,h=h,as_=20,hs=30,d='Final')
    G['f'].update(as_=30,hs=16); NOW[0]=datetime(2027,1,26,5,0,tzinfo=timezone.utc); p.clock.set_system_time(NOW[0]); p.evaluate("refresh(true)"); p.wait_for_timeout(700)
    ok('champion crowned with tiebreaker', p.evaluate("State.winners.f=='UGA' && State.titleTotal==46 && ROWS[0].rank==1"))
    for v in ['overview','leaderboard','picks','scores','impact','whatif']: p.evaluate(f"go('{v}')")
    p.evaluate("go('player','MikeM')"); ok('season-over views render',not p.errs) or print(p.errs)
    # visual pass, back to real pre-game state
    for k in G:
        if (k[0]=='g' and int(k[1:])>26) or k[0] in 'qsf': G[k].update(s='pre',as_=0,hs=0,d='')
    for k in('s1','s2','f'): G[k].update(a=None,h=None)
    G['g27'].update(s='live',as_=17,hs=14,d='8:12 - 3rd')
    for tag,w,h,m,d in [('m',390,844,True,False),('md',390,844,True,True),('d',1280,900,False,False),('t',820,1100,True,False)]:
        p=ctx(b,w,h,m,d); p.clock.install(time=datetime(2026,12,30,18,5,tzinfo=timezone.utc)); p.goto(URL); p.clock.run_for(1500); p.wait_for_timeout(300)
        p.evaluate("UI.theme='%s';setTheme();UI.me='BrianStacyBuffone'"%('dark' if d or tag=='t' else 'light'))
        if tag=='md': p.evaluate("UI.me='';go('overview')"); p.screenshot(path='/tmp/md-first.png'); p.evaluate("UI.me='BrianStacyBuffone'")
        for v in ['overview','leaderboard','picks','scores','impact','whatif','player']:
            p.evaluate(f"go('{v}','BrianStacyBuffone')" if v=='player' else f"go('{v}')"); p.wait_for_timeout(80)
            o=p.evaluate("document.documentElement.scrollWidth-innerWidth"); 
            if o>0: ok(f'{tag} {v} overflow {o}',False)
            p.screenshot(path=f'/tmp/{tag}-{v}.png')
        ok(tag+' no errors',not p.errs) or print(p.errs)
        if tag=='m':
            p.evaluate("go('picks')"); p.click('.mx thead button >> nth=0'); p.wait_for_timeout(200); p.screenshot(path='/tmp/m-dlg.png')
        if tag=='d': 
            p.evaluate("go('whatif')"); p.click('text=Pool favorites'); p.wait_for_timeout(600); p.screenshot(path='/tmp/d-whatif.png'); ok('What if fills all 17', '17 of 17' in p.inner_text('.hyp'))
    b.close()
print('failures',n)
