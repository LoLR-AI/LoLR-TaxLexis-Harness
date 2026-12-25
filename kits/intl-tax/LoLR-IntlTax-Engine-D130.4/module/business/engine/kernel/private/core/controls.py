"""Evidence from disjoint operations. The ledger identity is a check, never a new observation."""
from decimal import Decimal,localcontext
from fractions import Fraction
from .policy import canonical,day,require,name,shape
from .catalog import fingerprint

TYPES=('perimeter','exports','balances')
POLICIES=('coverage','balance','joint','substitute')
BLOCK={
    'coverage_missing':'请补充业务渠道和期间的覆盖说明',
    'coverage_period':'请核对明细的起止期间，补齐跨期记录',
    'coverage_channels':'请确认未覆盖或多计的受理渠道，提供对应的业务明细',
    'balance_missing':'请提供独立保管方出具的同期余额和其他收支记录',
    'balance_period':'请核对独立账户记录的起止期间',
    'balance_channels':'请核对独立账户覆盖的受理渠道',
    'balance_unit':'请核对独立账户的计量单位',
    'balance_invalid':'请核对独立账户的原始金额和收付方向',
    'balance_difference':'请核对原始收付记录和例外业务，不能直接把差额当作更正额',
    'event_period':'请核对明细发生日期是否早于委托起始日'
}

def window(row):
    keys=row['channels']
    require(type(keys)is list and len(keys)<=64 and len(set(map(name,keys)))==len(keys),'channels')
    return sorted(keys)

def frames(fields,controls,at):
    shape(controls,'perimeter exports balances')
    data={}
    for kind in TYPES:
        rows=controls[kind];store={}
        require(type(rows)is list and len(rows)<=len(fields),'control_count')
        for r in rows:
            shape(r,'field start channels '+{'perimeter':'direction','exports':'end',
              'balances':'end unit opening closing other_in other_out'}[kind])
            k=name(r['field'])
            require(k in fields and k not in store,'scope_field')
            window(r);day(r['start'])
            if kind=='perimeter':
                require(bool(r['channels']) and r['direction'] in ('in','out')and r['start']<=at,'window')
                spec=fields[k]
                require(spec['unit']not in ('enum','date')and spec.get('aggregate','sum')=='sum','nonflow')
            else:
                require(k in data['perimeter'],'no_mandate')
                day(r['end'])
            store[k]=r
        data[kind]=store
    return data

def matches(row,terms,at,kind):
    if row is None:return kind+'_missing'
    if row['start']!=terms['start']or row['end']!=at:return kind+'_period'
    if window(row)!=window(terms):return kind+'_channels'
    return None

def total(r,terms,spec):
    # Independent forward and inverse calculations. No monetary rounding at this step.
    operands=[canonical(r[k],{'unit':spec['unit']})for k in ('opening','closing','other_in','other_out')]
    with localcontext()as ctx:
        ctx.prec=60
        opening,closing,other_in,other_out=map(Decimal,operands)
        require(other_in>=0 and other_out>=0,'negative_flow')
        sign=1 if terms['direction']=='in' else -1
        gross=sign*(closing-opening-other_in+other_out)
        a,z,b,c=map(Fraction,operands)
        require(a+b+sign*Fraction(gross)-c==z,'recompute')
        return canonical(format(gross,'f'),spec)

def check(order,fields,policy,facts,bad,trace,review):
    require(policy in POLICIES,'policy')
    at=order['as_of'];decl=frames(fields,order['controls'],at)
    require(decl['perimeter'],'empty_perimeter')
    examined={};withheld=[]
    for k,term in sorted(decl['perimeter'].items()):
        errors=[];raw=facts.get(k)
        entry=dict(channels=window(term),start=term['start'],end=at,unit=fields[k]['unit'],
                    documents={s:fingerprint(v[k])for s,v in decl.items()if k in v})
        examined[k]=entry
        # A corrected line still refers to its initial transaction.
        if any(e.get('at','')<term['start'] for doc in order['events']if doc['field']==k for e in doc['items'] if isinstance(e,dict) and isinstance(e.get('at'),str)):
            errors.append('event_period')
        if policy!='balance':
            reason=matches(decl['exports'].get(k),term,at,'coverage')
            if reason:errors.append(reason)
        if policy!='coverage':
            b=decl['balances'].get(k)
            reason=matches(b,term,at,'balance')
            if not reason and b['unit']!=fields[k]['unit']:reason='balance_unit'
            if not reason:
                try:amount=total(b,term,fields[k])
                except (ValueError,TypeError,ArithmeticError):reason='balance_invalid'
                else:
                    entry['independent']=amount
                    if raw is not None:
                        with localcontext()as ctx:
                            ctx.prec=60
                            gap=Decimal(amount)-Decimal(raw)
                        entry['difference']=format(gap,'f')
                        if gap:reason='balance_difference'
            if reason:errors.append(reason)
            if policy=='substitute'and errors==['coverage_missing']and entry.get('difference')=='0':
                errors=[];entry['substituted']=True
        entry['issues']=errors
        if errors and raw is not None:
            del facts[k];bad[k]=errors[0];withheld.append(k)
        entry['released']=k in facts
    review['controls']=examined
    review['withheld']=withheld
    review['missing']=sorted(bad)
    review['adopted']=not bad
    for key in ('revised','changed','disputed','excluded_origins'):
        review[key]=[k for k in review[key] if k in facts]
    return facts,bad,trace,review

def explain(report,k):
    item=report.get('controls',{}).get(k)
    if not item:return ''
    gap=item.get('difference')
    if gap is not None and 'balance_difference' in item['issues']:
        d=Decimal(gap)
        return '按独立账户收支推算，比现有明细'+('多' if d>0 else '少')+format(abs(d),'f')+' '+item['unit']+'。'
    return ''
