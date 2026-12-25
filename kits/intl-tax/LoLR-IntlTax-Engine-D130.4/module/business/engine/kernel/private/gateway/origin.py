"""Event ingress with a pinned off-document authority. No issuer keys are loaded."""
import os,json,subprocess
from pathlib import Path
from copy import deepcopy
from core.policy import shape,require,text
from core.catalog import fingerprint
from core.worker import strict

ROOT=Path(__file__).resolve().parents[1]
# This registry belongs to a particular installation, not to the consultation engine.
ROOTS={'ops':'ops','mirror':'ops','clearing':'clearing','archive':'archive'}

def prior_pin(order):
    return fingerprint(dict(order,events=sorted(order["events"],key=lambda d:(d["source"],d["field"]))))
def scope(pack,claim,tenant,mandate,revision,previous=None):
    shape(claim,'package subject object as_of scope objective observations','purpose')
    require(type(revision)is int and revision>0 and (previous is None)==(revision==1),'revision')
    return fingerprint(['trusted-events-v1',text(tenant),text(mandate),revision,previous,pack,claim,ROOTS])

class Origin:
    def __init__(self,trust,pin):
        self.trust=deepcopy(trust);self.pin=pin
        require(fingerprint(self.trust)==self.pin,'trust')
    def policy(self):
        return dict(event_roots=ROOTS.copy(),trust_anchor=self.pin)
    def verify(self,jobs):
        require(fingerprint(self.trust)==self.pin,'trust')
        response=subprocess.run(['node',str(ROOT/'institution/verify.mjs')],cwd=ROOT,
            capture_output=True,input=json.dumps(dict(trust=self.trust,jobs=jobs),allow_nan=False).encode(),
            timeout=30,env={'PATH':os.environ['PATH'],'LANG':'en_US.UTF-8'})
        require(response.returncode==0,'unavailable')
        outcomes=json.loads(response.stdout,object_pairs_hook=strict)
        require(isinstance(outcomes,list)and len(outcomes)==len(jobs),'invalid')
        for a,b in zip(outcomes,jobs):
            require(a.get('ok')is True and a.get('scope')==b['scope'],'unverified_document')
            require(a['roots']==ROOTS,'unexpected_origin')
            a['records'].sort(key=lambda d:(d['source'],d['field']))
        return outcomes
