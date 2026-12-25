"""Offline reviewer aid. A grid sensitivity exercise, never a new customer record."""
from decimal import Decimal,localcontext
from fractions import Fraction as Q
from .formulas import calculate
from .policy import canonical,require
from .catalog import fingerprint

def linear(expr,key,facts):
    """Exact slope and intercept, rejecting variable denominators and products."""
    if isinstance(expr,str):
        if expr=='$'+key:return Q(1),Q(facts[key])
        return Q(0),Q(facts[expr[1:]]if expr.startswith('$')else expr)
    if type(expr)is dict:return Q(0),Q(expr['amount'])
    op,l,r=expr
    a,b=linear(l,key,facts);c,d=linear(r,key,facts)
    if op=='sub':return a-c,b-d
    if op=='add':return a+c,b+d
    if op=='mul' and not a*c:return a*d+b*c,b*d
    if op=='div'and not c and d:return a/d,b/d
    raise ValueError('non_affine')

def bounds(spec,key,facts,ops):
    high=Decimal(spec.get('ceiling','9999999999999999.99999999'))
    for o in ops:
        for i,j in o.get('ordered',[]):
            if key==i and i!=j:high=min(high,Decimal(facts[j]))
    return high

def next_true(limit,inc):
    if limit<1 or inc(0):return None
    lo,hi=0,1
    while not inc(hi):
        if hi==limit:return None
        lo,hi=hi,min(2*hi,limit)
    while hi-lo>1:
        m=(lo+hi)//2
        if inc(m):hi=m
        else:lo=m
    require(not inc(lo)and inc(hi),'not_adjacent')
    return hi

def reviewed(p,q,r):
    with localcontext()as ctx:
        ctx.prec=60
        return _review(p,q,r)
def _review(p,q,r):
    require(r['package_digest']==fingerprint(p) and r['request_digest']==fingerprint(q),'version')
    require(r['simulation']and not r['issued'],'evaluation_only')
    obj=q['objective'];facts=r['verified'];v=r['values']
    result=dict(hypothetical=True,eligible=False,reason='pending',events=[],omitted=[],pin=fingerprint(r))
    if r['status']!='complete':return result
    outputs={o['key']:o for o in r['selection']['params']['outputs'] if o['key']in v}
    if not outputs or any('expr'not in o for o in outputs.values()):
        result['reason']='type';return result
    result.update(eligible=True,reason='conditional')
    for spec in sorted(q['controls']['perimeter'],key=lambda m:m['field']):
        key=spec['field'];shape=p['fields'][key]
        if key not in facts:
            result['omitted'].append([key,'unconfirmed']);continue
        step=Decimal('1' if shape.get('integer')else '0.01')
        base=Decimal(facts[key]);cap=bounds(shape,key,facts,outputs.values())
        nmax=int((cap-base)//step)
        if nmax<=0:
            result['omitted'].append([key,'no_headroom']);continue
        try:
            slope={k:linear(o['expr'],key,facts)[0] for k,o in outputs.items()}
        except (ValueError,ZeroDivisionError):
            result['omitted'].append([key,'non_affine']);continue
        cache={}
        def evaluate(n):
            if n not in cache:
                a=dict(facts);a[key]=canonical(format(base+step*n,'f'),shape)
                values={k:calculate(o['expr'],a,o['scale'])for k,o in outputs.items()}
                decision=[]
                if obj!='report':
                    target=(min if obj=='min'else max)(map(Decimal,values.values()))
                    decision=sorted(k for k,m in values.items()if Decimal(m)==target)
                cache[n]=dict(at=a[key],delta=format(step*n,'f'),values=values,decision=decision)
            return cache[n]
        require(evaluate(0)['values']==v and evaluate(0)['decision']==r['decision'],'changed_result')
        if obj=='report':
            pairs=[(k,None,1 if Decimal(v[k])<0 else -1)for k in outputs if Decimal(v[k])!=0]
        else:
            pairs=[(k,j,1 if obj=='min'else -1)for k in r['decision']for j in outputs if j!=k]
        for k,j,sign in pairs:
            # After monetary rounding a difference of two increasing functions can oscillate.
            sa=sign*slope[k];sb=sign*(slope[j]if j else 0)
            if sa<0 or sb>0:
                if sa*sb>0:result['omitted'].append([key,'shared_direction',k,j])
                continue
            if not sa and not sb:continue
            def diff(n):
                w=evaluate(n)['values']
                return sign*(Decimal(w[k])-Decimal(w[j]if j else 0))
            for strict in (False,True):
                fn=(lambda n:diff(n)>0) if strict else (lambda n:diff(n)>=0)
                idx=next_true(nmax,fn)
                if idx is None:continue
                result['events'].append(dict(field=key,left=k,right=j,strict=strict,
                    at_tie=diff(idx)==0,step=str(step),unit=shape['unit'],previous=evaluate(idx-1),point=evaluate(idx)))
    return result
