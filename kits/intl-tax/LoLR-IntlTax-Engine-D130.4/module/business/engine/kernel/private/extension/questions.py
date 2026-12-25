"""Reviewer aid for a confirmed decision table. Restricted to categorical evidence, not real probabilities."""
from itertools import product
from math import prod
from functools import lru_cache
from core.policy import require,shape,text
from core.catalog import fingerprint
from consulting.intake import compile_rules
from consulting.options import compare
from consulting.verify import inspect

def holds(terms,x):
    return any(t.items()<=x.items()for t in terms)

def possible(route,facts):
    return holds(route['allow'],facts) and not holds(route['bar'],facts)

def combinations(fields,keys):
    require(prod(len(fields[f]['values'])for f in keys)<=4096,'too_many')
    return product(*(sorted(fields[f]['values'])for f in keys))

def validate(pack,boundaries):
    compile_rules(pack)
    specs=pack['fields']
    require(type(boundaries)is dict and set(boundaries)<=specs.keys(),'keys')
    graph={};proof={}
    for f,b in boundaries.items():
        shape(b,'when reason')
        require(type(b['reason'])is str and b['reason'].strip()and type(b['when'])is list and 0<len(b['when'])<=40,'reason')
        graph[f]=set()
        for pred in b['when']:
            require(type(pred)is dict and pred,'empty')
            for k,val in pred.items():
                require(k!=f and k in specs and val in specs[k]['values'],'predicate')
                graph[f].add(k)
    for field in graph:
        seen=set()
        def visit(n,path):
            require(n not in path,'conditions_cycle')
            if n in seen:return
            for z in graph.get(n,[]):visit(z,path|{n})
            seen.add(n)
        visit(field,set())
        checks=0;variable=0;gate=boundaries[field]['when']
        rest=sorted(specs.keys()-{field})
        for row in combinations(specs,rest):
            facts=dict(zip(rest,row));applies=holds(gate,facts)
            for rules in pack['policies']:
                for route in rules['routes'].values():
                    feasible={possible(route,{**facts,field:v})for v in specs[field]['values']}
                    if not applies:
                        checks+=1
                        require(len(feasible)==1,'unsafe_gate')
                    else:variable+=int(len(feasible)>1)
        require(checks>0 and variable>0,'vacuous')
        proof[field]=dict(exclusions_checked=checks,effective_contexts=variable)
    return proof

class QuestionPlan:
    """The trusted host pins a reviewed policy and ordering supplement separately."""
    def __init__(self,pack,gates,pin):
        from copy import deepcopy
        self.pack=deepcopy(pack);self.gates=deepcopy(gates);self.pin=pin
        require(fingerprint([self.pack,self.gates])==pin,'untrusted')
        self.audit=validate(self.pack,self.gates)
    def analyze(self,row):
        p=self.pack
        require(self.pin==fingerprint([p,self.gates]),'stale')
        inspect(p,row)
        if not row['swing']:return None
        rule=next(v for v in p['policies']if v['version']==row['version'])
        selected=dict(status='simulation',reason='simulation_only',version=rule['version'])
        known=row['facts'];fields=p['fields'];order=sorted(row['issues'])
        space=[dict(zip(order,s))for s in combinations(fields,order)]
        # Build the answer for each resolution without using future data, labels or a test oracle.
        outcomes=[]
        for extra in space:
            y=compare(p,row['brief'],{**known,**extra},{},selected)
            require(len(y['frontiers'])==1,'incomplete')
            outcomes.append(tuple(y['certain']))
        require({tuple(group)for group in row['frontiers']}==set(outcomes),'grid_changed')
        @lru_cache(None)
        def at(key):
            fixed=dict(key)
            rows=tuple(i for i,s in enumerate(space) if fixed.items()<=s.items())
            uncertainty={outcomes[i]for i in rows}
            if len(uncertainty)<=1:return rows,[],[]
            unresolved={f:'unresolved'for f in order if f not in fixed}
            facts={**known,**fixed}
            record=compare(p,row['brief'],facts,unresolved,selected)
            require({tuple(v)for v in record['frontiers']}==uncertainty,'replay_changed')
            allowed=[f for f in record['order']if f not in self.gates or
                     all(holds(self.gates[f]['when'],{**known,**space[i]})for i in rows)]
            return rows,record['order'],allowed
        @lru_cache(None)
        def solve(key,mode):
            rows,active,allowed=at(key)
            if not active:
                return (0,0,0,None)
            choices=(active[:1]if mode=='initial'else allowed[:1] if mode=='guard'else allowed)
            require(choices,'review_order')
            scores=[]
            for f in choices:
                children=[solve(tuple(sorted(key+((f,v),))),mode)for v in fields[f]['values']]
                cost=(1+max(x[0]for x in children),len(rows)+sum(x[1]for x in children),
                      (len(rows)if f not in allowed else 0)+sum(x[2]for x in children),f)
                scores.append(cost)
            return min(scores,key=lambda x:(x[0],x[1],active.index(x[3])))
        trials={}
        for mode in ('initial','guard','minimax'):
            worst,total,premature,first=solve((),mode)
            observed=[0,0,0];examples=[]
            for i,s in enumerate(space):
                trace=[];key=()
                while True:
                    f=solve(key,mode)[3]
                    if not f:break
                    subset,active,allowed=at(key)
                    require(f in active and f not in dict(key),'repeat')
                    if mode!='initial':require(f in allowed,'early')
                    if f not in allowed:observed[2]+=1
                    key=tuple(sorted(key+((f,s[f]),)))
                    trace.append([f,s[f]])
                require({outcomes[t]for t in at(key)[0]}=={outcomes[i]},'bad_leaf')
                observed[0]=max(observed[0],len(trace));observed[1]+=len(trace)
                if not examples or len(trace)>len(examples[0]['steps']):
                    examples=[dict(steps=trace,kept=list(outcomes[i]))]
            require([worst,total,premature]==observed,'replay')
            trials[mode]=dict(first=first,ask=fields[first]['ask'],worst=worst,total=total,
                              premature=premature,longest=examples[0])
        require(trials['initial']['first']==row['first'],'round')
        require(trials['minimax']['worst']<=trials['guard']['worst'],'dominated')
        first=trials['minimax']['first']
        return dict(cases=len(space),plans=trials,ask=fields[first]['ask'],
                    consequences=row['queries'][first],scope=self.pin,
                    proof=fingerprint([space,outcomes]),initial_early=row['first']not in at(())[2])
