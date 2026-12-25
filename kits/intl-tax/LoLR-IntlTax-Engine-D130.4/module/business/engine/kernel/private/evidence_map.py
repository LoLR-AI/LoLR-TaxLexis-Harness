"""Evidence is attributed to a task, never to its neighbours.
This module is independent of the product's topic identifiers, examples and role names.
The four groups describe metadata availability only. They never authorize a decision.
"""
from collections import Counter
from urllib.parse import urlsplit

import lookup
import reference_filter as rf
from service.source import require

GROUPS=('strict','review','unknown','excluded')

def located(card):
    url=card.get('source')
    loc=card.get('locator')
    if not isinstance(loc,str) or not loc.strip() or not isinstance(url,str) or not url.isprintable():
        return False
    try:
        p=urlsplit(url)
        return bool(p.scheme=='https' and p.hostname and not p.username
                    and not p.password and not any(c.isspace() for c in url))
    except ValueError:return False

def link_groups(tasks,cards,places,periods):
    """An item can be tracked in two tasks only if both have direct links to it."""
    require(type(tasks) is dict and type(cards) is dict,'topology')
    require(all(type(seq)is list and all(type(i)is str and i in cards for i in seq)
                for seq in tasks.values()),'unbound record')
    seen={i:cards[i] for seq in tasks.values() for i in seq}
    require(all(c.get('internalOnly') is True and c.get('signed') is False for c in seen.values()),'not rehearsal')
    strict=rf.screen(seen,places,periods)
    loose=lookup.search(seen,places,periods)
    a=set(strict['candidates'])
    excluded=set(strict['excluded'])
    b=set(loose['candidates'])
    require(not excluded&b and not a&set(loose['excluded']),'filter mismatch')
    needs=set(i for i,c in seen.items() if not located(c))
    sample=set(loose['illustrative'])
    state={}
    for i in seen:
        if i in excluded:group='excluded'
        elif i in a and i not in needs and i not in sample:group='strict'
        elif i in a|b:group='review'
        else:group='unknown'
        state[i]=group
    result={}
    for key,seq in tasks.items():
        picked=set(seq)
        counts=Counter(state[i]for i in picked)
        require(sum(counts.values())==len(picked),'incomplete coverage')
        result[key]={
            'counts':{k:counts[k] for k in GROUPS},
            'illustrative':len(picked&sample-excluded),
            'incomplete':len(picked&needs-excluded),
            'discovery':len(picked&b-excluded),
            'eligible':False,
        }
    return result

def material(data,book):
    """A repeated document label is not a cross-task assertion of ownership."""
    needs=data['needs']
    listed=set(data['have'])
    bindings=data.get('byTask',{})
    require(type(bindings)is dict and set(bindings)<=set(needs),'unknown task')
    uses=Counter(doc for task in needs for doc in book['work'][task]['documents'])
    require(listed<=set(uses),'unknown document')
    result={}
    for task in needs:
        labels=book['work'][task]['documents']
        declared=bindings.get(task,[])
        require(type(declared)is list and len(declared)==len(set(declared)) and
                set(declared)<=set(labels) and set(declared)<=listed,'invalid assignment')
        got=[d for d in labels if d in listed and (uses[d]==1 or d in declared)]
        result[task]=dict(listed=got,missing=[d for d in labels if d not in got],
                          unassigned=[d for d in labels if d in listed and d not in got])
    return result

def projection(data,book,catalog):
    """Only primary task topics can cover that task. Workflow helper topics do not count."""
    targets={}
    for k in data['needs']:
        row=book['work'][k]
        targets[k]=list(dict.fromkeys(i for name in row['lookup']
                                    for i in catalog['topics'][name]['records']))
    places=data['places'];periods=data['periods']
    require(places and periods,'scope')
    cells=link_groups(targets,catalog['cards'],places,periods)
    regions=[rf._scope(x)for x in places]
    unknown_geo=any(not part for part in regions)
    known=frozenset().union(*regions)
    unknown_time=any(not rf._period(p)[0] for p in periods)
    for key,cell in cells.items():
        seq=targets[key]
        direct={i:catalog['cards'][i] for i in seq}
        main=rf.screen(direct,places,periods)
        full=[direct[i]for i in main['candidates']if located(direct[i])]
        covered=set().union(*(rf._scope(c.get('scope'))for c in full))
        cell.update(unrecognizedPlace=unknown_geo,unrecognizedPeriod=unknown_time,
                    incompleteGeography=bool(known-covered),severalPlaces=len(known)>1,
                    severalPeriods=len(periods)>1,periodCoverage=[])
    # No free-text labels, URLs, record identifiers or user amounts pass to the display.
    for ix,p in enumerate(periods,1):
        group=link_groups(targets,catalog['cards'],places,[p])
        for k,g in group.items():
            status=next((s for s in GROUPS if g['counts'][s]),'empty')
            cells[k]['periodCoverage'].append(dict(position=ix,kind=status))
    return cells

