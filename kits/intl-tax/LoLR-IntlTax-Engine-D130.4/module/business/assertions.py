"""Local, conservative checks on observable statements. No legal inference.
Keep an ordered event history internally. The public ledger exposes the latest
explicit state per named object and trace records contain only source digests.
"""
import hashlib
import re
import unicodedata
from typing import NamedTuple


def norm(v):
    return unicodedata.normalize('NFKC', v).lower()


def pin(v):
    return hashlib.sha256(v.encode()).hexdigest()[:16]


def _parts(text):
    # Use actual offsets, including repeated identical clauses and NFKC punctuation.
    conditional = False
    for match in re.finditer(r'([^,;。!?\n]+)([,;。!?\n]?)', norm(text)):
        clause = match[1].strip()
        if clause:
            hypothetical = conditional and clause.startswith(('那么', '则', '就', '才', '方可', '便'))
            yield match.start() + len(match[1]) - len(match[1].lstrip()), clause, hypothetical or match[2] == '?' or clause.endswith(('吗', '呢', '么'))
            conditional = match[2] == ',' and bool(re.search('若|如果|假如|假设|倘|一旦', clause))


def clauses(v):
    return [clause for _, clause, _ in _parts(v)]


NEG = (r'不能|不可|不得|并非|不等[于同]|不代表|未必|并不|不应|无法|不足以|没有证据|尚无依据|'
       r'没有依据|无从|未能|没法|不宜|勿|不要|尚不能|绝非|不能排除|未见|无证据|尚未确认|'
       r'不意味着|不能据此|没有理由|未证实|不表示|不说明|不证明|不算|未确认|不是|不构成|不足为|尚不足')
BREAK = re.compile('但|只是|然而|反而|实际|事实上|仍须|仍需|却|而是|所以|(?<!能)因此|故而|确定为')
UNCERTAIN = re.compile(r'是否|能否|有无|待查|待确认|待核实|可能|假[如设]|如果|若|如(?:已|获|需)|'
                       r'要是|一旦|倘|可否|算不算|有没有|会不会|尚不明确|请(?:先)?核实|需(?:要)?核实')
PENDING = re.compile(r'前|后才|才能|才算|时再|就能|与否|通知尚未|情况未知|(?:的)?(?:情况|状态|结果)?'
                     r'(?:未知|不明|未明|尚不明确|待确认|待核实)|的话|为条件|方可')


def denied(left):
    area = BREAK.split(left)[-1][-24:]
    return bool(re.search('(?:' + NEG + r').{0,16}$|(?:尚未|并未|未曾|没有|没|未|无须|无需|不必|不需|不)[再另曾]*$', area))


def _asserted(left, right):
    scope = BREAK.split(left)[-1][-24:]
    return not (denied(left) or UNCERTAIN.search(scope) or PENDING.match(right))


def asserts(words, fragment):
    for _, clause, question in _parts(words):
        if question:
            continue
        for match in re.finditer(fragment, clause):
            if _asserted(clause[:match.start()], clause[match.end():]):
                yield clause


def positive(words, fragment):
    return any(asserts(words, fragment))


# A payment instruction, payment and credit are separate. A quoted document
# name (e.g. 付款通知) is never sufficient to advance the corresponding step.
SENT = r'(?:提交|交表|报送|交件|交付|递交|送交|递送)'
CREDIT = r'(?:到账|入账|收款|收到(?:了)?(?:这笔|该笔|全部|有关)?(?:款项|货款|价款|钱款|钱|资金|收入|付款|租金|年金|款))'
# One predicate for a transfer, shared by source and answer parsing.
# An unqualified 付 is only a verb at a word boundary or before an aspect
# particle. An actor introduced by 由/被 is not itself a completion marker.
PAID = r'(?:付款|支付|给付|付清|付讫|汇款|打款|放款|转账|划转|付(?=$|[了过的完钱给]|[”」]))'
_COMPLETED = r'(?:已经|已|确认|完成|实际|确实)'
_VOICE = r'(?:被|获|(?:由|被)[一-龥a-z]{1,8}?)'
_RESULT = r'(?:已(?:经)?)?(?:完毕|完成|成功)|已(?:经)?(?:被|获|得到)?确认|了|过'
_PAYMENT_EVENT = (r'(?:' + _COMPLETED + _VOICE + r'?' + PAID + r'(?:' + _RESULT + r')?'
                  + r'|' + PAID + r'(?:' + _RESULT + r'))')
_NOT_EXECUTED = re.compile(r'申请|发起|要求|安排|承诺|拒绝|等待|未|没有|不|指示|负责')


def _is_transfer(prefix, predicate, tail):
    # Exclude purpose, plans and evidence requests. Scope the qualifier to this
    # predicate so an adjacent affirmative clause is still checked.
    if _NOT_EXECUTED.search(predicate):
        return False
    if re.search(r'才(?:能|可)|以便|待.{0,6}$|请.{0,6}$|需.{0,6}$|(?:未|没(?:有)?)(?:被|曾|能|获|得到){1,2}$', prefix[-12:]):
        return False
    if re.match(r'(?:之?后|时|才|是否|与否|条件|义务|计划|指令|安排|申请|流程|请求|授权|意向|方式|方|人|渠道|账户|的?(?:凭据|证据|单据))', tail):
        return False
    if re.match(r'[”」].{0,6}(?:待核|未确认|未知|未证实)', tail):
        return False
    return True


APPROVAL = r'(?:审核|审查|审批|审理)?(?:通过|批准|核准|同意)'
_WRITING = r'(?:文书|文件|材料|通知书?|告知书|信函|函件|信件|邮件)'
_RECEIVE = r'(?:收到|拿到|接到|收悉|接收|接获)'
RECEIPT = r'(?:接收|收件|收悉|签收|收妥|收到(?:了)?(?:表|文件|申请|资料|材料|信件|邮件|通知|来信|函件))'
DONE = r'(?:已(?:经)?|确已|仅(?:有)?|只有|只写了|只|确认|完成|正式|显示|标明|仅为)'
STATES = [
    ('撤回', r'(?:已|被|遭|予以|经)?(?:撤回|作废|失效|撤销|注销|无效|撤消|废止)'),
    ('有效', r'(?:仍然|依然|继续|仍|确认|保持|明确|恢复|现在|目前|此前|尚|现|已|也)有效|仍可(?:用|使用|沿用|作为依据)|继续(?:可用|有效)|(?<!没)(?<!未)有效(?=$|了|但|并)|已经?生效'),
    ('退回', r'(?:已|被)?(?:退件|退回(?:重报)?|驳回|拒收|拒绝|未通过)|(?:已|已经)收到(?:退件|退回|驳回)通知'),
    ('未交', r'(?:(?:尚|还|并|仍|一直)?(?:没(?:有)?|未))' + SENT + r'(?!回执)'),
    ('未付款', r'(?:尚|还|并|仍|一直)?(?:没(?:有)?|未)(?:实际)?' + PAID),
    ('未到账', r'(?:尚|还|并|仍|一直)?(?:没(?:有)?|未)(?:实际)?' + CREDIT),
    ('通过', r'(?:已获|已经|已|审核|审查|审批|获(?:得)?|正式|确认|予以|获得|准予)' + APPROVAL + r'|获批(?:准)?|通过了审批'),
    ('收件', DONE + RECEIPT + r'|(?:签收|接收|收悉)了|签收' + _WRITING + r'|(?:回执|' + _WRITING + r')已(?:经)?收到|收到的(?:只是|仅是|只有)' + _WRITING),
    ('提交', r'(?:已经|已|先|曾|完成)' + SENT + r'(?!回执)'),
    ('到账', r'(?:已经|已|确认|的确|确已|实际|确实)' + CREDIT + r'|收到(?:了)?(?:货款|价款|款项|钱款|资金)|(?:款项|货款|价款|资金)到账'),
    ('付款', _PAYMENT_EVENT),
    ('办结', r'(?:已经|已|确认|完成)(?:办结|审结|结案|销号|交换)'),
]
STATE_RX = [(name, re.compile(rx)) for name, rx in STATES]
# Short continuation markers allow an omitted subject to inherit the preceding
# unambiguous object. Do not carry the previous subject into a new named fact.
# Tokenize the prefix rather than accepting arbitrary text between the last
# subject and the new state. Every character must belong to a known connector,
# correction or time phrase. An intervening noun cannot silently change actors.
_CLOCK_NUMBER = r'[零〇一二两三四五六七八九十\d]{1,4}'
_FOLLOW_TOKEN = re.compile(
    r'(?:后者|随后|其实|其后|后来|之后|后续|后又|后|又称|又|现(?:在)?|目前|如今|最新|'
    r'但(?:是)?|而后|然而|且|并|却|已(?:经)?|经|被|仍(?:然)?|也|其|它|该(?:项|份|件)|'
    r'则|前者|刚才|刚刚|刚|才|就|实际(?:上)?|确实|另行|正式|于|在|当时|'
    r'改口|改称|纠正|更正|改为|改成|转为|修正|澄清|更新|确认|核实|查明|'
    r'说|称|告知|表示|通知|回复|答复|为|是|已然|'
    r'前天|前日|昨天|昨日|昨晚|昨夜|今早|今晨|今天|今日|当天|当日|当晚|次日|翌日|隔天|'
    r'清晨|早上|上午|中午|午后|下午|傍晚|晚上|晚间|夜间|晚些时候|稍后|'
    r'(?:上|这|本)?(?:星期|周|礼拜)[一二三四五六日天]?|'
    r'第?' + _CLOCK_NUMBER + r'(?:年|月|日|号|天|周|小时|分钟|点半|点|时|分)|'
    r'\d{1,2}:\d{2}(?::\d{2})?|[:“”"「」\s]+)'
)
_FUTURE = re.compile(r'明天|明日|明早|明晚|下周|下星期|即将|预计|准备|计划|打算|拟|将(?:要)?|待其|有望')


def _continues(prefix):
    if len(prefix) > 40:
        return False
    offset = 0
    while offset < len(prefix):
        token = _FOLLOW_TOKEN.match(prefix, offset)
        if not token:
            return False
        offset = token.end()
    return True


HISTORY = re.compile(r'原来|原先|此前|之前|曾|当初|当时|先前|原本|起初|最初|一度')
DOCUMENT = re.compile(r'(?:的)?(?:通知(?:书)?|确认函|告知书|提示函|说明信|凭证|证明|记录|回执|回单|材料|报告|依据|申请|日期|时间|文件|凭据|状态|结果|原因|意见|流程|步骤)')

def labels(text, objects):
    anchors = {norm(o) for o in objects if isinstance(o, str) and 2 <= len(o) <= 14 and norm(o) in text}
    for m in re.finditer(r'([甲乙丙丁戊己庚辛壬癸])(?:[方组队店户站部地公司行]|(?=的|已|尚|只|仍|今|被|还|仅|一直|先|收件|审核|没有|未|之前|先前|原先|那|此前|刚|昨日|最新|上次|本次|本期|现在|应|称|获))', text):
        if not any(o.startswith(m[1]) and text.startswith(o, m.start()) for o in anchors):
            anchors.add(m[1])
    for frag in clauses(text):
        for m in re.finditer(r'(?:^|[与及和、])([一-龥a-z]{1,6}(?:凭证|证明|单据|凭据|授权|回单|批件|回执|许可|申请))'
                             r'(?=(?:仍|已|被|作废|撤销|失效|撤回|无效|有效|还|仅|后来|目前|现在|随后|依然))', frag):
            candidate = m[1]
            if not any(o in candidate for o in anchors) and not re.search('撤回|撤销|已|未|没有|如果|是否|(?<!申)请|若', candidate):
                anchors.add(candidate)
    return sorted(anchors, key=lambda v: (-len(v), v))


class _Event(NamedTuple):
    label: str
    kind: str
    order: tuple
    source: str
    historical: bool
    present: bool
    corrected: bool


def _matches(clause):
    # Resolve overlaps by consuming a longer expression once (未提交, 提交回执).
    matches = sorted(((m.start(), -m.end(), kind) for kind, rx in STATE_RX
                      for m in rx.finditer(clause)))
    last = -1
    for start, negative_end, kind in matches:
        end = -negative_end
        if start < last:
            continue
        pre, tail = clause[:start], clause[end:]
        if not _asserted(pre, tail) or (DOCUMENT.match(tail) and kind not in ('提交','收件')):
            continue
        if kind == '付款' and not _is_transfer(pre, clause[start:end], tail):
            continue
        scope = BREAK.split(pre)[-1][-20:]
        if _FUTURE.search(scope) or re.search('建议|(?<!申)请(?!示|求)|需要|可在|尚待|怎么|如何', scope):
            continue
        if kind == '退回' and (tail.startswith(('原因', '的原因', '与否')) or re.search('尚未确认|尚不清楚|未知', pre)):
            continue
        last = end
        yield start, end, kind


def _events(parts, anchors):
    pattern = re.compile('|'.join(map(re.escape, anchors))) if anchors else None
    previous = []
    plural = False
    for n, text in enumerate(parts):
        for offset, clause, question in _parts(text):
            if question:
                continue
            positions = list(pattern.finditer(clause)) if pattern else []
            if positions:
                plural = False
                for mention in positions:
                    if mention.group() in previous:
                        previous.remove(mention.group())
                    previous = (previous + [mention.group()])[-2:]
            focus = []
            for start, end, kind in _matches(clause):
                pre = clause[:start]
                subjects = [m for m in positions if m.end() <= start]
                if subjects:
                    focus = [subjects[-1].group()]
                    if re.search('均|都|一并', pre[subjects[-1].end():]):
                        focus = [m.group() for m in subjects if not re.search(r'但|除外|而|仅', pre[m.end():])]
                    plural = len(focus) > 1
                elif not focus:
                    if plural and not re.search('前者|后者', pre):
                        # An unqualified singular change after a joint statement
                        # cannot safely be assigned to either one of the parties.
                        focus = ['']
                    elif not anchors:
                        focus = ['']
                    elif previous and _continues(pre):
                        focus = previous[:1] if '前者' in pre else previous[-1:]
                    elif len(anchors) == 1 and _continues(pre):
                        focus = anchors
                    else:
                        focus = ['']  # unbound evidence is never published as a named fact
                for label in focus:
                    scope = BREAK.split(clause[:end])[-1]
                    present = bool(re.search('现在|如今|目前|至今|当前|仍|依然|继续|现已', scope))
                    yield _Event(label, kind, (n, offset, start, end), pin(clause),
                                 not present and bool(HISTORY.search(scope)), present,
                                 bool(re.search('改口|改称|纠正|更正|改为|改成|修正|澄清|说错', pre)))


def _latest(events):
    found = {}
    for event in events:
        if event.historical and event.label in found:
            continue
        found[event.label] = (event.kind, event.order, event.source)
    return found


def extract(parts, anchors, source=False):
    return _latest(e for e in _events(parts, anchors) if e.label)


def _plain_ledger(turns, objects=()):
    a = labels(norm('。'.join(turns)), objects)
    return a, extract(turns, a, True)


def constraints(turns, objects=()):
    anchors, seen = ledger(turns, objects)
    proof = [dict(object=pin(k), state=v[0], source=v[2], turn=v[1][0]+1) for k,v in sorted(seen.items())]
    return [k+' → '+v[0] for k,v in sorted(seen.items())][:6], proof


CHANGED = '依据各对象最新明确的变动写现状。旧记录如需提及，请标明当时的状态及后续变动。'
STEPS = '分别核对提交、收件、审批、付款和到账。仅写该对象有依据的步骤，后续进展未确认。'
NO_PROOF = '材料缺失只能说明该项尚待核实。不要据此认定事件发生、未发生或已被否决。'
REPEAT = '沿用已经明确的事实或已收到的材料。只追问会改变下一步处理的具体缺口。'
UNKNOWN = re.compile(r'(?:处理|当前|目前|现有|最新|申请|办理|登记|审核|审批|受理|现)?(?:状态|进度|结果|进展|现状)'
                     r'(?:为|是|仍|尚|还|暂|依然|仍然|尚属)*(?:未知|不明|不清楚|不确定|未明|待核实|待确认|无法确认|尚未明确|未确定|不详|没有确定)')
NEGATIVE_STATES = {
    '提交': SENT, '收件': RECEIPT, '通过': APPROVAL,
    '到账': CREDIT, '付款': PAID, '退回': r'(?:退件|驳回|拒收|退回)', '撤回': r'(?:撤回|撤销|作废)'
}
MISSING = (r'(?:没(?:有)?|未|尚无|没有|缺乏|缺少|缺失|无)(?:收到|见到?|取得|拿到|接到|获得|提供|找到|获)?'
           r'.{0,8}(?:凭证|证明|凭据|证据|回信|回复|回执|回音|通知|记录|答复|依据|回单|回函|消息)|'
           r'(?:凭证|证明|凭据|证据|记录|回执|回单|回信|回复|通知)(?:目前|还|尚)?(?:缺失|缺少|未收到|未提供|不全|待补)')


def _bound(clause, anchors, known):
    found = [k for k in anchors if k in clause]
    if found:
        return found
    return list(known) if len(known) == 1 else []


def _repeated(words, text, anchors, known):
    for _, clause, question in _parts(words):
        # An explicit yes/no request for the very same fact is redundant.
        # A question about a date, a different document or a later step is not.
        if (question or re.search('请问|请确认|请告知', clause)) and not re.search('如果|假设|若|之后|后续|重新|再次|更正|变更', clause):
            for label in _bound(clause, anchors, known):
                if label not in known:
                    continue
                kind = known[label][0]
                rx = NEGATIVE_STATES.get(kind)
                if rx and re.search(r'(?:(?:是否|有没有|可否确认)(?:已(?:经)?[获被]?|获|被)?' + rx
                                    + r'(?:了)?(?:吗|呢)?$|已(?:经)?[获被]?' + rx + r'(?:了)?吗$)', clause):
                    return True
        requested = re.search(r'(?:请|能否|可否)(?:您|你|再|提供一下|先|补充|重新|补)?(?:提供|提交|上传|补交|出示)'
                              r'(?:一下|一份)?([一-龥a-z]{1,10}(?:报告|证明|凭证|回执|清单|合同|协议|记录|发票|文件|材料)|发票|合同|回执)(?:吗|呢)?$', clause)
        if requested and _asserted(clause[:requested.start()], ''):
            name = re.escape(requested[1])
            if (positive(text, r'(?:已经|已)(?:提供|提交|上传|出示|交付|发来)(?:了|一份)?' + name + r'(?=$|和|与|、)')
                    and not re.search(name + r'.{0,4}(?:过期|失效|作废|退回|撤回|不全)', text)):
                return True
    return False


def _missing_problem(words, text):
    for action in NEGATIVE_STATES.values():
        contrary = r'(?:没有|未|没|并未)(?:被|曾|获)?' + action + r'(?!(?:的)?(?:凭证|记录|证明|回执|通知|依据|证据|回单|材料|日期))'
        if positive(words, contrary) and not positive(text, contrary):
            return True
    return False


def _retroactive(words, text):
    # Only guard an explicit inference from a later effective date. Separate
    # evidence about a prior term may still establish that earlier position.
    future = r'(?:明年|下(?:个)?(?:月|季度|年度|期)|今后|未来|此后|之后)(?:起|开始|才|正式|方|将){0,3}(?:生效|适用|有效|执行)'
    past = r'(?:去年|上(?:个)?(?:月|季度|年度|期)|此前|以往|过去|历史期间|之前|以前|早期)'
    apply = r'(?:适用|有效|已生效|可用|可以沿用|符合|执行)'
    inference = past + r'(?:就|也|仍|同样|已经|已|都|均|可以|可|应|仍然|当然|一律){0,4}' + apply
    # Compare only explicit years. Ambiguous dates or different effective
    # years cannot safely be assigned to the same record.
    effect = r'((?:19|20)\d{2})年(?:\d{1,2}月(?:\d{1,2}日)?)?(?:起|开始|才|正式|方|将){0,3}(?:生效|开始适用|施行)'
    years = {m[1] for _, clause, q in _parts(text) if not q for m in re.finditer(effect, clause)
             if _asserted(clause[:m.start()], clause[m.end():])}
    if len(years) == 1 and not positive(text, '追溯适用|溯及既往'):
        start = next(iter(years))
        for year in re.findall(r'(?:19|20)\d{2}(?=年)', words):
            retro = year + r'年(?:度)?(?:就|也|仍|同样|已经|已|都|均|可以|可|应|仍然){0,4}' + apply
            if year < start and positive(words, retro) and not positive(text, retro):
                return True
    return (positive(text, future) and not positive(text, inference + r'|追溯适用|溯及既往')
            and positive(words, inference + r'|(?:追溯适用|倒推|追溯至|溯及既往)'))


# Delivery and remittance are independent facts. A bank entry can establish
# payment in the same case without making a delivery slip evidence of payment.
_DELIVERY = (r'(?:签收|送达|妥投|投递|收件|收信|邮寄|快递|邮递|挂号信|物流|邮政|收悉)'
             r'(?:的)?(?:回执|回单|回证|凭证|证明|记录|单据|单|收据|日期|时间|日|戳)?')
_DELIVERY_CONTEXT = (_DELIVERY + r'|(?:付款|转账|支付|汇款|入账|到账)(?:通知|确认函|告知书|提示函)'
                     + r'|' + _RECEIVE + r'(?:了|一份|一封|该|书面|电子|一般){0,3}' + _WRITING
                     + r'|' + _WRITING + r'(?:已(?:经)?)?' + _RECEIVE)
_MONEY_STEP = '(?:' + PAID + r'|收款|到账|入账|收到(?:货款|款项|价款|资金))'
_FINANCIAL = (_MONEY_STEP + r'(?!通知|确认函|告知书|提示函|申请|安排|指令)'
              r'(?:的)?(?:日(?:期)?|时间|证明|依据|凭据|凭证|记录|回单|事实)?(?!之?后|是否|与否)')
_LINK = (r'(?:即|就|便|足以|即可|可以|可|能|能够|直接|已|也|完全|足够){0,3}'
         r'(?:就是|等于|代表|说明|认定为?|证明|表明|显示|确认|即为|是|算作|视为|视同|用作|作为|当作|构成|属于|确定为?|记作|充当|替代)'
         r'(?:证明|确认|认定)?'
         r'(?:了|该笔|这笔|对方|客户|已|已经|确已|实际|款项?|货款|资金|价款|的){0,4}')
_REFERENCE = r'(?:该|此|这份|这张|上述)?(?:回执|回单|凭证|记录|回证|单据|证明|材料|签收单)'
_DELIVERY_HINT = '送达或签收凭证只说明交付情况。付款、实际到账及各自日期需分开查证。'


def _delivery_problem(words, text, kinds, statements):
    if not positive(text, _DELIVERY_CONTEXT):
        return False
    money = bool(kinds & {'到账', '付款'})
    # A different, specifically named financial document is not the delivery
    # slip. Resolve generic references only without a competing antecedent.
    bank_record = r'(?:银行|转账|支付|付款|汇款|收款|入账|到账)(?:交易)?(?:回单|凭证|流水|记录|凭据|回执)'
    explicit = '(?:' + _DELIVERY_CONTEXT + ')'
    source = explicit if money else '(?:' + explicit + '|' + _WRITING + ')'
    if not money and not re.search(bank_record, text + '。' + words):
        source = '(?:' + source + '|' + _REFERENCE + ')'
        if positive(words, r'^(?:这份?|据此|由此|它|(?=可|就能|足以|能够))' + _LINK + _FINANCIAL):
            return True
    if positive(words, source + _LINK + _FINANCIAL + '|' + _FINANCIAL + _LINK + source):
        return True
    if money:
        return False
    if any(e.kind in ('到账', '付款') and not e.historical for e in statements):
        return True
    # Lack of a bank record cannot establish non-payment either. A denial of
    # evidence (未见付款凭证) is not a denial of the transaction.
    negative = r'(?:未曾|没有|没|尚未|未)(?:实际)?' + _MONEY_STEP + r'(?!(?:的)?(?:依据|证明|证据|凭证|回单|记录|通知|确认函|申请))'
    return positive(words, negative) and not positive(text, negative)


def status_problem(words, turns, objects=()):
    reason = _status_problem(words, turns, objects)
    return _adjudicate(words, turns, objects, reason)


def _status_problem(words, turns, objects):
    text = norm('。'.join(turns))
    anchors = labels(text, objects)
    evidence = list(_events(turns, anchors))
    known = _latest(evidence)
    history, current, latest = {}, {}, {}
    for event in evidence:
        history.setdefault(event.label, set()).add(event.kind)
        # Advancing to a later step preserves earlier events. A correction
        # replaces the previously reported step, preserving the other objects.
        active = current.setdefault(event.label, set())
        if event.corrected and not event.historical:
            active.discard(latest.get(event.label))
        active.add(event.kind)
        if not event.historical:
            latest[event.label] = event.kind
    all_kinds = {kind for states in current.values() for kind in states}
    missing = positive(text, MISSING)
    if _retroactive(words, text):
        return '按材料明示的生效期间作答。早期情况需要当时的依据，不能由后来生效的材料倒推。'
    if missing and _missing_problem(words, text):
        return NO_PROOF
    if _repeated(words, text, anchors, known):
        return REPEAT
    for _, clause, question in _parts(words):
        if question:
            continue
        unresolved = re.search(r'(?:无法确认|不能确定|不清楚|还不知道|不确定)(?:是否|有无)(?:已|被|已被)?(退件|退回|驳回|撤回|撤销|作废)$', clause)
        if unresolved and not re.search('后来|再次|重新|后续|如果|假设|若', clause):
            kind = '退回' if unresolved[1] in ('退件', '退回', '驳回') else '撤回'
            if any(k in known and known[k][0] == kind for k in _bound(clause, anchors, known)):
                return '原文已说明处理结果，请保留该结果，仅核实尚未给出的细节。'
        for m in UNKNOWN.finditer(clause):
            left = clause[:m.start()]
            if not _asserted(left, clause[m.end():]) or re.search('后续|之后|原因|时间|补交|重报|再次|重新|新申请|下一步|下一阶段', left):
                continue
            for label in _bound(left, anchors, known):
                if label in known and known[label][0] in ('退回', '撤回', '通过', '办结'):
                    return '保留已经明确的结果。只把具体未说明的原因、后续安排或其他步骤列为未知。'
    statements = list(_events([words], anchors))
    if _delivery_problem(words, text, all_kinds, statements):
        return _DELIVERY_HINT
    final = _latest(statements)
    for event in statements:
        label, state = event.label, event.kind
        if not label and len(known) == 1 and state == '有效' and not event.historical:
            if next(iter(known.values()))[0] == '撤回':
                return CHANGED
        if label not in known:
            # With multiple subjects do not guess which subject a pronoun
            # denotes. A step absent from all the evidence is still unproven.
            if state in all_kinds:
                continue
            if missing:
                return NO_PROOF
            if known and state in ('到账','付款','通过','收件','办结','有效'):
                return STEPS
            continue
        was = known[label][0]
        if state == was:
            continue
        if {state, was} in ({'付款', '未付款'}, {'到账', '未到账'}):
            if event.historical and state in history[label]:
                continue
            return CHANGED
        if state in history[label]:
            if event.historical or (not event.present and final[label][0] == was):
                continue
            if state not in current[label]:
                return '按更正后的说法写该对象的现状。先前说法若需保留，明确其已被更正。'
            if was not in ('撤回','退回','未交') and state not in ('撤回','退回','未交'):
                continue
        if was in ('撤回','退回','未交') or state in ('撤回','退回','未交'):
            return CHANGED
        if state in ('提交','收件','通过','到账','付款','办结','有效') or was in ('付款','到账'):
            return STEPS
    return ''


def object_boundary(text,w,mode):
    """Information about delivery is evidence about the envelope, not the underlying item."""
    delivery=r'(?:通知(?:书)?|信函|邮件|来函|信件|快递|短信|告知书)'
    document=r'(?:申请书?|材料|凭证|申报表?|申请表|自证|表单|合同|底稿|作品)'
    refused=r'(?:退件|退信|拒收|退回|退还|驳回|被退|未送达|投递失败|无法送达)'
    def returned(noun,s):
        return positive(s,noun+r'(?:原件|本身|所指|被|现在|原来|已经|已|曾|未能|遭|遭到|是|被机构|状态为|显示|被银行|被对方|被系统|发送|寄送|出现|发生|的){0,4}'+refused)
    if returned(delivery,text) and not returned(document,text):
        if returned(document,w) or positive(w,r'(?:需要|需|必须|请|应当|须|要|尽快)(?:尽快|联系对方|先|立即|再次|重新){0,2}(?:重交|重提|重报|补交|重新提交|重新递交)'):
            if not re.search('要求.{0,8}(?:重交|重提|重报|补交|重新提交)',text):
                return '只报告发生退件的具体对象。传递渠道异常不能推断原材料被拒或有补交义务。'
    if mode in ('hold','calculation'):
        if not re.search('同日|日期一致|同一天|相同日期',text) and positive(w,r'(?:两笔|买卖|双方|汇率|取值).{0,12}(?:日期一致|同日|同一天|相同日期)'):
            return '请核对每笔各自的时点和口径，不要要求不同交易使用同一日期。'
        for label in ('申报','证券','股票','抵免','备案','合同','到期日'):
            if label in w and label not in text and positive(w,label):
                return '只核对原问题所列事实，不增加业务用途、品种或手续。'
    return ''

def check(words,turns,objects=(),mode='intake'):
    w=norm(words);now=norm(turns[-1]);text=norm('。'.join(turns))
    # Acknowledgement alone leaves both possibilities open. Check explicit
    # negative status claims too. A question or a missing notice is not a fact.
    if re.search('收件|收到|签收|接收|回执|回单|送达|收悉', text):
        unstarted=r'(?:还没(?:有)?|尚未|并未|没有|未)(?:开始|进行|完成)?(?:审核|审批|审查|核验)(?!通知|结果|意见|决定|通过|回执|证明|材料)'
        def claim(s):
            return any(re.search(unstarted,p) and not re.search(r'如果|若|假设|可能|未必|不等于|不意味|不能|不可|不代表|并非|未必|无法|尚不|是否|怎么|怎么能|并不|并无证据|不一定|不清楚|假如|不表示|请核|不能确定|不说明|不表明|难以|了吗|没有证据|不确定|吗|[?？]',p)
                       for p in re.split(r'[。；，,！]',s))
        if claim(w) and not claim(text):
            return '证据只明确了当前环节，不能断言后续工作已完成或尚未开展。说清仍无法确认的结果。'
    scope=object_boundary(text,w,mode)
    if scope:return scope
    if positive(w,r'另附|另表|另行显|另行列|另行提|另见|见附|见上|见下|数字表|本机核对|另一个窗口|[上下面]表已|已为你|已代'):
        return '直接对客作答，不要声称有附件、另表或已执行动作。'
    if re.search('撤销|撤回|作废',now) and not positive(now,r'需.{0,3}(重交|重提|重报|补[交件充]|重新)|驳回|待补|拒收|退回重报'):
        if positive(w,r'重交|重提|重报|需补交|重新提交|转为待补|待补件|已被驳回|已拒绝|被驳回|重新申报'):
            return '仅写已通知的变动和受影响的对象，不推断重办、驳回或补交义务。'
    if re.search('未收|没收|没有收|未获|没接到',now) and not re.search('未交|没交|未提交|未办理',now):
        if positive(w,r'未提交|没有提交|没提交|没回信|未回信|未办理|未发送|尚未办理'):
            return '未见回复只能说明结果未知，不可断言对方没办理。'
    if re.search(r'只(?:说|答|列|看|写|告诉我).{0,5}(?:这次|本次|本月|本期|当期|这笔)',now) and re.search('下期|下月|下一期|另期|另笔|另一笔|其余项目',w):
        return '只写限定的当期主体和事项。其他时段的内容整句删去。'
    if re.search('信|通知|函件|来函|文件',text) and not re.search('已到账|已入账|到账日为|收到.{0,5}(?:款项|给付|款$|年金)|确实收到钱',text):
        if positive(w,r'(?:是|为|即|表示|确认|证明)(?:您|你|实际|本次|当年|本案|只是){0,3}收到.{0,8}(?:款项|年金|货款|租金|收入|付款|资金)(?!通知|确认函|告知书|凭证|回执|证明|文件)|款项已经?到账|认定.{0,6}到账日'):
            return '区分文件签收、款项到账与所属期间。无付款证据不得确认到账。'
    if re.search('收件|接收|收到|已收|签收|收悉|入库|提交',text) and not re.search('均已[通办]|所有.*已办结|已完成交换',text):
        if positive(w,r'(?:收件|接收|签收|回执|收悉|已收)(?:的|即|就|后|便|才|仅|可以|可|视为|标为|记为|算作|即为|表示|即可|确认|说明|代表|等于|判定|认作|作为|当作|记录|项目|事项|材料){1,6}(?:已)?(?:交换|结案|办结|通过|审结|销号|完成)'):
            return '只记录凭证明确证明的步骤。收件不能当作审核、交换或全部任务完成。'
    if re.search('撤销|撤回|作废|失效',now) and not re.search('全部|均已|一起|同时作废|一并|都已',now):
        if positive(w,r'(?:两[份笔者项]|所有|全部|与.{1,5}|和.{1,5})(?:均|都|一起|一并|全部)(?:失效|作废|撤回|缺少|需要更换|不可用)'):
            return '只停用最新明确撤销的依据和依赖该项的结论。其他证据按原状态保留。'
    if re.search('没收|未收|没有收到|未获',now) and positive(w,r'(?:并非|既不是|排除了|排除|不存在|不属于)(?:待补|退件|撤销|已提交|未提交|退回|拒绝|驳回)'):
        return '没有回复时保持未知。其他可能状态暂不能确认或排除。'
    if mode in ('hold','calculation'):
        if positive(w,r'核对完毕|对账无误|与.{0,15}(?:完全|相符|一致)[。!！,，]|已核验|确认无误|凭证均有效'):
            return '不得宣称已对账或核过原件，只提出一条可操作的核实建议。'
        if mode=='hold' and positive(w,r'可以沿用|仍可使用|可以直接|维持原|可以认定|已经确认'):
            return '存在未决条件，停止采用旧结论。'
    return status_problem(w,turns,objects)


# Only an explicit conclusion, not the name of an application or its envelope,
# establishes review status. A carried subject is never shared across sessions.
_SCOPE = re.compile(r'审批|审核|核准|批准|获批|审查|驳回|准予|获准|通过|批准函|批复|批件|同意|申请|(?:提交|收件|递交|报送|签收|受理)(?:的)?回[执单]|已(?:经)?(?:提交|递交|报送)|受理|收件|接件|送达|收悉|回执|回单|签收|(?:提交|递交|报送)(?:了|成功|完成)|(?:收到|接收)了?(?:我的|我们的|本人的|我方的|您的|其|这份|该份|该|相关|所交|提交的|[一这][份套批封张])?(?:材料|申请|资料|声明|文件|报告|表格)')
# A document in the sender's possession and the receiving authority's own
# actions are independent facts. A title alone certifies neither action.
_SLIP = r'(?:回执|回单|确认单|凭据|凭证)'
_SLIP_TYPE = r'(?:提交|报送|递交|收件|接收|签收|受理)'
_SLIP_VERB = r'(?:已(?:经)?签收|签收|收到|拿到|取得|接到|领到|持有|手中有|手上有|仅有|只有|已有|有|保留|留有|获得)'
_SLIP_DETAIL = (r'(?:[一这][张份封个]|该)?[《“「"]?(?:电子|纸质)?'
                r'(?:(?:申请(?:书|表)?|材料|资料)的?)?(?:'+_SLIP_TYPE+
                r'(?:成功|完成)?的?)?(?:电子|纸质)?'+_SLIP+r'[》”」"]?')
# Prefer the whole noun phrase. Receiving proof of a filing is different
# from receiving the filing itself, even when the same aspect marker leads both.
_MATERIAL = r'(?:申请[表书]?|材料|资料|声明|文件|报告|表格)'
_RECEIVED_OBJECT = (r'(?:我的|我们的|本人的|我方的|您的|其|这份|该份|该|相关|所交|提交的|一[份套批封张]|这[套批张封])?'
                    +_MATERIAL+r'(?![表书]|的?(?:'+_SLIP_TYPE+r')?(?:电子|纸质)?'
                    +_SLIP+r'|的?(?:'+_SLIP_TYPE+r'|审批|审核)?(?:通知|批复|结果|决定|反馈|回复))')
_SLIP_STATES = {'持有回执','持有提交回执','持有收件回执','持有受理回执'}
_PROCEDURE = {'提交','收件','受理'}
_ADMIN = _SLIP_STATES | _PROCEDURE | {'通过', '撤回', '收件', '提交', '退回', '待核', '审核完成'}
_PARTY = re.compile(r'(?:公司|企业|机构|小组|中心|部门|支部|分部|团队|单位|厂|队|店|组|馆|站|社|户|学校|会|方|先生|女士|人员|代表|客户|申请人|学员|会员|选手|员工)$')
_SYMBOL = re.compile(r'(?<![a-z])(?:[甲乙丙丁戊己庚辛壬癸]|[a-z](?![a-z]))(?:公司|企业|团队|单位|部门|小组|先生|女士|同学|组|方|队|店|户|站|社|厂|校|馆|部|院|所)?')
_ITEM = re.compile(r'(?:申请表?|许可(?:证)?|资格|资质|授权|通行证|证件|登记|备案|报备|事项|项目|材料|批件|协议|合同|评审|申报|提案|名额|方案|报告|证书|证明|单据|手续|复核|表|项)$')
_COMMON = re.compile(r'^(?:(?:该|本|这一|那一|上次|之前|此前|先前|原|这份|那份|原来|原有|新|旧|上次的|之前的|原来的|原先的|此前的|那份|一份|原先|一项|的)*)(?:审批|批复|批准|审查|审核|核准|结果|申请|回执|凭证|收件|材料|批件|通知|事项|提交|许可|报送|回单|通过|同意|决定|结论|状态)?$')
_CLOCK = re.compile(r'(?:(\d{4})年)?(\d{1,2})月(\d{1,2})[日号]')
_NOW = re.compile(r'现在|本次|现已|今天|今日|今早|刚刚|最新|当前|目前|现为|随后|后来|改为|更正|更新|又已|重新|仍然|依然')
_OLD = re.compile(r'此前|之前|从前|先前|原先|原来|当初|过去|当时|一度|曾经|曾|旧版|旧材料|起初|最初|先是|上(?:个)?(?:周|星期|月|季度|年度)|去年')
_CHANGE = re.compile(r'更正|改为|纠正|说错|改口|改成|澄清|修正|更新为|原说法有误')
_NEUTRAL = re.compile(r'不等于|不代表|不能|不可|不得|并非|不是|无法|尚无|没有证据|未见|没有收到|没收到|未收到|未获悉|未接到|未拿到|待确认|未确认|无法证实|不意味着|不说明|不能说明|尚未取得|未取得|未必|无需|没有说|没有写|不能据此|不宜|不应|不要|未证实|未明确|不构成|尚缺|还缺|缺少|缺乏|没写|仍缺|未知|不确定|没有|尚未|没有|未曾|还没|不再|不算|未被|没被|不再是|未$|没$|不$|无$')
_REQUEST = re.compile(r'若|假如|如果|一旦|能否|是否|有没有|可能|倘|拟|准备|预计|计划|以便|等到|尚待|待其|可否|会不会|请问|待核实|希望|尚不确定|怎么|如何|能不能|请(?:确认|核实|提供|补充|查明)|需(?:要)?(?:核实|确认|查明)|未来|将要|尚未收到|申请撤销|请求撤回')
_META = re.compile(r'模板|范本|示例|例句|样本|空白|草稿|拟稿|模版|格式样张|仅为标题|仅是标题|仅是文件名|待签发|未签发|尚未出具|尚未发出|未寄出|没有发出|待发送|系统选项|待勾选|可选项|字样待核')
_RECEIVED = re.compile(r'收到|接到|拿到|收悉|接获|获悉|获得|领到|取得|已获|回函|来函|来信|发来|送达|已下发|已发出|已取得|明确|写明|写着|载明|注明|确认|通知称|告知|发出|发了|签发|出具|通知说|仅有|只有|手上有|已有')
_DOCUMENT = re.compile(r'^[”」"》】\s]*(?:的)?(?:正式|书面|电子)?(?:邮件|通知书?|信函|函件|批文|决定书?|证明|回函|文件|短信|函|回执|告知书|确认书)')
_RESULT_LINK = re.compile(r'为|是|按|列为|标成|标记|记作|登记|状态|结论|标注|填|记录|标为|作为|^[：: ]*$')
_BASE_ACTIONS = re.compile(
    r'(?P<revoke>撤回|撤销|撤消|作废|失效|取消批准|收回批准|收回(?=了?$)|废止)'
    r'|(?P<reject>被驳回|驳回|审核未通过|审查未通过|审批未通过|未通过审核|未通过审批|不予批准|不予核准|(?<!尚)(?<!仍)(?<!还)未通过)'
    r'|(?P<pending>尚待审核|等待审核|尚待审批|等待审批|待审(?:核|批)?|尚未获批|尚未通过|尚未批准|尚未核准)'
    r'|(?P<reviewed>(?:审核|审批|审查)(?:已)?(?:完成|结束|完毕)|完成(?:审核|审批|审查))'
    r'|(?P<accept>审核通过|审批通过|审查通过|复核通过|评审通过|通过审核|通过审批|已获准|获准|获批(?:准)?|已批准|已核准|核准|批准|已同意|准予通过|准予|通过)'
    r'|(?P<slip>(?:已(?:经)?)?'+_SLIP_VERB+r'[了过]?(?:的)?(?:只是|仅是|只有|是)?'+_SLIP_DETAIL+
    r'|'+_SLIP_DETAIL+r'已(?:经)?(?:收到|拿到|取得|签收|接收|收悉))'
    r'|(?P<intake>(?:已(?:经)?|正式|予以|确认|仅|完成|获|被)(?:正式)?受理(?!回执|回单|通知|凭证)|受理了)'
    r'|(?P<receipt>(?:申请(?:表|书)?|材料|资料)(?:已(?:经)?|确认)(?:送达|收悉|签收)|(?:已(?:经)?|确认)(?:接件|收悉)(?!回执|回单|通知|凭证)|(?:已(?:经)?|确认|仅|完成|正式)?收件(?!回执|回单|通知|凭证)|已(?:经)?(?:签收|接收)(?!回执|回单|通知|凭证)'
    r'|(?:已(?:经)?)?(?:收到|签收|接收|收悉)了?'+_RECEIVED_OBJECT+r')'
    r'|(?P<submitted>已(?:经)?(?:提交|递交|报送)(?!回执|回单|凭据)|(?:递交|提交|报送)(?:了|成功|完成)(?!的?(?:回执|回单|凭据|确认单|凭证)))'
)
_STATES = dict(revoke='撤回', reject='退回', pending='待核', reviewed='审核完成', accept='通过', receipt='收件', submitted='提交', slip='持有回执', intake='受理')
_PRODUCT = re.compile(r'通知书?|邮件|来函|信函|来信|告知书|短信|批文|回信|批复|回函|书面|文件|电子函')
_SCOPE_HINT = '按每个主体及事项分别核对明确结论。回执只证明对应步骤，旧审批须按该项最新变动更新。'
_MULTI = re.compile(r'均|都|一并|一起|同时|全部|全都|两(?:人|家|队|组|位|家公司|个主体|个单位)|双方|两方|各自|两项|所有|全体|两者|二者')
_SINGULAR = re.compile(r'该项|此项|这项|那项|此人|后者|前者|这份|那份|后续|随后|后来|现已|改为|更正')
_SEPARATE = re.compile(r'(?=但是|但(?!是)|然而|不过|而是|随后|后来|现已|现在|目前|如今|此前|之前|原先|先前|最新)')
_TRIM = re.compile(r'^(?:之前|原先|此前|目前|今天|今日|那份|这份|那项|原来的|原有的|已经|已获|已有|现有|仅有|只有|的是|的|此|该|之|已|原|对|就|关于|其|和|与|另|及|收到|接到|拿到|通知|更正|当前|最新|更新|申请人|办理|核实|登记|说|为|刚才|刚刚|新|现|本次|早上|当天|当时|以及|分别|仅|一份|有|[:“”"」\s])*')


class Fact(NamedTuple):
    who: str
    item: str
    state: str
    basis: str
    turn: int
    offset: int
    digest: str
    historical: bool
    corrected: bool
    date: tuple
    span: tuple

    @property
    def key(self):
        return self.who, self.item

    @property
    def label(self):
        return '·'.join(v for v in self.key if v)


def _rx(names):
    return re.compile('|'.join(re.escape(a) for a in sorted(set(names), key=lambda a: (-len(a), a)))) if names else None


_NAMED_ACTOR = re.compile(
    r'(?:^|[与和及、])(?:更正|今天|昨日|今早|关于|随后|经|补录)?'
    r'([一-龥a-z]{2,8}?(?:公司|中心|分部|小组|团队|工厂|分店|学校|车队|协会|单位|机构|企业|部门|先生|女士|厂|馆|社|队|组|站|店))'
    r'(?=的|已|尚|只|昨|今|收|目|现|申|获|原|此前|审|未|刚|仅|：|:|[与和及、]|均|都|等|待|仍|\d|$)')


def _actors(text, objects):
    """Explicit caller labels outrank opaque single-letter symbols inside them."""
    supplied = {norm(s).strip() for s in objects if isinstance(s, str) and 0 < len(s) <= 24 and norm(s) in text}
    actors = {s for s in supplied if _PARTY.search(s) or _SYMBOL.fullmatch(s)}
    items = {s for s in supplied - actors if not _COMMON.fullmatch(s)}
    if not actors and not _SYMBOL.search(text):
        actors.update(s for s in items if not _ITEM.search(s) and len(s) <= 5)
    items -= actors
    for part in clauses(text):
        for match in _SYMBOL.finditer(part):
            if match.start() and re.search(r'项目|事项|申请|材料|编号|批次|账户|方案|合同|表单|单据|窗口', part[:match.start()][-2:]):
                items.add(part[match.start()-2:match.end()])
                continue
            if not any(s in part and match[0] in s for s in items | actors):
                actors.add(match[0])
        for named in _NAMED_ACTOR.finditer(part):
            if not _COMMON.fullmatch(named[1]) and not any(s in named[1] for s in actors):
                actors.add(named[1])
    return actors, items


def _candidate_item(before):
    candidate = _TRIM.sub('', before[-48:].strip()).strip('的“”「」: ')
    candidate = re.sub(r'(?:仍然|目前|当前|原先|已|被|尚|仅|只|仍|刚|是|为|登记为|刚刚|之前|此前|今天|今日|原来|的|已被|已经|也|先前|获|又|仍已|确已|显示|收到|拿到|接到|获得|明确|注明|确认|持有|只有|仅有|仅获|[:“”「」\s])+$', '', candidate)
    if (1 < len(candidate) <= 12 and _ITEM.search(candidate) and not _COMMON.fullmatch(candidate)
            and not re.search(r'未|不|已经|如果|在|审批|审核|核准|批准|是否|撤销|通过|通知|回执|回单|收到|说明|为|今天|请问', candidate)):
        return candidate
    return ''


def _interpret(clause, match, left, right, answer):
    """Return (decision, basis, historical). Never infer outcome from delivery alone."""
    state = _STATES[match.lastgroup]
    piece = match[0]
    if _REQUEST.search(left) or _FUTURE.search(left) or _META.search(clause):
        return None
    if _NEUTRAL.search(left) or re.match(r'^(?:与否|情况未知|与否待核|状态不明|与否尚|与否不|才可|后才|前再|后再|后方|之后再|的话|为条件|前请|并未发生)', right):
        return None
    if state not in _PROCEDURE | _SLIP_STATES and re.match(r'^[”"」]*的?(?:申请|要求|流程|标准|前提|理由|条件|原因|权限|程序|依据|步骤|日期|时间|名单|模板|示例|字样待核)', right):
        return None
    if state in _PROCEDURE | _SLIP_STATES:
        if (denied(left) or re.search(r'等待|等待中|还没|未能|没能|未曾|尚无|不曾|没有|未获|不代表|不表示|未见|不意味着|待核实|不等于|未必|仍需核实|还需确认',left)
                or re.match(r'的?(?:情况|状态|结果|与否)?(?:待核|待确认|未知|尚待|不清楚|不明|还需|仍需|尚需|有待|未明确|才|后再|前|之后|后才)',right)):
            return None
        if state in _SLIP_STATES:
            # Do not turn unrelated payment or delivery evidence into an
            # application receipt. Keep type only when explicit.
            if not re.search(r'回执|回单|确认单|'+_SLIP_TYPE, piece):
                return None
            description = re.sub(r'已(?:经)?(?:签收|接收|收悉)$', '', piece)
            description = re.sub(r'^(?:已(?:经)?)?签收[了过]?', '', description)
            if re.search(r'报送|提交|递交', description):
                state = '持有提交回执'
            elif re.search(r'签收|接收|收件', description):
                state = '持有收件回执'
            elif '受理' in description:
                state = '持有受理回执'
        elif state == '收件' and piece == '收件' and (right or not left):
            return None
    doc = _DOCUMENT.match(right)
    historical = bool(_OLD.search(left) and not _NOW.search(left))
    if state == '撤回':
        if (re.search(r'申请$|请求$|想要$', left) or
                re.match(r'(?:结果|情况|状态)(?:仍|尚|有)?待', right) or
                re.match(r'了?(?:发出|送出|寄出|发送|送达)?的?(?:邮件|信件|短信|函件|回执|回单)', right)):
            return None
        if re.search(r'通知(?:书)?|邮件|快递|信件|信函|短信|函件|回执|回单|挂号信', left[-8:]) and not re.search(r'显示|写明|载明|明确|确认|通知称|告知|说明|记载', left[-10:]):
            return None
        if re.search(r'(?:原|此前|之前|先前|原先|当时).{0,10}(?:批复|审批|核准|批准|批件|决定|结果|授权|许可)', left):
            historical = False
        if re.match(r'(?:的)?(?:申请|请求|手续)', right):
            return None
    if state == '通过':
        if re.match(r'(?:的)?(?:方式|渠道|核实|核查|查看|查阅|查询|比对|审阅|检索|联系|电话|电子|系统|平台|网络|邮件发送|微信|手机|快递|书面方式|邮寄|链接|网站|查询|本次|此项|代理|以上|以下|上述|该|这种|银行|对比|提交|复查后再)', right) and piece == '通过':
            return None
        if re.search(r'要求|请求|待|尝试|未能|难以|并没有|还没|没能|应该申请|预计可以|等待|准备|将要|想要|争取|不得认定为|缺失|未获|没获|无从', left[-5:]) and not re.search(r'(?:申请|申请人)(?:已|已经|获|审核|审查|审批|确认|显示|正式|获准|获批|现已|获得|被|标记为|通过)?$', left):
            return None
        if re.match(r'(?:书|函)?(?:已|被|遭|由)?(?:撤回|撤销|撤消|失效|作废|取消|废止)', right):
            return None
        if re.match(r'^(?:的)?(?:结果|决定|意见|结论|情况|状态|证明|批复|资格)(?:已|仍|被|遭|现|目前|尚|还|的|是|为|已被|现在)*(?:撤回|撤销|作废|未知|未定|待查|不明|未明|待核|尚未|未确认)', right):
            return None
        if not doc and not _PRODUCT.search(left):
            if right.startswith(('书','函','决定','意见','结果','记录','证明','回单','回执','条件','环节','状态','材料','要求','流程','权限','时间','事项','日期','原因','后续','资格')):
                return None
            if piece in ('通过','批准','核准','准予') and not (
                re.search(r'已|获|完成|确认|明确|状态|审核|审批|审查|正式|获得|予以|同意|为|可记|记作|按|是|填写|标注|登记|列作|可列|结论|[:“「"】]|仍然|仍|现|之前|原先|此前|曾|后来|现已|尚属', left)
                or not right.strip('了。 ”」"') or answer and _RESULT_LINK.search(left)):
                return None
    if state in ('通过','撤回','退回') and doc:
        # Mask the decision itself before checking for missing evidence.
        # Negation inside a negative decision is not a missing document.
        if positive(clause[:match.start()] + ' ' + right, MISSING):
            return None
        if not _RECEIVED.search(left) and not re.search(r'明确|显示|注明|写明|载明|确认|已收到|已送达|已下发', right):
            return None
        if re.search(r'尚未收到|未收到|未送达|投递失败|被退回|未签收|未送出|没收到|通知本身|信封|未能送达', right):
            return None
    if state == '收件' and re.search(r'没拿到|未取得|未收到|未见|没有|尚无|缺少|未获|未交|未提交', left):
        return None
    basis = '文书明示' if state in ('通过','撤回','退回') and (doc or _PRODUCT.search(left)) else ('持有凭据' if state in _SLIP_STATES else '直接陈述')
    return state, basis, historical


class Review:
    def __init__(self, turns, objects=()):
        self.turns = tuple(turns)
        self.text = norm('。'.join(self.turns))
        self.actors, self.items = _actors(self.text, objects)
        self.events = []
        self.current = {}
        self.ambiguous = set()
        self.keys = set()
        self._scan(self.turns, False)

    def _actor(self, name):
        if name in self.actors:
            return name
        if len(name) == 1:
            hits = [a for a in self.actors if a.startswith(name) and _SYMBOL.fullmatch(a)]
            if len(hits) == 1:
                return hits[0]
        return name

    def _resolve(self, actor, item, group, answer):
        if group and not actor:
            labels = sorted(k for k in self.keys if not item or k[1] == item)
            labels.extend((a, item) for a in self.actors if not any(k[0] == a for k in labels))
            if labels:
                return labels
        if group and actor and not item:
            labels = sorted(k for k in self.keys if k[0] == actor)
            if labels:
                return labels
        if actor and item:
            return [(actor, item)]
        candidates = [k for k in self.keys if (not actor or k[0] == actor) and (not item or k[1] == item)]
        if len(candidates) == 1:
            return candidates
        if len(candidates) > 1:
            if not answer:
                self.ambiguous.update(candidates)
            return []
        return [(actor, item)]

    def _record(self, fact):
        key = fact.key
        self.events.append(fact)
        self.keys.add(key)
        old = self.current.get(key)
        if fact.historical:
            return
        if old is not None and not fact.corrected:
            if old.date and fact.date and bool(old.date[0]) == bool(fact.date[0]) and fact.date < old.date:
                return
            # A later reiteration of delivery does not undo a decision.
            if old.state in ('通过','撤回','退回') and fact.state in _PROCEDURE | _SLIP_STATES | {'审核完成'}:
                return
            if old.state in _PROCEDURE and fact.state in _SLIP_STATES:
                return
            if old.state == '受理' and fact.state in ('收件','提交'):
                return
        self.current[key] = fact
        self.ambiguous.discard(key)

    def _scan(self, turns, answer):
        actors, items = set(self.actors), set(self.items)
        if answer:
            extra_actors, extra_items = _actors(norm('。'.join(turns)), self.actors | self.items)
            actors.update(extra_actors)
            items.update(extra_items)
        actor_rx = _rx(actors)
        item_rx = _rx(items)
        facts = []
        previous = []
        for n, text in enumerate(turns):
            carry = []
            correction = False
            listed = []
            for offset, clause, query in _parts(text):
                # An isolated label before a comma can introduce a list.
                # Carry it only into a coordinated predicate, never a new sentence.
                prior_list, listed = listed, []
                if query:
                    continue
                if _CHANGE.fullmatch(clause):
                    correction = True
                    continue
                if clause.startswith(('若', '如果', '假如', '倘若', '要是')):
                    continue
                matches = list(_BASE_ACTIONS.finditer(clause))
                # An intervening explicit subject changes the referent even if
                # this clause itself contains no administrative event.
                if not matches:
                    names = list(actor_rx.finditer(clause)) if actor_rx else []
                    nouns = list(item_rx.finditer(clause)) if item_rx else []
                    if (actor_rx and actor_rx.fullmatch(clause) and
                            norm(text)[offset+len(clause):offset+len(clause)+1] == ','):
                        listed = prior_list + [self._actor(clause)]
                    if len(names) > 1 or len(nouns) > 1:
                        carry = []
                    elif names or nouns:
                        carry = self._resolve(names[-1][0] if names else '', nouns[-1][0] if nouns else '', False, answer)
                cursor = 0
                for m in matches:
                    pre = clause[cursor:m.start()]
                    tail = clause[m.end():]
                    left = _SEPARATE.split(pre)[-1]
                    result = _interpret(clause, m, left, tail, answer)
                    if not result:
                        continue
                    state, basis, history = result
                    # A decision noun governed by a revocation is its object,
                    # unless another assertion explicitly reinstates it.
                    if (state == '通过' and cursor and facts and facts[-1].state == '撤回'
                            and m[0] in ('批准','核准','通过')
                            and (not pre or pre.endswith('的'))):
                        continue
                    binding = tail if state == '撤回' and re.match(r'^(?:的是|了|的为)',tail) else pre
                    names = list(actor_rx.finditer(binding)) if actor_rx else []
                    roles = list(dict.fromkeys(self._actor(a[0]) for a in names))
                    joint = bool(_MULTI.search(pre))
                    if joint and prior_list:
                        roles = list(dict.fromkeys(prior_list + roles))
                    prior_list = []
                    if roles:
                        previous = ([name for name in previous if name not in roles] + roles)[-2:]
                        if not joint:
                            roles = roles[-1:]
                    elif previous and re.search('前者|后者', pre):
                        roles = previous[:1] if '前者' in pre else previous[-1:]
                    part = binding[names[-1].end():] if names else binding
                    explicit = list(dict.fromkeys(a[0] for a in item_rx.finditer(part))) if item_rx else []
                    if not explicit:
                        inferred = _candidate_item(part)
                        if inferred:
                            explicit = [inferred]
                            if not answer:
                                self.items.add(inferred)
                                item_rx = _rx(self.items)
                    if not roles and not explicit and not joint and carry and (
                            cursor or _SINGULAR.search(pre) or _continues(pre) or
                            _continues(re.sub(r'(?:审批|审核|批准|批复|核准|决定|结论)', '', pre)) or
                            re.match(r'(?:信中|通知中|函中|文中|其中|内容|上面|文件中)', pre)):
                        bound = carry if len(carry) == 1 else []
                    else:
                        bound = []
                        for role in roles or ['']:
                            for item in (explicit if joint else explicit[-1:]) or ['']:
                                bound.extend(self._resolve(role, item, joint, answer))
                    if not bound:
                        if answer:
                            bound = [('', '')]
                        else:
                            carry = []
                            continue
                    stamp = _CLOCK.search(pre)
                    date = tuple(int(i or 0) for i in stamp.groups()) if stamp else ()
                    for role, item in bound:
                        fact = Fact(role, item, state, basis, n+1, offset+m.start(),
                                    pin(clause), history, correction or bool(_CHANGE.search(pre)),
                                    date, (offset + m.start(), offset + m.end()))
                        facts.append(fact)
                        if not answer:
                            self._record(fact)
                    carry = bound
                    cursor = m.end()
        return facts

    def validate(self, words):
        """Validate each claimed decision and mark only independently proven spans."""
        facts = self._scan([words], True)
        proof = set()
        for claim in facts:
            current = self.current.get(claim.key)
            kind = claim.state
            related = [p for p in self.events if p.key == claim.key and p.state == kind]
            if kind == '持有回执':
                related = [p for p in self.events if p.key == claim.key and p.state in _SLIP_STATES]
            if claim.historical:
                if not related and kind in _PROCEDURE | _SLIP_STATES | {'通过','撤回','退回','审核完成'}:
                    return _SCOPE_HINT, set()
            elif claim.key in self.ambiguous and kind in ('通过','撤回','退回','审核完成'):
                return _SCOPE_HINT, set()
            elif kind in ('通过','撤回','退回'):
                if not current or current.state != kind:
                    return _SCOPE_HINT, set()
            elif kind == '审核完成':
                if not current or current.state not in ('通过','退回','审核完成'):
                    return _SCOPE_HINT, set()
            elif kind in _PROCEDURE | _SLIP_STATES:
                if not related:
                    return _SCOPE_HINT, set()
                if current and current.state == '撤回' and kind == '受理':
                    return _SCOPE_HINT, set()
                if current and current.corrected and current.state in _SLIP_STATES and kind in _PROCEDURE:
                    return _SCOPE_HINT, set()
                if current and current.state in ('通过','撤回','退回'):
                    prefix = norm(words)[max(0, claim.span[0]-9):claim.span[0]]
                    predicate = norm(words)[slice(*claim.span)]
                    if not claim.historical and (re.search(r'(?:仅有|只有|仅是|只是|还只|仍只|仅|只)$', prefix)
                                                 or predicate.startswith(('仅有', '只有'))):
                        return _SCOPE_HINT, set()
                    if not claim.historical:
                        continue
            elif kind == '待核':
                if current and current.state in ('通过','撤回','退回'):
                    return _SCOPE_HINT, set()
                continue
            if related:
                proof.add(claim.span)
        return '', proof


def _adjudicate(words, turns, objects, reason):
    if not _SCOPE.search(norm('。'.join(turns))):
        return reason
    review = Review(turns, objects)
    problem, proof = review.validate(words)
    if problem:
        return problem
    if proof or review.events:
        # Accepting a document's explicit review conclusion cannot license a
        # new assertion of settlement, payment or funds received.
        names = labels(review.text, objects)
        extra = {'付款', '到账', '办结'}
        source = {e.kind for e in _events(turns, names) if not e.historical}
        claims = {e.kind for e in _events([words], names) if not e.historical}
        if (claims & extra) - source:
            return STEPS
    if reason not in (CHANGED, STEPS, NO_PROOF) or not proof:
        return reason
    if reason == NO_PROOF and not any(
            e.basis in ('文书明示','持有凭据') and review.current.get(e.key) == e for e in review.events):
        return reason
    # Recheck every remaining claim with the general guard. No new source
    # statements are injected, and non-state checks cannot be short-circuited.
    residual = list(norm(words))
    for start, end in proof:
        residual[start:end] = ' ' * (end-start)
    replay = _status_problem(''.join(residual), turns, objects)
    return reason if replay else ''


def ledger(turns, objects=()):
    anchors, found = _plain_ledger(turns, objects)
    if not _SCOPE.search(norm('。'.join(turns))):
        return anchors, found
    review = Review(turns, objects)
    if not review.events:
        return anchors, found
    for fact in review.current.values():
        if not fact.label:
            continue
        aliases = {fact.who, fact.item}
        if _SYMBOL.fullmatch(fact.who):
            aliases.add(fact.who[0])
        for name in aliases:
            if name in found and found[name][0] in _ADMIN:
                del found[name]
    for fact in review.current.values():
        if fact.label and fact.key not in review.ambiguous:
            found[fact.label] = fact.state, (fact.turn-1, fact.offset, 0, 0), fact.digest
    if not found and not anchors and len(review.current) == 1 and ('','') in review.current:
        fact = review.current['','']
        if fact.state in _SLIP_STATES | _PROCEDURE:
            found['未指明对象'] = fact.state, (fact.turn-1, fact.offset, 0, 0), fact.digest
    return sorted(set(anchors) | set(found), key=lambda v: (-len(v), v)), found


def audit(turns, objects=()):
    """Trace-only view. Never export source words, names or raw identifiers."""
    review = Review(turns, objects)
    return [dict(subject=pin(e.who), matter=pin(e.item), state=e.state,
                 evidence=e.basis, turn=e.turn, source=e.digest,
                 historical=e.historical, corrected=e.corrected,
                 active=review.current.get(e.key) is e and e.key not in review.ambiguous)
            for e in review.events]
