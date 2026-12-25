"""Local application delivery. All entry points hold the install's writer lock.
No DSH credentials or free-form text in this API. State and accepted history move together.
"""
from copy import deepcopy
import re
from office import require_id,require,h
from deskflow import organize

def retire(meta,r):
    for key in r.get('requests',[]):
        a=meta['deliveries'][key]
        if a['status']!='retired':
            a.clear()
            a['status']='retired'
    r.pop('pending',None)

def stamp(row):return h([row['version'],row['open'],row['key'],row['data'],row['pin']])
def check_sid(v):
    require(type(v)is str and re.fullmatch(r'session-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}',v),'bad session')
def validate_log(r,tid):
    previous=None;last={}
    for line in r['log']:
        require(line['case']==h([tid,r['sid']]) and line['catalog']==r['pin']and line['previous']==previous
            and h({k:v for k,v in line.items()if k!='digest'})==line['digest'],'broken chain')
        previous=line['digest']
        if line['revision']==r['version'] and r['open']:last[line['action']]=line['proof']
    require(set(last)==set(r['outputs']),'stale output')
    for a,y in r['outputs'].items():
        require(y['proof']==last[a]==h([r['data'],{k:v for k,v in y.items()if k!='proof'}]),'altered output')
    if r['log']:
        require(r['sid'] and r['native']['event']==previous and r['native']['count']==len(r['log'])*2 and
           r['native']['seal']==h({k:v for k,v in r['native'].items()if k!='seal'}),'checkpoint drift')
    else:require(r['sid']is None and 'native' not in r,'missing history')

class Delivery:
    def __init__(self,work,tid,rev,action,operation):
        require_id(tid);require_id(operation)
        require(type(rev)is int and rev>0 and action in ('prepare','sources','calculate','next'),'action or revision')
        self.work=work;self.tid=tid;self.rev=rev;self.action=action
        self.key=h(['delivery',operation]);self.index=h([tid,rev,action,self.key])
    def _locate(self,m):
        r=m['serviceJobs'].get(self.tid)
        require(r and r['pin']==self.work.pin and r['version']==self.rev and (r['open']or r['sid']),'stale or unavailable')
        validate_log(r,self.tid)
        memo=m.setdefault('deliveries',{})
        old=memo.get(self.key)
        if old:
            require(old['status'] in ('prepared','confirmed')and old['owner']==self.index and
               old['facts']==stamp(r)and self.key in r['requests'],'different or superseded operation')
        if not old or old['status']!='confirmed':
            require(r.get('pending')in (None,self.key),'another delivery awaiting confirmation')
        return r,memo,old
    def plan(self):
        with self.work.o.batch(False)as (_,m):
            r,_,old=self._locate(m)
            replay=None
            if old and old['status']=='confirmed':
                res=old['receipt']
                pos=res['messageCount']//2-1
                require(0<=pos<len(r['log'])and res['event']==r['log'][pos]['digest']and
                  r['log'][pos]['business']==self.key and res['id']==self.tid and res['revision']==self.rev
                  and res['action']==self.action and res['session']==r['sid']and res['code']==r['log'][pos]['result']
                  and h(res)==old['confirmation'],'receipt changed')
                replay=dict(res,delivery='repeated',currentMessageCount=len(r['log'])*2)
            return r['sid'],r.get('native'),[(z['action'],z['result'])for z in r['log']],replay
    def stage(self,sid,ticket,request):
        check_sid(sid);require_id(ticket)
        require(type(request)is str and re.fullmatch(r'[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}',request),'challenge')
        with self.work.o.batch(True)as (_,m):
            r,memo,old=self._locate(m)
            require(r['sid']in (None,sid),'session changed')
            require(all(q['sid']!=sid or k==self.tid for k,q in m['serviceJobs'].items()) and sid not in m['bindings'].values(),'session in use')
            attempts=m.setdefault('attempts',{})
            keys=[h(ticket),h(request)]
            require(all(k not in attempts for k in keys),'duplicate transport')
            for k in keys:attempts[k]=self.key
            restored=bool(old)
            if old:
                require(old['status']=='prepared' and r.get('pending')==self.key and h(old['draft'])==old['seal'],'invalid attempt')
            else:
                draft=organize(r['data'],self.rev,self.work.b,self.work.d,self.action) if r['open']else None
                old=dict(owner=self.index,facts=stamp(r),status='prepared',draft=draft,seal=h(draft),attempts=0)
                memo[self.key]=old
                r['pending']=self.key
                r.setdefault('requests',[]).append(self.key)
            old['attempts']+=1
            old['attempt']=h([sid,ticket,request])
            return old['draft']['decision'] if old['draft']is not None else 'closed',restored
    def commit(self,sid,ticket,request,answer,archive,reply):
        # The archive is a copy of the native SDK session, checked before committing.
        with self.work.o.batch(True)as (_,m):
            r,_,old=self._locate(m)
            require(old and old['status']=='prepared' and r.get('pending')==self.key and old['attempt']==h([sid,ticket,request])
                and r['sid']in(None,sid) and old['seal']==h(old['draft']),'stale attempt')
            require(reply['messageCount']==2*(len(r['log'])+1) and reply['code']==answer and
                reply['session']==sid and reply['id']==self.tid and reply['revision']==self.rev and
                reply['action']==self.action and reply['history']==archive['history'],'wrong confirmation')
            out=old.pop('draft')
            if r['open']:
                require(out and out['decision']==answer and out['revision']==self.rev,'incorrect response')
                r['outputs'][self.action]=out
            else:require(answer=='closed'and out is None,'withdrawn')
            r['sid']=sid
            event=dict(case=h([self.tid,sid]),catalog=self.work.pin,ticket=h(ticket),request=h(request),business=self.key,
              binding=h([ticket,request]),revision=self.rev,action=self.action,result=answer,proof=out['proof']if out else None,
              previous=r['log'][-1]['digest']if r['log']else None,history=archive['history'])
            event['digest']=h(event);r['log'].append(event)
            r.pop('pending')
            archive=dict(archive,event=event['digest'],count=reply['messageCount'])
            r['native']=dict(archive,seal=h(archive))
            reply=dict(reply,event=event['digest'],attempts=old['attempts'],delivery='recovered' if old['attempts']>1 else 'confirmed')
            old.update(status='confirmed',receipt=reply,confirmation=h(reply))
            validate_log(r,self.tid)
            return deepcopy(reply)

def progress(work,tid,revision,operation):
    require_id(tid);require_id(operation)
    with work.o.batch(False)as (_,m):
        r=m['serviceJobs'].get(tid);key=h(['delivery',operation])
        require(r and type(revision)is int and r['version']==revision and r['pin']==work.pin,'unavailable')
        if not r['open']:return dict(state='withdrawn')
        if key not in r.get('requests',[]):return dict(state='unknown')
        old=m['deliveries'][key]
        validate_log(r,tid)
        if old['status']=='retired':return dict(state='superseded')
        require(stamp(r)==old['facts'],'stale')
        return dict(state=old['status'],revision=revision,attempts=old['attempts'],event=old.get('receipt',{}).get('event'))
