"""Advisory side output only. Never fix a disputed number or put a conditional value in the ranking."""
from decimal import Decimal
from . import formulas
from .policy import canonical

def estimate(output, order, specs, verified, missing, issues, trace):
    if order['objective']!='report' or not output.get('ordered') or 'expr' not in output:return
    if not all(issues[k]=='conflict' and len(trace[k]['roots'])>=max(2,trace[k]['need'])
               and not trace[k].get('invalid') for k in missing):return
    used=formulas.validate(output['expr'],{k:v['unit'] for k,v in specs.items()},output['unit'])
    required=used|set(output.get('requires',[]))|set(output.get('when',{}))
    if missing & required:return
    def values(k):
        one=[verified[k]] if k in verified else [canonical(r['value'],specs[k]) for r in order['observations'] if r['field']==k]
        return one if specs[k]['unit']=='date' else [Decimal(x) for x in one]
    constraints=[]
    for a,b in output['ordered']:
        left,right=values(a),values(b)
        if not left or not right or max(left)>min(right):return
        if {a,b}&missing:
            constraints.append(specs[a]['label']+'不超过'+specs[b]['label'])
    if not constraints:return
    try:actual=formulas.calculate(output['expr'],verified,output['scale'])
    except (ValueError,ArithmeticError):return
    return dict(value=actual,unit=output['unit'],conditions=constraints,unverified=sorted(missing))
