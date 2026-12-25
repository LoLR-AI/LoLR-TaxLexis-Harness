"""Event-scoped amount extraction. Keep money, price, FX quotes and estimated tax distinct."""
from casebook import *
from collections import defaultdict
_CODES={'USD':'美元 美金 usd us$','HKD':'港元 港币 hkd','CNY':'人民币 人民币元 cny rmb','EUR':'欧元 eur','GBP':'英镑 gbp','JPY':'日元 jpy','CAD':'加元 cad','AUD':'澳元 aud','SGD':'新币 新元 新加坡元 sgd','CHF':'瑞郎 chf'}
ALIAS={w:c for c,a in _CODES.items() for w in a.split()}
UNIT='(?:'+'|'.join(sorted(map(re.escape,ALIAS),key=len,reverse=True))+')'
LABEL={c:v.split()[0] for c,v in _CODES.items()}
BUY=r'买进|买入|购入|购进|购股|买价|买的时候|买时|买了|入手|买|花了|成本'
SELL=r'卖出|售出|出售|卖的时候|卖时|卖价|卖了|卖|出售价'
FEE=r'手续费|交易费|佣金|费用|扣费|服务费|管理费'
RATE=r'汇率|折算率|兑换率|兑|折合|换算率|折算|折(?!扣)'
MONEY=r'(?<![\d.])(?P<num>\d{1,15}(?:\.\d{1,10})?)\s*(?P<mag>万|千|亿)?\s*'
AMT=re.compile(r'(?P<pre>'+UNIT+r')?\s*'+MONEY+r'(?P<post>'+UNIT+r'|元)?')
ACT=r'实扣|已扣(?:缴|除)?(?:税)?|实际扣(?:除|缴)?(?:税)?|预扣税|扣缴税款|代扣|扣税|已预扣'
NET=r'实际到账|实收|到账|净收|净额|到手'
GROSS=r'税前|毛额|应发|股息总额|分红总额|总股息'
SIDE=re.compile(r'(?P<buy>'+BUY+r')|(?P<sell>'+SELL+')')
TOK=re.compile(r'(?P<fee>'+FEE+r')|(?P<tax>'+ACT+r')|(?P<gross>'+GROSS+r')|(?P<net>'+NET+r')|(?P<buy>'+BUY+r')|(?P<sell>'+SELL+r')|(?P<rate>'+RATE+r')')
NAMES={'buy':'买入金额','sell':'卖出金额','rb':'买入汇率','rs':'卖出汇率','fee':'费用','bf':'买入费用','sf':'卖出费用','gross':'税前股息','tax':'实际扣税','net':'实际到账','est':'预计扣税'}
DIV=r'股息|分红|红利|派息|派发股利'
def scalar(m):
    return D(m['num'])*{'万':10000,'千':1000,'亿':100000000,None:1}[m['mag']]
def code(m):
    u,v=m['pre'],m['post']
    if u and v and v!='元' and ALIAS[u]!=ALIAS[v]:return '!'
    return ALIAS.get(u or v) if (u or v) else None
def ask_conflict(a):
    conflicts=a.rec.conflicts()
    k=next(iter(conflicts))
    values='、'.join(sorted({fmt(v[0])+LABEL.get(v[1],'') if v else '已撤回' for v in conflicts[k]}))
    return a.finish('**暂不合计。** 同一笔的'+NAMES[k]+'有不同记录（'+values+'）。请确认哪一个为准，若是另一笔，请说明另开一笔。',check='conflict')
def extract(t,dividend):
    vals=defaultdict(list);fix=set();last_side=None
    # Limit a correction to named roles. A second competing value in this turn is never discarded.
    t=re.sub(r'(?<!\d)(?:19|20)\d\d年(?:\d{1,2}月(?:\d{1,2}[日号])?)?',',',t)
    t=re.sub(r'(?<!\d)(?:19|20)\d{2}[-/.]\d{1,2}[-/.]\d{1,2}(?!\d)',',',t)
    # A label can precede punctuation, but its scope cannot cross a different field.
    continuation=FIX+r'|核实为|核对后为|核准为|更新后是|新数值为|原来是|现在是|数值为|数额是|共计|确认一下是|实际为'
    labels=TOK.pattern
    t=re.sub(r'(?P<heading>(?:'+labels+r')(?:的)?(?:金额|总额|成本|总价|价格|税款|数字|数值|报价|费用|原值)?)[,：:]\s*(?=(?:'+continuation+r')\s*(?:'+UNIT+r')?\s*\d)',r'\g<heading>',t)
    changing=bool(re.match(r'(?:请|我|现在|我来|补充|先|再|已)?(?:'+FIX+r')',t))
    def add(k,n,c,part,more=()):
        nonlocal changing
        vals[k].append(None if n is None else (n,c)+more)
        if changing or has(FIX,part) or (k in ('buy','sell','rb','rs','gross','net','fee','bf','sf') and has(r'实际为|核实为|核对后为|核准为|重新确认为|更新后是',part)):
            fix.add(k)
            changing=False
    for p in re.split(r'[,;。!?\n]',t):
        if not p:continue
        if has(r'(?:[^0-9]|^)\d{1,15}(?:\.\d{1,9})?\s*(?:'+UNIT+r'|元)?\s*(?:或是|还是|或者|又写成|或|到|至|~)\s*\d',p):return None,None
        if has(r'(?<![\d.])\.\d|\d+\.\s*(?:美元|元|英镑|日元|欧元)|\d+\s*(?:至|到|~|—|或|还是|或者|-)\s*\d|\d+(?:\.\d+)?\s*[%％]',p):return None,None
        if has(FIX,p) and not has(TOK.pattern,p):changing=True
        if has(r'(?<!\d)-\s*\d|负数|倒数|负\s*\d|每股|每份|均价|单价|手数|分批|多笔|两笔|卖空|送股|拆股|转增|多次买入|多次售出|多次卖出|卖了一部分|部分卖出|另一天|暂估汇率|大约|左右|\d\s*(?:股|份|手|%)',p):return None,None
        if has(r'(?<!\d)\d{1,2}(?:月|日(?!元)|号)|[\d.][\u200b\u2060\ufeff ]+\d|\d\.\d+\.\d|\d{16}|\.\d{11}|\d+[eE][+-]?\d',p):return None,None
        tokens=list(TOK.finditer(p))
        side=next((f.lastgroup for f in tokens if f.lastgroup in ('buy','sell')),None)
        if side:last_side=side
        ratekey='rb' if last_side=='buy' else 'rs' if last_side=='sell' else None
        if has(UNKNOWN,p) and tokens and has(r'\d',p) and not has(FIX,p):return None,None
        if has(UNKNOWN,p) and tokens and not has(r'\d',p):
            k=ratekey if has(RATE,p) else tokens[-1].lastgroup
            if k:add(k,None,None,p)
            continue
        if has(r'(?:没有|免收|不收|无|不计|均无|免|零)(?:任何|其他|其它)?(?:'+FEE+r')|(?:'+FEE+r')(?:全免|为零|是零|免收)',p):
            k='bf' if side=='buy' else 'sf' if side else 'fee'
            add(k,D(0),None,p)
            p=re.sub(r'(?:没有|免收|不收|无|不计|均无|免|零)(?:任何|其他|其它)?(?:'+FEE+r')|(?:'+FEE+r')(?:全免|为零|是零|免收)','',p)
            tokens=list(TOK.finditer(p))
        if dividend and has(r'未扣税|没有扣税|无扣税|未预扣|没扣税',p):
            add('tax',D(0),None,p);p=re.sub(r'未扣税|没有扣税|无扣税|未预扣|没扣税','',p);tokens=list(TOK.finditer(p))
        nums=list(AMT.finditer(p))
        if not nums:continue
        for j,m in enumerate(nums):
            n=scalar(m);c=code(m)
            if c=='!':return None,None
            start=nums[j-1].end() if j else 0
            left=p[start:m.start()]
            after=p[m.end():nums[j+1].start() if j+1<len(nums) else len(p)]
            if has(r'不是|并非|非为|作废|撤回',left) and has('而是|改为|更正',after):changing=True;continue
            before=[f for f in tokens if start<=f.start()<m.start()]
            role=before[-1].lastgroup if before else None
            if not role and len(nums)==1 and has(r'^(?:买入|买进|购入|卖出|售出)',after):role='buy' if has(BUY,after) else 'sell'
            if not role and dividend and has(DIV,left):role='gross'
            if not role and len(nums)>1 and j>0 and not after and not before:
                if not has('共计|合计|一共',left):return None,None
            if j+1<len(nums) and has('兑|折|换',after) and (has('汇率|每',left) or c) and ratekey:continue
            if role=='rate' or (has('汇率|折算率',left) and role not in ('buy','sell','fee')):
                explicit=next((x.lastgroup for x in reversed(before) if x.lastgroup in ('buy','sell')),last_side)
                k={'buy':'rb','sell':'rs'}.get(explicit)
                if not k:return None,None
                unit=D(1);base=None
                if j and has('兑|换|折',left):
                    unit=scalar(nums[j-1]);base=code(nums[j-1])
                    if not base or unit<=0:return None,None
                if (q:=re.search(r'每('+UNIT+r')',left)):base=ALIAS[q[1]]
                if c is None and m['post']=='元':c='CNY' if '人民币' in p or '人民币' in t else None
                if n<=0:return None,None
                add(k,n,c,left,(unit,base));continue
            if not role:
                if c is not None and (len(nums)>1 or has('或|还是|另记|也写|另一|重复|又写',p)):return None,None
                continue
            if role in ('buy','sell'):last_side=role
            if role=='tax' and has('未扣|没扣|并未|不扣|无需|未实扣',left):return None,None
            if role=='fee':
                whom=next((x.lastgroup for x in reversed(before) if x.lastgroup in ('buy','sell')),None)
                role={'buy':'bf','sell':'sf'}.get(whom,'fee')
            if role=='tax' and has('预计|预估|估算|应扣|应缴|拟扣|可能|暂估|假设',left):role='est'
            if role=='tax' and has('税率',after):return None,None
            if role in ('buy','sell','gross','net') and has('预计|暂估|待核',left):return None,None
            add(role,n,c,left)
    return vals,fix
PARTY=re.compile(r'(?:我(?:的)?|本人的?)?(?:配偶|太太|丈夫|父亲|母亲|妻子|老公|老婆|父母|孩子|儿子|女儿|朋友|同事|儿媳|爱人|先生)|(?:客户|公司|账户|家庭|券商|员工|个人|委托人|受益人|持有人|家庭成员)[a-z甲乙丙丁一二三0-9]+|[a-z甲乙丙丁](?:公司|账户|券商|先生|女士|家庭)|本人|我自己|我(?=的?(?:账户|卖|买|购入|售出|收取))')
def ownership(a):
    people=set()
    for t in a.turns:
        for part in re.split('[,;。!?\n]',t):
            if not (has(TOK.pattern+'|股息|分红|持有|成交|账户',part) or has(r'\d',part)):continue
            for m in PARTY.finditer(part):
                actor=re.sub('^我(?:的)?(?=.)|^本人的','',m[0])
                if actor in {'自己','本人','我'}:actor='本人'
                people.add(actor)
    if len(people)>1 or has('分别申报|分开申报|各自申报|不同主体|不同账户|两个账户|各自账户|两家券商|两个人|另一人|换了户主|并非同一人|两人各|[甲乙]买.{0,40}[乙甲]卖',a.all):
        a.work.append('ownership.hold')
        return a.finish('**请先分开核对归属。** 这些记录可能来自不同持有人或账户，不能直接相减。请只列同一持有人、同一标的且批次对应的金额。',check='ownership')
def clarify_quotes_for_turn(a,q):
    """Complete quote units explicitly linked to both sides without reviving revoked values."""
    if not has('两次|两笔汇率|双方|两端|两个汇率|汇率均|这两个|买卖汇率|汇率都',q):return
    if has('不确定|不是|并非|可能|不都|存疑|不一致|暂定|否认|不同',q):return
    m=re.search(r'每(?:1|一)?('+UNIT+r')(?:可)?(?:换|兑|折合|折|兑换)(?:成)?(?:人民币|cny|rmb)',q)
    if not m:return
    iso=ALIAS[m[1]]
    if currency(a.rec,['buy','sell'])!=iso:return
    for k in ('rb','rs'):
        v=a.rec.val(k)
        if v and not v[1] and v[2]==1 and v[3] in (None,iso):
            a.rec.v[k]={(v[0],'CNY',v[2],iso)};a.rec.changed.add(k)
    a.work.append('quote.units')
def load_cash(a,div):
    if has(r'转仓|移仓|跨仓|不同批次|批次.{0,4}(?:不符|未核|不清|不确定|对不上)',a.all):
        return a.finish('转仓或批次记录尚未核清，暂不合并。请先核实不同账户之间的数量和原始成本能否对应到同一批已售证券。',check='allocation')
    if stop:=ownership(a):return stop
    if has('每股|部分卖出|只卖出|部分售出|卖出一部分|分批|只出售|其中.{0,6}股|卖了部分',a.all):
        return a.finish('涉及单价或部分成交，暂不能用整仓成本直接相减。请先核实已售部分对应的数量、成本批次和成交总价。',check='partial-position')
    if len(a.all)>6500 or has(r'(?:扣费后|扣除费用后|已扣手续费)(?:的)?(?:金额|价款)|(?:含|包含|内含)(?:全部)?(?:手续费|佣金)|\d\s*(?:日后|周后)|(?:退税|已退款|扣回|冲正)',a.all):
        return a.finish('这份记录含有未拆开的金额或变化。请先区分成交总额、扣费和实际到账，避免重复扣减。',check='hold')
    for t in a.turns:
        if has(r'未知|作废|撤回|不确定|记不清|尚未确定',t) and not TOK.search(t):
            return a.finish('请说明哪一项记录需要撤回或重新核实，暂不沿用旧数。',check='hold')
        facts,fix=extract(t,div)
        if facts is None:return a.finish('暂不能按单笔总额核对。请确认各项是成交总额、单价还是换算比例。',check='hold')
        a.rec.put(facts,fix)
        if not div:clarify_quotes_for_turn(a,t)
    if a.rec.conflicts():return ask_conflict(a)
    if len(a.turns)>1 and has(FIX,a.q) and has(r'\d',a.q) and not facts:
        return a.finish('这次更正的金额还没有对应到明确的项目，已暂停原计算。请把项目、金额和币种写在一起。',check='hold')
    return None
def currency(r,keys):
    codes=set(v[1] for k in keys if (v:=r.val(k)) and v[1])
    return next(iter(codes)) if len(codes)==1 else None
def dividend(a):
    a.select('dividends')
    if stop:=load_cash(a,True):return stop
    r=a.rec
    g,n,t,f=[r.val(k) for k in ('gross','net','tax','fee')]
    if not g:return a.finish('这笔股息的税前总额和币种是多少？',check='missing')
    iso=currency(r,['gross','net','tax','fee'])
    if not iso or not g[1] or any(x and not x[1] and x[0] for x in (g,n,t,f)):
        return a.finish('请先确认各项金额使用的币种是否一致。',check='hold')
    u=LABEL[iso];a.work.append('cash.reconcile')
    # Distinguish gross-to-net cash movement from the residual after evidenced charges.
    ask_gap=has(r'相差|差额|差多少|差了|差距|差异|差几|少了|多了|短款|对账',a.q)
    gross_only=has(r'(?:税前|毛额|总额).{0,7}(?:与|到|和|比|减去|减).{0,4}(?:到账|实收|到手).{0,5}(?:差|少|多)|不推断|不猜|只核对差',a.q) and not has('应收|应到|应入账|扣除|扣完|扣后|还差',a.q)
    if n and (not t or gross_only):
        gap=checked(g[0]-n[0],Q(g[0])-Q(n[0]))
        return a.finish(f'税前与到账相差 **{gap} {u}**，仅凭差额无法确定扣款性质。',check='difference')
    if not t:
        return a.finish('还缺实际扣税额，预计或应扣数不能代替实扣。实际扣了多少？',check='missing')
    if 'fee' in r.revoked:return a.finish('费用尚未核实，请确认是否另有扣款。',check='hold')
    fee=f[0] if f else D(0)
    amount=g[0]-t[0]-fee
    if amount<0:return a.finish('扣款高于股息总额，请核对金额及币种。',check='hold')
    amountstr=checked(amount,Q(g[0])-Q(t[0])-Q(fee))
    if n:
        if n[0]!=amount:
            delta=checked(abs(amount-n[0]),abs(Q(g[0])-Q(t[0])-Q(fee)-Q(n[0])))
            direction='少收' if n[0]<amount else '多收'
            extra=[]
            if ask_gap:
                gap=checked(g[0]-n[0],Q(g[0])-Q(n[0]))
                extra=[f'税前减实收为 {gap} {u}，其中已列扣款 {money(t[0]+fee)} {u}。请再核对流水和其他收支。']
            return a.finish(f'**对不上。** 按已列扣项应为 {amountstr} {u}，实收 {money(n[0])} {u}，{direction} **{delta} {u}**。',extra,check='mismatch')
        return a.finish(f'对得上，税前 {fmt(g[0])} {u}扣除实扣税款 {fmt(t[0])} {u}'+(f'及费用 {fmt(fee)} {u}' if fee else '')+f'，正好到账 **{amountstr} {u}**。',check='matched')
    return a.finish(f'按已列扣款，应到账 **{amountstr} {u}**。' if f else f'扣税后差额为 **{amountstr} {u}**，实际到账另核其他费用。',[f'税前 {fmt(g[0])} − 实扣 {fmt(t[0])} − 已列费用 {fmt(fee)} ＝ {amountstr} {u}。' if f else '这是扣税后差额，其他费用及实际到账须以流水核对。'],check='net')
def trade(a):
    a.select('trades')
    if stop:=load_cash(a,False):return stop
    r=a.rec
    b,s,rb,rs,f,bf,sf=[r.val(k) for k in ('buy','sell','rb','rs','fee','bf','sf')]
    if any(not x for x in [b,s]):
        return a.finish('请确认这笔'+('买入' if not b else '卖出')+'的成交总额和币种。',check='missing')
    iso=currency(r,['buy','sell'])
    if not iso or not b[1] or not s[1] or min(s[0],b[0])<=0:
        return a.finish('买入和卖出必须先核对各自币种和有效成交总额，暂不直接相减。',check='hold')
    if r.val('net') or r.val('tax'):return a.finish('成交总额和实际到账需分开，请核对税费是否已扣除。',check='hold')
    diff=s[0]-b[0];u=LABEL[iso]
    d=checked(diff,Q(s[0])-Q(b[0]))
    a.work.append('trade.original')
    if has('转入|转出|多账户|两账户|两家券商|两个账户|多家券商|第[二2]笔|两种股票|两只股票|另外一只|另一只|替别人|持有人不同|两位客户',a.all):
        return a.finish('有多笔、不同标的或不同归属的线索，请分账户、标的与批次核对，暂不混算。',check='hold')
    want_local=has(r'(?:只|仅|要|算|看|报|核对|用|给|求|多少|折合|以|换成|折成).{0,6}(?:人民币|cny|rmb)(?:价差|盈亏|差额|收益|收支|结果|[?,。!]|$)',a.q.split('。')[-2] if a.q.endswith('。') else a.q)
    requested=re.search(r'(?:只|仅|多少|用|按|换成|看|要|给).{0,10}?('+UNIT+r'|原币)(?:的)?(?:价差|盈亏|差额|收益|结果|[?,。!]|$)',a.q)
    foreign=bool(requested and (requested[1]=='原币' or ALIAS.get(requested[1])==iso))
    if requested and ALIAS.get(requested[1])=='CNY':want_local=True
    if requested and ALIAS.get(requested[1]) not in (iso,'CNY',None):
        return a.finish('目标币种与已知计价币种不同，请确认相应换算依据。',check='hold')
    tax=has('申报|报税|应纳税|计税|要交税|纳税|交多少税',a.q) and not has('不(?:用|要)?(?:管|算|考虑|涉及|问)?(?:申报|报税|纳税|税)',a.q)
    lead=f'买卖价差为 **{d} {u}**。'
    if has(r'(?:先|暂时|这次|现在)?(?:不|别|无需|无须|不要|不必|不用)(?:帮|替|给)?(?:我|我们)?(?:讨论|考虑|涉及|办理|算|谈|管|做|处理)?(?:申报|报税|纳税|税务|税款)',a.q) and not has(r'是否|能否|能不|可以不|不用.{0,6}吗|无需.{0,6}吗',a.q):
        tax=False
    if tax:
        if not has('中国居民|中国税收居民|中国内地|中国个税|境内居民',a.all):
            return a.finish(lead+'这只是交易差额。要按哪个国家或地区的规则核对申报？',check='scope')
        return a.finish(('**不能仅凭这一笔亏损认定无需申报。** ' if diff<0 else '**不能直接把账面差额作为申报金额。** ')+lead,['应另核适用年度、证券性质、交易通道、原值和费用。外币申报折合需核对申报和预缴阶段，不能直接照搬交割汇率。'],['cn3','cn2'],check='scope')
    if (r.revoked & {'bf','sf','fee'}) and (f or bf or sf):
        return a.finish(lead+'费用记录有撤回，暂不核算净额。',check='partial')
    if f and (bf or sf) and (f[0] or (bf and bf[0]) or (sf and sf[0])):
        return a.finish('总费用和分边费用同时存在，暂不重复扣减。请确认两者的包含关系。',check='hold')
    net=has('净额|净收益|净利|扣费后|净损益|净盈亏|实际赚|扣掉费用',a.q)
    if net and not f and not (bf and sf):return a.finish(lead+'核对净额还需要两端费用或明确的费用合计。',check='missing')
    if any(x and x[0] and x[1]!=iso for x in [bf,sf,f]):
        return a.finish(lead+'上述为原币毛差，费用币种或换算依据未统一，暂不算净额。',check='partial')
    total=sum((x[0] for x in [bf,sf,f] if x),D(0))
    if total:
        after=checked(diff-total,Q(s[0])-Q(b[0])-Q(total))
        lead+=f'按已列费用 {money(total)} {u}，扣费后差额为 **{after} {u}**。'
    if has('不(?:用|必|需要|想|再|要)?(?:考虑|管|换算|折算|看|提|谈|核对)?(?:人民币|汇率)|(?:汇率|人民币)(?:先)?(?:不用|不必|不管|无关|不考虑|不算)',a.q):foreign=True
    if foreign or iso=='CNY' or (not rb and not rs and not want_local and not has('汇率|折算',a.q)):
        return a.finish(lead,check='decimal-fraction')
    if not (rb and rs):
        return a.finish(lead+'要核对人民币收支，请补充'+('买入和卖出' if not rb and not rs else '卖出' if rb else '买入')+'时的汇率。',check='partial')
    if not rb[1] or not rs[1]:
        return a.finish(lead+'这两个汇率是否都表示每单位原币可兑换的人民币元数？',check='partial')
    if any(x[1]!='CNY' or (x[3] and x[3]!=iso) or x[0]<=0 for x in (rb,rs)):
        return a.finish(lead+'请确认报价币种和方向，暂不折成人民币。',check='partial')
    if total and f and Q(rb[0])/Q(rb[2])!=Q(rs[0])/Q(rs[2]):
        return a.finish(lead+'费用的适用汇率尚未核实，暂不合并人民币净额。',check='partial')
    cost=(b[0]+(bf[0] if bf else 0))*rb[0]/rb[2]
    income=(s[0]-(sf[0] if sf else 0)-(f[0] if f else 0))*rs[0]/rs[2]
    result=income-cost
    proof=Q(s[0]-(sf[0] if sf else 0)-(f[0] if f else 0))*Q(rs[0])/Q(rs[2])-Q(b[0]+(bf[0] if bf else 0))*Q(rb[0])/Q(rb[2])
    if Q(result)!=proof:return a.finish(lead+'换算存在非终止小数，需先确认舍入口径。',check='partial')
    a.work.append('trade.fx')
    desc='扣费后' if total else ('手续费为 0，' if f or (bf and sf) else '未计费用的')
    local=f'{desc}按题给汇率折算，人民币收支差额为 **{money(result)} 元**。'
    if desc=='未计费用的':local=f'按题给汇率折算，未计费用的收支差额为 **{money(result)} 元人民币**。'
    local_only=want_local and has(r'(?:只|仅|单独|直接).{0,9}(?:人民币|cny|rmb)(?:价差|盈亏|差额|收支|结果|[?,。!]|$)',a.q) and not has('和人民币|以及人民币|及人民币|分别|同时|并列',a.q)
    summary=('' if local_only and not foreign else lead)+local
    lines=[f'买入折合 {money(cost)} 元，卖出折合 {money(income)} 元。']
    if not total and not want_local:
        lines=[f'买入 {fmt(b[0])} × {fmt(rb[0])}'+(f' ÷ {fmt(rb[2])}' if rb[2]!=1 else '')+f' = {money(cost)} 元。卖出 {fmt(s[0])} × {fmt(rs[0])}'+(f' ÷ {fmt(rs[2])}' if rs[2]!=1 else '')+f' = {money(income)} 元。']
    if has('为什么|为何|分解|汇兑|解释',a.q) and not total:
        lines.append(f'以卖出汇率分解，原币价差折合 {money(diff*rs[0]/rs[2])} 元，本金的汇率变动影响为 {money(b[0]*(rs[0]/rs[2]-rb[0]/rb[2]))} 元。')
    if D(money(income))-D(money(cost))!=D(money(result)):
        lines.insert(0,f'按未舍入值求差后再取到分，{fmt(income)} − {fmt(cost)} = {fmt(result)} 元。分项先舍入会有尾差。')
        lines=[re.sub(r' = ([-0-9.]+ 元。)',r' ≈ \1',z) if z.startswith('买入') else z for z in lines]
    return a.finish(summary,lines,check='decimal-fraction')
