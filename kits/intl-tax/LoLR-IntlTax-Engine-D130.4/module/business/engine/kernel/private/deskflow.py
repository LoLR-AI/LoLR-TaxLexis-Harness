"""Structured intake and four bounded operations. Incoming user text has no authority."""
import secrets,re
from copy import deepcopy
from reference_filter import screen
from evidence_map import material
from lookup import search
from service.source import h,require
from office import load,amount,same,require_id
def ordered(xs):return list(dict.fromkeys(xs))
def bounded(v):
    return type(v)is str and 0<len(v)<=96 and v==v.strip() and v.isprintable()
def unique(v,nonempty=False):
    return type(v)is list and 0<=len(v)<=40 and (not nonempty or bool(v))and all(bounded(z)for z in v) and len(set(v))==len(v)
def compile_book(b,d):
    require(d['mode']=='reference-locator-only','rights')
    links=[]
    for key,row in d['topics'].items():
        require(row['owner']in d['skills'] and unique(row['records']),'topic')
        for ident in row['records']:
            src=d['cards'][ident]
            require(src['internalOnly'] is True and src['signed'] is False and src['owner']in d['skills'],'unreviewed only')
            if row['owner']!=src['owner']:links.append([key,ident,src['owner']])
    require(sorted(links)==sorted(d['links']),'unapproved alias')
    require(all(z in d['topics']for x in b['work'].values()for z in x['lookup']) and
            all(i in d['topics']for i in b['extras'].values()),'route')
    return h([b,d])

def validate(data,b):
    same(data,'audience needs places periods have sheets'+(' byTask' if 'byTask' in data else ''))
    require(data['audience']in b['roles'],'role')
    keys=data['needs']
    require(unique(keys,True)and set(keys)<=b['work'].keys(),'needs')
    require(all(unique(data[k])for k in ('places','periods','have')),'intake')
    allowed={v for k in keys for v in b['work'][k]['documents']}
    require(set(data['have'])<=allowed,'unexpected document')
    material(data,b)
    plans=[b['work'][x]['compute']for x in keys if b['work'][x]['compute']]
    sheets=data['sheets'];require(type(sheets)is dict and sheets.keys()<=set(plans),'wrong worksheet')
    for kind,request in sheets.items():
        require(request['code']==kind and request['op']=='compute','wrong program')
        same(request,'op code as_of evidence')
        for row in request['evidence']:same(row,'field source unit value')
        require(len(request['evidence'])<=64,'limit')

def organize(data,version,b,d,action):
    tasks=[b['work'][k]for k in data['needs']]
    audience=data['audience'];role=b['roles'][audience]
    docs=material(data,b)
    gaps=set(d for m in docs.values() for d in m['missing'])
    pending=ordered(k for x in tasks for k in x['documents'] if k in gaps)
    programs=ordered(x['compute']for x in tasks if x['compute'])
    look=ordered(y for q in tasks for y in q['lookup'])
    for tag,on in [('compute',programs),('changed',version>1),('analysis',len(tasks)>1)]:
        if on and b['extras'][tag] not in look:look.append(b['extras'][tag])
    lookup=ordered(v for q in look for v in d['topics'][q]['records'])
    # Only locators. A directory hit says nothing about legal applicability.
    selected={i:d['cards'][i]for i in lookup}
    owners=ordered([d['topics'][q]['owner']for q in look]+[l['owner']for l in selected.values()])
    require(all(not s['signed'] and s['internalOnly'] for s in selected.values()),'unapproved')
    needs='place'if not data['places']else 'period'if not data['periods']else 'records'if pending else ''
    result=dict(work=[q['name']for q in tasks],purpose=role[0],next=role[1],missing=pending,
       scope=needs or 'listed',suggest=[q['ask']for q in tasks],topic=look,components=owners,requiredPrograms=programs,
       approved=False,executed={},sourceLocators={},issued=False,revision=version)
    if needs=='place':result['next']='先确认涉及哪些国家或地区。'
    elif needs=='period':result['next']='先确认涉及的年度或期间。'
    elif pending:result['next']='下一项只需核对'+pending[0]+'。'+role[1]
    elif audience=='business':result['next']='材料类别已经列齐。请核对期间和凭据来源，交经办人复查，先不要办理。'
    if action=='prepare':kind=needs or 'ready'
    elif action=='sources':
        if needs in ('place','period'):kind=needs
        else:
            indexes=screen(selected,data['places'],data['periods'])
            parts=[indexes[n]for n in ('candidates','excluded','unresolved')]
            require(indexes['signed'] is False and sorted(sum(parts,[]))==sorted(selected),'partition')
            result['screen']=indexes
            result['discovery']=search(selected,data['places'],data['periods'])
            result['reviewOnly']=[k for k in result['discovery']['candidates']if k not in indexes['candidates']]
            result['reviewLinks']={k:selected[k]for k in result['reviewOnly']}
            require(not set(result['reviewOnly'])&set(indexes['excluded']),'conflicting region filters')
            result['sourceLocators']={k:selected[k]for k in indexes['candidates']}
            kind='pending'if indexes['candidates']else 'unresolved'if indexes['unresolved']else 'missing'
            if kind=='unresolved':result['next']='请先补核资料的原始地区、版本与适用期间。'
            if kind=='missing':result['next']='未定位到本范围内的依据，请补充来源。'
    elif action=='calculate':
        # Only a confirmed single period matching the packet; demo program uses a synthetic scope.
        if not programs:kind='not_calc'
        elif needs:kind=needs
        elif len(data['periods'])!=1 or any(str(r['as_of'])[:4]!=data['periods'][0]for r in data['sheets'].values()):kind='mismatch'
        elif set(programs)!=set(data['sheets']):kind='worksheet'
        else:
            results={}
            for code in programs:
                results[code]=amount(data['sheets'][code])
            if any(r['detail']['status']!='complete'for r in results.values()):
                result['executed']={k:dict(state=v['detail']['status'],receipt=v['receipt'])for k,v in results.items()};kind='recheck'
            else:
                result['executed']=results;kind='calculated'
    elif action=='next':kind=needs or audience
    else:raise ValueError('unsupported prompt')
    result['decision']=kind
    result['proof']=h([data,result]);return result

class Work:
    def __init__(self,office):
        self.o=office;self.b=load('playbook');self.d=load('directory')
        self.pin=compile_book(self.b,self.d)
    def cmd(self,x):
        op=x['op']
        if op=='menu':
            same(x,'op')
            return dict(audiences={k:v[0]for k,v in self.b['roles'].items()},options={k:{s:v[s]for s in ('name','documents','compute')}for k,v in self.b['work'].items()})
        if op=='intake':
            same(x,'op subject matter data')
            for k in ('subject','matter'):require(re.fullmatch('demo-[A-Za-z0-9_-]{1,64}',x[k]),'demo only')
            validate(x['data'],self.b)
            with self.o.batch(True)as (_,m):
                cases=m.setdefault('serviceJobs',{})
                key=h(['trial',x['subject'],x['matter']])
                require(not any(q['key']==key for q in cases.values()),'duplicate job')
                tid=secrets.token_hex(16)
                cases[tid]=dict(key=key,version=1,data=deepcopy(x['data']),pin=self.pin,open=True,sid=None,log=[],outputs={})
                return dict(id=tid,revision=1,state='private')
        tid=x['id'];require_id(tid)
        with self.o.batch(op in ('amend','withdraw'))as (_,m):
            r=m.get('serviceJobs',{}).get(tid);require(r and r['pin']==self.pin,'unknown')
            if op=='activity':
                same(x,'op id')
                if r['open']:
                    prior=None;last={}
                    for row in r['log']:
                        require(row['case']==h([tid,r['sid']]) and row['catalog']==self.pin and row['previous']==prior and h({k:v for k,v in row.items()if k!='digest'})==row['digest'],'broken chain')
                        prior=row['digest']
                        if row['revision']==r['version']:last[row['action']]=row['proof']
                    require(set(last)==set(r['outputs']),'stale output')
                    for a,y in r['outputs'].items():
                        require(y['proof']==last[a]==h([r['data'],{k:v for k,v in y.items()if k!='proof'}]),'altered output')
                return dict(state='withdrawn') if not r['open']else dict(id=tid,revision=r['version'],history=r['log'],latest=r['outputs'])
            require(r['open'] and type(x['revision'])is int and x['revision']==r['version'],'stale')
            from dispatch import retire
            retire(m,r)
            if op=='withdraw':
                same(x,'op id revision')
                r['open']=False;r['outputs']={}
                return dict(id=tid,state='withdrawn')
            require(op=='amend','work')
            same(x,'op id revision patch')
            patch=x['patch'];require(type(patch)is dict and patch and patch.keys()<=set(r['data'])|{'byTask'}and 'audience'not in patch,'patch')
            data=deepcopy(r['data'])
            if any(k in patch for k in ('places','periods','needs','have','byTask')):data['sheets']={}
            if any(k in patch for k in ('needs','have')):data.pop('byTask',None)
            if 'needs'in patch:data['have']=[]
            data.update(patch);validate(data,self.b)
            r.update(data=data,outputs={},version=r['version']+1)
            return dict(id=tid,revision=r['version'],state='changed')
    def target(self,tid):
        require_id(tid)
        with self.o.batch(False)as (_,m):
            r=m.get('serviceJobs',{}).get(tid);require(r and r['pin']==self.pin,'unknown')
            require(r['open'] or r['sid'],'denied')
            return r['sid'],r['version']
    def run(self,tid,sid,revision,action,ticket,request):
        require_id(tid);require_id(ticket)
        require(type(revision)is int and action in ('prepare','sources','calculate','next') and type(request)is str and re.fullmatch(r'[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}',request),'challenge')
        require(type(sid)is str and re.fullmatch(r'session-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}',sid),'session')
        with self.o.batch(True)as (_,m):
            jobs=m.get('serviceJobs',{});r=jobs.get(tid)
            require(r and r['version']==revision and r['pin']==self.pin,'stale')
            if r['sid'] is None:
                require(r['open'] and not any(q['sid']==sid for q in jobs.values())and sid not in m['bindings'].values(),'occupied')
                r['sid']=sid
            require(r['sid']==sid,'mismatch')
            ref=h([ticket,request])
            require(all(z['ticket']!=h(ticket) and z['request']!=h(request) for q in jobs.values()for z in q['log']),'replay')
            if r['open']:
                out=organize(r['data'],revision,self.b,self.d,action)
                r['outputs'][action]=out;kind=out['decision'];proof=out['proof']
            else:kind='closed';proof=None
            event=dict(case=h([tid,sid]),catalog=self.pin,ticket=h(ticket),request=h(request),binding=ref,revision=revision,action=action,result=kind,proof=proof,
              previous=r['log'][-1]['digest']if r['log']else None)
            event['digest']=h(event);r['log'].append(event)
            return kind,event['digest']
