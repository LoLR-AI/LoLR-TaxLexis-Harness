"""Versioned evidence. Only a trusted gateway can supply the upstream registry.
The terminal worker has neither a signing key nor the means to fetch more records.
"""
from collections import defaultdict
from decimal import Decimal, localcontext
from fractions import Fraction
from .policy import day,shape,require,text,name,canonical
from .catalog import fingerprint

def collect(doc,spec,cutoff):
    rows=doc["items"]
    require(type(rows)is list and 0<len(rows)<=256,"items")
    events=defaultdict(dict)
    for item in rows:
        shape(item,"id revision replaces reason at amount")
        i=name(item['id']);v=item['revision'];r=item['replaces']
        require(type(v)is int and v>0 and v not in events[i],"duplicate_revision")
        require((v==1 and r is None and item['reason']=='create') or
                (v>1 and type(r)is int and r==v-1 and item['reason']=='correction'),"replacement")
        require(day(item['at'])<=cutoff,"future")
        events[i][v]=item
    last=[]; numeric=spec['unit'] not in ('date','enum')
    for i in sorted(events):
        seq=events[i];clock=None
        for v in range(1,len(seq)+1):
            require(v in seq,'gap')
            event=seq[v]
            require(clock is None or clock<=event['at'],'clock')
            clock=event['at']
            # Bounds on the aggregate are not constraints on individual postings.
            atom=canonical(event['amount'],{'unit':spec['unit']} if numeric else spec)
        last.append(atom)
    if not numeric or spec.get('aggregate')=='single':
        require(len(last)==1,'multiple_scalars')
        amount=last[0]
    else:
        # Independent exact fractional and decimal sums. No binary floats or per-line rounding.
        with localcontext() as ctx:
            ctx.prec=50
            a=sum(Decimal(x)for x in last)
            b=sum((Fraction(x) for x in reversed(last)),Fraction())
            require(Fraction(a)==b,'sum')
            amount=format(a,'f')
    return canonical(amount,spec),len(last),len(rows)-len(last)

def reconcile(order,fields,registry):
    shape(registry,'event_roots trust_anchor','assurance')
    require(('controls'in order)==('assurance'in registry),'mandate_controls')
    roots=registry['event_roots']
    require(type(roots)is dict and 0<len(roots)<=32,'origin')
    require(all(name(s) and name(x)for s,x in roots.items()),'origin')
    require(len(text(registry['trust_anchor']))==64,'anchor')
    records=order['events']; old=order['observations']
    require(type(records)is list and len(records)<=512 and type(old)is list and len(old)<=512,'limit')
    known=defaultdict(dict);invalid=set()
    for r in old:
        shape(r,'source field unit value')
        s=name(r['source']);k=name(r['field'])
        require(k in fields and r['unit']==fields[k]['unit']and s not in known[k],'prior')
        try:known[k][s]=canonical(r['value'],fields[k])
        except ValueError:known[k][s]=None;invalid.add(k)
    history=defaultdict(dict);seen=set();cutoff=day(order['as_of'])
    for d in records:
        shape(d,'source field unit items')
        s=name(d['source']);k=name(d['field'])
        require(s in roots and k in fields and d['unit']==fields[k]['unit'],'source_or_unit')
        require((s,k)not in seen,'duplicate_document');seen.add((s,k))
        shape_data=dict(origin=roots[s],digest=fingerprint(d))
        try:
            amount,active,revised=collect(d,fields[k],cutoff)
            shape_data.update(value=amount,active=active,revised=revised)
        except (ValueError,TypeError,KeyError,ArithmeticError) as e:
            shape_data.update(invalid=str(e) if str(e)in ('replacement','gap','future','clock','duplicate_revision','multiple_scalars') else 'format')
        history[k][s]=shape_data
    facts={};issues={};trace={};disputed=[];changed=[];updated=[];corroborated=[]
    for k,spec in sorted(fields.items()):
        group=defaultdict(set)
        need=spec['verify'];rows=history[k]
        for s,d in sorted(rows.items()):
            group[d['origin']].add(d.get('value'))
        bad=sorted(o for o,v in group.items() if len(v)!=1 or None in v)
        valid={o:next(iter(v))for o,v in group.items() if o not in bad}
        t=trace[k]=dict(channels=sorted(rows),roots=sorted(group),counted=sorted(valid),
                        quarantined=bad,need=need,documents=rows)
        values=set(valid.values())
        if len(values)>1:issues[k]='event_conflict'
        elif len(valid)<need:
            issues[k]='event_history' if bad else ('event_missing' if not rows else 'need_origin')
        else:
            value=next(iter(values));facts[k]=value
            if any(d.get('revised',0)>0 and d['origin'] in valid for d in rows.values()):updated.append(k)
            if bad:corroborated.append(k)
            if (known[k] and set(known[k].values())!={value}) or k in invalid:
                disputed.append(k)
                if value not in known[k].values():changed.append(k)
    review=dict(method='events',adopted=not issues,disputed=disputed,changed=changed,
                revised=updated,excluded_origins=corroborated,missing=sorted(issues),
                anchor=registry['trust_anchor'])
    if 'controls'in order:
        from .controls import check
        return check(order,fields,registry['assurance'],facts,issues,trace,review)
    return facts,issues,trace,review

def plan(report,index,roots):
    """At most one authorized source. Index contains no amounts, dates, answer or event text."""
    trace=report['provenance'];blocked=report['issues']
    candidates=defaultdict(set)
    for row in index:
        shape(row,'field source')
        s=row['source'];k=row['field']
        require(s in roots and k in trace,'inventory')
        t=trace[k]
        if k in blocked and blocked[k] in ('need_origin','event_missing','event_history') and roots[s]not in t['roots']:
            candidates[s].add(k)
    if not candidates:return None
    deps={k:set(fs).difference(report['verified'])for k,fs in report.get('dependencies',{}).items()
          if k not in report['excluded'] and k not in report['values']}
    def impact(s):
        ready={k for k in candidates[s] if len(trace[k]['counted'])+1>=trace[k]['need']}
        opened=[k for k,missing in deps.items()if missing and missing<=ready]
        return ready,opened
    # Prefer resolving a blocked decision. A request with no prospect of even one
    # new confirmed fact is left for explicit human coordination instead.
    viable=[s for s in candidates if impact(s)[0]]
    if not viable:return None
    def priority(s):
        ready,opened=impact(s)
        return (-len(opened),-len(ready),s)
    best=min(viable,key=priority);ready,opened=impact(best)
    return dict(source=best,fields=sorted(ready),may_release=sorted(opened))
