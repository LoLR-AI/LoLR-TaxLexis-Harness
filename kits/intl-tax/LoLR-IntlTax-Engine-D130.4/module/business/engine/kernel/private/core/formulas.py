"""Bounded numeric formulas. Agreement checks arithmetic, not business rules.

Call validate on a pack before calculate. Input numbers use plain decimal text.
Constants may also use {"amount": "1", "unit": "day"} to carry a unit.
Units use * and / from left to right. Only days may consume ISO date fields.
"""
import re
from datetime import date
from decimal import Context, Decimal, DecimalException, ROUND_HALF_UP, localcontext
from fractions import Fraction

__all__ = ["validate", "calculate"]

_OPS = ("add", "sub", "mul", "div", "min", "max", "days")
_NUMBER = re.compile(r"[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)")
_ISO = re.compile(r"[0-9]{4}-[0-9]{2}-[0-9]{2}")
_FIELD = re.compile(r"\w[\w.-]{0,95}")
_ATOM = re.compile(r"[^\W\d][\w.-]{0,31}")
_MAX_NODES, _MAX_DEPTH, _MAX_DIGITS_TEXT = 127, 24, 64
_MAX_INTEGER_DIGITS = 128


def _combine(a, b, sign):
    """Add or subtract exponent vectors, cancelling powers of zero."""
    result = a.copy()
    for name, power in b.items():
        result[name] = result.get(name, 0) + sign * power
        if result[name] == 0:
            del result[name]
    return result


def _unit(raw):
    if type(raw) is not str or len(raw) > 128:
        raise ValueError("INVALID_UNIT")
    if raw == "date":
        return None
    result, sign = {}, 1
    for i, part in enumerate(re.split(r"([*/])", raw)):
        if i % 2:
            sign = 1 if part == "*" else -1
        elif part != "1":
            if part == "date" or not _ATOM.fullmatch(part):
                raise ValueError("INVALID_UNIT")
            result = _combine(result, {part: 1}, sign)
    return result


def _infer(op, a, b, static):
    if op == "days":
        if a is not None or b is not None:
            raise ValueError("DATE_REQUIRED")
        return {"day": 1} if static else {}
    if a is None or b is None:
        raise ValueError("NUMBER_REQUIRED")
    if op in ("mul", "div"):
        return _combine(a, b, 1 if op == "mul" else -1)
    if a != b:
        raise ValueError("UNIT_MISMATCH")
    return a


def _number(value):
    if (type(value) is not str or len(value) > _MAX_DIGITS_TEXT
            or not _NUMBER.fullmatch(value)):
        raise ValueError("INVALID_NUMBER")
    return value


def _prepare(expr, source, static):
    """Snapshot data into an immutable expression and check operand types."""
    if type(source) is not dict:
        raise ValueError("INVALID_MAPPING")
    refs = set()
    remaining = _MAX_NODES

    def visit(node, depth):
        nonlocal remaining
        remaining -= 1
        if remaining < 0 or depth > _MAX_DEPTH:
            raise ValueError("FORMULA_LIMIT")
        if type(node) is dict:
            if len(node) != 2 or "amount" not in node or "unit" not in node:
                raise ValueError("INVALID_QUANTITY")
            dimension = _unit(node["unit"])
            if dimension is None:
                raise ValueError("INVALID_UNIT")
            return _number(node["amount"]), dimension if static else {}
        if type(node) is str:
            if len(node) > 97:
                raise ValueError("INVALID_LEAF")
            if node.startswith("$"):
                field = node[1:]
                if not _FIELD.fullmatch(field):
                    raise ValueError("INVALID_FIELD")
                if field not in source:
                    raise ValueError("MISSING_FIELD")
                refs.add(field)
                node = source[field]
                if static:
                    return None, _unit(node)
                if type(node) is str and _ISO.fullmatch(node):
                    try:
                        date.fromisoformat(node)
                    except ValueError:
                        raise ValueError("INVALID_DATE") from None
                    return node, None
            return _number(node), {}
        if type(node) is not list or len(node) != 3:
            raise ValueError("INVALID_EXPRESSION")
        op, left, right = node
        if type(op) is not str or op not in _OPS:
            raise ValueError("INVALID_OPERATOR")
        a, u = visit(left, depth + 1)
        b, v = visit(right, depth + 1)
        return (op, a, b), _infer(op, u, v, static)

    plan, inferred = visit(expr, 0)
    if inferred is None:
        raise ValueError("NUMBER_REQUIRED")
    return plan, inferred, refs


def validate(expr, units, unit) -> set[str]:
    """Return referenced field names after checking dimensions and result unit."""
    _, inferred, refs = _prepare(expr, units, True)
    if inferred != _unit(unit):
        raise ValueError("UNIT_MISMATCH")
    return refs


def _decimal(node):
    if type(node) is str:
        return Decimal(node)
    op, left, right = node
    if op == "days":
        return Decimal((date.fromisoformat(left) - date.fromisoformat(right)).days)
    a, b = _decimal(left), _decimal(right)
    if op == "add":
        return a + b
    if op == "sub":
        return a - b
    if op == "mul":
        return a * b
    if op == "div":
        if b.is_zero():
            raise ValueError("DIVISION_BY_ZERO")
        return a / b
    if op == "min":
        return a.min(b)
    if op == "max":
        return a.max(b)
    raise ValueError("INVALID_OPERATOR")


def _day_number(iso):
    # Count days from a March epoch so the leap day ends the year.
    year, month, day = map(int, iso.split("-"))
    if month < 3:
        year -= 1
        month += 12
    return (365 * year + year // 4 - year // 100 + year // 400
            + (153 * (month - 3) + 2) // 5 + day)


def _rational(node):
    if type(node) is str:
        return Fraction(node)
    op, left, right = node
    if op == "days":
        return Fraction(_day_number(left) - _day_number(right))
    a, b = _rational(left), _rational(right)
    if op == "min":
        return a if a < b else b
    if op == "max":
        return a if a > b else b
    if op == "div":
        if not b:
            raise ValueError("DIVISION_BY_ZERO")
        return a / b
    if op == "mul":
        return a * b
    if op == "sub":
        return a - b
    if op == "add":
        return a + b
    raise ValueError("INVALID_OPERATOR")


def _round_fraction(value, scale):
    base = 10 ** scale
    q, rem = divmod(abs(value.numerator) * base, value.denominator)
    if 2 * rem >= value.denominator:
        q += 1
    whole, tail = divmod(q, base)
    if whole >= 10 ** _MAX_INTEGER_DIGITS:
        raise ValueError("ARITHMETIC_RANGE")
    sign = "-" if q and value < 0 else ""
    suffix = f".{tail:0{scale}d}" if scale else ""
    return sign + str(whole) + suffix


def calculate(expr, facts, scale) -> str:
    """Require agreement at the requested scale. Normalize negative zero."""
    if type(scale) is not int or not 0 <= scale <= 8:
        raise ValueError("INVALID_SCALE")
    plan, _, _ = _prepare(expr, facts, False)
    exact = _round_fraction(_rational(plan), scale)
    try:
        with localcontext(Context(prec=160, rounding=ROUND_HALF_UP)):
            rounded = _decimal(plan).quantize(Decimal(1).scaleb(-scale))
            candidate = format(rounded.copy_abs() if rounded.is_zero() else rounded, "f")
    except DecimalException:
        raise ValueError("ARITHMETIC_RANGE") from None
    if exact != candidate:
        raise ValueError("ARITHMETIC_MISMATCH")
    return exact
