"""Independent conditional verification before presentation. No access to external judges."""
from itertools import product
from collections import defaultdict
from core.catalog import fingerprint
from core.policy import require
from .explain import draft

def inspect(p,decision):
    controls=decision['brief']
    available=[k for k in p['policies'] if k['start']<=controls['at']<=k['end']]
    checked={}
    for f,spec in p['fields'].items():
        matches=[a for a in decision['anchors'] if a['field']==f]
        values={a['value'] for a in matches}
        roots={p['sources'][a['source']]for a in matches}
        if len(values)==1 and len(roots)>=spec['verify']:
            checked[f]=values.pop()
    require(checked==decision['facts'],'facts_disagree')
    require(set(decision['issues'])==p['fields'].keys()-checked.keys(),'gaps_disagree')
    board=set(controls['permit'])
    if len(available)!=1:
        require(decision['version'] is None and decision['worlds']==0 and decision['empty'] and
                not any(decision[x]for x in ('certain','possible','swing','frontiers','by_option','queries','order','first')),'version_disagree')
    else:
        policy=available[0];rules=policy['routes']
        require(policy['version']==decision['version'] and decision['reference']['digest']==fingerprint(policy),'policy_changed')
        require(set(decision['by_option'])==board,'unauthorized_options')
        order=list(p['fields'])
        space=[(checked[k],) if k in checked else tuple(p['fields'][k]['values'])for k in order]
        ranks={o:[frozenset(layer)&frozenset(rules[o]['serves'])for layer in controls['priorities']] for o in board}
        points={};seen=defaultdict(set);factors=defaultdict(lambda:defaultdict(set))
        for row in product(*space):
            given=set(zip(order,row))
            viable=set()
            for o in board:
                m=rules[o]
                if any(t.items()<=given for t in m['allow']) and not any(t.items()<=given for t in m['bar']):
                    viable.add(o)
            final=tuple(sorted(o for o in viable if not any(ranks[x]>ranks[o]for x in viable)))
            points[row]=final
            for i,f in enumerate(order):
                seen[(f,row[:i]+row[i+1:])].add(final)
                factors[f][row[i]].add(final)
        require(decision['worlds']==len(points),'count')
        groups=set(points.values())
        must=set.intersection(*(set(g)for g in groups))
        could=set().union(*groups)
        require(decision['certain']==sorted(must) and decision['possible']==sorted(could)
                and decision['empty']==(()in groups),'choice_disagrees')
        require({tuple(x)for x in decision['frontiers']}==groups,'frontiers')
        swing={f for (f,_),groups in seen.items() if len(groups)>1}
        require(set(decision['swing'])==set(decision['order'])==set(decision['queries'])==swing,'question_disagrees')
        for f in swing:
            require(decision['queries'][f]=={v:[list(g)for g in sorted(a)]for v,a in factors[f].items()},'conditions')
        require({c['field']for c in decision['confrontations']}==swing,'witness_fields')
        for witness in decision['confrontations']:
            require(witness['left']['options']!=witness['right']['options'],'not_decisive')
            for side in ('left','right'):
                condition=dict(checked,**witness['assuming'])
                condition[witness['field']]=witness[side]['value']
                require(list(points[tuple(condition[f]for f in order)])==witness[side]['options'],'witness')
        first=decision['first']
        require((not swing and first is None)or(swing and first in swing and
             max(map(len,factors[first].values()))==min(max(map(len,factors[f].values()))for f in swing)),'not_minimax')
    require(decision['client']==draft(p,decision) and decision['issued'] is False,'delivery_changed')
    return fingerprint(decision)
