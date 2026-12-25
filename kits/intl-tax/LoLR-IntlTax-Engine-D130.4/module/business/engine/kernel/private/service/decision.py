"""Verify on the same customer revision, and render only from supported claims."""
from .source import h,require
from consulting.intake import Consult
from consulting.verify import inspect
from itertools import product
from copy import deepcopy

def covers(facts,groups):
    return any(all(k in facts and facts[k]==v for k,v in term.items()) for term in groups)

def basis(p,r,docs):
    rights=set(r['brief']['permit'])
    if not rights or r['version'] is None:return {},[]
    src=next(x for x in p['policies']if x['version']==r['version'])
    require(h(src)==r['reference']['digest']and set(docs)==rights,'source or authorization')
    rules={};seen=[]
    for o,parts in sorted(docs.items()):
        c=src['routes'][o]
        d={'bar':[] if not c['bar']else None,'allow':None,'serves':None}
        for x,y in [('main','allow'),('limit','bar'),('value','serves')]:
            if x in parts:
                ref=parts[x]
                require(ref['interpretation']==h(c[y]),'interpretation mismatch')
                d[y]=deepcopy(c[y]);seen.append(dict(option=o,part=x,version=ref['version'],
                       clause=ref['clause'],excerpt=ref['excerpt'],digest=h(ref)))
        rules[o]=d
    return rules,seen

def robust(p,decision,rules):
    # Missing predicates may either allow or bar. Unknown values range from helping no goal to all.
    levels=[set(g)for g in decision['brief']['priorities']]
    target=set.union(*levels)
    def rank(o,maximum):
        s=rules[o]['serves']
        avail=(target if maximum else set()) if s is None else set(s)
        return tuple(avail&g for g in levels)
    must=set(rules);ever=set()
    fields=sorted(decision['issues'])
    for states in product(*(p['fields'][k]['values']for k in fields)):
        world={**decision['facts'],**dict(zip(fields,states))}
        possible=set();certain=set()
        for o,d in rules.items():
            if d['allow']is not None and not covers(world,d['allow']):continue
            if d['bar']is not None and covers(world,d['bar']):continue
            possible.add(o)
            if d['allow']is not None and d['bar']is not None:certain.add(o)
        ever.update(possible)
        must.intersection_update({x for x in certain if not any(rank(y,True)>rank(x,False) for y in possible-{x})})
    blocked=sorted(o for o,x in rules.items() if x['bar']is not None and covers(decision['facts'],x['bar']))
    return sorted(must),blocked,sorted(set(rules)-ever)

def draft(pack,r,rules,refs,gaps):
    labels=lambda ops:'、'.join('「'+pack['options'][o]['name']+'」'for o in ops)
    status=r['status'];policy=r['version']
    header='本次仅作内部复核，尚未办理。'
    if not r['brief']['permit'] or policy is None:
        return dict(kind='scope'if not r['brief']['permit']else 'period',claim=None,kept=[],barred=[],excluded=[],refs=[],
            body='本轮没有允许比较的范围。' if not r['brief']['permit']else'当前日期未能确定唯一有效的适用版本。')
    kept,barred,excluded=robust(pack,r,rules)
    claim=None;chosen=[]
    if not gaps:
        require(kept==r['certain'],'cross-check failed')
        kind='complete'
        claim={k:r[k] for k in ('certain','possible','empty','swing')}
        clause={x['option']:x['clause']for x in refs if x['part']=='main'}
        stable=claim['certain'];maybe=sorted(set(claim['possible'])-set(stable))
        if stable:chosen.append('可保留'+labels(stable)+'。')
        if maybe:chosen.append('核实条件后还可能保留'+labels(maybe)+'。')
        if claim['empty']:chosen.append('有可能没有可选方案。'if maybe else '目前没有符合条件的获准方案。')
        if barred:chosen.append('已确认触发排除条件的方案有'+labels(barred)+'。')
        if r['first']:chosen.append(pack['fields'][r['first']]['ask'])
        for o in stable+maybe:
            chosen.append(labels([o])+'的取舍是'+pack['options'][o]['tradeoff'].rstrip('。')+'。见'+clause[o]+'。')
        include=set(rules)
    else:
        kind='partial'if (kept or excluded) else 'hold'
        if kept:chosen.append('现有依据足以保留'+labels(kept)+'，仍需补齐依据。')
        if barred:chosen.append('已触发排除条件的有'+labels(barred)+'。')
        gone=sorted(set(excluded)-set(barred))
        if gone:chosen.append('已能排除'+labels(gone)+'。')
        chosen.append('尚不能完成全部方案比较。请先核实'+
               '、'.join(labels([o])+{'main':'的准入原文','limit':'的排除条款','value':'的目标说明'}[role] for o,role,_ in gaps)+'。')
        include=set(kept+excluded)
    listed=[x for x in refs if x['option']in include]
    if listed:
        a=r['reference']
        chosen.append('本次按'+r['brief']['at']+'核对'+a['ref']+'（'+policy+'），适用期间为'+a['start']+'至'+a['end']+'。')
        for o in sorted(include):
            subset=[x for x in listed if x['option']==o]
            if subset:
                chosen.append(labels([o])+' · '+subset[0]['clause']+'　'+' '.join(x['excerpt']for x in subset))
    chosen.append(header)
    return dict(kind=kind,claim=claim,kept=kept,barred=barred,excluded=excluded,refs=listed,body='\n'.join(chosen))

def review(pack,r,archive,index=None,repair=True):
    turn=r['brief']
    version=archive.at(pack,turn)
    require((version and version['version'])==r['version'],'period mismatch')
    docs,gaps,fixed=archive.scan(pack,turn,index,repair)
    rules,refs=basis(pack,r,docs)
    out=draft(pack,r,rules,refs,gaps)
    return dict(binding=r['binding'],revision=r['revision'],catalog=archive.pin,original=h(r),
                gaps=gaps,fixed=fixed,view=out,view_digest=h(out),issued=False)

def replay(pack,case,archive):
    app=Consult(pack,case['subject'],case['matter'])
    for t in case['turns']:
        r=app.step(t)
        inspect(pack,r)
        yield r,review(pack,r,archive)
