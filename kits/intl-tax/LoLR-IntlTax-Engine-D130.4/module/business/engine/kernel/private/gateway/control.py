"""Host-side only. Bind each source group to one version of the same authorization."""
from .origin import Origin,ROOT,ROOTS
from core.catalog import fingerprint
from core.policy import require,shape
from core.worker import strict
from core.controls import TYPES,POLICIES
import subprocess,os,json
from copy import deepcopy

def proof(scope,rows):
    return fingerprint(['counter-check-v1',scope,sorted(rows,key=lambda d:(d['source'],d['field']))])

class JointOrigin:
    def __init__(self,trust,anchor,mode='joint'):
        self.trust=deepcopy(trust)
        require(fingerprint(self.trust)==anchor and mode in POLICIES,'trust')
        self.anchor=anchor;self.mode=mode
        self.pin=fingerprint([anchor,mode])
    def policy(self):
        require(fingerprint(self.trust)==self.anchor and fingerprint([self.anchor,self.mode])==self.pin,'changed')
        return dict(trust_anchor=self.pin,event_roots=dict(ROOTS),assurance=self.mode)
    def verify(self,jobs):
        self.policy()
        for j in jobs:shape(j['packet'],'events control')
        by_source=Origin(self.trust['events'],fingerprint(self.trust['events']))
        events=by_source.verify([dict(scope=j['scope'],packet=j['packet']['events'])for j in jobs])
        frames=[dict(scope=proof(j['scope'],e['records']),packet=j['packet']['control'])for j,e in zip(jobs,events)]
        res=subprocess.run(['node',str(ROOT/'counterfoil/verify.mjs')],input=json.dumps(dict(
            trust=self.trust['control'],jobs=frames),allow_nan=False).encode(),capture_output=True,
            cwd=ROOT,env={'PATH':os.environ['PATH']},timeout=40)
        require(res.returncode==0,'control_verifier')
        answers=json.loads(res.stdout,object_pairs_hook=strict)
        require(isinstance(answers,list)and len(answers)==len(jobs),'response')
        for a,w,e in zip(answers,frames,events):
            require(a.get('ok')is True and a.get('scope')==w['scope'],'control_scope')
            e['controls']={key:sorted(a[key],key=lambda r:r['field'])for key in TYPES}
            require(e['controls']['perimeter'],'empty_perimeter')
        return events
