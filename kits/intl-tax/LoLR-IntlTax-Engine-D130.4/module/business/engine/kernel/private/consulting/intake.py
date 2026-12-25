"""Role-owned structured intake. No intent or evidence is inferred from untrusted prose."""
from copy import deepcopy
from unicodedata import category
from core.policy import require, shape, text, day, name, attest
from core.catalog import simulation_card, select_rule, fingerprint

def unique(seq, allowed=None):
    require(type(seq) is list and all(type(x) is str for x in seq)
            and len(set(seq)) == len(seq), "list")
    if allowed is not None:
        require(set(seq) <= set(allowed), "dictionary")
    return seq

def longtext(s):
    require(type(s) is str and 0 < len(s.strip()) <= 2048 and
            all(c.isprintable() or category(c)=='Zs' or c in "\t\n\r" for c in s), "utterance")
    return s

def factspecs(pack):
    return {key:dict(label=s['label'],unit='enum',values=s['values'],verify=s['verify'])
            for key,s in pack['fields'].items()}

def prose(s):
    # Preserve the original inside the signed digest and the draft. No invisible
    # controls, direction changes, tabs, line breaks or normalization of identifiers.
    require(type(s)is str and 0<len(s)<=128 and s==s.strip() and
            all(c.isprintable()or category(c)=='Zs'for c in s),'prose')
    return s

def compile_rules(pack):
    shape(pack,'key title scope fields sources goals options policies')
    name(pack['key']); text(pack['scope']); prose(pack['title'])
    for k,limit in [('fields',8),('options',16),('sources',64),('goals',16)]:
        require(type(pack[k]) is dict and 0<len(pack[k])<=limit,'table')
        for key in pack[k]:name(key)
    for k,v in pack['sources'].items():name(v)
    for s in pack['fields'].values():
        shape(s,'label values verify ask')
        prose(s['label']);prose(s['ask'])
        require(type(s['verify']) is int and s['verify'] in (1,2,3),'roots')
        require(2<=len(unique(s['values']))<=8,'enum')
        for v in s['values']:text(v)
    for g in pack['goals'].values():prose(g)
    for opt in pack['options'].values():
        shape(opt,'name tradeoff')
        prose(opt['name']);prose(opt['tradeoff'])
    cards=[]
    require(type(pack['policies']) is list and 1<=len(pack['policies'])<=32,'policies')
    for p in pack['policies']:
        shape(p,'version ref start end routes')
        require(day(p['start'])<=day(p['end']),'period')
        prose(p['ref']);text(p['version'])
        require(type(p['routes']) is dict and set(p['routes'])==set(pack['options']),'routes')
        for option,r in p['routes'].items():
            shape(r,'allow bar serves cite')
            unique(r['serves'],pack['goals']);prose(r['cite'])
            for label in ('allow','bar'):
                groups=r[label]
                require(type(groups) is list and len(groups)<=40,'clauses')
                for group in groups:
                    require(type(group) is dict and (group or label=='allow'),'predicate')
                    for f,v in group.items():
                        require(f in pack['fields'] and v in pack['fields'][f]['values'],'predicate')
        c=simulation_card(pack['key'],pack['scope'],dict(policy_digest=fingerprint(p)))
        c.update(version=p['version'],start=p['start'],end=p['end'])
        cards.append(c)
    unique([p['version']for p in cards])
    return cards

class Consult:
    def __init__(self,pack,subject,matter):
        self.pack=deepcopy(pack)
        self.cards=compile_rules(self.pack)
        self.id=(text(subject),text(matter))
        self.head=fingerprint([self.id,self.pack])
        self.n=0
        self.active={}
        self.last=None

    def step(self,turn):
        from .options import compare
        shape(turn,'say at priorities permit updates')
        longtext(turn['say']); day(turn['at'])
        p=self.pack
        permit=sorted(unique(turn['permit'],p['options']))
        priority=turn['priorities']
        require(type(priority) is list and priority and all(type(t) is list and t for t in priority),'priorities')
        unique([x for group in priority for x in group],p['goals'])
        priority=[sorted(g)for g in priority]
        active=deepcopy(self.active);seen=set()
        require(type(turn['updates']) is list and len(turn['updates'])<=512,'events')
        for ev in turn['updates']:
            shape(ev,'field source value quote')
            f,s,v,quote=(ev[x] for x in ('field','source','value','quote'))
            k=(name(f),name(s))
            require(f in p['fields'] and s in p['sources'] and k not in seen,'channel')
            seen.add(k)
            if v is None:
                require(quote is None and k in active,'withdraw')
                del active[k]
            else:
                require(v in p['fields'][f]['values'] and v in longtext(quote),'anchor')
                active[k]=(v,quote,self.n+1)
        registry={src:[root] for src,root in p['sources'].items()}
        observations=[dict(field=f,source=s,value=v,unit='enum') for (f,s),(v,_,_)in sorted(active.items())]
        confirmed,issues,trace,_=attest(dict(observations=observations),factspecs(p),registry,p)
        rule=select_rule(self.cards,p['key'],p['scope'],turn['at'],confirmed)
        if rule['status']=='simulation':
            chosen=next(v for v in p['policies']if v['version']==rule['version'])
            require(rule['params']==dict(policy_digest=fingerprint(chosen)),'mixed_policy')
        brief=dict(at=turn['at'],permit=permit,priorities=priority)
        details=[dict(source=s,root=p['sources'][s],field=f,value=v,quote=q,rev=n)
                 for (f,s),(v,q,n) in sorted(active.items())]
        nextpin=fingerprint([self.head,self.n+1,turn,details])
        r=compare(p,brief,confirmed,issues,rule)
        r.update(revision=self.n+1,binding=nextpin,previous=self.head,brief=brief,
                 facts=confirmed,issues=issues,trace=trace,anchors=details)
        last=self.last
        r['change']=dict(fields=sorted({f for f,s in seen}),
             revised=sorted(f for f in sorted(set(confirmed)|set(last['facts'])) if confirmed.get(f)!=last['facts'].get(f)) if last else [],
             mandate=[k for k in brief if last and last['brief'][k]!=brief[k]],
             rule=bool(last and last['version']!=r['version']),
             advice=bool(last and last['frontiers']!=r['frontiers']))
        from .explain import draft
        r['client']=draft(p,r)
        r['issued']=False
        self.last=deepcopy(r)
        self.n+=1;self.active=active;self.head=nextpin
        return r
