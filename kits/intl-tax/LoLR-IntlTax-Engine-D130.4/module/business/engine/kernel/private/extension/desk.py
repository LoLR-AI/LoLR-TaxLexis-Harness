"""Optional internal host module for comparing independently confirmed forms.
Caller identity and independent origins must be guaranteed upstream. No publishing endpoint.
"""
from copy import deepcopy
from core.policy import require,text
from core.catalog import fingerprint
from core.book import encode,Ledger
from consulting.service import AdvisoryDesk
from consulting.explain import draft
from .questions import QuestionPlan

def form(section,request):
    t=request['turn']
    if section=='owner':
        return dict(say=t['say'],at=t['at'],priorities=[sorted(v)for v in t['priorities']],permit=sorted(t['permit']))
    if section=='records':
        return dict(at=t['at'],updates=sorted(t['updates'],key=lambda x:(x['field'],x['source'])))
    raise ValueError('role')

class PairedDesk(AdvisoryDesk):
    """A second version of the desk. Approve the exact proposed wording, not an earlier draft."""
    def __init__(self,path,packs,pin,staff,supplements,approval_pin):
        super().__init__(path,packs,pin,staff)
        require(fingerprint([packs,supplements])==approval_pin and set(supplements)==set(packs),'unapproved')
        self.plans={k:QuestionPlan(p,supplements[k],fingerprint([p,supplements[k]])) for k,p in packs.items()}
        self.authority.pin=fingerprint(['advisory-2',self.authority.pin,approval_pin])
        self.db.execute('''CREATE TABLE IF NOT EXISTS confirmations(
            token TEXT,role TEXT,actor TEXT,dept TEXT,record TEXT,
            PRIMARY KEY(token,role),UNIQUE(token,actor),UNIQUE(token,dept))''')
        self.cache={}
    def attest(self,actor,mandate,revision,previous,token,section):
        """The two host channels submit independent extracts tied to this revision and mandate."""
        role=self.principals.get(actor,{}).get('role')
        require(role in ('owner','records'),'role')
        with self._atomic():
            c,_=self._case(actor,mandate,role)
            require(not c.revoked and c.revision==revision,'outdated')
            require(self.db.execute('SELECT 1 FROM grants WHERE token=? AND mandate=? AND version=?',
                                    (text(token),mandate,revision+1)).fetchone(),'not_confirmed')
            if revision:self._snapshot(c,revision,text(previous))
            else:require(previous is None,'previous')
            team=text(self.principals[actor]['group'])
            evidence=fingerprint([self.authority.pin,c,previous,token,actor,role,team,section])
            require(not self.db.execute("SELECT 1 FROM confirmations WHERE token=? AND (role=? OR actor=? OR dept=?)",
                                        (token,role,actor,team)).fetchone(),'conflict')
            self.db.execute('INSERT INTO confirmations VALUES(?,?,?,?,?)',(token,role,actor,team,evidence))
            return evidence
    def _paired(self,c,previous,token,request):
        teams=set()
        for role in ('owner','records'):
            info=self.db.execute("SELECT actor,dept,record FROM confirmations WHERE token=? AND role=?",(token,role)).fetchone()
            require(info,'missing_form')
            actor,team,evidence=info
            require(self._user(actor,role)==c.tenant and team==self.principals[actor]['group']
                    and team not in teams,'source_conflict')
            teams.add(team)
            require(evidence==fingerprint([self.authority.pin,c,previous,token,actor,role,team,form(role,request)]),role+'_disagrees')
    def _history(self,c,n):
        ctx=super()._history(c,n);prev=None
        for i in range(n):
            order,res=Ledger._snapshot(self,c,i+1)
            self._paired(c._replace(revision=i),prev,order['grant'],dict(turn=order['turn']))
            prev=self.db.execute('SELECT handle FROM receipts WHERE mandate=? AND revision=?',(c.id,i+1)).fetchone()[0]
        return ctx
    def record(self,actor,mandate,revision,previous,request,token):
        # Preflight only. The immutable attestations are checked again before every approval or read.
        with self._atomic():
            c,_=self._writer(actor,mandate,revision)
            self._paired(c,previous,token,request)
        return super().record(actor,mandate,revision,previous,request,token)
    def _state(self,case,handle,before,after):
        item=after[1]['result'];plan=self.plans[case.package]
        require(plan.pin==fingerprint([plan.pack,plan.gates])and plan.pack==self.packs[case.package],'invalid_plan')
        key=fingerprint([plan.pin,item])
        if key not in self.cache:
            self.cache[key]=plan.analyze(item)
        computation=deepcopy(self.cache[key])
        current=deepcopy(item)
        if computation:current['first']=computation['plans']['minimax']['first']
        revised=draft(plan.pack,current)
        require(all(revised[k]==item['client'][k]for k in ('options','summary','confirmed','conditional')),'scope')
        view=(after[0],dict(after[1],approved_text=revised,ordering=computation))
        return super()._state(case,handle,before,view)
    def inspect(self,actor,handle):
        with self._atomic():
            role=self.principals.get(actor,{}).get('role')
            require(role in self.ROLES,'denied')
            c,flag=self._current(actor,handle,role)
            require(flag=='current','obsolete')
            state,tag,_,_,before,after=self._review(c,handle)
            return dict(state=state,evidence=tag,receipt=handle,source=after[0]['turn']['say'],
                    client=after[1]['approved_text'],baseline=after[1]['result'],ordering=after[1]['ordering'])
    def read(self,actor,handle):
        try:
            with self._atomic():
                c,flag=self._current(actor,handle,'reader')
                if flag!='current':return dict(state=flag)
                state,_,_,_,_,after=self._review(c,handle)
                if state!='current':return dict(state=state)
                return dict(state=state,revision=c.revision,simulation=True,receipt=handle,body=after[1]['approved_text']['body'])
        except (ValueError,KeyError,TypeError,RuntimeError):return dict(state='denied')
    def audit(self,actor,handle):
        try:
            with self._atomic():
                c,flag=self._current(actor,handle,'controller')
                if flag!='current':return dict(state=flag)
                state,tag,_,_,_,after=self._review(c,handle)
                return dict(state=state,revision=c.revision,evidence=tag,pin=after[1]['approved_text']['digest'])
        except (ValueError,KeyError,TypeError,RuntimeError):return dict(state='denied')
