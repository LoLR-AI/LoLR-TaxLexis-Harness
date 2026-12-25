"""Use one bit per coherent completion, so two routes share the same unresolved fact.
No scores, no probability model, no company/customer/industry dispatch, no forced tie-break.
"""
from itertools import product
from math import prod
from core.policy import require
from core.catalog import fingerprint

def preferred(a,b,levels):
    for g in levels:
        x=set(a['serves']).intersection(g)
        y=set(b['serves']).intersection(g)
        if x!=y:return x>y
    return False

def compare(p,brief,facts,issues,selected):
    fields=p['fields']
    goals=brief['priorities']
    options=brief['permit']
    r=dict(version=None,reference=None,certain=[],possible=[],empty=True,swing=[],
           frontiers=[],worlds=0,by_option={},order=[],queries={},first=None,
           confrontations=[],controls={},status='period',reason=selected['reason'])
    if selected['status']!='simulation':
        for method in ['wait','ready']:
            r['controls'][method]=dict(decision=[],asked=[],pause=True)
        return r
    policy=next(w for w in p['policies'] if w['version']==selected['version'])
    r.update(version=policy['version'],reference={k:policy[k] for k in ('ref','start','end')})
    r['reference']['digest']=fingerprint(policy)
    routes=policy['routes']
    undecided=sorted(issues)
    columns=[sorted(fields[f]['values']) for f in undecided]
    count=prod(map(len,columns))
    require(count<=4096,'unresolved_space')
    r['worlds']=count
    full=(1<<count)-1
    entries=list(product(*columns))
    truth={(f,v):full for f,v in facts.items()}
    for i,f in enumerate(undecided):
        for v in columns[i]:
            truth[f,v]=sum(1<<j for j,row in enumerate(entries) if row[i]==v)
    def mask(terms):
        hit=0
        for t in terms:
            h=full
            for k,v in t.items():h&=truth.get((k,v),0)
            hit|=h
        return hit

    # Strict proof and positive-ready comparison are separate, simpler advisory rules.
    relevant=set()
    eligible={};ready=[];dominators={}
    def state(group):
        if any(k in facts and facts[k]!=v for k,v in group.items()):return 'out'
        return 'yes' if group.keys()<=facts.keys() else 'open'
    for opt in options:
        route=routes[opt]
        active=mask(route['allow']);exception=mask(route['bar'])
        eligible[opt]=active & ~exception
        dominators[opt]=[x for x in options if preferred(routes[x],route,goals)]
        accepted=[state(t)for t in route['allow']]
        vetoes=[state(t)for t in route['bar']]
        if 'yes' in accepted and all(v=='out'for v in vetoes):ready.append(opt)
        for t in route['allow']+route['bar']: relevant.update(t)
        r['by_option'][opt]=dict(cite=route['cite'],serves=sorted(set(route['serves']) & {g for level in goals for g in level}),
            allow=accepted,bar=vetoes,eligible='all' if eligible[opt]==full else ('some' if eligible[opt] else 'none'))
    open_fields=sorted(relevant.intersection(issues))
    local=[o for o in ready if not set(dominators[o]).intersection(ready)]
    r['controls']['wait']=dict(decision=[]if open_fields else local,asked=open_fields,pause=bool(open_fields))
    r['controls']['ready']=dict(decision=local,asked=open_fields if not local else [],pause=bool(open_fields and not local))
    kept={}
    for opt in options:
        better=0
        for other in dominators[opt]:better|=eligible[other]
        kept[opt]=eligible[opt]&~better
        r['by_option'][opt]['outranked_by']=[a for a in dominators[opt] if eligible[opt]&eligible[a]]
    answers=[tuple(k for k in options if kept[k] & (1<<i)) for i in range(count)]
    r.update(certain=[k for k in options if kept[k]==full], possible=[k for k in options if kept[k]],
             empty=() in answers, frontiers=[list(v) for v in sorted(set(answers))])
    # Hold all other missing fields fixed when testing whether one question matters.
    ranks=[]
    for i,f in enumerate(undecided):
        impact=None;seen={};how={v:set()for v in columns[i]}
        for ix,vals in enumerate(entries):
            key=vals[:i]+vals[i+1:];answer=answers[ix]
            how[vals[i]].add(answer)
            if key in seen:
                if impact is None and answers[seen[key]]!=answer:
                    j=seen[key]
                    impact=dict(field=f,assuming={k:a for k,a in zip(undecided,vals)if k!=f},
                                left=dict(value=entries[j][i],options=list(answers[j])),
                                right=dict(value=vals[i],options=list(answer)))
            else:seen[key]=ix
        if impact is None:continue
        r['swing'].append(f)
        r['confrontations'].append(impact)
        r['queries'][f]={v:[list(group)for group in sorted(sets)] for v,sets in how.items()}
        size=[len(s)for s in how.values()]
        ranks.append((max(size),sum(size)/len(size),fields[f]['label'],f))
    r['order']=[x[-1]for x in sorted(ranks)]
    r['first']=r['order'][0]if ranks else None
    if not options:status='scope'
    elif not r['possible']:status='none'
    elif r['swing']:status='partial' if r['certain'] else 'clarify'
    else:status='alternatives'if len(r['certain'])>1 else 'resolved'
    r.update(status=status,reason=status)
    return r
