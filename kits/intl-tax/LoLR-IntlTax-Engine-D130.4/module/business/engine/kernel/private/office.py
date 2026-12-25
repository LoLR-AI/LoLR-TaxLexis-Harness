"""Integration-test authority only. Called by the trusted packaging host, never by chat.
Immutable checkpoints and a separately checked head catch drift, not a local administrator.
"""
import os,sys,json,re,secrets,hashlib,sqlite3,shutil,tempfile
from pathlib import Path
from contextlib import contextmanager
from service.source import require,Archive,h
from service.vault import Desk,library,dump
from service.decision import replay
from core.consult import evaluate,view
from bridge import mandate,balance

BASE=Path(__file__).resolve().parent
def load(n):return json.loads((BASE/'rules'/(n+'.json')).read_text())
def same(x,keys):
    require(type(x)is dict and set(x)==set(keys.split()),'fields')
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def write(p,data):
    with p.open('xb')as f:
        f.write(dump(data).encode());f.flush();os.fsync(f.fileno())
def require_id(s):require(type(s)is str and bool(re.fullmatch('[a-f0-9]{32}',s)),'identifier')
def open_record(state):
    head=json.loads((state/'HEAD').read_text())
    require_id(head['path'])
    leaf=state/head['path']
    require(not leaf.is_symlink() and leaf.is_dir(),'checkpoint')
    for k in ['office.json','desk.db']:
        f=leaf/k
        require(not f.is_symlink()and f.is_file()and sha(f)==head[k],'drift')
    return leaf,json.loads((leaf/'office.json').read_text())
def save(state,name,meta):
    leaf=state/name
    write(leaf/'office.json',meta)
    for ext in ('-journal','-wal','-shm'):require(not (leaf/('desk.db'+ext)).exists(),'unfinished')
    fd=os.open(str(leaf/'desk.db'),os.O_RDONLY)
    try:os.fsync(fd)
    finally:os.close(fd)
    item={'path':name,'desk.db':sha(leaf/'desk.db'),'office.json':sha(leaf/'office.json')}
    out=state/(name+'.pending');write(out,item);os.replace(out,state/'HEAD')
def init(state):
    state.mkdir(mode=0o700)
    name=secrets.token_hex(16);(state/name).mkdir()
    Desk(state/name/'desk.db',{}).close()
    save(state,name,dict(bindings={},records={},events=[],current={}))
def evaluate_sheet(payload):
    same(payload,'op code as_of evidence')
    name=payload['code'];require(name in ('credit','trade','residence'),'unknown program')
    p=load(name)
    rows=payload['evidence']
    require(type(rows)is list and len(rows)<=64,'rows')
    reg={'primary':['archive'],'copy':['archive'],'second':['ledger']}
    request=dict(package=name,subject='synthetic',object='trial',as_of=payload['as_of'],scope='X',objective='report',observations=rows)
    result=evaluate(p,request,reg)
    require(result['issued']is False and result['simulation'],'release disabled')
    return p,result,h([p,reg,request])

def amount(payload):
    p,result,binding=evaluate_sheet(payload)
    return dict(detail=view(result),binding=binding,receipt=h(result))

def sheet_review(payload,decision):
    # Redo the computation from the current inputs, check the receipt, then project only fixed labels.
    pack,result,binding=evaluate_sheet(payload)
    require(h(result)==decision['receipt'],'sheet identity')
    if 'binding' in decision:
        require(binding==decision['binding'] and decision['detail']==view(result),'sheet result')
    else:require(result['status']==decision['state'],'sheet status')
    issues=[]
    for field,reason in result['issues'].items():
        if field not in pack['fields']:continue
        label=pack['fields'][field]['label']
        if reason in ('conflict','original_conflict','event_conflict'):detail='两份记录不一致'
        elif reason in ('missing','missing_reference','original_missing'):detail='缺少原始记录'
        elif reason in ('await_recheck','need_origin'):detail='尚缺第二条独立来源'
        else:detail='口径或输入待核'
        issues.append(label+'的'+detail)
    return dict(status=result['status'],issues=issues)

class Office:
    def __init__(self,state):
        self.state=state;self.pack=load('pack')
        self.lib=library(self.pack,load('texts'));self.root=next(iter(self.lib))
        require(self.root==load('pinned')['catalog'] ,'catalog')
        from service.second import inspect
        self.opinions=inspect(self.pack,load('texts'),load('second'),load('reference'))
        require(bool(self.opinions) and not any(o['problems'] for o in self.opinions),'independent review')
    @contextmanager
    def batch(self,dirty):
        # Caller holds the process lock. Work off an immutable copy, then publish the new head.
        leaf,meta=open_record(self.state)
        name=secrets.token_hex(16)
        tmp=self.state/name;tmp.mkdir(mode=0o700)
        try:
            shutil.copyfile(leaf/'desk.db',tmp/'desk.db')
            db=Desk(tmp/'desk.db',self.lib)
            try:
                require(db.db.execute('pragma quick_check').fetchall()==[('ok',)],'database')
                yield db,meta
            finally:db.close()
            if dirty:
                save(self.state,name,meta);tmp=None
        finally:
            if tmp is not None:shutil.rmtree(tmp)
    def call(self,x):
        op=x['op']
        if op=='capabilities':
            same(x,'op');return load('capabilities')
        if op=='compute':return amount(x)
        if op=='reconcile':
            same(x,'op period')
            a=balance.trial(x['period'],'RCF',host_verified=True)
            return {k:a[k] for k in ('action','display','strict','needs','digest','issued')}
        require(op in ['submit','preview','confirm','return','read','revoke','status','link','lookup','events'],'action')
        dirty=op in ['submit','confirm','return','revoke','link']
        with self.batch(dirty)as (db,meta):
            if op=='events':
                same(x,'op');return dict(events=meta['events'])
            if op=='submit':out=self.submit(db,meta,x)
            else:
                rid=x['id'];require_id(rid)
                rec=meta['records'].get(rid)
                require(rec is not None,'denied')
                reader=(rec['org'],'reader')
                live=db.read(reader,rid);status=live['state']
                token=h([rid,rec['org'],rec['binding'],rec['root'],rec['proposal'],rec['mandate'],rec['view']])
                if op in ('preview','status','read','lookup','revoke'):
                    same(x,'op id')
                if op=='preview':
                    require(status=='review','unavailable')
                    out=dict(id=rid,tag=token,view=json.loads(db._read(rid)[4])['view'],mandate=rec['mode'])
                elif op in ('confirm','return'):
                    same(x,'op id tag')
                    require(status=='review'and secrets.compare_digest(x['tag'],token),'changed draft')
                    db.review((rec['org'],'reviewer'),rid,'current' if op=='confirm'else 'returned',rec['view'])
                    out=dict(id=rid,state=db.read(reader,rid)['state'])
                elif op=='revoke':
                    # Resolve the matter head even when the reader has only an earlier receipt.
                    head=meta['current'][rec['case']]
                    db.revoke(reader,head);out=dict(id=rid,state=db.read(reader,rid)['state'])
                elif op=='link':
                    same(x,'op id sid')
                    require(status in ('review','current')and rid not in meta['bindings']and x['sid']not in meta['bindings'].values(),'link')
                    require(type(x['sid'])is str and re.fullmatch('[a-zA-Z0-9_.-]{1,150}',x['sid']),'session')
                    meta['bindings'][rid]=x['sid'];out=dict(id=rid,linked=True)
                elif op=='lookup':out=dict(state=status,sid=meta['bindings'].get(rid))
                elif op=='status':out=dict(id=rid,state=status)
                else:out=live
            if dirty:
                ev=dict(seq=len(meta['events'])+1,op=op,record=h(out['id']),result=out.get('state','linked'),
                    previous=meta['events'][-1]['digest']if meta['events']else None)
                ev['digest']=h(ev);meta['events'].append(ev)
            return out
    def submit(self,db,m,x):
        same(x,'op subject matter previous turn form')
        org='test-office'
        for k in ('subject','matter'):require(type(x[k])is str and re.fullmatch('demo-[A-Za-z0-9_-]{1,64}',x[k]),'demo identity')
        c=h([org,x['subject'],x['matter']]);prior=x['previous']
        require(m['current'].get(c)==prior,'stale')
        request=dict(subject=x['subject'],matter=x['matter'],turns=[])
        if prior is not None:
            require_id(prior)
            require(db.read((org,'reader'),prior)['state']in('review','current','returned'),'prior unavailable')
            request=json.loads(db._read(prior)[3])
        request['turns'].append(x['turn'])
        forms=(m['records'][prior]['forms'] if prior else [])+[x['form']]
        report=mandate.run(self.pack,request,forms,trusted_input=True,host_verified=True)[-1]
        if report['mode'] not in ('same','correct'):
            # A trusted host submitting a new, incomplete commission must not leave old advice readable.
            if prior is None: raise ValueError('mandate required')
            db.revoke((org,'reader'),prior)
            return dict(id=prior,state='revoked',reason='reconfirm_as_new_matter')
        request['turns'][-1]['priorities']=report['received']
        p,cat,docs=self.lib[self.root]
        final,w=list(replay(p,request,Archive(cat,self.root,docs)))[-1]
        require(w['view']['kind']=='complete'and w['view']['claim']==report['arms']['selective'],'incomplete')
        rid=db.start(org,'reader','author','reviewer',self.root,request,w,prior)
        m['records'][rid]=dict(org=org,case=c,root=self.root,forms=forms,binding=w['binding'],view=w['view_digest'],
            mandate=report['digest'],mode=report['mode'],proposal=h(w))
        m['current'][c]=rid
        return dict(id=rid,state='review',revision=w['revision'],mode=report['mode'],viewDigest=w['view_digest'],binding=w['binding'])
