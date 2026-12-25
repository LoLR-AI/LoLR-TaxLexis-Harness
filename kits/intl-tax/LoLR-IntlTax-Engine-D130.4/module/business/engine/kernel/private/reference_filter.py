"""Internal locator filter. Metadata compatibility never grants authority.

Only the scope and period fields influence partitioning. The caller retains
responsibility for reviewing the original, its status and applicability.
"""
import re
import unicodedata
from collections.abc import Mapping


def _normalize(value):
    if not isinstance(value, str):
        return ""
    return " ".join(unicodedata.normalize("NFKC", value).casefold().split())


_NAMES = {
    "US": (
        "USA", "U.S.", "U.S.A.", "United States", "United States of America",
        "The United States", "The United States of America", "美国", "美國",
        "美利坚合众国", "美利堅合眾國",
    ),
    "CN": (
        "PRC", "P.R.C.", "China", "Mainland China", "China Mainland",
        "People's Republic of China", "People’s Republic of China",
        "The People's Republic of China", "The People’s Republic of China",
        "中国", "中國", "中国大陆", "中國大陸", "中国内地", "中國內地", "内地", "內地",
        "中华人民共和国", "中華人民共和國",
    ),
    "HK": (
        "HKSAR", "Hong Kong", "Hong Kong SAR", "Hong Kong, China",
        "Hong Kong Special Administrative Region", "Hong Kong SAR, China",
        "Hong Kong Special Administrative Region of the People's Republic of China",
        "香港", "中国香港", "中國香港", "香港特区", "香港特區", "香港特别行政区",
        "香港特別行政區", "中国香港特别行政区", "中國香港特別行政區",
        "中华人民共和国香港特别行政区", "中華人民共和國香港特別行政區",
    ),
    "UK": (
        "GB", "GBR", "U.K.", "United Kingdom", "The United Kingdom",
        "United Kingdom of Great Britain and Northern Ireland",
        "The United Kingdom of Great Britain and Northern Ireland",
        "英国", "英國", "大不列颠及北爱尔兰联合王国", "大不列顛及北愛爾蘭聯合王國",
    ),
    "SG": ("Singapore", "Republic of Singapore", "新加坡", "新加坡共和国", "新加坡共和國"),
}
_PLACES = {_normalize(name): key for key, names in _NAMES.items() for name in (key,) + names}
_PAIR = re.compile(r"\s*(?:[-‐‑–—/、+&]|与|與|和|\band\b)\s*")
_PAIR_LIMIT = 2 * max(map(len, _PLACES)) + len(" and ")


def _scope(value):
    label = _normalize(value)
    if label in _PLACES:
        return frozenset((_PLACES[label],))
    if len(label) > _PAIR_LIMIT:
        return frozenset()
    # A legal name may itself contain 和 or "and". Both complete sides must match.
    for split in _PAIR.finditer(label):
        left, right = label[:split.start()], label[split.end():]
        if left in _PLACES and right in _PLACES and _PLACES[left] != _PLACES[right]:
            return frozenset((_PLACES[left], _PLACES[right]))
    return frozenset()


def _array(value):
    return value if isinstance(value, (list, tuple)) else ()


def _geography(scope, known, has_unknown):
    """1 = compatible, 0 = needs review, -1 = conflict."""
    if not scope:
        return 0, "资料法域未注明或未识别"
    if not known:
        return 0, "请求未明确可识别的地区"
    name = "-".join(sorted(scope))
    if scope <= known:
        if len(scope) == 1:
            return 1, "仅作 " + name + " 单一法域线索，不能推断双边适用"
        return 1, name + " 两地均已列明，仅作双边线索"
    if has_unknown:
        return 0, "请求含未识别地区，无法核齐资料法域"
    if len(scope) == 2:
        return -1, "法域不符，所列地区未涵盖 " + name + " 双方"
    return -1, "法域不符，所列地区不含 " + name


_TRAINING = re.compile(
    r"教材|教学|教學|培训|演练|示例|例题|习题|模拟|样卷|考试|考期|试题|练习|案例|"
    r"\b(?:textbook|teaching|training|example|exercise|sample|mock|exam|tutorial)\b"
)
_HISTORICAL = re.compile(r"历史|歷史|原口径|原公告|旧版|旧规|\b(?:historic|historical|archived)\b")
_OPEN = re.compile(r"起|以来|以后|至今|长期|長期|永久|常年|当前|现行|\b(?:since|ongoing|onwards?|permanent|current|present)\b")
_VERSION = re.compile(r"指南|指引|公告|发布|版|快照|发文|修订|核对日|\b(?:version|published|publication|snapshot|as of)\b")
_YEAR = r"[1-9][0-9]{3}"
_LABEL = r"(?:(?:日历年|自然年|纳税年|课税年|税务年|评税年|年)度?|税年|cy|tax year|calendar year)"
_ANNUAL = re.compile(rf"(?:{_LABEL}\s*)?({_YEAR})(?:\s*{_LABEL})?")
_INTERVAL = re.compile(rf"({_YEAR})\s*(?:年度?)?\s*(?:至|到|~|[-–—]|to|through)\s*({_YEAR})\s*(?:年度?)?")
_CROSS = re.compile(
    rf"(?:(?:fy|fiscal year|financial year|财年|财政年度|评税年度|税年|tax year)\s*)?"
    rf"({_YEAR})\s*/\s*([0-9]{{2}}|{_YEAR})(?:\s*(?:年度?|财年|财政年度|评税年度|税年))?"
)


def _period(value):
    """Parse only entire explicit labels. Never extract the first year from prose."""
    label = _normalize(value)
    if not label:
        return None, "期间未注明"
    for pattern, reason in (
        (_TRAINING, "教材、演练或示例年份不能确定适用期"),
        (_HISTORICAL, "历史资料适用期待核"),
        (_OPEN, "开放期间或长期标签缺少确定边界"),
        (_VERSION, "版本或发布标记不能确定适用期"),
    ):
        if pattern.search(label):
            return None, reason
    hit = _ANNUAL.fullmatch(label)
    if hit:
        year = int(hit[1])
        return ("annual", year, year), ""
    hit = _CROSS.fullmatch(label)
    if hit:
        first = int(hit[1])
        expected = str(first + 1)
        if len(expected) == 4 and hit[2] in (expected, expected[-2:]):
            return ("cross", first, first + 1), ""
        return None, "跨年标签不连续或口径不清"
    hit = _INTERVAL.fullmatch(label)
    if hit:
        first, last = int(hit[1]), int(hit[2])
        if first <= last:
            # An adjacent pair separated by a dash can also denote a fiscal year.
            if last == first + 1 and re.search(r"[-–—]", label) and "年" not in label:
                return None, "相邻年份连字符写法未区分年度范围与跨年期"
            return ("annual", first, last), ""
        return None, "年度范围倒置"
    return None, "期间含混合说明或无法识别"


def _time(card, requests):
    span, why = card
    if span is None:
        return 0, "资料" + why
    if not requests:
        return 0, "请求未列明期间"
    if any(req is None for req, _ in requests):
        return 0, "请求" + next(reason for req, reason in requests if req is None)
    kind, first, last = span
    periods = [req for req, _ in requests]
    if kind == "cross" and all(other == "cross" for other, _, _ in periods) and span not in periods:
        return -1, "期间不符，资料的跨年期与所列跨年期均不同"
    if all(end < first or start > last for _, start, end in periods):
        return -1, "期间不符，资料与请求的年度范围完全分离"
    if any(other != kind and start <= last and end >= first for other, start, end in periods):
        return 0, "单年或年度范围与跨年期口径不同，仅年份重叠"
    if not all(other == kind and first <= start and end <= last for other, start, end in periods):
        return 0, "资料仅覆盖部分请求期间"
    return 1, "跨年期标签一致" if kind == "cross" else "年度标签覆盖所列期间"


def screen(selected, places, periods):
    """Partition selected IDs, preserving input order. All output is unsigned."""
    if not isinstance(selected, Mapping):
        raise TypeError("selected 必须为资料编号到元数据的映射")
    regions = [_scope(place) for place in _array(places)]
    known = frozenset().union(*regions)
    has_unknown = any(not region for region in regions)
    requested = [_period(p) for p in _array(periods)]
    out = {"candidates": [], "excluded": [], "unresolved": [], "reasons": {}, "signed": False}
    for key, card in selected.items():
        row = card if isinstance(card, Mapping) else {}
        geo, geo_note = _geography(_scope(row.get("scope")), known, has_unknown)
        when, time_note = _time(_period(row.get("period")), requested)
        if min(geo, when) < 0:
            group = "excluded"
        elif geo == when == 1:
            group = "candidates"
        else:
            group = "unresolved"
        out[group].append(key)
        out["reasons"][key] = geo_note + "。" + time_note + "。"
    return out
