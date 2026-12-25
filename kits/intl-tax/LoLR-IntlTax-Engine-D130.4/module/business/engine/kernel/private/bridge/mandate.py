"""Internal review only. Host resolves authenticated channels outside this module.
Never parse raw text for consent, priority, rules, or scope.
"""
from copy import deepcopy
from itertools import product
from core.catalog import fingerprint
from consulting.intake import Consult
from consulting.verify import inspect
from .impact import affected

def goals(groups):
    return sorted(v for g in groups for v in g)

def attachment(context, raw, levels, source_verified):
    if raw is None: return 'missing',None
    if type(raw)!=dict or set(raw)!=set(context)|{'source','choices'}:return 'bad_format',None
    if source_verified is not True or raw['source']!='owner':return 'dependent',None
    if not all(type(raw[k]) is type(v) and raw[k]==v for k,v in context.items()):return 'mismatch',None
    parts=raw['choices']
    if not isinstance(parts,list) or not parts or len(parts)>16:return 'bad_format',None
    ranks={}
    for e in parts:
        if type(e)!=dict or set(e)!={'goal','rank'} or type(e['goal'])!=str or type(e['rank'])!=int or not 1<=e['rank']<=16:
            return 'bad_format',None
        ranks.setdefault(e['rank'],[]).append(e['goal'])
    if sorted(ranks)!=list(range(1,len(ranks)+1)):return 'bad_format',None
    new=[sorted(ranks[k])for k in sorted(ranks)]
    if goals(new)!=goals(levels):return 'changed_scope',None
    return ('same' if new==levels else 'different'),new

def dependence(pack,r):
    if r['status'] in ('period','scope'):return 'unverified'
    routes=next(i['routes']for i in pack['policies'] if i['version']==r['version'])
    order=sorted(r['issues']); wanted=set(goals(r['brief']['priorities']))
    outcomes=[]
    for v in product(*(pack['fields'][x]['values'] for x in order)):
        data={**r['facts'],**dict(zip(order,v))}
        def hit(clauses):
            return any(all(data[k]==a for k,a in q.items()) for q in clauses)
        result={}
        for op in r['brief']['permit']:
            rules=routes[op]
            if hit(rules['allow']) and not hit(rules['bar']):
                result[op]=wanted.intersection(rules['serves'])
        outcomes.append(result)
    return affected(outcomes,applicable=True,goals_confirmed=True,order_only=True)

def project(r):
    return {k:r[k]for k in ['certain','possible','swing','empty']}

def panel(p,r,mode):
    # Never restate unverified customer order, or print the operator's ranked conclusion.
    if mode=='hold':
        labels='、'.join(sorted(p['goals'][g] for g in goals(r['brief']['priorities'])))
        text=f'方案取舍可能受先后顺序影响。您希望怎样安排{labels}的先后？可以并重。'
    elif mode=='scope':text='本轮未授权比较方案，暂不显示此前建议。'
    elif mode=='period':text='尚未确定本期适用的制度版本，先核对委托日期和生效范围。'
    elif mode=='boundary':text='请核对本次委托的目标和授权范围。已暂停比较。'
    elif mode=='neutral':
        lines=['在已确认的目标范围内，改变先后顺序不影响下列判断。优先顺序尚未核实。']
        if not r['possible']:lines.append('目前没有符合条件的方案。')
        for o in r['possible']:
            role='可保留' if o in r['certain'] else '条件满足后可保留'
            lines.append('「'+p['options'][o]['name']+'」'+role+'。请注意'+p['options'][o]['tradeoff'].rstrip('。')+'。依据为'+r['by_option'][o]['cite'].rstrip('。')+'。')
        if r['empty'] and r['possible']:lines.append('材料核实后，也可能没有符合条件的方案。')
        if r['first']:lines.append(p['fields'][r['first']]['ask'])
        lines.append(r['reference']['ref']+'，适用版本 '+r['version']+'。')
        text='\n'.join(lines)
    else:
        text=('本轮原始选择与经办记录不一致。以下按您的原始选择重新比较，保留差异待核。\n' if mode=='correct' else '')+r['client']['body']
    if mode not in ('correct','same'):text+='\n仅供模拟核对，未办理任何事项。'
    return text

def run(pack,case,forms,*,trusted_input=False,host_verified=False):
    if len(forms)!=len(case['turns']):raise ValueError('form_count')
    old=Consult(pack,case['subject'],case['matter']); change=deepcopy(old)
    result=[];prev=None
    for n,(t,f) in enumerate(zip(case['turns'],forms),1):
        a=old.step(t);before=inspect(pack,a)
        c=dict(subject=case['subject'],matter=case['matter'],turn=n,at=t['at'])
        src,written=attachment(c,f,a['brief']['priorities'],host_verified)
        impact=dependence(pack,a)
        u=deepcopy(t)
        if written is not None:u['priorities']=written
        b=change.step(u);after=inspect(pack,b)
        if not (a['facts']==b['facts'] and a['anchors']==b['anchors'] and a['version']==b['version'] and a['brief']['permit']==b['brief']['permit']):
            raise ValueError('evidence_changed')
        if trusted_input is not True or src=='changed_scope':mode='boundary'
        elif not t['permit']:mode='scope'
        elif a['version'] is None:mode='period'
        elif written is not None:mode='correct' if src=='different' else 'same'
        else:mode='neutral' if impact=='invariant' else 'hold'
        original=project(a);updated=project(b)
        arms=dict(entry=original,match=original if src=='same' else None,
                  rerun=updated if written is not None else None,
                  selective=updated if mode in ('correct','same','neutral') else None)
        if mode in ('scope','period','boundary'): arms={k:None for k in arms}
        item=dict(revision=n,context=fingerprint([pack,c,t,f,host_verified,trusted_input]),prev=prev,
                  version=a['version'],before=before,after=after,original=a['client']['digest'],
                  state=src,impact=impact,mode=mode,arms=arms,display=panel(pack,b,mode),
                  recorded=a['brief']['priorities'],received=written,issued=False)
        item['digest']=prev=fingerprint(item)
        result.append(item)
    return result
