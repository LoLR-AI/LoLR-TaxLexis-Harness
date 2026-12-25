"""Review hint for a finite membership/preference service. No advice or replacement values.
Caller validates authorization, timing, applicability and comparability first.
"""
def affected(frontier, *, applicable, goals_confirmed, order_only, cap=4096):
    # frontier lists independent possible states, each maps eligible option to the set of
    # confirmed objectives it serves. No alternative utility or prohibitive conditions.
    if applicable is not True or goals_confirmed is not True or order_only is not True:
        return 'unverified'
    if type(frontier) not in (list,tuple) or not 0<len(frontier)<=cap:return 'unverified'
    risk=False
    for state in frontier:
        if type(state) is not dict:return 'unverified'
        if not state:continue
        if any(type(g) not in (set,frozenset)or not all(type(s)is str and s.strip() for s in g) for g in state.values()):
            return 'unverified'
        maximum=set().union(*state.values())
        if not any(g==maximum for g in state.values()):risk=True
    return 'sensitive' if risk else 'invariant'
