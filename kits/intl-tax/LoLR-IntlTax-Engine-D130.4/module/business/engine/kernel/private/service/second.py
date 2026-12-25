"""Compare independently authored consultation conditions. Never evaluates a snippet of code."""
from itertools import product
from math import prod
from .source import h,require
from consulting.intake import compile_rules

def context(p,raw):
    return dict({k:p[k]for k in ('key','title','scope','fields','goals','options')},
                editions=[{k:q[k]for k in ('version','start','end','ref')}for q in p['policies']],texts=raw)

def expand(groups,fields):
    """Preserve the distinction between a missing value and every value in the domain."""
    terms=[]
    require(type(groups)==list and len(groups)<=80,'alternative syntax')
    for d in groups:
        require(type(d)==dict and d.keys()<=fields.keys(),'alternative fields')
        for f,bucket in d.items():
            require(type(bucket)==list and bucket and len(bucket)==len(set(bucket)) and set(bucket)<=set(fields[f]['values']),'enumeration')
        require(len(terms)+prod(len(bucket)for bucket in d.values())<=8192,'too many alternatives')
        for vals in product(*d.values()):terms.append(dict(zip(d,vals)))
    return terms

def implies(a,b):
    # In a positive DNF every term is a minimal or non-minimal partial witness.
    return all(any(all(t.get(k)==v for k,v in u.items())for u in b)for t in a)
def applies(d,sets):
    return any(all(d.get(k)==v for k,v in t.items())for t in sets)
def covered(d,groups):
    return any(all(d.get(k)in values for k,values in t.items())for t in groups)
def first_disagreement(a,b,fs):
    hit=0;sample=None
    for vals in product(*[x['values']for x in fs.values()]):
        s=dict(zip(fs,vals))
        if applies(s,a)!=covered(s,b):
            if sample is None:sample=s
            hit+=1
    return hit,sample

def inspect(pack,texts,independent,expected):
    compile_rules(pack)
    require(set(expected)=={'source','translation'} and h(context(pack,texts))==expected['source'] and h(independent)==expected['translation'],'untrusted reference')
    spans=sorted((x['start'],x['end'])for x in pack['policies'])
    require(all(a[1]<b[0]for a,b in zip(spans,spans[1:])),'overlapping epochs')
    fs=pack['fields'];size=prod(len(v['values'])for v in fs.values())
    require(0<size<=4096,'scope too large')
    book={(r['version'],r['option']):r for r in texts}
    shadow={(r['version'],r['option']):r for r in independent}
    require(len(book)==len(texts)==len(independent)==len(shadow) and book.keys()==shadow.keys(),'coverage')
    observations=[]
    for policy in pack['policies']:
        for k,first in policy['routes'].items():
            key=policy['version'],k
            rule=shadow.pop(key);source=book[key]
            require(set(rule)==set('version option clause allow bar serves note'.split())and rule['clause']==source['clause']and
                    type(rule['note'])is str and rule['note'].strip(),'incorrect reference')
            require(type(rule['serves'])is list and len(set(rule['serves']))==len(rule['serves'])and set(rule['serves'])<=pack['goals'].keys(),'scope')
            zones=[]
            for n in ('allow','bar'):
                a,b=first[n],rule[n]
                units=expand(b,fs)
                require(n!='bar' or (bool(source['limit'])==bool(b) and all(units)),'exception text')
                hits,witness=first_disagreement(a,b,fs)
                # Partial matches also bind a confirmed veto even before every fact is known.
                abstract=n=='bar' and not(implies(a,units)and implies(units,a))
                if hits or abstract:
                    if witness is None:witness=next(t for t in a+units if applies(t,a)!=applies(t,units))
                    zones.append(dict(part=n,states=hits,sample=witness,partial=abstract))
            if set(first['serves'])!=set(rule['serves']):zones.append(dict(part='serves',states=size,sample={},partial=False))
            observations.append(dict(version=key[0],option=k,cases=size,problems=zones,proof=h([source,rule,first])))
    require(not shadow,'extra entries')
    return observations

def usable(records,version,options):
    if not options or not version:return False
    return all(len(row)==1 and not row[0]['problems']for row in
        ([x for x in records if x['version']==version and x['option']==o]for o in options))

