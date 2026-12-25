"""Deterministic intake for the local adapter. No invented filings, no benchmark input.
Each turn is reconstructed from the selected DSH branch. Scope, evidence and math remain distinct."""
from datetime import date,timedelta
from fractions import Fraction
from decimal import Decimal as D, localcontext, ROUND_HALF_UP
import re,unicodedata
def normal(t):return unicodedata.normalize('NFKC',t).lower().strip()
def has(pattern,text):return bool(re.search(pattern,text))
def out(key,title,lines,ask='',**more):
    return dict(key=key,headline=title,lines=lines,next=ask,**more)
DIG='零一二三四五六七八九十'
def num(t):
    t=t.replace('两','二').replace('俩','二')
    # 头、首可单用或修饰随后数量，不能展开成两个数字。
    if t[:1] in ('头','首'):t=t[1:] or '一'
    if t.isdecimal():return int(t)
    if '十' in t:
        l,r=t.split('十',1)
        if len(l)<=1 and len(r)<=1:return (DIG.index(l) if l else 1)*10+(DIG.index(r) if r else 0)
    return DIG.find(t) if len(t)==1 else 0
def ordinal(t,size):
    n=re.search(r'(?:第|更正|修改)?([头首一二两三四五六七八九十\d]{1,2})(?:次|趟|张|段|笔)',t)
    if n:return num(n[1])-1
    if '最后' in t or '上一趟' in t:return size-1
    return 0 if size==1 else -1
when=r'(?:(?P<year>19\d\d|20\d\d)[年./-])?(?P<month>\d{1,2})[月./-](?P<day>\d{1,2})[日号]?'
def travel(turns):
    spans=[];year=None
    for text in turns:
        matches=list(re.finditer(when,text))
        if not matches:
            ys=set(re.findall(r'(?:19|20)\d{2}(?=年)',text))
            if len(ys)==1:year=int(ys.pop())
            continue
        replacement=has('更正|改签|改为|改成|说错|写错|其实|才到|没变|应为|纠正|有误',text)
        rows=[];partial=None
        for i,m in enumerate(matches):
            intro=text[matches[i-1].end() if i else 0:m.start()]
            ys=re.findall(r'(?:19|20)\d{2}(?=年)',intro)
            if m['year']:year=int(m['year'])
            elif ys:year=int(ys[-1])
            if not year:raise ValueError
            a=date(year,int(m['month']),int(m['day']))
            after=text[m.end():matches[i+1].start() if i+1<len(matches) else None]
            if has(r'(同日|当日|当天|即日).{0,8}(回|返|走|离|往返)|一日往返',after):
                if partial:raise ValueError
                rows.append((a,a))
            elif partial:
                if a<partial:raise ValueError
                rows.append((partial,a));partial=None
            else:partial=a
        if replacement and spans:
            ix=ordinal(text,len(spans))
            if not 0<=ix<len(spans):raise ValueError
            if len(rows)==1 and not partial:spans[ix]=rows[0]
            elif partial and not rows:
                a,b=spans[ix]
                if has(r'到达|抵达|入境|落地|才到|号到|日到',text) and not has(r'到达.{0,4}(没变|不变)',text):a=partial
                elif has('走|离境|出境|离开|返回|返程',text):b=partial
                else:raise ValueError
                if b<a:raise ValueError
                spans[ix]=(a,b)
            else:raise ValueError
        else:
            if partial:raise ValueError
            for row in rows:
                if row not in spans:spans.append(row)
    return spans
def itinerary(turns):
    note='酒店记录只能协助核对住宿。退房和实际出境可能在不同日期。' if has('退房|酒店|住宿', ' '.join(turns)) else '计划行程与实际到离可能不同，先以实际到离记录为准。'
    ask='请按每次实际抵达和离开的当地日期补齐年份，同日往返也单列。优先找出入境记录、实际登机凭证及改签后的行程。'
    try:rows=travel(turns)
    except ValueError:
        return out('presence','日期或更正对象还不够明确，暂不合计。',[note],ask)
    if not rows:return out('presence','记录实际行程，不能只照抄住宿日期。',[note],ask)
    if any(b-a>timedelta(days=3660) for a,b in rows):return out('presence','请先核实跨度很长的日期。',[],ask)
    days=set();lines=[]
    for n,(a,b) in enumerate(rows,1):
        lines.append('第'+str(n)+'段　'+a.isoformat()+(' 当天往返' if a==b else ' 至 '+b.isoformat()))
        days.update(range(a.toordinal(),b.toordinal()+1))
    lines+=['按当地自然日含首尾、重叠去重，共覆盖 '+str(len(days))+' 个日历日。这里只整理事实，未按任何法域判定税务天数。',note]
    return out('presence','按最新陈述保留 '+str(len(rows))+' 段行程。',lines,'请用出入境记录、登机凭证核对实到实离，旧票标为已替换。',dates=len(rows))
cc={'美元':'USD','美金':'USD','欧元':'EUR','港币':'HKD','港元':'HKD','英镑':'GBP','日元':'JPY','加元':'CAD','澳元':'AUD','新币':'SGD','新加坡元':'SGD'}
cc.update({k.lower():k for k in list(cc.values())})
unit='(?:'+'|'.join(cc)+')'
npat=r'(?<![\d.])(\d{1,12}(?:\.\d{1,8})?)(?![\d.])'
buy='买入|买进|买的|购入|买价|买了|成本'
sell='卖出|卖了|卖的|售价|出售|卖价'
def price(x):return str(x.quantize(D('.01'),rounding=ROUND_HALF_UP))
def verify_fx(cost,gross,fee,net,rb,rs,*,local_fee=False):
    # Independent paths: cash from two converted legs versus signed postings.
    if min(rb,rs,cost,gross)<=0 or min(fee,net)<0:raise ValueError
    with localcontext()as q:
        q.prec=68
        fee_rate=D(1) if local_fee else rs
        if (net if local_fee else net+fee)!=gross:raise ValueError
        proceeds=net*rs-(fee if local_fee else 0)
        cash=proceeds-cost*rb
        if proceeds<0:raise ValueError
        alt=Fraction(gross)*Fraction(rs)-Fraction(fee)*Fraction(fee_rate)-Fraction(cost)*Fraction(rb)
        if Fraction(cash)!=alt:raise ValueError
        return [price(x) for x in (cost*rb,gross*rs,fee*fee_rate,proceeds,cash)]

def fx(turns):
    import worksheet
    text='\n'.join(turns)
    def halt(t):return out('share','先核清口径，暂停合计。',[t],'请核对单笔成交、汇率和费用的有效凭证。',check='hold')
    # No default currency for an expense. A reporting currency cannot label an asset.
    if has(r'换汇费|税款|卖空|多笔|分批|负数|每百|每100|另一天|隔天|次日|[−-]\s*\d+|[0-9]万|[0-9]千|每股|各自汇率不同|预计|估计|暂估|大约|左右',text):
        return halt('现有资料无法按单一外币、单笔交易和同日扣费核对。')
    from amounts import _FX
    ledger={k:[] for k in ['cost','sale','rb','rs','gross','net','fee']}
    labels={'rb':'买入汇率','rs':'卖出汇率','cost':'买入金额','gross':'卖出总额','sale':'卖出金额','net':'实收','fee':'费用'}
    missing=set()
    for t in turns:
        t=re.sub(r'(?<=\d),(?=\d{3}(?!\d))','',t)
        fix=has(r'更正|改为|改成|纠正|应为|修正|替换|重新确认',t)
        for s in re.split(r'[,。;!?？\n]',t):
            side='rb' if has(buy,s)else 'rs' if has(sell,s)else None
            field=next((k for k,rx in [('fee','手续费|佣金|扣费'),('net','净额|净收|实收|到手|到账'),('gross','成交总额|成交金额|毛额|未扣费'),('cost',buy),('sale',sell)] if has(rx,s)),None)
            rate=has(r'汇率|兑|折算率',s) or (side and not has('手续费|佣金|扣费',s) and has(r'换|折算|那天|当日',s))
            doubtful=worksheet.revocation_status(s)
            if doubtful=='unverified':return halt('请先核实所指凭证是否仍然有效。')
            if doubtful=='revoked' or has('不确定|尚未核实|已取消|有误',s):
                key=side if rate else field
                if not key:return halt('撤回或存疑的凭证对应哪一项尚不明确。')
                ledger[key].clear();missing.add(key)
                if key=='sale' and ledger['gross']:
                    ledger['gross'].clear();missing.discard('sale');missing.add('gross')
                continue
            if side and rate:
                m=re.search(r'(?:汇率|兑|换|折算率?|那天|当日)(?:更正为|修正为|改成|改为|均为|为|是|按|人民币|用|:|\s)*'+npat+r'(?!\s*'+unit+r')',s)
                if not m or has(r'倒数|人民币换|人民币兑|(?:[2-9]|\d\d)'+unit+'(?:换|兑)',s) or len(re.findall(npat,s))!=1:
                    return halt('汇率方向或每单位金额待核，请把成交金额与汇率分开列明。')
                if fix:ledger[side].clear()
                ledger[side].append((D(m[1]),'rate',False));missing.discard(side)
                continue
            matches=list(re.finditer(npat,s))
            if not matches or field is None:continue
            if len(matches)!=1 or (field=='fee' and has('买入|买方|买的',s)):return halt('请区分各项金额和费用所属环节。')
            x=matches[0]
            left=s[:x.start()].upper().rstrip()
            right=s[x.end():].upper().lstrip()
            codes={a.lastgroup for a in _FX.finditer(right) if a.start()==0 or (a.start()==1 and right[0]=='元')}
            codes.update(a.lastgroup for a in _FX.finditer(left) if a.end()==len(left))
            if not codes and right.startswith('元人民币'):codes.add('CNY')
            if len(codes)!=1:
                return halt(labels[field]+'的币种未明确，请按原始凭证单独注明。')
            code=codes.pop()
            same_day=has('当日|当天|同日|同一汇率|卖出日',s)
            if fix:ledger[field].clear()
            ledger[field].append((D(x[1]),code,same_day));missing.discard(field)
    if missing:return halt('、'.join(labels[k] for k in sorted(missing))+'的有效依据已撤回或待核，请补充替换凭证。')
    if any(len({p[:2]for p in rows})>1 for k,rows in ledger.items() if k!='sale'):return halt('同一字段出现不同记录，请先更正。')
    v={k:l[-1][0] for k,l in ledger.items() if l}
    if not {'cost','rb','rs'}<=v.keys()or not ('sale'in v or 'gross' in v):return halt('缺少两端独立汇率或交易金额。')
    currencies={row[1] for k in ('cost','sale','gross','net') for row in ledger[k]}
    if len(currencies)!=1 or 'CNY'in currencies:return halt('买入、卖出与实收的原币口径不同或未核清。')
    iso=currencies.pop()
    sales={row[0]for row in ledger['sale']}
    if 'gross'in v:sales.add(v['gross'])
    if 'net'in v:sales.add(v['net'])
    if len(sales)>1 and not ({'net','gross','fee'}<=v.keys() and sales=={v['net'],v['gross']}):
        return halt('卖出记录出现 '+' 和 '.join(map(str,sorted(sales,reverse=True)))+' '+iso+'。请先确认哪项是成交总额、哪项是实收，并核对扣费凭证。不能直接用差数推定手续费。')
    fee_code=ledger['fee'][-1][1] if 'fee' in v else None
    if fee_code and fee_code not in (iso,'CNY'):return halt('费用使用第三种币种，未核实单独换算凭证。')
    if ('fee'in v and not ('gross'in v and ledger['fee'][-1][2])) or ('net'in v and 'gross'not in v):
        return halt('费用归属、成交总额或换算日期仍需确认。')
    if has(r'(手续费|佣金).{0,6}(待核|未知|另计|未确定|没查到|未提供|不明)',text) or (has('佣金|手续费',text) and 'fee' not in v and not has('无佣金|无手续费|没有手续费',text)):
        return halt('费用或币种尚未核实。')
    local_fee=fee_code=='CNY'
    c=v['cost'];a=v['rb'];b=v['rs'];g=v.get('gross',v.get('sale'));f=v.get('fee',D('0'));n=v.get('net',g if local_fee else g-f)
    try:cb,gs,ff,ns,x=verify_fx(c,g,f,n,a,b,local_fee=local_fee)
    except (ValueError,ArithmeticError):return halt('成交总额、费用和实收不能勾稽，或汇率无效。')
    lines=[f'买入　{c} {iso} × {a} = {cb} 元',f'卖出　{g} {iso} × {b} = {gs} 元']
    if local_fee:lines.extend([f'卖出日另付人民币费用 {ff} 元，不再换汇。',f'扣费后折合 {ns} 元，费用只扣一次。'])
    elif 'fee'in v:lines.extend([f'同日费用　{f} {iso} × {b} = {ff} 元',f'扣费后　{n} {iso} × {b} = {ns} 元，不能再扣。'])
    lines.append(f'按未舍入数字复算，{ns} − {cb} ≈ {x} 元。各项展示到分，仅供家庭记账，未计算税款。')
    title='计入已列费用后的差额' if 'fee'in v else '暂未计费用的差额'
    return out('share',f'{title}为 {x} 元人民币。',lines,'核对买卖两天的换算凭证，再确认是否还有其他费用。',check='decimal-fraction',amount=x,units=dict(trade=iso,fee=fee_code,report='CNY'))


def education(turns,cat):
    t='\n'.join(turns)
    semesters={'秋天':'秋季','春天':'春季','夏天':'夏季','冬天':'冬季'}
    terms=[]
    for sentence in re.split(r'[，,。；;\n]',t):
        for yy,ss in re.findall(r'((?:19|20)\d\d)年?\s*([春夏秋冬](?:季|天|学期)?)',sentence):
            tag=yy+'年'+semesters.get(ss,ss)
            terms.append(('退款到账' if has('退|返还',sentence) else '原费用',tag))
    lines=['学生的账单与每位实际付款人的转账凭证分开登记。写明各自支付额，合计后与学校入账核对。',
        '退款单独记录收取人、实际到账时间和对应原账单编号。核清关联后再冲回，不要按账单抬头推定由谁承担。']
    if terms:
        lines.insert(0,'，'.join(k+'记在'+v for k,v in terms)+'。按原账单编号关联，其他学期另放。')
    if not has('退款|退过|退了|退回|退款单|返还|退费',t):
        return out('us-education','账单抬头、受教育者和各方出资分别登记。',lines[:1],'请核对各笔实际出资能否与学校入账逐笔匹配。')
    more={}
    if has('出处|原文|查到|材料里|资料里|来源|依据|引用|哪一段|法源',turns[-1]):
        lines=['付款与退款情况来自你的描述，还没有核对家庭原件。上述分栏和关联是整理建议。']+lines
        k='REG-FOREIGN-2'
        src=cat.origins['us'].get(k,{})
        if has('美国|美国籍|赴美|在美|美国税|\\busa?\\b',t) and src.get('sha256')==BOOK and BOOK in cat.docs and src.get('use')=='training_only':
            lines.append('本机仅能旁证学生与实际付款人可能不同。培训示例开头为 “Carol paid Gary’s tuition directly to the university.” 不能据此认定谁有资格，也不能核实这笔退款。')
            more=dict(refs=[dict(kind='培训示例',label=src['title'],where='Education Credits，PDF 第 242 页，Carol 与 Gary 示例',period='仅作 '+src['edition']+' 版示例定位')],document=BOOK)
        lines.append('尚未核实对应年度的申报说明及退款规则。请先对照该年的学校明细和退款通知。')
    return out('us-education','把学费和退款按原账单配对。',lines,'请先核对退款冲的是哪张账单，最后退给了谁。',**more)
# Offline, position checked only for this immutable training reference, never used for filing.
BOOK='85d627de33310ee10e5cc0fc1ea855cfcaf6559c4f085b77854db45c3c5c49fa'
def bank(turns):
    t='\n'.join(turns);now=turns[-1]
    fields=next((v for v in ('住址','地址','居住地','税务居民身份','通讯地址','自证表')if v in t),'资料')
    receipt=has('received|签收|收件|收悉|收到表|已收|已提交|交过|回执',t)and not has('未收|没收|没有收|未曾交|未提交',t)
    if has('拟|起草|帮.*写|措辞|草稿|怎么问|写封|写几句|写两句',now):
        q='您好，想请您核实此前提交的'+fields+'资料是否已通过审核。' if receipt else '您好，请问目前需要我更新哪些'+fields+'资料？'
        return out('selfcert','询问稿 · 未发送',[q+'烦请告知本次通知还缺哪些材料、办理期限及安全的提交渠道，谢谢。'],draft=True)
    if has('点|链接|验证码|密码|口令|登录|代办|替我|帮我办|代填|证件号',now):
        return out('selfcert','我不能替你登录、打开链接或代填身份信息。',['不要回复验证码、密码或完整证件号码。先停用来信中的链接。'],'请自行打开银行官方应用，或拨打卡背已核实的官方电话确认真伪和待办。')
    return out('selfcert','收到材料不等于更新办结。' if receipt else '先确认最新通知的真实性和具体要求。',
        ['旧回执只说明曾经收件，无法证明审核通过。' if receipt else '把上次提交记录与这次通知的日期、字段逐项核对。','请勿忽略新通知。用独立核实的银行官方渠道确认'+fields+'信息是否仍需更新。'],'请查本次缺哪一项、截止日期和最终确认方式。')
def notice(turns):
    t='\n'.join(turns);now=turns[-1]
    org=has('公司|企业|合伙|单位|组织',t)
    items=['查正式收件主体、签发机关及通知编号。','取完整原件和送达证明，核对日期、回复期限、计算起点及提交方式。','查签署人的职务、书面授权范围和有效期，未经核实先不签署。']
    if org and has('清单|交接|只看|只整理|只要|只给|单独|留一份|转交',now) and has('企业|公司|单位|合伙',now):
        return out('us-practice','公司通知待核清单',['将通知抬头与公司登记名称逐字比对。']+items+['由指定经办人核对办理渠道，提交后保存回执。'],share=True)
    if org and has('个人|本人|我自己|写我',t):
        items.insert(0,'个人与公司分别建档，分别核实谁有权回复。朋友口头同意、转发件本身都不能证实公司签字权或正式送达日。')
    return out('us-practice','先取完整通知，暂不代签。',items,'尽快通过独立核实的签发机关渠道查原件，避免只凭转述倒推截止日。')
def employment(turns):
    t='\n'.join(turns)
    if has('养老金|退休金|年金',t) and not has('房租|租房',t):
        match=re.search(r'((?:19|20)\d{2}年(?:\d{1,2}月)?)(?:才)?(?:收|拿|寄到)',t)
        return out('us-benefits','按信上列出的每个给付期间分行。',[(match[1]+'请注明是收信还是收款，收件日期' if match else '收信日期单列，收件日期')+'不能替代养老金的归属年度。','每行列明起止日期、给付机构、总额、已扣款、实际到账日及银行入账，另标跨年补发。'],'请先确认信上各段的起止日期。')
    lines=['工资按月配对工资单与银行入账，列明币种、应发、扣款和实收。','住房单独核对签约人、实际付款人及是否报销。签合同不代表实际付款。']
    count=r'([首头一二三四五六七八九十两\d]{1,2})(?:个)?月'
    payments=[]
    for s in re.split('[,。;\\n]',t):
        m=re.search(count,s)
        if not m:continue
        party='本人' if has('自付|自己付|本人出|我自己|我付的|个人付|自行承担|我支付',s) else '雇主' if has('公司|雇主|单位',s) else None
        n=num(m[1])
        if has(r'第[二三四五六七八九十两2-9]+个?月|并未|没有|不是|没付',s):
            payments=[];break
        if party and 0<n<=120:payments.append((n,party))
    if len(payments)>=3 and sum(n for n,_ in payments[1:])==payments[0][0]:
        start=1
        for n,party in payments[1:]:
            lines.append('第'+str(start)+('' if n==1 else '至'+str(start+n-1))+'个月由'+party+'承担，请核对'+('本人转账记录及收租回单。' if party=='本人' else '公司付款凭证和工资福利明细。'))
            start+=n
    elif len(payments)==1:
        lines.append('目前所述为'+payments[0][1]+'支付 '+str(payments[0][0])+' 个月，待逐月核实。')
    else:lines.append('请按月份核对本人转账和雇主付款，期间未对齐前不合并。')
    return out('us-housing','把工资与租金分成两张清单。',lines,'用租约、转账和报销记录逐月核对，不要把报销重复记为房租。')
def enrich(turns,catalog,draft):
    if draft['state']=='范围外':return draft
    turns=[normal(t) for t in turns]
    now=turns[-1];t='\n'.join(turns);a=None
    if now in ('使用帮助','帮助','怎么用','能做什么','如何保存','如何导出'):
        a=out('help','个人版无需登录，可直接输入脱敏文字。',['咨询由工作区所选模型完成，远程模型可能接收必要文本。请只使用脱敏资料。不启用网搜、向量库或代办。','同一件事可在原会话更正。换人或换事项，请点 New session。退出后在左侧选回原会话。','输入「核对资料版本」可查看随包数据。输入「导出本次完整核对记录」会保存当前分支问答，包含你的原话。','看到标注可单独保存的清单时，可输入「仅导出上一条清单」。文件留在本机，不自动发送。'])
    elif now in ('核对资料版本','资料版本','数据版本'):
        r=catalog.receipt
        a=out('inventory','当前随包资料已核对指纹。',[f"本机目录有 {len(catalog.index['assets'])} 条记录、{len(catalog.index['topics'])} 个主题、{len(catalog.docs)} 份原件。",'资料版本 '+catalog.pin[:16]+'。资料条目与已签发意见分开管理。原件可定位也不等于适用于你的年度。'])
    elif has('银行|开户行|金融机构|bank',t)and (has('密码|验证码|链接|代填|拟|起草|帮.*写',now) or (has('住址|地址|received|催|来信|更新资料|收件',t) and not has('反洗钱|aml|犯罪|联名|配偶',t))):
        a=bank(turns)
    elif has('通知|催告|送达|来函',t) and has('签|转发|收件人|回复|回信|期限|抬头|授权|机关',t)and not has('银行',t):a=notice(turns)
    elif has('学费|助学|tuition|教育费|学期',t) and has('付款|记账|退|账单|凑|材料|分开|整理|出处',t) and not has('退税|税额',now):
        a=education(turns,catalog)
    elif (has('房租|租金|租房',t) and has('工资|雇主|薪金|公司替|公司付',t)) or (has('养老金|退休金|年金',t) and has('信|年度|归属|清单',t)):
        a=employment(turns)
    elif has(buy,t)and has(sell,t)and has('人民币|cny',t) and has('汇率|\\d(?:\\s*)(?:'+unit+')(?:兑|换)|折算',t):
        a=fx(turns)
    elif has('出差|酒店|行程|退房|登机|往返|实际抵达|出入境|改签',t) and not has('税法|协定|法定|税收居民|税务居民',now):
        a=itinerary(turns)
    if not a:return draft
    key=a.pop('key')
    refs=a.pop('refs',[])
    trace={'handler':key,'engine':catalog.pin[:16]}
    if key in catalog.title:
        import consult
        _,places,years,rank,_,_=consult.interpret(turns,catalog)
        info,view,proof=catalog.review([key],places,years,len(turns),rank)
        trace.update(proof,periods=years,places=places)
        subjects=info['work']
    else:subjects=[]
    for field in ('check','dates','share','document','draft','units'):
        if field in a:trace[field]=a[field]
    if has('一句话|只问一|只说下一步',now) and not a.get('check'):
        a['headline']=a['next'] or a['headline'];a['lines']=[];a['next']='';refs=[]
        trace.pop('share',None);trace.pop('document',None)
    return dict(**a,sources=refs,state='核对中',subjects=subjects,trace=trace)

