"""Black-box QA for the actual local HTML. Requires Python Playwright + Chromium."""
import argparse, csv, io, json, re
from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]
a=argparse.ArgumentParser()
a.add_argument('--html',type=Path,default=ROOT/'Blockstave.html')
a.add_argument('--chromium',help='Path to an installed Chromium executable')
a.add_argument('--axe',type=Path,help='Optional local copy of axe-core (no download by the tool)')
a.add_argument('--artifacts',type=Path,help='Optional folder for screenshots, example exports and report')
args=a.parse_args()
uri=args.html.resolve().as_uri();report={'checks':0,'axe':[],'viewports':[],'downloads':[]};errors=[];requests=[]
def check(value,msg):
    if not value:raise AssertionError(msg)
    report['checks']+=1
def axe(page,state):
    if not args.axe:return
    page.add_script_tag(path=str(args.axe.resolve()))
    result=page.evaluate("""async()=>{const x=await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}});return {version:axe.version,violations:x.violations.map(v=>[v.id,v.nodes.map(n=>n.target)]),incomplete:x.incomplete.map(v=>v.id)};}""")
    report['axe'].append({'state':state,**result})
    check(not result['violations'],state+' axe: '+str(result))
def save(name,data):
    if args.artifacts:
        args.artifacts.mkdir(parents=True,exist_ok=True);(args.artifacts/name).write_bytes(data)
def observe(page):
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('request',lambda r:requests.append(r.url))
def download(page,button):
    with page.expect_download() as out:page.locator('#'+button+'-btn').click()
    d=out.value;check(d.failure() is None,'download successful');data=Path(d.path()).read_bytes()
    report['downloads'].append({'filename':d.suggested_filename,'bytes':len(data)})
    return d.suggested_filename,data
def load_file(page,name,data):
    with page.expect_file_chooser() as chooser:page.locator('#import-btn').click()
    chooser.value.set_files({'name':name,'mimeType':'text/plain','buffer':data})
def set_fields(page,**fields):
    for id,val in fields.items():page.locator('#'+id).fill(val)
def go(page):
    page.locator('#analyze').click()
def get(page,id):return page.locator('#'+id).inner_text()
def within(page):
    return page.evaluate("document.documentElement.scrollWidth <= innerWidth+1")
def check_state(page,counts):
    for id,val in counts.items():check(get(page,id)==val,id+': '+get(page,id)+' !== '+val)
def restore(page):
    page.once('dialog',lambda d:d.accept());page.locator('#demo-btn').click()
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=args.chromium,headless=True,args=['--disable-gpu'])
    report['chromium']=b.version
    ctx=b.new_context(viewport={'width':1440,'height':1160},device_scale_factor=1,offline=True,accept_downloads=True,reduced_motion='reduce')
    p=ctx.new_page();observe(p);p.goto(uri,wait_until='load');p.locator('#result').wait_for()
    check('Blockstave' in p.title(),'title');check(p.locator('h1').count()==1,'one primary heading')
    check_state(p,{'m-percent':'79.4%','m-missing':'206','m-repeat':'50','m-jobs':'6'})
    check(p.locator('#intervals button').count()==3,'3 gaps');check(p.locator('#j-prev').is_disabled(),'first page')
    check(get(p,'job-count')=='Jobs 1–4 of 6','first page count')
    meta=p.locator('meta[http-equiv="Content-Security-Policy"]').get_attribute('content')
    check("connect-src 'none'" in meta and "default-src 'none'" in meta,'offline CSP')
    check(not p.locator('script[src],link[rel=stylesheet],iframe,object,audio,video').count(),'self-contained')
    if args.artifacts:
        args.artifacts.mkdir(parents=True,exist_ok=True)
        p.screenshot(path=str(args.artifacts/'workspace.png'))
    axe(p,'desktop example')
    p.locator('#j-next').click();check_state(p,{'job-count':'Jobs 5–6 of 6'})
    check(p.locator('#j-next').is_disabled(),'last page');p.locator('#j-prev').click()
    p.get_by_role('button',name=re.compile(r'^Gap 2:')).click()
    check('20480520 to 20480520' in get(p,'interval-help'),'one-block gap exact')
    check(p.locator('#job-rows tr.marked').count()==1,'single highlighted job');p.locator('#view-jobs').click()
    check(p.evaluate("document.activeElement.id")=='job-h','selected jobs receives focus')
    p.locator('#show-repeats').click();check(p.locator('#intervals button').count()==2,'two repeated ranges')
    p.get_by_role('button',name=re.compile(r'^Rescan 1:')).click();check('at most 2' in get(p,'interval-help'),'overlap depth described')
    axe(p,'rescan inspection')
    p.locator('#show-gaps').click()
    name,data=download(p,'json');example=json.loads(data);save('example-plan.json',data)
    check(name=='blockstave-1-20480000-20480999.json','scoped filename')
    pairs=[('20480295','20480358'),('20480359','20480359'),('20480520','20480520'),('20480810','20480873'),('20480874','20480937'),('20480938','20480949')]
    check([(j['from'],j['to']) for j in example['jobs']]==pairs,'six exact independently expected job ranges')
    for item in example['jobs']:
        check(int(item['fromBlock'],16)==int(item['from']),'from hex equals decimal')
        check(int(item['toBlock'],16)==int(item['to']),'to hex equals decimal')
    check(sum(int(x['blocks']) for x in example['jobs'])==206,'all missing and only missing blocks exported')
    _,data=download(p,'csv');save('example-plan.csv',data);records=list(csv.DictReader(io.StringIO(data.decode())))
    check([(j['from'],j['to']) for j in records]==pairs,'CSV coverage');check(all(x['scope']==example['scope'] and x['chainId']=='1' for x in records),'CSV scoped')
    _,data2=download(p,'json');check(data2==json.dumps(example,indent=2,ensure_ascii=False).encode()+b'\n','repeat JSON deterministic')
    set_fields(p,cap='0');check(p.locator('#result').is_hidden(),'editing invalidates result')
    check(not p.locator('#json-btn').is_visible(),'old export hidden');go(p)
    check('at least one' in get(p,'form-error'),'invalid cap');check(p.evaluate("document.activeElement.id")=='cap','invalid focus')
    check(p.locator('#cap').get_attribute('aria-invalid')=='true','invalid field flagged')
    axe(p,'invalid form')
    p.once('dialog',lambda d:d.dismiss());p.locator('#demo-btn').click();check(p.locator('#cap').input_value()=='0','cancel reset preserves input')
    restore(p);check_state(p,{'m-jobs':'6'});check(not p.locator('#cap').get_attribute('aria-invalid'),'reset validity cleared')
    set_fields(p,chain='11',scope='events.final-42',start='0x0',end='0xf',cap='3',journal='complete 1 1\nfailed 2 5\npending 6 7')
    go(p);check_state(p,{'m-missing':'15','m-jobs':'6','m-percent':'6.3%'})
    check(p.locator('#scope-chain').inner_text()=='11','chain chip');check(get(p,'workspace-name')=='Custom journal','custom mode')
    load_file(p,'ranges.txt',b'# local\r\ncomplete 0x0 0xf\r\n');p.wait_for_function("document.querySelector('#journal').value.includes('# local')")
    check(p.locator('#result').is_hidden(),'import waits for analysis');go(p)
    check_state(p,{'m-jobs':'0','m-missing':'0','m-percent':'100%'});check('All blocks covered' in get(p,'job-rows'),'no jobs state')
    p.locator('#show-repeats').click();check('No block was scanned' in get(p,'intervals'),'no rescans state')
    _,empty=download(p,'json');check(json.loads(empty)['jobs']==[],'zero jobs downloads scoped empty plan')
    axe(p,'fully covered')
    load_file(p,'ranges.txt',b'complete 1 5\nbogus 1 9');p.wait_for_function("document.querySelector('#journal').value.includes('bogus')")
    go(p);check('line 2' in get(p,'form-error'),'malformed parsed against full input');check(p.locator('#result').is_hidden(),'could not export partially parsed input')
    load_file(p,'large.txt',b'#'*180001);p.locator('#form-error').get_by_text(re.compile('180,000 bytes')).wait_for()
    check('bogus' in p.locator('#journal').input_value(),'oversize file leaves current journal alone')
    set_fields(p,journal='');go(p);check_state(p,{'m-jobs':'6','m-percent':'0%'})
    set_fields(p,start='0',end='30',cap='1',journal='\n'.join('complete %s %s'%(i,i) for i in range(1,30,2)));go(p)
    check(p.locator('#intervals button').count()==5,'bounded interval list')
    check_state(p,{'m-missing':'16','m-jobs':'16'});p.locator('#i-next').click();check('6–10 of 16' in get(p,'int-count'),'interval pagination')
    p.get_by_role('button',name=re.compile(r'^Gap 6:')).click();check('5–8' in get(p,'job-count'),'interval selects correct jobs page')
    p.locator('#jump').fill('17');p.locator('#jump').press('Enter');check('between 1 and 16' in get(p,'jump-error'),'out-of-range jump error')
    p.locator('#jump').fill('16');p.locator('#jump').press('Enter');check('13–16' in get(p,'job-count'),'direct jump')
    maxblock=(1<<256)-1
    set_fields(p,start='0',end=str(maxblock),cap='1',journal='');go(p)
    check(p.locator('#json-btn').is_disabled() and p.locator('#csv-btn').is_disabled(),'export cap enforced');check('10,000' in get(p,'export-note'),'actionable export limit')
    p.locator('#jump').fill(str(maxblock+1));p.locator('#jump-btn').click()
    check(p.locator('#job-rows tr:last-child td:nth-child(2)').get_attribute('title')==str(maxblock),'last exact 256-bit height still previewable')
    check(p.locator('#j-next').is_disabled(),'no more huge jobs');check(within(p),'no overflow huge desktop')
    axe(p,'large integer job window')
    set_fields(p,journal='complete 0 0');go(p);check_state(p,{'m-percent':'<0.1%'})
    set_fields(p,journal='complete 1 '+str(maxblock));go(p);check_state(p,{'m-percent':'>99.9%','m-missing':'1'})
    set_fields(p,start='0',end='3999',cap='1',journal='\n'.join('complete %s %s'%(i,i) for i in range(1,4000,2)));go(p)
    check_state(p,{'m-percent':'50%','m-jobs':'2,000','m-missing':'2,000'})
    check(p.locator('#intervals button').count()==5,'maximum journal remains paged')
    _,many=download(p,'json');items=json.loads(many)['jobs']
    check(len(items)==2000 and items[0]['from']=='0' and items[-1]['to']=='3998','maximum journal produces every exact gap')
    check(all(int(x['from'])==i*2 and x['from']==x['to'] for i,x in enumerate(items)),'all 2,000 singleton jobs disjoint')
    set_fields(p,start='0',end=str(maxblock),cap='1',journal='complete 1 '+str(maxblock));go(p)
    for width in [320,340,360,375,390,414,480,560,640,679,680,681,720,768,849,850,851,900,1024,1280,1440,1920]:
        p.set_viewport_size({'width':width,'height':900});check(within(p),'no overflow huge at '+str(width))
        report['viewports'].append(width)
    restore(p)
    for width in report['viewports']:
        p.set_viewport_size({'width':width,'height':900});check(within(p),'demo fits '+str(width))
        check(p.locator('#chart').bounding_box()['width']>=220,'visible chart at '+str(width))
    p.set_viewport_size({'width':1280,'height':900});p.reload();p.keyboard.press('Tab')
    check(p.evaluate("document.activeElement.textContent")=='Skip to planner','first tab skip link')
    p.keyboard.press('Enter');check(p.evaluate("document.activeElement.id")=='main','skip route')
    p.locator('#show-repeats').focus();p.keyboard.press('Space')
    check(p.locator('#show-repeats').get_attribute('aria-pressed')=='true','keyboard toggle')
    p.locator('#show-gaps').focus();p.keyboard.press('Enter');p.keyboard.press('Tab');check(p.evaluate('document.activeElement.id')=='show-repeats','both labelled toggles in tab order');p.keyboard.press('Tab');p.keyboard.press('Space')
    check(p.locator('#intervals button').first.get_attribute('aria-pressed')=='true','keyboard interval selection')
    mobile=b.new_context(viewport={'width':390,'height':844},device_scale_factor=1,is_mobile=True,has_touch=True,offline=True,reduced_motion='reduce',accept_downloads=True)
    m=mobile.new_page();observe(m);m.goto(uri,wait_until='load');m.locator('#result').wait_for()
    if args.artifacts:m.screenshot(path=str(args.artifacts/'mobile.png'))
    check(within(m),'mobile fit');m.locator('#show-repeats').tap();check('Rescan' in m.locator('#intervals button').first.get_attribute('aria-label'),'touch rescan')
    m.locator('#show-gaps').tap();m.get_by_role('button',name=re.compile(r'^Gap 2:')).tap()
    check('20480520' in get(m,'interval-help'),'touch exact single block');m.locator('#view-jobs').tap();check(m.evaluate('document.activeElement.id')=='job-h','touch selected jobs')
    m.locator('#j-next').tap();check_state(m,{'job-count':'Jobs 5–6 of 6'});axe(m,'mobile touch')
    m.locator('#journal').fill('complete 0 1');m.locator('#analyze').tap();check(m.locator('#result').is_visible(),'mobile edit submits')
    check_state(m,{'m-missing':'1,000','m-jobs':'16','m-percent':'0%'})
    check(not errors,'no browser errors: '+str(errors))
    external=[r for r in requests if not r.startswith(('file:','blob:','data:'))]
    check(not external,'no network requests: '+str(external))
    report['externalRequests']=external;report['pageErrors']=errors
    mobile.close();ctx.close();b.close()
save('browser-report.json',(json.dumps(report,indent=2)+'\n').encode())
print(json.dumps({'chromium':report['chromium'],'checks':report['checks'],'layoutWidths':len(report['viewports']),'axeRuns':len(report['axe']),'externalRequests':len(report['externalRequests']),'pageErrors':len(errors)},indent=2))
