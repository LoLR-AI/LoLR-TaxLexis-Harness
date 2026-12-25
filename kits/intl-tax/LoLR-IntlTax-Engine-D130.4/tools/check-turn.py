"""Verify one expert-review turn using existing local audit rows. Does not load prompts, credentials or answers."""
import argparse,hashlib,json,re,sys
from pathlib import Path
def check(v,msg):
    if not v:raise ValueError(msg)
def rows(p):
    check(p.is_file() and not p.is_symlink(),'missing or linked log')
    with p.open(encoding='utf-8') as f:
        for line in f:
            if line.strip():yield json.loads(line)
def verify(state,receipt,provider,model,strict=False):
    check(re.fullmatch('[0-9a-f]{12}|[0-9a-f]{64}',receipt),'receipt format')
    check(provider!='lolr-service','local checks cannot count as model answers')
    route=dict(provider=provider,model=model)
    def one(path,kind=None):
        items=[r for r in rows(state/path) if r.get('op','').startswith(receipt) and (not kind or r.get('event')==kind)]
        check(len(items)==1,'not unique or missing '+(kind or 'receipt'))
        return items[0]
    a=one('local-events.jsonl','answered')
    d=one('local-events.jsonl','model_dispatch')
    r=one('jobs/receipts.jsonl')
    t=r['trace']
    check(a['op']==d['op']==r['op'],'operation mismatch')
    check(a['selection']==route and d['provider']==provider and d['model']==model,'selection mismatch')
    expected=hashlib.sha256(json.dumps([provider,model],ensure_ascii=False,separators=(',',':')).encode()).hexdigest()
    check(t['modelRoute']==expected,'provider route mismatch')
    check(a['delivery']==t['delivery']=='model' and a['status']==t['modelStatus']=='completed','answer not delivered')
    check(a['modelRequests']==a['modelCompletions']==d['modelRequests']==d['modelCompletions']==1,'call missing or repeated')
    check(d['responseHash']==a['responseHash']==t['rawHash'] and a['output']==t['hash'],'output mismatch')
    check(a['caseRef']==t['caseRef']==r['case'][:16] and t['n']==a['n']==1+t['priorVerified'],'history mismatch')
    check(t['data']==a['data'] and t['issued'] is False,'data or issuance mismatch')
    check(not a.get('mismatch') and not d.get('mismatch'),'DSH route conflict')
    check(all(a.get(k)==d.get(k) for k in ('providerReceipt','usage','modelIdentity','reportedModel','reportedModelHash')),
          'dispatch metadata mismatch')
    attested=a.get('modelIdentity')
    observed=a.get('reportedModelHash')
    reported=a.get('reportedModel')
    if attested is None and t.get('modelIdentity') is None:
        # D130.1 records did not separate the requested identifier from reported version.
        check(not observed and reported in (None,model) and 'reportedModelHash' not in t,'legacy version mismatch')
        identity='legacy_unverified'
    else:
        check(attested==t.get('modelIdentity') and attested in ('different','match','not_reported'),'identity status')
        check(t.get('reportedModelHash')==observed,'reported identity conflict')
        if attested=='not_reported':
            check(reported is None and observed is None,'unexpected report')
        else:
            check(isinstance(observed,str) and re.fullmatch('[a-f0-9]{64}',observed),'invalid report digest')
            declared=hashlib.sha256(model.encode()).hexdigest()
            check((observed==declared)==(attested=='match'),'incorrect model identity class')
            if reported is not None:check(hashlib.sha256(reported.encode()).hexdigest()==observed,'reported name digest')
        identity=attested
    if strict:check(identity=='match','exact reported model not established')
    check(d.get('providerReceipt') or d.get('usage',{}).get('outputTokens',0)>0,'no provider receipt or usage')
    return dict(result='PASS',scope=('delivery and explicit reported ID' if strict else 'model delivery only'),
                receipt=r['op'][:12],selection=route,modelIdentity=identity,reportedModel=reported,
                reportedModelHash=observed,reportedEqualsSelection=(identity=='match'),
                providerReceiptSHA256=d.get('providerReceipt'),usage=d.get('usage'),visibleSHA256=t['hash'],
                rawSHA256=t['rawHash'],prior=t['priorVerified'],issued=False)
if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    for key in ('state','receipt','provider','model'):p.add_argument('--'+key,required=True)
    p.add_argument('--require-reported-match',action='store_true',help='also require independent returned model ID equal to the selected ID')
    args=p.parse_args()
    try:print(json.dumps(verify(Path(args.state),args.receipt,args.provider,args.model,args.require_reported_match),ensure_ascii=False))
    except (ValueError,KeyError,TypeError,AttributeError,OSError) as e:
        print(json.dumps(dict(result='FAIL',reason=str(e) if type(e)==ValueError else 'incomplete evidence')))
        sys.exit(1)

