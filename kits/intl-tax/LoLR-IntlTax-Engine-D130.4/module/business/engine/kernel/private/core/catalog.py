"""Offline simulation-only scope/period selector. Extracted unchanged from the prior selector."""
import datetime
import hashlib
import json
import math
import re
import unicodedata
from copy import deepcopy


def fingerprint(value):
    """与冻结提案一致的规范 JSON 摘要，不能替代身份、签名或授权。"""
    raw = json.dumps(value, ensure_ascii=False, separators=(",", ":"),
                     sort_keys=True, allow_nan=False).encode("utf-8")
    return hashlib.sha256(raw).hexdigest()


class CatalogError(ValueError):
    """仅包含内部枚举原因，避免原始材料进入异常内容。"""

    def __init__(self, reason, sources=()):
        super().__init__(reason)
        self.sources = list(sources)


def _require(valid, reason):
    if not valid:
        raise CatalogError(reason)


def _text(x):
    return type(x) is str and bool(x) and x == x.strip() and x.isprintable()


def _date(s):
    _require(type(s) is str and re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", s),
             "invalid_date")
    try:
        return datetime.date.fromisoformat(s)
    except ValueError:
        raise CatalogError("invalid_date") from None


def _key(obj):
    _require(type(obj) is dict and _text(obj.get("id")) and _text(obj.get("version")),
             "missing_id_or_version")
    return obj["id"], obj["version"]


def _ref(key):
    return {"id": key[0], "version": key[1]}


def _hold(reason, key=("", ""), **details):
    return dict(status="hold", reason=reason, issued=False, case_approved=False,
                supports_conclusion=False, **_ref(key), **details)


def simulation_card(topic, jurisdiction, params):
    """生成独立样例。相同主题、法域共用稳定卡号，修订需显式换版。"""
    return dict(id="SIM-" + fingerprint([topic, jurisdiction])[:24], version="1",
                topic=topic, jurisdiction=jurisdiction, start="2024-01-01",
                end="2026-12-31", params=deepcopy(params), conditions={},
                exceptions=[], dependencies=[], replaces=[], status="simulation",
                revoked=False, approvals=[])


_FIELDS = frozenset(simulation_card("topic", "X", {}))


def _scalar(x):
    return (_text(x) or type(x) in (bool, int) or
            (type(x) is float and math.isfinite(x)))


def _params(x):
    # Keep data in the JSON domain. No callables, NaN, hidden type coercions or nulls.
    if type(x) is dict:
        return all(_text(k) and _params(v) for k, v in x.items())
    if type(x) is list:
        return all(_params(v) for v in x)
    return _scalar(x)


def _predicate(x):
    return type(x) is dict and all(_text(k) and _scalar(v) for k, v in x.items())


def _matches(terms, attrs):
    """False excludes a branch. None means a live branch still lacks a fact."""
    unknown = False
    for k, value in terms.items():
        if k not in attrs:
            unknown = True
        elif type(attrs[k]) is not type(value):
            raise CatalogError("attribute_type")
        elif attrs[k] != value:
            return False
    return None if unknown else True


def _links(card, field):
    links = card[field]
    _require(type(links) is list, "invalid_link")
    keys = []
    for item in links:
        key = _key(item)
        _require(set(item) == {"id", "version"} and key not in keys, "invalid_link")
        keys.append(key)
    return keys


class _Graph:
    def __init__(self, cards, day, attrs):
        self.day, self.attrs = day, attrs
        self.index, self.groups, self.edges = {}, {}, {}
        self.hidden, self.active, self.checked = set(), set(), set()
        self.sources, self.missing = {}, set()
        collisions = {}
        for c in cards:
            key = _key(c)
            _require(key[0].startswith("SIM-") and len(key[0]) > 4, "locator_only")
            _require(set(c) == _FIELDS, "schema")
            _require(_text(c["topic"]) and _text(c["jurisdiction"]), "invalid_scope")
            _require(_date(c["start"]) <= _date(c["end"]), "invalid_period")
            _require(type(c["revoked"]) is bool, "invalid_revocation")
            _require(c["status"] == "simulation" and c["approvals"] == [],
                     "review_state")
            _require(type(c["params"]) is dict and _params(c["params"]), "invalid_params")
            _require(_predicate(c["conditions"]) and type(c["exceptions"]) is list
                     and all(_predicate(ex) and ex for ex in c["exceptions"]),
                     "invalid_predicate")
            if key in self.index:
                collisions.setdefault(key, [fingerprint(self.index[key])]).append(fingerprint(c))
                continue
            self.index[key] = c
            scope = (c["topic"], c["jurisdiction"])
            self.groups.setdefault(scope, []).append(key)
            self.edges[key] = (_links(c, "dependencies"), _links(c, "replaces"))
        if collisions:
            raise CatalogError("duplicate_version", [
                dict(**_ref(key), sha256=pin)
                for key in sorted(collisions) for pin in sorted(collisions[key])])
        # A successor retires its predecessor from the effective day onward.
        # Expiry, exceptions or revocation of a successor never revive an old rule.
        scope_by_id = {}
        for key, card in self.index.items():
            scope = (card["topic"], card["jurisdiction"])
            _require(scope_by_id.setdefault(key[0], scope) == scope, "id_scope_conflict")
            for old in self.edges[key][1]:
                _require(old in self.index, "missing_predecessor")
                prior = self.index[old]
                _require((prior["topic"], prior["jurisdiction"]) == scope,
                         "replacement_scope")
                _require(prior["start"] < card["start"], "replacement_order")
                if day >= card["start"]:
                    self.hidden.add(old)

    def _add(self, key):
        card = self.index[key]
        self.sources[key] = dict(**_ref(key), sha256=fingerprint(card),
                                 superseded=key in self.hidden, revoked=card["revoked"])

    def _pick(self, scope):
        keys = sorted(self.groups.get(scope, ()))
        _require(keys, "no_scope")
        live = []
        for key in keys:
            self._add(key)
            card = self.index[key]
            if key in self.hidden or not card["start"] <= self.day <= card["end"]:
                continue
            live.append(key)
        _require(live, "outside_period")
        attrs=self.attrs if scope==self.primary_scope else {}
        matched = []
        for key in live:
            rule = self.index[key]
            condition = _matches(rule["conditions"], attrs)
            if condition is False:
                continue
            if condition is None:
                self.missing.update(set(rule["conditions"]) - attrs.keys())
                continue
            exceptions = [_matches(ex, attrs) for ex in rule["exceptions"]]
            if True in exceptions:
                raise CatalogError("exception")
            for value, ex in zip(exceptions, rule["exceptions"]):
                if value is None:
                    self.missing.update(set(ex) - attrs.keys())
            _require(not rule["revoked"], "revoked")
            matched.append(key)
        _require(not self.missing, "missing_facts")
        _require(matched, "conditions")
        _require(len(matched) == 1, "conflict")
        return matched[0]

    def choose(self, scope):
        key = self._pick(scope)
        if key in self.checked:
            return key
        _require(key not in self.active, "dependency_cycle")
        self.active.add(key)
        for dep in self.edges[key][0]:
            if dep not in self.index:
                self.sources[dep] = dict(**_ref(dep), missing=True)
                raise CatalogError("missing_dependency")
            child = self.index[dep]
            self._add(dep)
            _require(child["jurisdiction"] == scope[1], "dependency_jurisdiction")
            chosen = self.choose((child["topic"], child["jurisdiction"]))
            _require(chosen == dep, "dependency_version")
        self.active.remove(key)
        self.checked.add(key)
        return key

    def trace(self):
        return [self.sources[key] for key in sorted(self.sources)]


def select_rule(cards, topic, jurisdiction, date, attrs):
    """Select exactly one bounded simulation with a valid dependency closure.

    conditions are ANDed. exceptions is an OR of nonempty AND groups. A missing
    fact in a possible alternative blocks selection. No latest-version fallback.
    """
    graph = None
    try:
        _require(type(cards) is list and _text(topic) and _text(jurisdiction),
                 "invalid_query")
        _date(date)
        _require(_predicate(attrs), "invalid_attrs")
        graph = _Graph(deepcopy(cards), date, deepcopy(attrs))
        graph.primary_scope=(topic,jurisdiction)
        chosen = graph.choose((topic, jurisdiction))
        trace = graph.trace()
        return dict(status="simulation", reason="simulation_only", **_ref(chosen),
                    params=deepcopy(graph.index[chosen]["params"]), sources=trace,
                    snapshot=fingerprint([topic, jurisdiction, date, attrs, trace]),
                    dependencies=[_ref(k) for k in sorted(graph.checked - {chosen})],
                    issued=False, case_approved=False, supports_conclusion=False)
    except CatalogError as error:
        return _hold(str(error), sources=graph.trace() if graph else error.sources,
                     missing=sorted(graph.missing) if graph else [])
    except (KeyError, ValueError, TypeError, OverflowError, RecursionError):
        return _hold("malformed", sources=[], missing=[])


