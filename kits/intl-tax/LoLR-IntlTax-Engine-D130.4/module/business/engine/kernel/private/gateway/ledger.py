"""Authenticated case history, fixed mandate and additive event revisions."""
from core.book import Ledger,encode
from core.policy import require,text
from core.catalog import fingerprint
from copy import deepcopy
from .origin import scope,prior_pin
import json

def lineage(before,after):
    # New records can add a counterpart or superseding facts. Never allow
    # a signed but rewritten or truncated history to erase a prior event.
    def rows(order):
        res={}
        for d in order['events']:
            for e in d['items']:
                k=(d['source'],d['field'],d['unit'],e['id'],e['revision'])
                require(k not in res,'repeat_event')
                res[k]=fingerprint(e)
        return res
    for key in ('objective','as_of','scope','package','subject','object','purpose'):
        require(before.get(key)==after.get(key),'new_mandate_required')
    require(('controls'in before)==('controls'in after),'control_chain')
    if 'controls'in before:
        for part in ('perimeter','exports','balances'):
            old,new=before['controls'][part],after['controls'][part]
            if part=='perimeter':
                require(old==new,'mandate_change')
            else:
                require({r['field']for r in old}<={r['field']for r in new},'lost_proof')
    require(rows(before).items()<=rows(after).items(),'discontinuous_history')

class EvidenceLedger(Ledger):
    def __init__(self,path,packs,authority,principals):
        self.authority=authority
        super().__init__(path,packs,authority.policy(),principals)
        self.db.execute('CREATE TABLE IF NOT EXISTS originals(handle TEXT PRIMARY KEY, packet TEXT, scope TEXT UNIQUE)')
    def submit(self,*args,**kwargs):raise ValueError('signed_only')
    def amend(self,*args,**kwargs):raise ValueError('signed_only')
    def _check(self,case,revision,claim,packet,previous):
        case.check(claim)
        require(self.registry==self.authority.policy(),'policy_changed')
        scoped=scope(self.packs[case.package],claim,case.tenant,case.id,revision,previous)
        verified=self.authority.verify([dict(scope=scoped,packet=packet)])[0]
        order=dict(claim,events=verified['records'])
        if 'controls'in verified:order['controls']=verified['controls']
        return scoped,order
    def record(self,actor,mandate,revision,previous,claimed,packet):
        claimed=deepcopy(claimed);packet=deepcopy(packet)
        with self._atomic():
            case,parent=self._writer(actor,mandate,revision)
            prior=None
            if revision:
                prior,_=self._snapshot(case,revision,text(previous))
            else:require(previous is None,'previous')
            link=prior_pin(prior)if prior else None
            scoped,order=self._check(case,revision+1,claimed,packet,link)
            if prior:lineage(prior,order)
            handle=super()._append(case,parent,order)
            self.db.execute('INSERT INTO originals VALUES(?,?,?)',(handle,encode(packet),scoped))
            return handle
    def _snapshot(self,case,revision,expected=None):
        order,result=super()._snapshot(case,revision,expected)
        if revision:
            doc=self.db.execute('SELECT o.packet,o.scope FROM originals o JOIN receipts r ON o.handle=r.handle WHERE r.mandate=? AND r.revision=?',
                                (case.id,revision)).fetchone()
            require(doc,'missing_proof')
            link=None
            if revision>1:
                prior,_=super()._snapshot(case,revision-1)
                link=prior_pin(prior);lineage(prior,order)
            claimed={k:v for k,v in order.items() if k not in ('events','controls')}
            key,rebuilt=self._check(case,revision,claimed,json.loads(doc[0]),link)
            require(key==doc[1] and rebuilt==order,'scope')
        return order,result
