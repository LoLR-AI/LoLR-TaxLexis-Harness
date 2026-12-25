"""Only the trusted importer can open this route. Raw HTTP/form payloads cannot set policy.
Pair roles point at already authenticated observation sources. The worker has no keyring.
"""
from collections import defaultdict
from .policy import require,shape,name,canonical

def reconcile(order,fields,registry):
    shape(registry,'roots originals require_support trust_anchor')
    roots=registry['roots']
    pair=registry['originals']
    require(type(pair)is list and len(pair)==len(set(pair))==2 and type(roots)is dict,'pair')
    require(type(registry['require_support'])is bool and type(registry['trust_anchor'])is str
            and len(registry['trust_anchor'])==64,'policy')
    require(all(type(rs)is list and len(rs)==1 and name(rs[0]) for rs in roots.values()),'origin')
    require(all(name(s) in roots for s in pair) and roots[pair[0]]!=roots[pair[1]],'lineage')
    require(not set(roots[x][0]for x in pair).intersection(roots[s][0]for s in roots if s not in pair),'lineage')
    data=defaultdict(dict);invalid=defaultdict(dict);seen=set()
    require(type(order['observations'])is list and len(order['observations'])<=512,'observations')
    for obs in order['observations']:
        shape(obs,'source field value unit')
        k,s=name(obs['field']),name(obs['source'])
        require(k in fields and s in roots and obs['unit']==fields[k]['unit'],'source_or_unit')
        require((k,s)not in seen,'duplicate_observation')
        seen.add((k,s))
        try:data[k][s]=canonical(obs['value'],fields[k])
        except ValueError as e:
            if str(e)not in ('not_integer','above_ceiling','below_floor','value_outside_dictionary'):raise
            invalid[k][s]=str(e)
    facts,issues,trace={}, {}, {}
    changed=[];seen_conflicts=[]
    for k,spec in fields.items():
        values=data[k]
        t=trace[k]=dict(channels=sorted(values),roots=sorted({roots[s][0]for s in values}),need=spec['verify'])
        if any(s in invalid[k]for s in pair):
            issues[k]=next(invalid[k][s]for s in pair if s in invalid[k]); continue
        if not set(pair).issubset(values):
            issues[k]='original_missing';continue
        v=values[pair[0]]
        if v!=values[pair[1]]:
            issues[k]='original_conflict';continue
        old=[s for s in values if s not in pair]
        support=[s for s in old if values[s]==v]
        if len(old)!=len(support) or invalid[k]:
            seen_conflicts.append(k)
        if (old or invalid[k]) and not support:
            changed.append(k)
            if registry['require_support']:
                issues[k]='confirm_change';continue
        eligible=sorted({roots[s][0] for s in pair+support})
        if len(eligible)<spec['verify']:
            issues[k]='need_origin';continue
        t.update(counted=eligible,support=sorted(pair+support))
        facts[k]=v
    return facts,issues,trace,dict(method='guarded' if registry['require_support'] else 'originals',
                                 adopted=not issues,changed=sorted(changed),disputed=sorted(seen_conflicts),
                                 missing=sorted(issues),anchor=registry['trust_anchor'])
