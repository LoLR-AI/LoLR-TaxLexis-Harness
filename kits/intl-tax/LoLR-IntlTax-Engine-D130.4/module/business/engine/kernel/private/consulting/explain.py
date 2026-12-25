"""Render from current validated choices. No raw personal identifiers, source copy, or history in text."""
from core.policy import require
from core.catalog import fingerprint

def draft(p,r):
    brief=r['brief']
    def opt(o):return p['options'][o]['name']
    def goals(ids):return '、'.join(p['goals'][k]for k in ids)
    def label(f):return p['fields'][f]['label']
    def names(options):return '、'.join(sorted(map(opt,options))) or '暂无可选方案'
    def cost(o):return p['options'][o]['tradeoff'].rstrip('。')
    status=r['status']
    stable=r['certain'];other=sorted(set(r['possible'])-set(stable))
    if not brief['permit']:
        lead='您目前未授权比较任何方案。请先确认可讨论的范围。'
    elif status=='period':
        lead=('同一天有多份制度可能适用。请先确认哪个版本有效。' if r['reason']=='conflict'
              else '所选日期没有可确认的适用制度。请先核对日期或补充当时的有效版本。')
    elif status=='none':
        lead='按现有条件，授权范围内没有符合要求的方案。建议先核对限制条件。'
    elif status=='resolved':
        lead='按您确认的目标，优先考虑「'+names(stable)+'」。'
    elif status=='alternatives':
        lead='以下方案都值得保留，现有目标无法排出唯一首选。可比较'+names(stable)+'。'
    elif status=='partial':
        lead='可以先保留'+names(stable)+'。能否同时保留'+names(other)+'，还要看补充材料。'
    else:
        lead='先不选定方案。根据材料核实结果，可以考虑的范围包括'+names(other)+'。'
    lines=[lead]
    if status=='clarify' and r['empty']:
        lines.append('也可能没有一项符合条件。')
    tempo=['与'.join(p['goals'][k]for k in sorted(t)) for t in brief['priorities']]
    lines.append('您的优先顺序为'+'，其次是'.join(tempo)+'。')
    delta=r['change'];notes=[]
    if delta['mandate']:
        notes.append('、'.join({'at':'适用日期','priorities':'目标顺序','permit':'授权范围'}[k]for k in delta['mandate'])+'有变')
    if delta['revised'] and brief['permit']:
        # Restrict disclosure to facts relevant to the current, authorized comparison.
        live=next((v for v in p['policies'] if v['version']==r['version']),None)
        if live:
            touched=set(f for o in brief['permit'] for typ in ('allow','bar') for t in live['routes'][o][typ] for f in t)
            changes=[label(f) for f in delta['revised'] if f in touched]
            if changes:notes.append('已更新'+'、'.join(changes))
    if delta['rule']:notes.append('适用版本有变')
    if notes:
        lines.append('本轮'+'，'.join(notes)+'。'+('方案比较已改变。'if delta['advice']else''))
    f=r['first']
    if f:
        why={'conflict':'现有说法不一致','need_origin':'独立来源还不够','missing':'还没有相应记录'}[r['issues'][f]]
        lines.append('先核对「'+label(f)+'」，'+why+'。'+p['fields'][f]['ask'].rstrip('。')+('' if p['fields'][f]['ask'].endswith(('？','?'))else '。'))
        branches=r['queries'][f]
        for value,groups in branches.items():
            if len(groups)==1:
                summary='可保留'+names(groups[0]) if groups[0] else '目前范围内无可行方案'
            else:
                union=sorted(set().union(*map(set,groups)))
                summary='仍需核实其他条件，可能保留'+names(union)+('，也可能没有可行方案'if [] in groups else '')
            lines.append('若「'+label(f)+'」为「'+value+'」，'+summary+'。')
    modes=[]
    if r['reference'] and brief['permit']:
        for o in stable+other+sorted(set(brief['permit'])-set(r['possible'])):
            d=r['by_option'][o]
            if o in r['possible']:
                state='可保留' if o in stable else '有条件保留'
                scope='能兼顾'+goals(d['serves']) if d['serves'] else '未直接覆盖优先目标'
                detail=scope+'。需考虑'+cost(o)
            else:
                state='暂不优先'
                if d['eligible']=='none':
                    if 'yes'in d['bar']:detail='已触发排除条件'
                    elif all(v=='out'for v in d['allow']):detail='已知材料不满足准入条件'
                    else:detail='没有同时符合准入条件且避开例外的情形'
                else:
                    better=d['outranked_by']
                    detail='在本方案可行时，'+names(better)+('中至少一项'if len(better)>1 else '')+'更符合您的优先目标' 
            modes.append(dict(option=o,kind=state,basis=d['cite']))
            lines.append('「'+opt(o)+'」'+state+'。'+detail+'。参见'+d['cite'].rstrip('。')+'。')
        ref=r['reference']
        lines.append('本次按 '+brief['at']+' 适用的'+ref['ref']+'（'+r['version']+'）比较，有效期为 '+ref['start']+' 至 '+ref['end']+'。')
    if status=='alternatives':lines.append('如果需要缩小选择，请说明最难接受哪项代价。')
    lines.append('仅用于模拟咨询。结论限于已确认的委托、现有材料及列明的条件，未办理任何事项。')
    require({x['option']for x in modes}<=set(brief['permit']),'scope')
    val=dict(summary=lead,confirmed=stable,conditional=other,question=f,options=modes,body='\n'.join(lines))
    return dict(val,digest=fingerprint(val))
