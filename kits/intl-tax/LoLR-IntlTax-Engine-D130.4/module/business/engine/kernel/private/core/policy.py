"""Strict data-only consultation contracts. No loaders, user programs or scoring context."""
from collections import defaultdict
from copy import deepcopy
from datetime import date
from decimal import Decimal
import re
from . import catalog, formulas, reconcile

def require(test, code):
    if not test:
        raise ValueError(code)

def shape(obj, keys, optional=""):
    required = set(keys.split())
    require(type(obj) is dict and required <= set(obj) <= required.union(optional.split()), "schema")

def text(s):
    require(type(s) is str and s == s.strip() and 0 < len(s) <= 128 and s.isprintable(), "text")
    return s

def name(s):
    require(re.fullmatch(r"[a-zA-Z][a-zA-Z0-9_-]{0,55}", text(s)), "name")
    return s

def day(s):
    require(date.fromisoformat(text(s)).isoformat() == s, "date")
    return s

def canonical(v, spec):
    text(v)
    if spec["unit"] == "enum":
        require(v in spec["values"], "value_outside_dictionary")
        return v
    if spec["unit"] == "date":
        return day(v)
    require(re.fullmatch(r"-?(0|[1-9][0-9]{0,15})(\.[0-9]{1,8})?",v), "non_decimal")
    d = Decimal(v)
    if spec.get("integer") and d!=d.to_integral_value():
        raise ValueError("not_integer")
    if "floor" in spec:
        require(d >= Decimal(spec["floor"]), "below_floor")
    if "ceiling" in spec:
        require(d <= Decimal(spec["ceiling"]), "above_ceiling")
    return format(d.normalize(),"f") if d else "0"

def register(p):
    shape(p,"key version title fields rules","allow_advisory")
    require(type(p.get("allow_advisory",False))is bool,"advisory_policy")
    name(p["key"]); text(p["version"]); text(p["title"])
    fields = p["fields"]
    require(type(fields) is dict and 0 < len(fields) <= 64, "fields")
    for k, f in fields.items():
        name(k); shape(f,"label unit verify","values floor ceiling integer aggregate")
        text(f["label"]); text(f["unit"])
        require(f.get("aggregate","sum") in ("single","sum"),"aggregate")
        require(type(f["verify"]) is int and f["verify"] in (1,2,3), "verification_level")
        if f["unit"] == "enum":
            vv = f.get("values")
            require(type(vv) is list and 1 <= len(vv) == len(set(map(text,vv))) <= 64, "enum")
        else:
            require("values" not in f, "bad_values")
        if "integer" in f:
            require(type(f["integer"]) is bool and f["unit"] not in ("enum","date"),"bad_integer")
        for b in ("floor","ceiling"):
            if b in f:
                require(f["unit"] not in ("enum","date"), "bounds")
                canonical(f[b],f)
    require(type(p["rules"]) is list and 0 < len(p["rules"]) <= 64, "rules")
    cards = []
    units = {k:v["unit"] for k,v in fields.items()}
    deps = {}
    for r in p["rules"]:
        shape(r,"id version scope start end conditions exceptions outputs","revoked replaces dependencies")
        require(text(r["id"]).startswith("SIM-"),"unapproved")
        token = (r["id"],text(r["version"]))
        require(token not in deps, "duplicate_version")
        deps[token] = {}
        require(day(r["start"]) <= day(r["end"]),"period")
        require(type(r["exceptions"]) is list and type(r["conditions"]) is dict,"predicates")
        for pred in [r["conditions"]] + r["exceptions"]:
            require(type(pred) is dict, "predicate")
            for k,v in pred.items():
                require(units.get(k)=="enum" and v in fields[k]["values"],"predicate")
        require(type(r["outputs"]) is list and len(r["outputs"]) <= 32,"outputs")
        require(r["outputs"] or r["conditions"] or r["exceptions"], "empty_rule")
        for o in r["outputs"]:
            shape(o,"key label","unit scale expr different requires when ordered")
            k = name(o["key"]); text(o["label"])
            require(k not in fields and k not in deps[token],"output_collision")
            extra = o.get("requires",[])
            require(type(extra) is list and all(f in fields for f in extra),"unknown_requirement")
            when = o.get("when",{})
            require(type(when) is dict and all(units.get(u)=="enum" and v in fields[u]["values"]
                                               for u,v in when.items()),"option_condition")
            pairs = o.get("ordered",[])
            require(type(pairs) is list and all(type(pair) is list and len(pair)==2 and
                    all(f in units for f in pair) and units[pair[0]]==units[pair[1]]!="enum" for pair in pairs),"ordering")
            extra = extra + list(when) + [f for pair in pairs for f in pair]
            if "expr" in o:
                require(type(o.get("scale")) is int and 0<=o["scale"]<=8 and "different" not in o,"expression")
                used = formulas.validate(o["expr"],units,text(o.get("unit")))
                require(used and not any(units[u]=="enum" for u in used),"inputs")
            else:
                pair = o.get("different")
                require(type(pair) is list and len(pair)==2 and len(set(pair))==2 and
                        all(units.get(u)=="enum" for u in pair) and "unit" not in o and "scale" not in o,"relation")
                used = set(pair)
            deps[token][k] = sorted(used | set(extra))
        # The earlier selector checks versions, overlapping scopes, replacements and exceptions.
        card = catalog.simulation_card(p["key"],text(r["scope"]),{"outputs":deepcopy(r["outputs"])})
        card.update({k:v for k,v in r.items() if k not in ("scope","outputs")})
        cards.append(card)
    catalog._Graph(cards,cards[0]["start"],{})
    return cards, deps

def attest(order, fields, registry, pack):
    """Sources are assigned by the trusted intake adapter, never by a final client form.
    A copy, even with a different channel identifier, adds no new ancestor."""
    if "events" in order or (isinstance(registry,dict) and "event_roots" in registry):
        require("events" in order and "event_roots" in registry,"event_policy")
        from .events import reconcile as resolve_events
        return resolve_events(order,fields,registry)
    if isinstance(registry,dict) and isinstance(registry.get("roots"),dict) and "originals" in registry:
        from .originals import reconcile as resolve_originals
        return resolve_originals(order,fields,registry)
    rows = order["observations"]
    require(type(rows) is list and len(rows)<=512, "observations")
    registry,versions = reconcile.policy_for(order,pack,registry)
    by_field,invalid = defaultdict(dict),defaultdict(dict)
    seen=set()
    for row in rows:
        shape(row,"field value source unit")
        field,src = name(row["field"]),name(row["source"])
        require(field in fields and src in registry,"unknown_source_or_field")
        require(type(registry[src]) is list and 0<len(registry[src])<=16,"origin")
        require(row["unit"]==fields[field]["unit"],"unit")
        require((field,src) not in seen,"duplicate_observation")
        seen.add((field,src))
        try:
            v = canonical(row["value"],fields[field])
        except ValueError as exc:
            # A well-formed value outside a declared constraint has a local effect.
            # Structural violations (scope, source, duplicate, unit or malformed input) fail closed.
            if str(exc) not in ("not_integer","above_ceiling","below_floor","value_outside_dictionary"):
                raise
            invalid[field][src]=str(exc)
        else:
            by_field[field][src] = v
    chosen,decision=reconcile.decide(versions,by_field,invalid,fields)
    facts,issues,trace = {},{},{}
    for k,spec in fields.items():
        items = by_field[k]
        # Count only individually attributable roots. Unresolved blends cannot count as two.
        roots = sorted({name(registry[s][0]) for s in items if len(registry[s]) == 1})
        trace[k] = dict(channels=sorted(items),roots=roots,need=spec["verify"])
        if chosen:
            trace[k].update(support=decision["support"],counted=sorted({registry[u][0] for u in decision['support']}))
            facts[k]=chosen[k]
        elif invalid[k]:
            trace[k]["invalid"]=invalid[k]
            issues[k]=sorted(invalid[k].values())[0]
        elif not items:
            issues[k] = "missing"
        elif len(set(items.values()))!=1:
            issues[k] = "conflict"
        elif versions and versions["countercheck"] and not set(versions["countercheck"]).issubset(items):
            issues[k] = "await_recheck"
        elif versions and not versions["countercheck"] and versions["versioning"]["reference"] not in items:
            issues[k] = "missing_reference"
        elif len(roots)<spec["verify"]:
            issues[k] = "need_origin"
        else:
            facts[k] = next(iter(items.values()))
    return facts,issues,trace,decision
