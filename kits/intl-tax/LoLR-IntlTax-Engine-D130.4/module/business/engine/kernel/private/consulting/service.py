"""Internal, simulated host. A controller locks each instruction before intake.
The institution authenticates users, confirms scoped records and registers sources upstream.
Pending revisions suspend old reads. No caller-set permissions in the chat interface.
"""
import secrets,json
from copy import deepcopy
from types import SimpleNamespace
from core.book import Ledger,encode
from core.catalog import fingerprint
from core.policy import require,text,shape
from gateway.revisions import RevisionDesk
from .intake import Consult,compile_rules
from .verify import inspect as recheck

class AdvisoryDesk(RevisionDesk):
    def __init__(self,path,packs,pin,staff):
        require(fingerprint(packs)==pin,'untrusted_bundle')
        for k,p in packs.items():
            require(p['key']==k,'key')
            compile_rules(p)
        reg=dict(assurance='two_groups',revision='qualitative-v1',policy=pin)
        Ledger.__init__(self,path,{},reg,staff)
        self.packs=deepcopy(packs)
        self.authority=SimpleNamespace(pin=fingerprint(reg))
        self.db.executescript("""
        CREATE TABLE IF NOT EXISTS checks(
          handle TEXT,stage TEXT,actor TEXT,team TEXT,evidence TEXT,choice TEXT,record TEXT,
          PRIMARY KEY(handle,stage),UNIQUE(handle,actor),UNIQUE(handle,team));
        CREATE TABLE IF NOT EXISTS grants(
          mandate TEXT,version INTEGER,controller TEXT,token TEXT UNIQUE,link TEXT,
          PRIMARY KEY(mandate,version));
        """)
    def create(self,actor,holder,subject,item,package,scope):
        require(package in self.packs and self.packs[package]['scope']==scope,'scope')
        return super().create(actor,holder,subject,item,package,scope)

    # D107 signed payment batches use an originals table; here the scoped grant and
    # versioned quotations are the intake source. Revalidate those in _history().
    _snapshot=Ledger._snapshot
    def _current(self,actor,handle,role):
        c,state=super()._current(actor,handle,role)
        if state=='current' and self.db.execute('SELECT 1 FROM grants WHERE mandate=? AND version=?',
                                             (c.id,c.revision+1)).fetchone():
            state='updating'
        return c,state

    def _bind(self,c,prior,request):
        require(fingerprint(self.packs)==self.registry['policy'],'bundle_changed')
        shape(request,'subject matter turn')
        require((request['subject'],request['matter'])==(c.subject,c.item),'case_mismatch')
        if c.revision:
            self._snapshot(c,c.revision,text(prior))
        else:require(prior is None,'previous')
        return fingerprint([c,prior,self.authority.pin,request])

    def lock(self,actor,mandate,revision,previous,request):
        """Explicit host confirmation binds the *whole* turn, including quotations and goals."""
        with self._atomic():
            c,_=self._case(actor,mandate,'controller')
            require(not c.revoked and type(revision)is int and c.revision==revision,'stale')
            link=self._bind(c,previous,request)
            token=secrets.token_hex(16)
            self.db.execute('INSERT OR REPLACE INTO grants VALUES(?,?,?,?,?)',(mandate,revision+1,actor,token,link))
            return token

    def submit(self,*a,**k):raise ValueError('intake_only')
    def amend(self,*a,**k):raise ValueError('intake_only')
    def _history(self,c,n):
        p=self.packs[c.package]
        ctx=Consult(p,c.subject,c.item)
        last=None
        for i in range(n):
            old=self.db.execute('SELECT handle FROM receipts WHERE mandate=? AND revision=?',(c.id,i+1)).fetchone()
            require(old,'missing_receipt')
            order,res=Ledger._snapshot(self,c,i+1,old[0])
            request=dict(subject=order['subject'],matter=order['object'],turn=order['turn'])
            actor,token,link=self.db.execute('SELECT controller,token,link FROM grants WHERE mandate=? AND version=?',
                                            (c.id,i+1)).fetchone()or(None,None,None)
            require(self._user(actor,'controller')==c.tenant and token==order['grant'] and
                    link==fingerprint([c._replace(revision=i),last,self.authority.pin,request]),'mandate_changed')
            actual=ctx.step(order['turn'])
            require(recheck(p,actual)==res['verified_digest'] and actual==res['result'],'stale_result')
            last=old[0]
        return ctx
    def record(self,actor,mandate,revision,previous,request,token):
        request=deepcopy(request)
        with self._atomic():
            c,parent=self._writer(actor,mandate,revision)
            link=self._bind(c,previous,request)
            row=self.db.execute('SELECT controller FROM grants WHERE mandate=? AND version=? AND token=? AND link=?',
                                (mandate,revision+1,text(token),link)).fetchone()
            require(row and self._user(row[0],'controller')==c.tenant,'not_confirmed')
            ctx=self._history(c,c.revision)
            decision=ctx.step(request['turn'])
            ver=recheck(self.packs[c.package],decision)
            order=dict(subject=c.subject,object=c.item,package=c.package,scope=c.scope,turn=request['turn'],grant=token)
            result=dict(package_digest=fingerprint(self.packs[c.package]),registry_digest=fingerprint(self.registry),
                       request_digest=fingerprint(order),verified_digest=ver,result=decision)
            nxt=c._replace(revision=c.revision+1)
            handle=secrets.token_hex(16)
            source,outcome=encode(order),encode(result)
            pin=fingerprint([nxt,handle,source,outcome,parent])
            self.db.execute("INSERT INTO receipts VALUES(?,?,?,?,?,?)",(handle,c.id,nxt.revision,source,outcome,pin))
            self._advance(nxt,pin)
            return handle
    def _review(self,c,handle):
        self._history(c,c.revision)
        return super()._review(c,handle)
    def inspect(self,actor,handle):
        with self._atomic():
            role=self.principals.get(actor,{}).get('role')
            require(role in self.ROLES,'denied')
            c,flag=self._current(actor,handle,role)
            require(flag=='current','obsolete')
            state,digest,_,_,before,now=self._review(c,handle)
            return dict(state=state,receipt=handle,evidence=digest,revision=c.revision,
                original=now[0]['turn']['say'],draft=now[1]['result'],
                last_accepted=before[1].get('result',{}).get('binding'))
    def read(self,actor,handle):
        try:
            with self._atomic():
                c,flag=self._current(actor,handle,'reader')
                if flag!='current':return dict(state=flag)
                state,_,_,_,_,now=self._review(c,handle)
                if state!='current':return dict(state=state)
                item=now[1]['result']
                return dict(state=state,receipt=handle,revision=c.revision,simulation=True,body=item['client']['body'])
        except (ValueError,KeyError,RuntimeError,TypeError):return dict(state='denied')
    def audit(self,actor,handle):
        try:
            with self._atomic():
                c,flag=self._current(actor,handle,'controller')
                if flag!='current':return dict(state=flag)
                state,_,_,_,_,now=self._review(c,handle)
                return dict(state=state,revision=c.revision,pin=now[1]['verified_digest'])
        except (ValueError,KeyError,RuntimeError,TypeError):return dict(state='denied')
