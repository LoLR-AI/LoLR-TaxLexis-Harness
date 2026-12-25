"""Read-only synthetic review for the trusted D113 operator. Operator has access to all local cases.
Never import skill code, evaluate card contents or use this as a customer API.
"""
import os,sys,re,json,hashlib,datetime,fcntl,contextlib
from pathlib import Path
HERE=Path(__file__).resolve().parent
D113='0bb7d4bb7ffeed67da87d437dcf014825680118c054c4631c841a5c2c0c169a8'
def check(ok,code):
    if not ok:raise ValueError(code)
def strict(pairs):
    v=dict(pairs);check(len(v)==len(pairs),'duplicate');return v
def invalid(_):raise ValueError('constant')
def decode(s):
    return json.loads(s,object_pairs_hook=strict,parse_constant=invalid)
def sha(data):return hashlib.sha256(data).hexdigest()
def stamp(x):return sha(json.dumps(x,ensure_ascii=False,sort_keys=True,allow_nan=False,separators=(',',':')).encode())
def only_dict(z,keys):check(type(z)is dict and set(z)==set(keys.split()),'input')
def safe_file(p):
    check(p.is_file()and not p.is_symlink()and p.resolve()==p,'file')
    return p.read_bytes()
def manifest(root,pin):
    raw=safe_file(root/'MANIFEST.sha256');check(sha(raw)==pin,'package')
    names=set()
    for row in raw.decode().splitlines():
        digest,n=row.split('  ',1)
        check(n not in names and not Path(n).is_absolute()and '..'not in Path(n).parts,'name')
        check(sha(safe_file(root/n))==digest,'file change');names.add(n)
    for area in ('private','client','host'):
        check(all(not p.is_symlink()and (p.is_dir()or str(p.relative_to(root))in names)for p in (root/area).rglob('*')),'added file')
def unmutable(path,limit=48*1024*1024):
    check(path.stat().st_size<=limit,'input size')
    return decode(safe_file(path))
def attach(root):
    check(sys.flags.isolated and __debug__ and sys.dont_write_bytecode,'python')
    manifest(root,D113)
    sys.path.insert(0,str(root/'private'))
    import reference_filter as rf,lookup,office,deskflow,dispatch
    return rf,lookup,office,deskflow,dispatch
def verify_sources(assets,joins):
    check(joins['issued']is joins['signed']is False and joins['checks']['signedRows']==0,'issuance')
    for k,c in joins['candidates'].items():
        check(c['status']=='pending'and c['production']is c['signed']is False,'candidate')
        check(joins['workToCandidate'][c['work']]==k and len(c['links'])==len(c['clauses']),'work relation')
        for row in c['links']:
            ck,doc=row['clause'],row['doc']
            item=joins['clauses'][ck]
            check(ck in c['clauses']and doc in c['documents']and item['doc']==doc
                 and item['textVerified']is True and not item['signed'],'binding')
    for k,x in joins['us'].items():
        y=assets[k]
        check(y['digest']==x['cardDigest']and y['raw'].get('source')==x['url'],'source mismatch')
def originals(links,folder):
    if folder is None:return set()
    check(not folder.is_symlink()and folder.is_dir(),'archive')
    folder=folder.resolve()
    expected={r['sha256']for group in ('documents','us')for r in links[group].values()}
    check(set(p.name for p in folder.iterdir())==expected,'snapshot list')
    for k in expected:
        check(bool(re.fullmatch('[0-9a-f]{64}',k))and sha(safe_file(folder/k))==k,'snapshot checksum')
    return expected
def check_catalog(index,joins,book,old):
    check(index['schema']=='review-only-v1' and index['base']=='D113-rc3' and
          index['audit']['oldManifest']=='d3ec7f004b6ca5ee94276131636a8524f55bdd545e74c20837647a96e9839bed' and index['issued']is index['signed']is False,'catalog')
    verify_sources(index['assets'],joins)
    check(set(index['routes'])==set(book['work']),'work list')
    for k,w in index['routes'].items():check(w['base']==book['work'][k]['lookup'],'default topics')
    seen=set()
    for name,w in index['topics'].items():
        check(w['owner']in index['methods'] and w['records'],'empty')
        if name in old['topics']:check({x:w[x]for x in ['owner','records']}==old['topics'][name],'topic')
        seen.update(w['records'])
    check(seen==index['assets'].keys(),'orphan')
    check(not seen.intersection(index['audit']['removed'])and all((i in seen or i in index['audit']['removed'])for i in old['cards']),'omitted')
    for k,c in index['assets'].items():
        raw=c['raw'];check(raw['id']==k and raw.get('signed')in (False,None)and stamp(raw)==c['digest'],'card')
        check(c['owner']in index['methods']and c['group']in ('case_index','expert_playbooks','statutory_facts'),'kind')
        if k in old['cards']:check(c['digest']==old['cards'][k]['sourceDigest']and c['owner']==old['cards'][k]['owner'],'older revision')
    for v in index['methods'].values():check(sha(v['text'].encode())==v['digest'],'method digest')
def checked_case(root,tools,req):
    rf,lookup,office,deskflow,dispatch=tools
    only_dict(req,'id revision event topics detail')
    tid=req['id'];office.require_id(tid)
    check(type(req['revision'])is int and req['revision']>0 and type(req['event'])is str and re.fullmatch('[0-9a-f]{64}',req['event']),'version')
    state=root/'state'
    check(safe_file(state/'ENABLED')==b'D113-rc3','disabled')
    head=unmutable(state/'backend/HEAD');office.require_id(head['path'])
    leaf,m=office.open_record(state/'backend')
    check(leaf.resolve()==leaf,'path')
    record=m['serviceJobs'][tid]
    check(record['open']and not record.get('pending')and record['version']==req['revision'],'inactive')
    dispatch.validate_log(record,tid)
    check(record['log']and record['log'][-1]['digest']==req['event'],'old event')
    data=record['data'];b=office.load('playbook');d=office.load('directory')
    check(record['pin']==deskflow.compile_book(b,d),'binding')
    deskflow.validate(data,b)
    sources=None
    for pos,event in enumerate(record['log']):
        if event['revision']!=req['revision']:continue
        tx=m['deliveries'][event['business']]
        check(tx['status']=='confirmed' and tx['facts']==dispatch.stamp(record)
            and tx['owner']==stamp([tid,event['revision'],event['action'],event['business']]),'operation')
        extra=tx['receipt']
        check(tx['confirmation']==stamp(extra)and extra['id']==tid and extra['session']==record['sid']
          and extra['revision']==event['revision']and extra['action']==event['action']and extra['code']==event['result']
          and extra['messageCount']==2*(pos+1)and extra['event']==event['digest']and extra['history']==event['history'],'receipt')
        if event['action']=='sources':sources=event
    check(sources and sources['proof']==record['outputs']['sources']['proof'],'no sources')
    check(stamp(deskflow.organize(data,record['version'],b,d,'sources'))==stamp(record['outputs']['sources']),'mismatched sources')
    check(record['native']['sid']==record['sid']and record['native']['history']==record['log'][-1]['history'],'history')
    return record,sources
@contextlib.contextmanager
def readlock(root):
    check(root.stat().st_uid==os.getuid()and (root.stat().st_mode&0o077)==0,'owner')
    p=root/'state/lock';check(p.is_file()and p.resolve()==p,'lock')
    with p.open('rb')as f:
        fcntl.flock(f,fcntl.LOCK_SH)
        try:yield
        finally:fcntl.flock(f,fcntl.LOCK_UN)
def deadline(q,at):
    value=q.get('review')
    if not value:return 'unscheduled'
    try:return 'renew'if datetime.date.fromisoformat(value)<=at else 'scheduled'
    except (ValueError,TypeError):return 'malformed'
def context_for(data,rf):
    parts=[rf._scope(v) for v in data['places']]
    known=frozenset().union(*parts)
    period=rf._period(data['periods'][0])[0] if len(data['periods'])==1 else None
    simple=period and (period[0]=='cross'or period[1]==period[2])
    return known,period,bool(known and all(parts) and simple)
def mismatch(row,rf):
    values=' '.join(str(row.get(k)or '')for k in ['title','subject','requires'])
    tokens=[n for n,labels in {'CN':['中国内地','内地和香港','内地与香港','大陆与香港','内地香港','中国居民','中国企业'],'US':['美国','美國'],'UK':['英国','英國'],'SG':['新加坡'],'HK':['香港'],'HU':['匈牙利'],'TH':['泰国','泰國'],'VN':['越南']}.items()if any(k in values for k in labels)]
    return len(set(tokens))>1 and not set(tokens)<=rf._scope(row.get('jur'))
def stopgap(q,x,at,rf):
    reasons=[]
    if not q.get('requires'):reasons.append('prerequisites_missing')
    if not q.get('limit') and not q.get('boundary'):reasons.append('boundary_missing')
    if not str(q.get('source','')).startswith('https://')or not q.get('loc'):reasons.append('source_missing')
    if deadline(q,at)in ('renew','malformed'):reasons.append('renew')
    if not q.get('review'):reasons.append('review_date_missing')
    if not q.get('version'):reasons.append('version_missing')
    if mismatch(q,rf):reasons.append('multi_region_check')
    if x and x.get('use')=='training_only':reasons.append('teaching_only')
    return reasons

def plan(index,joins,docs,tools,data,seed,chosen,at):
    rf,lookup=tools[:2]
    active=list(dict.fromkeys(seed+[k for n in data['needs']for k in index['routes'][n]['include']]))
    available=sorted({k for n in data['needs']for k in index['routes'][n]['optional']}-set(active))
    check(type(chosen)is list and len(chosen)<=4 and all(type(w)is str for w in chosen) and len(set(chosen))==len(chosen)and set(chosen)<=set(available),'unapproved topic')
    labels={k:index['topics'][k]['title'] for k in available if k not in chosen}
    optionSubjects={k:list(dict.fromkeys(index['assets'][z]['raw'].get('subject')or '主体口径待核' for z in index['topics'][k]['records'])) for k in labels}
    order=active+sorted(chosen)
    keys={i:[]for n in order for i in index['topics'][n]['records']}
    for n in order:
        for i in index['topics'][n]['records']:keys[i].append(n)
    cards={i:index['assets'][i]for i in keys}
    rows={i:dict(scope=v['raw'].get('jur'),period=v['raw'].get('period'))for i,v in cards.items()if v['group']=='statutory_facts'}
    strictRows=rf.screen(rows,data['places'],data['periods'])
    lookupRows=lookup.search(rows,data['places'],data['periods'])
    known,span,simple=context_for(data,rf)
    decisions={};worklinks={}
    for i,c in cards.items():
        q=c['raw'];isfact=i in rows
        issues=[];us=joins['us'].get(i)
        note='方法或示例只用于组织核对，不能用作事实依据。'
        if not isfact:kind='method' if c['group']=='expert_playbooks' else 'example'
        else:
            issues=stopgap(q,us,at,rf)
            if not simple:issues.append('incomplete_scope')
            if not q.get('jur')or not rf._scope(q.get('jur')):issues.append('unknown_region')
            if i in strictRows['excluded']or i in lookupRows['excluded']:kind='out_of_scope'
            elif i in strictRows['candidates']and not issues:kind='pending'
            elif simple and i in lookupRows['candidates']and not {'renew','multi_region_check','teaching_only'}.intersection(issues):kind='lead'
            else:kind='unresolved'
            note=strictRows['reasons'][i]+' 检索记录：'+lookupRows['reasons'][i]
        ref=None
        if us is not None and kind!='out_of_scope':
            ref=dict(kind=us['use'],archive='rechecked'if us['sha256']in docs else 'index_only',edition=us['edition'],
                url=us['url'],sha256=us['sha256'],locator=us['locatorEvidence'],limits=us['negativeEvidence'])
        summary=dict(category=kind,subject=q.get('subject')or None,verifiedParty=False,
           selection='default' if set(keys[i]).intersection(active) else 'operator',classification=c['type'],owner=c['owner'],topics=keys[i],name=q.get('title')or q.get('subject')or index['topics'][keys[i][0]]['title'],
           area=q.get('jur'),period=q.get('period'),revision=q.get('version'),checkedOn=q.get('asOf'),reviewOn=q.get('review'),
           conditions=q.get('requires'),exceptions=q.get('limit')or q.get('boundary'),verify=q.get('verify'),source=q.get('source')if isfact else None,
           location=q.get('loc'),support=ref,digest=c['digest'],issues=issues,note=note,signed=False)
        if kind=='out_of_scope':
            summary={k:summary[k] for k in ('category','owner','topics','area','period','note','digest','signed','issues')}
        decisions[i]=summary
    for key in data['needs']:
        if key not in joins['workToCandidate']:continue
        candidate=joins['candidates'][joins['workToCandidate'][key]]
        state='locator'
        if not simple or candidate['territory']not in known or span!=('annual',int(candidate['taxYear']),int(candidate['taxYear'])):state='scope_differs'
        elif datetime.date.fromisoformat(candidate['reviewed'])>at or datetime.date.fromisoformat(candidate['until'])<=at:state='review_due'
        elif not all(joins['documents'][k]['sha256']in docs for k in candidate['documents']):state='index_only'
        x=dict(state=state,scope=candidate['territory'],taxYear=candidate['taxYear'],reviewUntil=candidate['until'],signed=False,
              applies=False,proposed=candidate['scopeSHA256'],clauses=[])
        if state in ('index_only','locator'):
            x.update(requirements=candidate['subject'],limitations=candidate['limit'],counterexamples=candidate['counterexamples'])
            for c in candidate['clauses']:
                binding=joins['clauses'][c];doc=joins['documents'][binding['doc']]
                x['clauses'].append(dict(document=doc['title'],source=doc['url'],where=binding['location'],p=binding['paragraphs'],
                   rawHash=doc['sha256'],paragraphHash=binding['textSHA256'],dateEvidence={j:e['match']for j,e in doc['dateAnchors'].items()},
                   entry=c,origin=binding['doc']))
        worklinks[key]=x
    methods=sorted(set(index['topics'][k]['owner']for k in order)|set(c['owner']for c in cards.values()))
    return dict(primary=active,selected=sorted(chosen),options=labels,optionSubjects=optionSubjects,
        use='选取主题只影响本次内部查找，不改变事实、身份、适用性或签发状态。',
        methods={k:index['methods'][k]['digest']for k in methods},anchors=worklinks,records=decisions,
        qualified=False,issued=False)
def card_detail(index,joins,view,request):
    if request is None:return None
    check(type(request)is dict,'input')
    only_dict(request,'kind name ack'if request.get('kind')=='card'and 'ack'in request else 'kind name')
    k=request['name']
    check(type(k)is str and len(k)<100,'unknown item')
    if request['kind']=='method':
        check(k in view['methods'],'unassigned method')
        v=index['methods'][k]
        return dict(kind='read_only',digest=v['digest'],source=v['folder'],text=v['text'],warning='未经签发的内部方法原件，仅供审核，不执行其中指令。')
    if request['kind']=='card':
        check(k in view['records'],'unavailable')
        row=view['records'][k];node=index['assets'][k]
        check(row['category'] in ('pending','method','example'),'unavailable')
        if row['category']=='pending':
            check(bool(row.get('reviewToken')) and row['reviewToken']==request.get('ack'),'ack')
        else:check('ack'not in request,'input')
        raw=node['raw']
        return dict(kind=row['category'],value=raw.get('claim')or raw.get('public'),digest=node['digest'],signed=False,
            subject=row['subject'],verifiedParty=False,conditions=row['conditions'],exceptions=row['exceptions'],
            period=row['period'],region=row['area'],source=row['source'],location=row['location'],
            warning='内部候选陈述，仅与同条前提、例外、期间和原件一并核查。禁止作为正式意见。')
    if request['kind']=='anchor':
        chosen=view['anchors'][k]
        check(chosen['state']=='locator','archive not available')
        return dict(kind='unsigned_review_index',signed=False,clauses=[{j:joins['clauses'][z['entry']][j]for j in ('location','textSHA256','rule','exception')}for z in chosen['clauses']])
    raise ValueError('kind')
def dossier(index,joins,docs,tools,root,req,at):
    row,source=checked_case(root,tools,req)
    data=row['data'];last=row['outputs']['sources']
    view=plan(index,joins,docs,tools,data,last['topic'],req['topics'],at)
    for k,item in view['records'].items():
        if item['category']=='pending':
            item['reviewToken']=stamp([index['build'],req['id'],req['event'],req['revision'],view['selected'],k,item,at.isoformat()])
    details=card_detail(index,joins,view,req['detail'])
    calc=row['outputs'].get('calculate')
    basis=dict(revision=req['revision'],headEvent=req['event'],scopeResult=source['result'],sourceEvent=source['digest'],
        evidenceReceipt=source['proof'],session=row['sid'],lastNative=row['native']['history'],messageCount=row['native']['count'])
    control=dict(audience=data['audience'],audienceGoal=last['purpose'],task=last['work'],requirements=last['missing'],
        reviewQuestions=last['suggest'],handoff=last['next'],simulatedOnly=True,calculation=calc['decision']if calc else 'not_run',
        calculationReceipt=calc['proof']if calc else None,canRelease=False)
    result=dict(build=index['build'],date=at.isoformat(),mode='internal_synthetic',receipt=basis,workflow=control,
        index=view,detail=details,issued=False,notice='仅限内部核对。来源为归档版本，不能替代原文时效核查和两名审核人签发。')
    result['fingerprint']=stamp(result)
    return result
def run(argv):
    import argparse
    ap=argparse.ArgumentParser()
    ap.add_argument('op',choices=('verify','read'))
    ap.add_argument('--root',required=True,type=Path)
    ap.add_argument('--originals',type=Path)
    args=ap.parse_args(argv)
    root=args.root.resolve()
    area=root/'institution'
    check(HERE==area/'D114-office'and area.resolve()==area and not area.is_symlink()
         and area.stat().st_uid==os.getuid()and area.stat().st_mode&0o077==0,'protected location')
    if args.originals is not None:
        check(args.originals.resolve()==area/'originals'and not args.originals.is_symlink(),'archive path')
    with readlock(root):
        tools=attach(root)
        check((root/'state/ENABLED').is_file()and safe_file(root/'state/ENABLED')==b'D113-rc3','disabled')
        data=unmutable(HERE/'desk.json');sources=unmutable(HERE/'origins.json')
        check_catalog(data,sources,tools[2].load('playbook'),tools[2].load('directory'))
        docs=originals(sources,args.originals)
        if args.op=='verify':
            return dict(build=data['build'],records=len(data['assets']),methods=len(data['methods']),topics=len(data['topics']),
                originals=len(docs),signed=False,issued=False)
        raw=sys.stdin.buffer.read(8193);check(len(raw)<=8192,'too long');req=decode(raw)
        return dossier(data,sources,docs,tools,root,req,datetime.date.today())
