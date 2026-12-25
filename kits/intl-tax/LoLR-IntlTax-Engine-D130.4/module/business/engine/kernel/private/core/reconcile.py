"""Host-bound evidence comparison. No inference on counts, channel spellings or prior scoring."""
from .catalog import fingerprint

def check(ok,why):
    if not ok:raise ValueError(why)

def snapshot(order):
    return fingerprint(dict(order,observations=sorted(order['observations'],key=lambda row:(row['field'],row['source']))))

def policy_for(order,package,registry):
    """Trust is granted by the host after original-source and joint-scope verification.
    A digest is a consistency control. It cannot establish trust or authenticate a party.
    """
    if type(registry) is dict and type(registry.get('roots')) is not dict:
        return registry,None
    check(type(registry) is dict and set(registry)=={'roots','versioning','countercheck','binding'},'trust_format')
    r=registry['roots']
    v=registry['versioning']
    second=registry['countercheck']
    check(type(v) is dict and set(v)=={'base','revision','reference'},'authority')
    check(type(v['revision']) is list and 2<=len(v['revision'])<=6,'revision')
    check(type(second) is list and len(second) in (0,2),'countercheck')
    sources=[v['base'],*v['revision'],v['reference'],*second]
    check(len(sources)==len(set(sources))==len(r) and set(r)==set(sources),'authority_overlap')
    check(all(type(a) is list and len(a)==1 and type(a[0]) is str and a[0] for a in r.values()),'lineage')
    def roots(names):return [r[n][0] for n in names]
    independent=[v['reference'],*second]
    check(len(set(roots(independent)))==len(independent) and
          not set(roots([v['base'],*v['revision']])).intersection(roots(independent)),'not_independent')
    check(len(set(roots(v['revision'])))==len(v['revision']),'duplicated_review')
    check(registry['binding']==fingerprint([fingerprint(package),snapshot(order),r,v,second]),'scope_or_record_changed')
    return r,registry

def decide(registry,observations,invalid,fields):
    """Select a *whole* evidence version or none. Never stitch a new document per field.
    The optional countercheck is a separately authorized superseding observation, not a vote.
    """
    if not registry:
        return {},{'method':'concurrence','adopted':False,'changed':[]}
    roles=registry['versioning'];base=roles['base'];revision=roles['revision']
    reference=roles['reference'];extra=registry['countercheck']
    def extract(src):
        return {k:v[src] for k,v in observations.items() if src in v}
    sheets={k:extract(k) for k in registry['roots']}
    full=lambda s: sheets[s].keys()==fields.keys() and not any(s in names for names in invalid.values())
    def sufficient(group):
        return all(f['verify']<=len({registry['roots'][s][0] for s in group}) for f in fields.values())
    def accepted(group,mode):
        original=sheets[base]
        now=sheets[group[0]]
        affected=sorted(k for k in now if now[k]!=original.get(k))
        disputed=sorted(k for k in now if len(set(observations[k].values()))>1)
        return now,dict(method=mode,adopted=True,changed=affected,disputed=disputed,support=group,
                        selected=fingerprint(now),evidence=registry['binding'])
    none=dict(method='unresolved',adopted=False,changed=[],evidence=registry['binding'])
    if extra:
        if all(map(full,extra)) and sheets[extra[0]]==sheets[extra[1]] and sufficient(extra):
            return accepted(extra,'independent_recheck')
        # An incomplete or disputed formal recheck cannot be silently ignored.
        return {},dict(none,method='recheck_incomplete')
    submitted=[base,*revision,reference]
    if not all(map(full,submitted)):
        return {},none
    original=sheets[base];anchor=sheets[reference]
    if not all(sheets[n]==sheets[revision[0]] for n in revision):
        return {},none
    proposed=sheets[revision[0]]
    if original==proposed:
        if original==anchor and sufficient(submitted):return accepted(submitted,'confirmed')
        return {},none
    if original==anchor and sufficient([base,reference]):
        return accepted([base,reference],'retain')
    if proposed==anchor and sufficient([*revision,reference]):
        return accepted([*revision,reference],'replace')
    return {},none
