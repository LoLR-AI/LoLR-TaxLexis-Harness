"""Single-host simulation. The host owns identity, static source assignments and pack pins.
The local consistency checks are not signatures or protection against a database administrator.
"""
import json
import secrets
import sqlite3
from contextlib import contextmanager
from copy import deepcopy
from typing import NamedTuple

from .policy import canonical, name, register, require, shape, text
from .catalog import fingerprint
from .consult import evaluate, view


def encode(obj):
    return json.dumps(obj, ensure_ascii=False, sort_keys=True, separators=(",", ":"), allow_nan=False)


class _Case(NamedTuple):
    id: str
    tenant: str
    subject: str
    item: str
    package: str
    scope: str
    holder: str
    revision: int
    revoked: int

    def check(self, order):
        require((order["subject"], order["object"], order["package"], order["scope"]) ==
                (self.subject, self.item, self.package, self.scope), "mandate_scope")


def _comparable(value, spec):
    # The evaluator can retain an observation that fails a local business constraint.
    # Its replacement and withdrawal still need to work. evaluate validates the whole order.
    try:
        return canonical(value, spec)
    except ValueError:
        return value


def _merge(order, delta, fields, registry):
    require(type(delta) is list and 0 < len(delta) <= 512, "delta")
    rows = {(r["field"], r["source"]): r for r in order["observations"]}
    seen, removed, added = set(), set(), set()
    for row in deepcopy(delta):
        shape(row, "field source value unit")
        key = field, src = name(row["field"]), name(row["source"])
        require(key not in seen, "duplicate_observation")
        seen.add(key)
        require(field in fields and src in registry, "unknown_source_or_field")
        spec = fields[field]
        require(row["unit"] == spec["unit"], "unit")
        if row["value"] is None:
            require(key in rows, "absent")
            del rows[key]
            removed.add(field)
        else:
            value = _comparable(row["value"], spec)
            if key in rows:
                require(value != _comparable(rows[key]["value"], spec), "unchanged")
            else:
                added.add(field)
            rows[key] = row
    require(removed.isdisjoint(added), "source_reassignment")
    return dict(order, observations=list(rows.values()))


def _audit(before, after, fields):
    def observations(pair):
        return {(r["field"], r["source"]): _comparable(r["value"], fields[r["field"]])
                for r in pair[0]["observations"]}

    left, right = observations(before), observations(after)
    old, new = before[1]["values"], after[1]["values"]
    return dict(state="current",
                changed_fields=sorted({k[0] for k in left.keys() | right.keys() if left.get(k) != right.get(k)}),
                affected_results=sorted(k for k in old.keys() | new.keys() if old.get(k) != new.get(k)))


class Ledger:
    def __init__(self, path, packs, registry, principals):
        self.packs, self.registry, self.principals = json.loads(encode([packs, registry, principals]))
        for k, p in self.packs.items():
            require(k == p["key"], "pack_key")
            register(p)
        self.db = sqlite3.connect(str(path), timeout=4, isolation_level=None)
        self.db.executescript("""
        CREATE TABLE IF NOT EXISTS mandates(
            id TEXT PRIMARY KEY, tenant TEXT, subject TEXT, item TEXT, package TEXT, jurisdiction TEXT,
            holder TEXT, revision INTEGER, revoked INTEGER);
        CREATE TABLE IF NOT EXISTS receipts(
            handle TEXT PRIMARY KEY, mandate TEXT, revision INTEGER, source TEXT, outcome TEXT, binding TEXT,
            UNIQUE(mandate,revision));
        CREATE TABLE IF NOT EXISTS heads(mandate TEXT PRIMARY KEY, binding TEXT NOT NULL);
        """)

    def close(self):
        self.db.close()

    @contextmanager
    def _atomic(self):
        self.db.execute("BEGIN IMMEDIATE")
        try:
            yield
            self.db.execute("COMMIT")
        except BaseException:
            self.db.execute("ROLLBACK")
            raise

    def _user(self, actor, role):
        auth = self.principals.get(text(actor))
        require(auth and auth.get("role") == role, "denied")
        return text(auth["tenant"])

    def create(self, actor, holder, subject, item, package, scope):
        tenant = self._user(actor, "controller")
        require(self._user(holder, "reader") == tenant and text(package) in self.packs, "denied")
        case = _Case(secrets.token_hex(16), tenant, text(subject), text(item), package, text(scope), holder, 0, 0)
        with self._atomic():
            self.db.execute("INSERT INTO mandates VALUES(?,?,?,?,?,?,?,?,?)", case)
            self.db.execute("INSERT INTO heads VALUES(?,?)", (case.id, fingerprint([case, None])))
        return case.id

    def _case(self, actor, mandate, role):
        tenant = self._user(actor, role)
        row = self.db.execute("""SELECT m.*,h.binding,r.binding FROM mandates m
                     JOIN heads h ON h.mandate=m.id
                     LEFT JOIN receipts r ON r.mandate=m.id AND r.revision=m.revision
                     WHERE m.id=? AND m.tenant=?""", (text(mandate), tenant)).fetchone()
        require(row, "denied")
        case = _Case(*row[:-2])
        require(role != "reader" or actor == case.holder, "denied")
        require(fingerprint([case, row[-1]]) == row[-2], "integrity")
        return case, row[-1]

    def _advance(self, case, pin):
        self.db.execute("UPDATE mandates SET revision=?,revoked=? WHERE id=?",
                        (case.revision, case.revoked, case.id))
        self.db.execute("UPDATE heads SET binding=? WHERE mandate=?", (fingerprint([case, pin]), case.id))

    def revoke(self, actor, mandate):
        with self._atomic():
            case, pin = self._case(actor, mandate, "controller")
            require(not case.revoked, "denied")
            self._advance(case._replace(revoked=1), pin)

    def _snapshot(self, case, revision, expected=None):
        """Verify before decoding or reusing an observation. Never expose source rows."""
        if revision == 0:
            return {"observations": []}, {"values": {}}
        row = self.db.execute("""SELECT r.handle,r.source,r.outcome,r.binding,p.binding
                  FROM receipts r LEFT JOIN receipts p ON p.mandate=r.mandate AND p.revision=r.revision-1
                  WHERE r.mandate=? AND r.revision=?""", (case.id, revision)).fetchone()
        require(row and (expected is None or row[0] == expected), "previous")
        handle, source, outcome, pin, parent = row
        require(revision == 1 or parent is not None, "previous")
        require(pin == fingerprint([case._replace(revision=revision), handle, source, outcome, parent]), "integrity")
        order, res = json.loads(source), json.loads(outcome)
        case.check(order)
        require(case.package in self.packs and fingerprint(self.packs[case.package]) == res["package_digest"]
                and fingerprint(self.registry) == res["registry_digest"]
                and fingerprint(order) == res["request_digest"], "obsolete")
        return order, res

    def _writer(self, actor, mandate, revision):
        case, pin = self._case(actor, mandate, "intake")
        require(not case.revoked and self._user(case.holder, "reader") == case.tenant, "denied")
        require(type(revision) is int and revision == case.revision, "stale")
        require(case.package in self.packs, "obsolete")
        if revision > 1:
            self._snapshot(case, revision - 1)
        return case, pin

    def _append(self, case, parent, order, correction=False):
        shape(order, "package subject object as_of scope objective observations","purpose events controls")
        case.check(order)
        res = evaluate(self.packs[case.package], order, self.registry)
        if correction:
            self._basis(res)
        nxt = case._replace(revision=case.revision + 1)
        handle, source, outcome = secrets.token_hex(16), encode(order), encode(res)
        pin = fingerprint([nxt, handle, source, outcome, parent])
        self.db.execute("INSERT INTO receipts VALUES(?,?,?,?,?,?)",
                        (handle, case.id, nxt.revision, source, outcome, pin))
        self._advance(nxt, pin)
        return handle

    @staticmethod
    def _basis(res):
        # Missing observations, conditions and exceptions can be corrected.
        sel = res["selection"]
        require(sel["status"] == "simulation" or sel["reason"] in ("missing_facts", "conditions", "exception"),
                "obsolete")

    def submit(self, actor, mandate, revision, order):
        """Complete snapshot, including the initial submission."""
        with self._atomic():
            case, pin = self._writer(actor, mandate, revision)
            if revision:
                self._snapshot(case, revision)
            return self._append(case, pin, deepcopy(order))

    def amend(self, actor, mandate, revision, previous, delta):
        """Patch only (field, source) pairs on the exact current receipt."""
        with self._atomic():
            case, pin = self._writer(actor, mandate, revision)
            require(revision > 0, "previous")
            order, res = self._snapshot(case, revision, text(previous))
            self._basis(res)
            updated = _merge(order, delta, self.packs[case.package]["fields"], self.registry)
            return self._append(case, pin, updated, correction=True)

    def _lookup(self, actor, handle, role):
        try:
            with self._atomic():
                self._user(actor, role)
                row = self.db.execute("SELECT mandate,revision FROM receipts WHERE handle=?",
                                      (text(handle),)).fetchone()
                require(row, "denied")
                case, _ = self._case(actor, row[0], role)
                if case.revoked:
                    return {"state": "revoked"}
                require(self._user(case.holder, "reader") == case.tenant, "denied")
                if row[1] != case.revision:
                    return {"state": "superseded"}
                after = self._snapshot(case, case.revision, handle)
                before = self._snapshot(case, case.revision - 1)
                if role == "controller":
                    return _audit(before, after, self.packs[case.package]["fields"])
                return {"state": "current", "detail": view(after[1])}
        except (ValueError, KeyError, TypeError):
            return {"state": "denied"}

    def read(self, actor, handle):
        return self._lookup(actor, handle, "reader")

    def audit(self, actor, handle):
        """Controller-only names. A new case compares against an empty snapshot."""
        return self._lookup(actor, handle, "controller")
