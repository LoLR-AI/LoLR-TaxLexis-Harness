"""Single-unit exact evidence comparison. Externally authenticated acquisition is required.
Candidates are internal workpapers. A full comparison is not authority to change any record.
"""
from datetime import date
from decimal import Decimal,localcontext
import re
from core.catalog import fingerprint

def check(ok,reason):
    if not ok:raise ValueError(reason)

def text(s):return type(s)==str and bool(s.strip()) and len(s)<=128 and s.isprintable()
def names(v):
    check(type(v)==list and len(v)<=512 and all(text(k)for k in v)and len(v)==len(set(v)),'channel_set')
    return set(v)

def minor(s):
    check(type(s)==str and re.fullmatch(r'-?(?:0|[1-9][0-9]{0,15})\.[0-9]{2}',s),'amount')
    return int(s.replace('.',''))

def money(n):return ('-'if n<0 else '')+str(abs(n)//100)+'.'+str(abs(n)%100).zfill(2)
def total(lines):
    units=sum(minor(x['amount']) for x in lines)
    with localcontext()as c:
        c.prec=45
        alt=sum((Decimal(x['amount'])for x in reversed(lines)),Decimal(0))
        check(Decimal(money(units))==alt,'inconsistent_arithmetic')
    return money(units)

def items(v,channel=None):
    check(type(v)==list and len(v)<=20000,'items')
    seen=set()
    for x in v:
        check(type(x)==dict and set(x)=={'id','channel','amount'} and text(x['id']) and text(x['channel']),'line')
        check(x['id']not in seen and (channel is None or channel==x['channel']),'line_key')
        seen.add(x['id']);minor(x['amount'])
    return sorted(v,key=lambda x:x['id'])

def evidence(case,key,verified):
    v=case[key]
    source={'R':'register','C':'settler','F':'origin'}
    letter={'registry':'R','closing':'C','feed':'F'}[key]
    if v is None:return 'missing',{}
    if verified is not True:return 'unverified',{}
    stamp=('subject','matter','start','end','unit')
    if type(v)!=dict or set(v)!=set(stamp)|{'source','rows'}:return 'invalid',{}
    if v['source']!=source[letter]:return 'dependent',{}
    if any(v[k]!=case[k] for k in stamp):return 'mismatch',{}
    rows=v['rows']
    try:
        if letter=='R':return 'valid',{k:True for k in sorted(names(rows))}
        check(type(rows)==list and len(rows)<=512,'bundle')
        out={};seen=[]
        for r in rows:
            field='net' if letter=='C' else 'items'
            check(type(r)==dict and set(r)=={'channel','final',field} and type(r['final'])is bool,'payload')
            a=r['channel']
            check(text(a)and a not in out,'source_channel')
            if letter=='C':minor(r['net'])
            else:seen.extend(items(r['items'],a))
            out[a]=r
        items(seen)
        return 'valid',out
    except ValueError:return 'invalid',{}

def sheet(scope,lines):
    lines=items(lines)
    check(all(x['channel']in scope for x in lines),'unlisted')
    return dict(channels=sorted(scope),items=lines,net=total(lines))

def trial(case,letters,*,host_verified=False):
    check(set(letters)<=set('RCF'),'mode')
    check(all(text(case[k]) for k in ('subject','matter','start','end','unit')),'context')
    check(date.fromisoformat(case['start'])<=date.fromisoformat(case['end']),'dates')
    declared=names(case['declared'])
    first=items(case['book']);second=items(case['copy'])
    raw=declared|{x['channel']for x in first+second}
    meta={};ext={}
    for l,key in zip('RCF',['registry','closing','feed']):
        meta[l],ext[l]=evidence(case,key,host_verified) if l in letters else ('off',{})
    reg=ext['R'];close=ext['C'];feed=ext['F']
    scope=raw|set(reg)|set(close)|set(feed)
    problems=[];needs=[];notes=[];accepted=[];partials=[]
    if meta['R']!='valid':needs.append('registry')
    elif scope!=set(reg):needs.append('scope_conflict')
    if scope!=declared:problems.append('scope_changed')
    if first!=second:problems.append('copy_differs')
    if not scope:needs.append('no_channels')
    for channel in sorted(scope):
        a=[x for x in first if x['channel']==channel]
        b=[x for x in second if x['channel']==channel]
        c,f=close.get(channel),feed.get(channel)
        issues=[];clarify=[]
        if c is None:clarify.append('closing')
        elif not c['final']:clarify.append('closing_open');issues.append('open')
        elif minor(c['net'])!=minor(total(a)):issues.append('net_conflict')
        if f is None:clarify.append('detail')
        elif not f['final']:clarify.append('detail_open');issues.append('open')
        elif items(f['items'])!=a:issues.append('lines_conflict')
        if c and c['final'] and f and f['final']:
            if minor(total(f['items']))!=minor(c['net']):clarify.append('external_disagreement')
            else:
                accepted.extend(f['items'])
                partials.append(dict(channel=channel,net=total(f['items']),count=len(f['items'])))
        if a!=b:issues.append('copies')
        notes.append(dict(channel=channel,observed=total(a),conflicts=sorted(set(issues)),gaps=clarify))
        problems.extend(channel+'.'+v for v in sorted(set(issues)))
        needs.extend(channel+'.'+v for v in clarify)
    # Blocking only, loose corrections, and full evidence are distinct arms.
    screen=None if problems or not declared or 'scope_conflict'in needs else sheet(declared,first)
    independent_rows=None
    if scope and scope==set(feed) and all(x['final']for x in feed.values()) and not any(
       v=='scope_conflict' or v.endswith(('.external_disagreement','.closing_open')) for v in needs):
        independent_rows=sheet(scope,[e for k in sorted(scope) for e in feed[k]['items']])
    provisional=independent_rows if independent_rows is not None else screen
    full=sheet(scope,accepted) if not needs else None
    if full is not None:
        check(full==independent_rows,'replacement_not_supported')
        action='adjust' if problems else 'agree'
        display=('原始明细与经办记录有差异，请复核这份更正草稿。' if problems else '原账与渠道、结算及原始明细相符。')
        display+='本期共 '+str(len(full['items']))+' 笔，合计 '+case['unit']+' '+full['net']+'。'
    else:
        action='hold'
        display='暂不能确认整期合计。'
        if partials:display+='已对上 '+str(len(partials))+' 个渠道的明细与结算。'
        if 'registry'in needs or 'scope_conflict'in needs or 'no_channels'in needs:display+='请先核对本期全部渠道。'
        elif any(v.endswith('.external_disagreement') for v in needs):display+='请核对原始流水和最终结算的差异。'
        else:display+='请补足尚未结清渠道的最终结算或逐笔流水。'
    report=dict(used=meta,scope=sorted(scope),notes=notes,problems=problems,needs=needs,
        screen=screen,proposed=provisional,strict=full,action=action,partial=partials,issued=False,
        display=display+'仅供核对，未改动原账。')
    report['binding']=fingerprint([case['subject'],case['matter'],case['start'],case['end'],case['unit'],
        sorted(declared),first,second,[case[key]for l,key in zip('RCF',['registry','closing','feed']) if l in letters],host_verified])
    report['digest']=fingerprint(report)
    return report
