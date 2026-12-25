"""Conservative reconciliation of amounts stated in a Chinese conversation.

No rates, tax rules, external sources or personal information are required.
'verified' means only that two exact arithmetic paths agree on the supplied
figures. No original document or legal position has been verified.
"""
from __future__ import annotations

from decimal import Decimal, localcontext
import re
import unicodedata


_CURRENCIES = {
    "USD": "美元|美金|美圆|美刀|USD|US\\$",
    "CNY": "人民币|人民币元|RMB|CNY|CN¥",
    "HKD": "港币|港元|港纸|HKD|HK\\$",
    "EUR": "欧元|EUR|€",
    "GBP": "英镑|GBP|£",
    "SGD": "新加坡元|新币|新元|SGD|S\\$",
    "CAD": "加元|加拿大元|加币|CAD|CA\\$",
    "AUD": "澳元|澳币|AUD|AU\\$",
    "JPY": "日元|日币|JPY",
    "CHF": "瑞士法郎|CHF",
    "TWD": "新台币|台币|TWD|NT\\$",
    "NZD": "新西兰元|纽元|NZD",
    "MOP": "澳门元|澳门币|MOP",
    "KRW": "韩元|韩国元|KRW",
    "THB": "泰铢|THB",
    "INR": "印度卢比|INR",
    "MYR": "林吉特|马币|MYR",
    "VND": "越南盾|VND",
    "RUB": "卢布|RUB",
}
_FX = re.compile("|".join(f"(?P<{k}>{v})" for k, v in _CURRENCIES.items()))
_FIX = re.compile(r"更正|纠正|改[成为到]|应[为是]|改一下|更新为|实际是|才对|写错|填错|说错|记错|修正|以此为准|不是.+而是")
_UNKNOWN = re.compile(r"不详|未知|没查到|待查|不清楚|没核实|未确认|待核|没记住|不确定|记不清|不准确|有误|写错了")
_ESTIMATE = re.compile(r"预计|预估|大约|约为|大概|估计|约(?=\d)|左右|可能|应缴|应交|应纳|尚未缴|未缴|拟缴|计划|预期")
_PENDING = re.compile(r"申请|预计|预估|待退|未到账|未到帐|没到账|没到帐|待到账|待到帐|尚未收到|没收到|未收到|未入账|未入帐|待入账|应退|在途|审批|获批|核准")
_RECEIVED = re.compile(r"到账|到帐|入账|入帐|实际收到|已收|收到了?|已退|实退|实收|实到|退回了|退税款已收")
_AMT = re.compile(r"(?<![\d.])[-+−]?(?:\d[\d,]*\.\d+|\d[\d,]*|\.\d+)(?:亿|万|千|百|[WK])?")
_UNITS = {"": 1, "百": 100, "千": 1000, "K": 1000, "万": 10000, "W": 10000, "亿": 100000000}
_FEE = r"(?:手续费用?|佣金|费用|交易费|税费|杂费|服务费|手续费及佣金|费)"
_BUY = r"(?:买入|买进|购入|买方|买价|买了|购置|买)"
_SELL = r"(?:卖出|售出|出售|卖方|卖价|卖了|卖)"
_LABELS = {
    "both": rf"(?:买卖|两边|双边|买入和卖出|买入卖出|买入及卖出|买卖合计|全部|总|合计)(?:的)?{_FEE}",
    "bf": rf"{_BUY}(?:时|端|侧|的|交易|环节|发生的)*{_FEE}",
    "sf": rf"{_SELL}(?:时|端|侧|的|交易|环节|发生的)*{_FEE}",
    "fee": _FEE,
    "buy": _BUY,
    "sell": _SELL,
    "refund": r"退税款?|退回税款|已退回|已退(?!件)|实退|退了|应退|返还税款|退款",
    "paid": r"(?:实际|已经|已|实)(?:缴纳|支付|交纳|缴|交|付)(?:的)?(?:所得税|税款|税额|税金|税)?|缴纳了?税款|缴了税|交了税|缴税|交税|完税金额",
    "gross": r"(?:税前|扣税前|毛)(?:的)?(?:现金)?(?:股息|股利|分红|红利)?(?:总额|金额|合计)?|(?:股息|股利|分红|红利)(?:的)?(?:税前|总额|总计|总数|毛额|全额|合计)|总(?:股息|股利|分红|红利)|毛额",
    "held": r"(?:实际|已|实)?(?:预扣|代扣|扣缴|扣了|扣除|扣税|扣收|扣下|扣款)|实际扣|实扣|税款实扣|被扣",
    "net": r"实际到账|实际到帐|已到账|已到帐|到账|到帐|入账|入帐|实收|实到|到手|净收|税后(?:股息|金额|净额)?|净额",
}
_TAG = re.compile("|".join(f"(?P<{k}>{v})" for k, v in _LABELS.items()))
_DIV = re.compile(r"股息|股利|分红|红利")
_TRADE = re.compile(r"买入|买进|购入|买了|买价|卖出|售出|卖了|卖价|买卖|证券交易|成交总价")
_TAX = re.compile(r"缴纳|缴税|交税|实缴|已缴|已交税|已付税|实付税|退税|完税|退回税款|实交税|实际交了税")
_PARTS = re.compile(r"。|;|!|\?|、|\n|(?<!\d),|,(?!\d)")
_TAX_CASH = re.compile(r"退税|退回税款|返还税款|完税|(?:实(?:际)?|已(?:经)?)(?:缴纳?|交纳?|付|支付)(?!学费|房租|订单|货款|服务费|押金|保证金|社保)|缴了税|交了税|(?<![应需待拟预须代])缴(?:纳了?)?税(?:款|金)?(?!(?:日|时间|地|率|义务))")
_MULTIPLE = re.compile(r"(?:多个|多|两|各|不同|跨|分别按|逐|[三四五六七八九\d]+个)(?:家|个|位|名|笔)?(?:主体|纳税人|公司|企业|地区|地域|国家|来源地|辖区|账户|税种|项目|地(?!址)|国|人(?:各|分|的|均))|分地|分国|分别实缴|各自实缴|分别缴纳|分别已缴|各自缴纳")
_OWNER = re.compile(
    r"(?:[甲乙丙丁戊己庚辛壬癸A-Z](?:公司|企业|地区|地|国|方|店|户|区|组|省|市|厂|站|行|所|账户|项目)|"
    r"(?:企业|公司|账户|项目|主体|纳税人)[甲乙丙丁戊己庚辛壬癸A-Z0-9]|"
    r"[甲乙丙丁戊己庚辛壬癸A-Z](?=的?(?:实缴|已缴|已交|实际|缴纳|收到|到账|获退|退税|退款|完税))|"
    r"我本人|本人|我(?=的?(?:实缴|已缴|已交|实际|缴纳|收到|获退|退税|退款|完税))|配偶|妻子|丈夫|先生|太太|父亲|母亲|儿子|女儿|另一人|另一家)"
)
_ORDER = re.compile(r"订单|退货|货款|购货|商品|购物|商家|店铺|运费|学费|押金|订金|定金|房租|消费|自营|销售额")
_NOTICE = re.compile(
    r"退件|退回(?:了)?(?:材料|文件|申请|通知|补正|重报)|"
    r"(?:材料|申请|表格|报表|文件|邮件|通知|凭证|单据)(?:已|被|遭|已经)*退回|"
    r"退税(?:到账)?(?:申请)?(?:的)?(?:通知|批复|短信|邮件|回执|审批|函件)|"
    r"(?:收到|收到了|收到的)(?:是)?退税(?:凭证|回单|证明|单据)|(?:撤回|作废|撤销|失效)通知"
)
_PAYMENT_VERB = re.compile(r"已缴|已交税|实缴|实际缴|缴纳|实付税|收到退税|到账退税|退税到账")
_MODIFIER = re.compile(
    r"另有|另外|还有|由|而|更正|后来|现在|此前|实际|上次|今天|去年|今年|本期|同年|随后|刚刚|"
    r"已确认|已核实|已经|原来|当时|最终|其中|合计|一共|累计|共计|共|已|的"
)


def _single_scope(text):
    """A single cash ledger cannot decide amounts for separate subjects or tax rules."""
    if _MULTIPLE.search(text):
        return False
    owners = {m.group().replace("我本人", "我").replace("本人", "我") for m in _OWNER.finditer(text)}
    if len(owners) > 1:
        return False
    if _TAX.search(text):
        if not any(_TAX_CASH.search(p) and not _NOTICE.search(p) for p in _PARTS.split(text)):
            return False
        if _ORDER.search(text) and re.search(r"退款|退回|退了|退货|退单", text):
            return False
        if re.search(r"抵免限额|可抵免|实际抵免|实抵|分摊税额|应补(?:缴|税|额)|应纳税额|计税起点|税率|应缴税额", text):
            return False
        # A repeated label is a possible conflict. Distinct named payers are
        # separate ledgers, even if they use the same currency and amount.
        names = set()
        for part in _PARTS.split(text):
            if not _AMT.search(part) or _FIX.search(part):
                continue
            verb = _PAYMENT_VERB.search(part)
            if not verb:
                continue
            prefix = _MODIFIER.sub("", part[:verb.start()]).strip()
            if re.fullmatch(r"[一-龥A-Z]{2,12}", prefix) and not re.search(r"年|月|日|次|前|后|期|金额|凭证|回单|表示|为准", prefix):
                names.add(prefix)
        if len(names) > 1:
            return False
    return True


_REVOKED = re.compile(r"作废|失效|撤销|撤回|撤消|注销|取消|不再有效|无效|冲销|(?:凭证|回单|凭据|依据)(?:有误|不实)")
_NEGATED = re.compile(r"(?:并非|不是|不曾|没有|没|未曾|未|不|无需|无须|不予|不要|不得|不能|不必|不会|未被|未予|不应|未发生)(?:被|予以|办理|正式|实际|再次|遭到|申请|确认|已经|已)*$")
_UNCLEAR = re.compile(r"是否|是不是|会不会|能否|可否|有没有|有无|可能|或许|不确定|尚待|未确认|不清楚|待核|未核|假如|如果|若|一旦|万一|拟|计划|准备|将要|申请撤|需不需要|要不要|请核实|怎么|如何|与否|[吗么呢?]$")
_DOCUMENT = re.compile(
    r"^(?:我|请问|已核实|已确认|未核实|未确认|不确定|如果|若|刚才|之前|此前|现在|这笔|那笔|已|被|了|的|是|仅|只|是否|原来|上次|上笔|前述|该|这张|原)*"
    r"(?:凭证|依据|回单|凭据|票据|单据|证明|收据|金额|数字|[?]?$)"
)
_FIELD = {
    "paid": r"完税|缴款|缴纳|实缴|已缴|缴税|缴讫|交税|实交税|已付税|(?<!退)(?<!退回)税款(?:回单|凭证|依据)",
    "refund": r"退款|退税|退回税款|退回的税款", "buy": "买入|购入", "sell": "卖出|售出",
    "gross": "毛额|税前|总股息", "held": "实扣|扣税|代扣|预扣", "net": "实收|净额|到账股息",
    "bf": _LABELS["bf"], "sf": _LABELS["sf"], "both": _LABELS["both"],
}


def _evidence(turn, allowed):
    """Separate evidence events from amounts. Never propagate an unowned event to every field."""
    voided, doubtful, confirmed, retained = set(), set(), set(), []
    turn = re.sub(r"(作废|撤销|撤回|失效|取消)的?(?:并)?不是[^,;。!?]{1,36},?而是", r"\1的是", turn)
    for part in re.split(r"([。;!、\n]|(?<!\d),|,(?!\d)|(?=但是|然而|但(?!是)|而是|却)|(?<=\?))", turn):
        if not part:
            continue
        if _NOTICE.search(part) and not re.search(r"(?:款项|税款|款|实际|确已|已经)(?:已)?(?:到账|入账)|(?:凭据|凭证|回单)已(?:作废|撤销|撤回)", part):
            # A notice or returned application is not a payment or a reversal.
            continue
        event = _REVOKED.search(part)
        if not event and not re.search(r"(?:仍然|仍|继续|恢复|确认)有效", part):
            retained.append(part)
            continue
        if event and re.search(r"(?:退税|退款|缴税|缴款)(?:的)?(?:申请|预约|通知|审批|指令|计划|提醒)|另一(?:笔|地|张|份|个|项)|无关的", part):
            continue
        subject = part
        if event:
            subject = part[:event.end()] + re.split("不是|并非|而非", part[event.end():], 1)[0]
        fields = {k for k, pattern in _FIELD.items() if k in allowed and re.search(pattern, subject)}
        if "bf" in fields:
            fields.discard("buy")
        if "sf" in fields:
            fields.discard("sell")
        generic = not fields and _DOCUMENT.match(_REVOKED.sub("", part).strip())
        targets = fields or ({None} if generic else set())
        left = part[:event.start()] if event else part
        if _UNCLEAR.search(part) or re.search(r"未必|未能确认|没有证据|没说|未说|未见|不代表|不能证明|没有收到", left):
            doubtful.update(targets)
        elif not event or _NEGATED.search(left) or re.match(r"(?:的)?(?:并)?不是|(?:了)?(?:没有发生|未发生)", part[event.end():]):
            # A denial can clear an earlier question. It cannot reinstate
            # an explicitly withdrawn figure without replacement evidence.
            confirmed.update(targets)
            retained.append(_REVOKED.sub("", part))
        elif generic:
            doubtful.add(None)
        else:
            voided.update(fields)
    return "".join(retained), voided, doubtful, confirmed


_NAMES = {
    "paid":"实际已缴税款", "refund":"实际到账退税", "buy":"买入总价", "sell":"卖出总价",
    "bf":"买入费用", "sf":"卖出费用", "both":"买卖费用合计", "gross":"税前股息总额",
    "held":"实际扣税额", "net":"实际到账股息", "fee":"费用",
}
_ASK = {
    "paid":"实际已缴税款是多少，请注明币种？",
    "refund":"请确认实际到账的退税金额，确无退税请填 0。",
    "buy":"这一次买入的成交总价是多少，请单列费用？",
    "sell":"这一次卖出的成交总价是多少，请单列费用？",
    "bf":"请提供买入时另付的费用，免收请填 0。",
    "sf":"请提供卖出时另付的费用，免收请填 0。",
    "both":"请提供买卖两笔另付的费用合计，免收请填 0。",
    "gross":"扣税前的股息总额是多少，请注明币种？",
    "held":"凭证上实际扣了多少税款？",
    "net":"实际到账的股息金额是多少？",
    "fee":"请确认费用属于买入、卖出还是两笔合计。",
}
_REQUIRED = {"tax":("paid","refund"),"trade":("buy","sell","bf","sf"),"div":("gross","held")}
_TITLES = {"tax":"已缴税款与到账退税","trade":"单笔买卖收支","div":"股息总额与实际扣税"}


def _answer(title, lines, follow, ok=False):
    return {"headline":title, "lines":lines, "next":follow, "verified":ok}


def _number(token: str):
    """Parse the decimal and minor-unit paths independently from the text."""
    unit = token[-1] if token[-1] in _UNITS else ""
    raw = token[:-1] if unit else token
    if len(raw) > 29 or not re.fullmatch(r"(?:0|[1-9]\d*|[1-9]\d{0,2}(?:,\d{3})+)(?:\.\d+)?", raw):
        return None
    raw = raw.replace(",", "")
    integer, _, fraction = raw.partition(".")
    whole, remainder = divmod(int(integer + fraction) * _UNITS[unit] * 100, 10**len(fraction))
    if remainder or whole >= 10**18 or len(fraction) > 10:
        return None
    decimal = Decimal(raw) * Decimal(_UNITS[unit])
    if decimal * 100 != whole:
        return None
    return decimal, whole


def _clean(s):
    s = unicodedata.normalize("NFKC", s).upper().replace("到帐","到账").replace("入帐","入账")
    s = re.sub(r"(?<!\d)(?:19|20)\d{2}(?:[-/]\d{1,2}[-/]\d{1,2}|年(?:度|\d{1,2}月(?:\d{1,2}日)?)?)", " ", s)
    s = re.sub(r"(?<=[0-9])\s+(?=[千万亿百])","",s)
    return s


def _fmt(x):
    return f"{x:,.2f}"


def reconcile(turns: list[str]) -> dict | None:
    """Recalculate from user turns. The most recent explicit correction wins."""
    if not isinstance(turns,list) or not all(isinstance(t,str) for t in turns):
        return None
    text = unicodedata.normalize("NFKC", "。".join(turns)).upper()
    if not _single_scope(text):
        return None
    years=set(re.findall(r"(?<!\d)((?:19|20)\d{2})年",text))
    if len(years)>1 and _TAX.search(text) and not re.search(r"同一笔|同一所属期|对应同一|同一年度",text):
        return _answer("先核实退税归属",["记录跨年，收款年份未必等于税款所属年份。"],"这笔退税是否对应同一笔已缴税款？")
    with localcontext() as ctx:
        ctx.prec = 48
        return _reconcile([_clean(t) for t in turns if t.strip()])


def _reconcile(turns):
    text = "。".join(turns)
    kinds = [k for k,r in (("tax",_TAX),("trade",_TRADE),("div",_DIV)) if r.search(text)]
    if not kinds or not re.search(r"\d|核对|核算|计算|差额|退税到账|实扣|已缴|实缴",text):
        return None
    if len(kinds)>1:
        return None
    kind=kinds[0]
    title=_TITLES[kind]
    allowed=set(_REQUIRED[kind]) | ({"both","fee"} if kind=="trade" else {"net"} if kind=="div" else set())
    values,errors={},{}
    currencies=set()
    pending=side=None
    combined=False
    withdrawn=set()
    uncertain=set()
    conflicts=set()

    def invalidate(field,reason):
        values.pop(field,None)
        errors[field]=reason

    for turn in turns:
        turn, voided, doubtful, confirmed = _evidence(turn, allowed)
        uncertain.difference_update(confirmed)
        uncertain.update(doubtful)
        withdrawn.update(voided)
        for field in voided:invalidate(field,_NAMES[field]+"的原依据已失效。先暂停沿用旧合计，请核实替换凭证及该项的有效金额。")
        fixed=bool(_FIX.search(turn))
        codes={m.lastgroup for m in _FX.finditer(turn)}
        if fixed and len(codes)==1 and re.search("全部|全都|币种|均为|都用",turn):
            currencies.clear()
        currencies.update(codes)
        if kind=="trade" and re.search(r"(?:每股|单价|分批|多笔|两次|分别买|分别卖|元/股|\d股)",turn):
            return _answer(title,["这里只核对一次买入与一次卖出的成交总价。"],"请列出一笔对应买卖的两端总价及各端费用。")
        if re.search(r"(折算|汇率|换汇|兑换|折合)",turn) and len(currencies)>1:
            return _answer(title,["不同币种不能直接相减。"],"请提供已按同一币种折算并核对过的各项金额。")
        if kind=="div" and re.search(r"手续费|服务费|其他扣款|另扣|管理费",turn):
            return _answer(title,["另有扣款时，到账差额不能全部归为已扣税。"],"请分开列明实际税款与其他扣费。")
        if kind=="trade" and re.search("免手续费|无费用|无手续费|没有费用|无佣金|费用为零|费用是零|没有手续费|不收手续费",turn):
            turn=re.sub("免手续费|无费用|无手续费|没有费用|无佣金|费用为零|费用是零|没有手续费|不收手续费","费用0",turn)
        if kind=="tax":
            turn=re.sub(r"没有退税|无退税|确认未收到退税|退税为零","实际到账退税0",turn)
        if kind=="div":
            turn=re.sub(r"未扣税|没有扣税|无扣税|实扣为零","实扣0",turn)
        # Remove only the explicitly rejected amount in “不是 A 而是 B”.
        turn=re.sub(r"不是[^。；;]*?而是","更正为",turn)
        turn=_FX.sub(" ",turn)
        if re.search(r"\d\s*[A-Z]{3}(?![A-Z])|(?<![A-Z])[A-Z]{3}\s*\d|\d\s*(?:比索|卢比|里拉|林吉特|法郎|克朗|迪拉姆)",turn):
            return _answer(title,["含有未能确认的币种或金额单位。"],"请用明确的同一币种重新列出各项金额。")
        if kind=="trade" and re.search(r"两边|双边|共计|合计|总共|一共|全部|买卖|两笔",turn) and "费用0" in turn:
            turn=re.sub(r"两边|双边|共计|合计|总共|一共|全部|买卖|两笔","",turn).replace("费用0","买卖费用0")
        if kind=="trade" and re.search("含费|含佣|已扣|含手续费|净额|净收|净到账|实收|已含",re.sub("不含费|不含手续费|不含佣金|未含费|未含手续费","",turn)):
            return _answer(title,["净额或含费价格可能已经计入费用。"],"请分别提供未扣费的两端成交总价和另付费用。")
        # Keep grouped digits together. A new label supersedes a pending prompt.
        parts=_PARTS.split(turn)
        for clause in parts:
            clause=clause.strip()
            if not clause:continue
            tags=list(_TAG.finditer(clause))
            applied=False
            if kind=="div" and not tags and _DIV.search(clause) and _AMT.search(clause):
                invalidate("gross","需确认这里说的是税前总额还是到账净额。")
                pending="gross"
                continue
            role=pending
            if kind=="trade" and "不含" in clause:
                clause=re.sub(r"不含(?:手续费|费用|佣金)","",clause)
                tags=list(_TAG.finditer(clause))
            for index,tag in enumerate(tags or [None]):
                start=tag.end() if tag else 0
                end=tags[index+1].start() if tags and index+1<len(tags) else len(clause)
                segment=clause[start:end]
                if tag:
                    label=tag.lastgroup
                    if kind=="tax" and label=="net" and ("退" in turn or role=="refund"):
                        label="refund"
                    if label not in allowed:
                        continue
                    role=label
                    if role in ("buy","sell"):
                        side=role
                    if role=="fee":
                        if re.search(r"合计|总计|共计|两边|买卖|一共|两笔|共|总费用|全部",clause):
                            role="both"
                        elif side and (applied or any(x.lastgroup in ("buy","sell")for x in tags) or
                                       (side=="buy" and "sell" not in values) or
                                       (side=="sell" and "bf" in values)):
                            role="bf" if side=="buy" else "sf"
                    pending=role
                if role not in allowed:continue
                nums=list(_AMT.finditer(segment))
                if not nums:
                    if _UNKNOWN.search(segment) or (fixed and _UNKNOWN.search(clause)):
                        invalidate(role,"该项金额暂未确认。")
                    elif kind=="tax" and role=="refund" and _PENDING.search(clause) and not _AMT.search(clause):
                        invalidate(role,"申请中的退税不能当作已到账款项。")
                    continue
                if len(nums)>1 and not fixed:
                    conflicts.add(role)
                    invalidate(role,"同一项出现多个数字，请确认唯一的合计金额。")
                    continue
                match=nums[-1]
                raw=match.group()
                after=segment[match.end():].lstrip()
                before=segment[:match.start()].rstrip()
                number=_number(raw)
                if (number is None or re.match(r"[.%‰/股份笔至到~～\-−×*]|\d",after.replace("到账","入账")) or
                        re.search(r"[-−.+(]$",before) or re.search(r"区间|至少|最多|超过|不足",before)):
                    invalidate(role,"金额格式或精度不明确，不能把比例、区间或负数当作实款。")
                    continue
                if _UNKNOWN.search(segment) or _ESTIMATE.search(segment) or re.search(r"预计|预估|大概|估计|尚未|未缴|未交税",clause[:start]):
                    invalidate(role,"只能计入已经确认的实际金额。")
                    continue
                if role=="refund" and number[1] and (_PENDING.search(clause) or not (
                        _RECEIVED.search(clause) or (not tag and pending=="refund") or (fixed and "refund" in values))):
                    invalidate(role,"需区分申请退税与实际收到的退税。")
                    continue
                if role=="fee":
                    invalidate("fee","未说明这笔费用归哪一端。")
                    continue
                if role in ("both","bf","sf"):
                    errors.pop("fee",None)
                    if role=="both":
                        combined=True
                    elif fixed and "both" in values:
                        values.pop("both")
                        combined=False
                if role in values and values[role]!=number and not fixed:
                    conflicts.add(role)
                    invalidate(role,"同一项出现两个金额，请明确更正后的金额。")
                    continue
                if role in conflicts:
                    if not fixed and not re.search(r"已核实|已确认|重新核对|以此为准",turn):
                        continue
                    conflicts.discard(role)
                if role in withdrawn:
                    if role in voided or not tag or not re.search("新凭证|替换|更正|重新核实|重新确认|新回单|重开|新开|新完税|补发|补开",turn):continue
                    if re.search("未取得|尚未|还没|未开|待核|作废|有误",turn):continue
                    withdrawn.discard(role)
                if fixed and tag:
                    uncertain.discard(role)
                values[role]=number
                errors.pop(role,None)
                pending=None
                applied=True
        needs=("buy","sell","both") if combined else _REQUIRED[kind]
        pending=next(iter(errors),None) or next((f for f in needs if f not in values),None)

    if withdrawn:
        return _answer("原依据已失效，暂停合计",[_NAMES[field]+"对应的原凭证已撤回或作废，原合计不能沿用。" for field in sorted(withdrawn)],"请按有效替换件重新核对这笔款项与币种。")
    if uncertain:
        target="原凭证" if None in uncertain else "、".join(_NAMES[k] for k in sorted(uncertain))+"对应的凭证"
        return _answer("凭证状态待核，暂停合计",[target+"是否有效尚未确认。"],"请核实涉及哪一笔、原凭证是否仍然有效。")
    if len(currencies)>1:
        return _answer(title,["存在多个币种，尚未合并。"],"请分币种列示，或提供已换算为同一币种的各项金额。")
    if errors:
        field=next(iter(errors))
        return _answer(title,[errors[field]],_ASK[field])
    if not currencies:
        return _answer(title,["尚未确认所有金额使用的币种。"],"这些金额是否为同一币种，具体是哪一种？")
    code=next(iter(currencies))
    if code in ("JPY","KRW","VND") and any(cents%100 for _,cents in values.values()):
        return _answer(title,["金额含小数，请核对原币最小单位。"],"请按原凭证提供整数金额。")
    if pending:
        return _answer(title,["待补"+_NAMES[pending]+"。"],_ASK[pending])
    if kind=="trade" and combined and {"bf","sf"} & values.keys():
        if not {"bf","sf"} <= values.keys() or values["bf"][1]+values["sf"][1]!=values["both"][1]:
            return _answer(title,["分项费用与费用总额不能重复扣减。"],"请核实买入和卖出的各项费用或仅给出两端合计。")
    if kind=="trade" and (not values["buy"][1] or not values["sell"][1]):
        return _answer(title,["成交总价为零，暂不计算。"],"请核实两端的成交总价。")
    if kind=="tax":
        keys=("paid","refund")
        desc="实缴减到账退税"
        follow="请核对缴款与退款回单是否属于同一笔税款和同一期间。"
    elif kind=="div":
        keys=("gross","held")
        desc="股息扣税后差额"
        follow="请对照入账流水，确认是否还有其他扣款。"
    else:
        keys=("sell","buy","both") if combined else ("sell","buy","bf","sf")
        desc="扣费后买卖差额"
        follow="请确认是同一笔对应买卖，费用均未重复计入。"
    if kind!="trade" and values[keys[0]][1]<values[keys[1]][1]:
        return _answer(title,[_NAMES[keys[1]]+"超过"+_NAMES[keys[0]]+"。"],"请核对币种、期间和对应凭证是否一致。")
    decimals=[values[k][0] for k in keys]
    minor=[values[k][1] for k in keys]
    result=decimals[0]-sum(decimals[1:],Decimal("0"))
    cross=minor[0]
    for k in minor[1:]:
        cross-=k
    if result*100!=cross:
        return _answer(title,["两种算法结果不一致。"],"请重新核实金额和单位。")
    formula=" − ".join(_fmt(v) for v in decimals)+" = "+_fmt(result)+" "+code
    lines=[_NAMES[k]+" "+_fmt(values[k][0])+" "+code for k in keys]
    lines.append(desc+" "+formula)
    if kind=="div" and "net" in values:
        delta=values["net"][1]-cross
        lines.append("实际到账股息 "+_fmt(values["net"][0])+" "+code)
        if delta:
            lines.append("到账与扣税后差额相差 "+_fmt(abs(Decimal(delta)/100))+" "+code+"。")
            return _answer("股息到账金额未对上",lines,"请核对实际扣税、手续费和到账凭证。")
        lines.append("已列到账金额与扣税后差额一致。")
    lines.append("仅按所列金额交叉复算，未核验原件或应纳税额。")
    return _answer(desc+" "+_fmt(result)+" "+code,lines,follow,True)
