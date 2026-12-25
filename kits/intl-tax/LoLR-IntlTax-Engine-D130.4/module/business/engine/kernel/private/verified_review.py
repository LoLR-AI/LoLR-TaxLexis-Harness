"""Internal, offline review library. Host must authenticate and authorize the actor independently."""
from gateway.control import JointOrigin
from gateway.origin import scope,prior_pin
from gateway.ledger import lineage
from gateway.revisions import RevisionDesk
from core.policy import require,register
from core.consult import evaluate,view
from core.catalog import fingerprint
from core.exposure import reviewed

class ReviewService(RevisionDesk):
    def __init__(self,path,library,directory,anchor,principals):
        super().__init__(path,library,JointOrigin(directory,anchor,'joint'),principals)
    def exposure(self,actor,receipt):
        """Local reviewers only. This document can never approve, replace or amend a result."""
        with self._atomic():
            role=self.principals.get(actor,{}).get('role')
            require(role in self.ROLES,'denied')
            case,state=self._current(actor,receipt,role)
            require(state=='current','obsolete')
            state,binding,_,_,_,pair=self._review(case,receipt)
            require(state in ('review','current'),'returned')
            order,report=pair
            return dict(state=state,binding=binding,receipt=receipt,
                        analysis=reviewed(self.packs[case.package],order,report))

def replay(library,directory,anchor,requests):
    """Offline inspection, not a client API. Every change must have a signed predecessor."""
    verifier=JointOrigin(directory,anchor,'joint')
    jobs=[]
    for case in requests:
        p=library[case['package']]
        register(p)
        claim=case['claim'];require(p['key']==claim['package'],'pack')
        require(len(case['frames'])>0,'missing')
        for i,v in enumerate(case['frames'],1):
            jobs.append(dict(scope=scope(p,claim,case['tenant'],case['mandate'],i,v['prior']),packet=v['packet']))
    docs=iter(verifier.verify(jobs))
    out=[]
    for case in requests:
        p=library[case['package']];previous=None
        for v in case['frames']:
            entry=next(docs);order=dict(case['claim'],events=entry['records'],controls=entry['controls'])
            if previous is not None:
                require(prior_pin(previous)==v['prior'],'revision')
                lineage(previous,order)
            report=evaluate(p,order,verifier.policy());previous=order
        detail=view(report)
        out.append(dict(draft=detail,review=reviewed(p,order,report),issued=False))
    return out
