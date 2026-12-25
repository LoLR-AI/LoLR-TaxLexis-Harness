"""Two-person simulated revision workflow. Public operations use server-side principals.
These are fixture identities, not cryptographic signatures from advisers. No publication."""
from .ledger import EvidenceLedger
from core.catalog import fingerprint
from core.consult import view
from core.book import _audit as oldaudit

def _audit(a,b,fields):
    result=oldaudit(a,b,fields)
    def events(doc):
        return {(d['source'],d['field']):fingerprint(d['items'])for d in doc.get('events',[])}
    def external(doc):
        return {(t,r['field']):fingerprint(r) for t,values in doc.get('controls',{}).items()for r in values}
    left={**events(a[0]),**external(a[0])};right={**events(b[0]),**external(b[0])}
    result['changed_fields']=sorted(set(result['changed_fields'])|{k[1]for k in left.keys()|right.keys() if left.get(k)!=right.get(k)})
    return result
from core.policy import require,text

class _Reviewed:
    """The receipt pins a stricter review policy so a less restrictive reader cannot reopen it."""
    def __init__(self,actual):
        self.actual=actual
        self.pin=fingerprint(['revision-review-v1',actual.pin])
    def verify(self,jobs):
        return self.actual.verify(jobs)
    def policy(self):
        return dict(self.actual.policy(),trust_anchor=self.pin)

class RevisionDesk(EvidenceLedger):
    ROLES=('examiner','reviewer')

    def __init__(self,path,packs,authority,principals):
        super().__init__(path,packs,_Reviewed(authority),principals)
        self.db.execute('''CREATE TABLE IF NOT EXISTS checks(
            handle TEXT, stage TEXT, actor TEXT, team TEXT, evidence TEXT, choice TEXT, record TEXT,
            PRIMARY KEY(handle,stage), UNIQUE(handle,actor), UNIQUE(handle,team))''')

    def _current(self,actor,handle,role):
        self._user(actor,role)
        loc=self.db.execute("SELECT mandate,revision FROM receipts WHERE handle=?",(text(handle),)).fetchone()
        require(loc,'denied')
        case,_=self._case(actor,loc[0],role)
        if case.revoked:return case,'revoked'
        if case.revision!=loc[1]:return case,'superseded'
        require(self._user(case.holder,'reader')==case.tenant,'denied')
        return case,'current'

    def _review(self,case,handle):
        # Anchor every correction to the last *accepted* state. Resubmitting a
        # returned draft must not silently erase the original changes.
        before=self._snapshot(case,0)
        for version in range(1,case.revision+1):
            prior=self.db.execute('SELECT handle FROM receipts WHERE mandate=? AND revision=?',(case.id,version)).fetchone()
            require(prior and (version<case.revision or prior[0]==handle),'history')
            old=case._replace(revision=version)
            after=self._snapshot(old,version,prior[0])
            record=self._state(old,prior[0],before,after)
            if version==case.revision:return record
            if record[0]=='current':before=after
        raise ValueError('history')

    def _state(self,case,handle,before,after):
        # Every subsequent submission requires a fresh review even if it repeats a pending revision.
        signature=fingerprint([case,handle,before[1],after[1],self.authority.pin])
        accepted=set();teams=set();denied=False
        checks=self.db.execute('SELECT stage,actor,team,evidence,choice,record FROM checks WHERE handle=? ORDER BY stage',(handle,)).fetchall()
        for role,actor,team,receipt,choice,proof in checks:
            require(role in self.ROLES and self._user(actor,role)==case.tenant,'review_expired')
            require(self.principals[actor]['group']==team and team not in teams,'conflict')
            require(receipt==signature and choice in ('confirm','return')and
                    proof==fingerprint([signature,role,actor,team,choice]),'integrity')
            accepted.add(role);teams.add(team);denied|=choice=='return'
        first_release=case.revision==1 and 'assurance'not in self.registry
        state='returned' if denied else ('current' if first_release or accepted==set(self.ROLES) else 'review')
        return state,signature,accepted,teams,before,after

    def inspect(self,actor,handle):
        with self._atomic():
            role=self.principals.get(actor,{}).get('role')
            require(role in self.ROLES,'denied')
            case,flag=self._current(actor,handle,role)
            require(flag=='current' and (case.revision>1 or 'assurance'in self.registry),'obsolete')
            state,digest,_,_,a,b=self._review(case,handle)
            delta=_audit(a,b,self.packs[case.package]["fields"])
            return dict(state=state,receipt=handle,revision=case.revision,evidence=digest,
                        changed=delta['changed_fields'],before=a[1].get('verified',{}),after=b[1]['verified'],
                        issues=b[1]['issues'],prior=view(a[1])if 'selection'in a[1] else None,draft=view(b[1]))

    def decide(self,actor,handle,digest,choice):
        with self._atomic():
            role=self.principals.get(actor,{}).get('role')
            require(role in self.ROLES,'denied')
            team=text(self.principals[actor].get('group'))
            case,flag=self._current(actor,handle,role)
            require(flag=='current' and (case.revision>1 or 'assurance'in self.registry),'obsolete')
            state,sig,accepted,teams,_,_=self._review(case,handle)
            require(state=='review' and digest==sig and choice in ('confirm','return'),'decision_scope')
            require(role==self.ROLES[len(accepted)] and team not in teams,'conflict')
            pin=fingerprint([sig,role,actor,team,choice])
            self.db.execute("INSERT INTO checks VALUES(?,?,?,?,?,?,?)",(handle,role,actor,team,sig,choice,pin))
            return pin

    def read(self,actor,handle):
        try:
            with self._atomic():
                case,flag=self._current(actor,handle,'reader')
                if flag!='current':return dict(state=flag)
                state,_,_,_,_,after=self._review(case,handle)
                return dict(state=state,detail=view(after[1])) if state=='current' else dict(state=state)
        except (ValueError,KeyError,TypeError,RuntimeError):return dict(state='denied')

    def audit(self,actor,handle):
        try:
            with self._atomic():
                case,flag=self._current(actor,handle,'controller')
                if flag!='current':return dict(state=flag)
                state,_,_,_,a,b=self._review(case,handle)
                delta=_audit(a,b,self.packs[case.package]['fields'])
                delta['state']=state
                return delta
        except (ValueError,KeyError,TypeError,RuntimeError):return dict(state='denied')
