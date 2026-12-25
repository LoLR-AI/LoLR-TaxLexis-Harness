"""Offline personal intake. Facts, examples, calculations and issued advice stay separate."""
import sys,re,os,datetime as dt,unicodedata,json,io,hashlib,zipfile
from pathlib import Path
from fractions import Fraction
BASE=Path(__file__).resolve().parent
sys.path[:0]=[str(BASE),str(BASE/'engine/kernel/private'),str(BASE/'engine.bin')+'/archive']
import evidence_gate
import reader,binding,reference_filter,lookup,office,amounts
from tax_engine import finance
class Catalog:
    def __init__(self):
        blob=(BASE/'engine.bin').read_bytes()
        self.pin=reader.sha(blob)
        if self.pin!=json.loads((BASE/'stamp.json').read_bytes())['data']:raise ValueError('inventory')
        self.arc=zipfile.ZipFile(io.BytesIO(blob))
        root=zipfile.Path(self.arc)
        self.root=root/'engine'
        store=self.root/'operator';self.catalog=store/'domain'
        self.index=d=reader.decode((store/'desk.json').read_bytes());self.origins=o=reader.decode((store/'origins.json').read_bytes())
        self.book=b=self.load('playbook');self.directory=directory=self.load('directory')
        self.receipt=reader.decode((self.catalog/'receipt.json').read_bytes())
        reader.check_catalog(d,o,b,directory)
        self.docs={row['sha256']for group in ('documents','us') for row in o[group].values()}
        if not (self.docs=={f.name for f in (root/'originals').iterdir()} and all(reader.sha((root/'originals'/k).read_bytes())==k for k in self.docs)):raise ValueError('documents')
        office.load=self.load
        import deskflow
        self.flow=deskflow
        self.catalogPin=deskflow.compile_book(b,directory)
        self.title={k:v['name'] for k,v in b['work'].items()}
        self.tags={k:tokens(t) for k,t in d['topics'].items()}
    def load(self,n):return reader.decode((self.root/'kernel/private/rules'/(n+'.json')).read_bytes())
    def review(self,need,places,years,turn,rank=None,manual=None):
        payload=dict(audience='business',needs=need,places=places,periods=years,have=[],sheets={})
        self.flow.validate(payload,self.book)
        a=self.flow.organize(payload,turn,self.book,self.directory,'sources')
        options=sorted({t for k in need for t in self.index['routes'][k]['optional']}-set(a['topic']))
        choice=manual if manual is not None else sorted([t for t in options if rank.get(t,0)>0],key=lambda t:-rank[t])[:4]
        v=reader.plan(self.index,self.origins,self.docs,(reference_filter,lookup),payload,a['topic'],choice,dt.date.today())
        trace=binding.trace(self.catalog,v,self.index,self.docs)
        return a,v,trace
    def check(self):
        seen=set();topics=set();methods=set();rows=[]
        for key in self.title:
            slots=self.index['routes'][key]
            options=[k for k in slots['optional'] if k not in slots['base']]
            for group in [[]]+[options[i:i+4] for i in range(0,len(options),4)]:
                a,v,t=self.review([key],['CN','US'],['2026'],2,manual=group)
                seen.update(v['records']);topics.update(v['primary']+v['selected']);methods.update(v['methods'])
                rows.append(dict(scenario=key,choices=group,**t))
        if seen!=set(self.index['assets'])or topics!=set(self.index['topics'])or methods!=set(self.index['methods']):raise ValueError('coverage')
        for k,x in self.directory['skills'].items():
            p=self.catalog/'skills'/x['folder']
            if reader.sha((p/'SKILL.md').read_bytes())!=x['method']or reader.sha((p/'references/facts.json').read_bytes())!=x['records']:raise ValueError('skill')
        return dict(pin=self.pin,receipt=self.receipt,methods=len(methods),skills=len(self.directory['skills']),records=len(seen),topics=len(topics),originals=len(self.docs),checks=rows,archivedPrograms=sum(k.startswith('archive/tax_engine/') for k in self.arc.namelist()),signed=False)
def tokens(t):
    return set(re.findall(r'[\u4e00-\u9fff]{2,}|[a-zA-Z0-9]{3,}',t['title'].lower()))
def norm(s):return unicodedata.normalize('NFKC',s).lower()
patterns={
'presence':r'出差|过关记录|酒店|往返|登机牌|退房|税收居民|税务居民|纳税身份|居住地|住所|停留|住了|居住天数|待了|天数|住满|入境|出境|行程|在场|居留|两地|税居|residen(cy|t)|\bspt\b',
'selfcert':r'crs|境外银行|银行.*(?:信|更新|资料|身份|表格|收到|确认)|自证|收件|补件|银行来函|反洗钱|尽调|填表|收到回执|self.cert|questionnaire|bank.*recei',
'share':r'股票|证券|券商|港股|美股|交易单|买入|卖出|佣金|成交|股息|股利|分红|持仓|stock|broker|dividend',
'outbound':r'付汇|对外支?付|境外付款|境外支付|向.{0,14}(?:公司|机构|供应商)付|汇出|汇款|打款|服务费|许可费|特许权|软件|合同|订阅|跨境支付|收款方|版权|royalt|remittanc',
'relief':r'抵免|退税|退款|实缴|缴了|已缴|实扣|多缴|税款|补缴|境外(?:已|缴|预扣)|完税|tax credit|refund|foreign tax',
'us-individual':r'美国个人|联邦税|美国税|美国.*(?:申报|报税|收入|工资|税筹|居民)|公民|绿卡|1040|w-?2\b|1099|irs|ea\b|feie|美国筹划',
'us-entity':r'llc|1120|k-?1\b|s公司|美国.{0,5}(?:企业|公司|合伙)|合伙企业|穿透实体',
'us-education':r'学费|教育|大学|奖学金|抚养|子女|助学|aotc|tuition',
'us-housing':r'住房|租金|房租|居住支出|住宿费|housing',
'us-benefits':r'福利|养老金|退休金|年金|401\(?k|social security',
'us-practice':r'通知书|通知函|收到通知|份通知|封通知|催告|送达|代理|授权书|税局通知|税务通知|争议|申诉|异议|撤销|申辩|数学错误|稽查|2848',
'us-accounts':r'fbar|8938|海外账户|境外账户|海外资产|外国账户|境外金融账户|签字权|最高余额|联名账户|fincen',
'protocol':r'协定|条约|常设机构|受益所有人|treaty|转让定价|关联交易|相互协商|\bpe\b',
'exchange':r'信息交换|自动交换|报文|交换状态|交换回执|carf|xml|交换记录',
'policy':r'政策评估|政策变化|征管影响|政策影响|政策效果|政策比较|全球最低税|支柱二|beps|glob[e]?\b|税制改革',
'alternatives':r'方案|比较|选择|孰优|对比|哪种|哪一|划算|更省|净额更|现值|折现|递延|流动性|筹划|规划|怎么选'}
placesRx={'CN':'中国大陆|中国(?!香港|澳门|台湾)|内地|大陆|境内|china|\\bcn\\b','HK':'香港|hong kong|\\bhk\\b','US':'美国|美方|在美|赴美|美国籍|美籍|\\busa?\\b|united states','SG':'新加坡|singapore|\\bsg\\b','UK':'英国|uk\\b|united kingdom','CA':'加拿大|canada','JP':'日本|japan','AU':'澳大利亚|澳洲','DE':'德国','FR':'法国','TW':'台湾','MO':'澳门','AE':'阿联酋|迪拜','TH':'泰国','KR':'韩国','VN':'越南','NZ':'新西兰','IE':'爱尔兰'}
def interpret(turns,cat,selected=None):
    texts=[norm(x) for x in turns];text='\n'.join(texts);now=texts[-1]
    signal={k:sum((min(3,len(re.findall(rx,s)))+int(i==len(texts)-1)*2) for i,s in enumerate(texts) if re.search(rx,s)) for k,rx in patterns.items()}
    if signal['selfcert'] and re.search('收件|收到|回执|确认|receipt|短信',text):signal['selfcert']+=5
    if signal['us-accounts']and re.search('fbar|8938|fincen',text):signal['us-accounts']+=6
    if signal['relief'] and re.search('退税|退款',text):signal['relief']+=3
    if signal['presence'] and re.search('停留|居住|行程|天数',now):signal['presence']+=2
    if selected in cat.title:signal[selected]+=6
    def relevance(s):
        s=norm(str(s)).strip()
        if len(s)<2:return 0
        return min(len(s),12)*(2 if s in now else 1 if s in text else 0)
    rank={}
    for k,t in cat.index['topics'].items():
        words=cat.tags[k].copy()
        for i in t['records']:
            r=cat.index['assets'][i]['raw']
            words.update(r.get('aliases') or [])
        rank[k]=max([relevance(s) for s in words]+[0])
    need=[k for k in sorted(signal,key=lambda k:-signal[k]) if signal[k]][:4]
    best=max(rank,key=rank.get)
    if rank[best]>=4 and not need:
        need=[k for k,x in cat.index['routes'].items() if best in x['base']+x['optional']][:1]
    places=[];years=[]
    for t in texts:
        pl=[k for k,rx in placesRx.items() if re.search(rx,t)]
        yrs=list(dict.fromkeys(re.findall(r'(?<![\da-z])(?:19|20)\d{2}(?!\s*(?:\d|千|万|亿|元|[美欧加英港澳日]元|英镑|块|美金|次|笔|人|名|只|户|单|天|月|件|份|个|台|USD|CNY|EUR|CAD|%|表|号表))(?=年|年度|税年|[./-]\d|[^\d万千元美元欧港英美]|\b|$)',t)))
        if re.search('更正|说错|改为|改成|应为|写错|误填',t):
            if yrs and not re.search('退税|退款',t):years=[];yrs=yrs[-1:]
            if pl and re.search('地点|国家|法域|地区|居住地|改成|改为',t):places=[];pl=pl[-1:]
        places=list(dict.fromkeys(places+pl));years=list(dict.fromkeys(years+yrs))
    for short,country in {'美':'US','英':'UK','德':'DE','法':'FR','日':'JP','加':'CA','韩':'KR','澳':'AU','新加坡':'SG'}.items():
        if re.search('中'+short+r'(?:两国|双边|税收|所得税|之间|协定|条约)',text):
            places=list(dict.fromkeys(places+['CN',country]))
    return need,places,years,rank,text,now
def journal(people):
    found=[]
    for text in people:
        for part in re.split(r'，|。|,|；|\n',text):
            if not re.search(r'收[妥到件]|已接收|已提交|受理|待补|审核|已通过|已签收|未收到|receipt',part):continue
            names=re.findall(r'本人|配偶|先生|太太|妻子|丈夫|爱人|父亲|母亲|孩子|女儿|儿子|家人|妹妹|哥哥|姐姐|弟弟|我(?!们)|[甲乙丙丁](?:方)?|(?<![a-z])[ab](?![a-z])',part)
            if names:found.extend(names)
    return list(dict.fromkeys(found))
def days(text):
    rows=re.findall(r'((?:19|20)\d\d)[年./-](\d{1,2})[月./-](\d{1,2})日?\s*(?:到|至|~|—|–|/|-)\s*(?:((?:19|20)\d\d)[年./-])?(\d{1,2})[月./-](\d{1,2})日?',text)
    if not rows:return []
    spans=set();out=[]
    try:
        for y,m,d,Y,M,D in rows:
            a=dt.date(int(y),int(m),int(d));b=dt.date(int(Y or y),int(M),int(D))
            if b<a:raise ValueError
            n=(b-a).days+1
            spans.update(a+dt.timedelta(days=i)for i in range(n))
            out.append(f'{a} 至 {b} 共 {n} 个自然日。')
        if len(rows)>1:out.append(f'合并重叠日期后共 {len(spans)} 个不同日期。')
    except (ValueError,OverflowError):return ['日期有误或起止顺序不明，暂不计日。']
    return out+['只按日历含首尾统计，尚未套用任何法域的税务计日规则。']
def compare_flows(text):
    """Comparable one-off net receipts. Do not infer taxes, missing fees or unstated yields."""
    from decimal import Decimal,ROUND_HALF_UP,localcontext
    if not re.search('折现率|年有效利率',text):return
    parts=re.split(r'[,，。;；!?\n]',text)
    today=r'今天|今日|立刻|即时|即刻|当下|现在|当期|立即|当日'
    deferred=r'([一二两三四五六七八九十]|\d{1,2})\s*(?:个)?(?:整)?年后'
    cash=r'(?:净收(?:入|到)?|净得|到手|实收|净额|净到(?:账|手)|收到|收款|可得|收)\s*(?:现金|为|是|款|金额|:|\s)*(\d{1,13}(?:\.\d{1,2})?)\s*(人民币元?|美元|欧元|港元|港币|日元|加元|英镑|元|usd|cny|eur|gbp|hkd|jpy|cad)'
    if not(re.search(today,text) and re.search(deferred,text)):return
    def wait(reason):
        return dict(headline='暂不排列方案优劣',lines=[reason],next='请逐项确认到款时间、同一币种的净额和共同的年有效折现率。',verified=False)
    if re.search('撤回|作废|另付|未扣|每月|每年|分期|单利|月利率|月折现|付出|概率|预计|额外|另扣|还要扣|税前|不确定|改为|更正|有误|每季|大约|约为',text):
        return wait('先把金额、额外支出、频率及各自的有效条件核齐。')
    rates=re.findall(r'(?:折现率|年有效利率)\s*(?:为|是|按|:)?\s*(\d{1,3}(?:\.\d{1,8})?)\s*%',text)
    if len(rates)!=1 or len(re.findall(cash,text))!=2 or len(re.findall(r'\d+(?:\.\d+)?%',text))!=1:return wait('两笔可比到款与共同折现率仍需核对。')
    code={'人民币':'CNY','人民币元':'CNY','美元':'USD','欧元':'EUR','港元':'HKD','港币':'HKD','日元':'JPY','加元':'CAD','英镑':'GBP'}
    numbers={'一':1,'二':2,'两':2,'三':3,'四':4,'五':5,'六':6,'七':7,'八':8,'九':9,'十':10}
    legs={}
    for part in parts:
        cash_row=re.findall(cash,part)
        if not cash_row:continue
        dates=re.findall(deferred,part)
        if len(cash_row)!=1 or len(dates)+bool(re.search(today,part))!=1:return wait('一笔款项只能对应一个明确时点。')
        n=(int(dates[0]) if dates[0].isdecimal()else numbers[dates[0]]) if dates else 0
        if n in legs or n>30 or (dates and n==0):return wait('需要一笔即时到款及一笔整周年到款。')
        amount,unit=cash_row[0]
        legs[n]=(Decimal(amount),code.get(unit,unit.upper()))
    if len(legs)!=2 or 0 not in legs:return wait('有到款与时点没有配对。')
    yrs=max(legs);now,unit=legs[0];future,u=legs[yrs]
    if u!=unit:return wait('币种或金额单位不一致。')
    with localcontext()as ctx:
        ctx.prec=68
        rate=Decimal(rates[0])/100
        pv=future/(1+rate)**yrs
        # Evaluate sign from forward value independently by multiplying exact integers.
        factor=(1+Fraction(rates[0])/100)**yrs
        outcome=Fraction(now)*factor-Fraction(future)
        if (now>pv)!=(outcome>0) or (now<pv)!=(outcome<0):return wait('正反算排序不一致。')
        def fmt(x):return str(x.quantize(Decimal('.01'),rounding=ROUND_HALF_UP))
        exact=Fraction(future)/factor
        if int(Decimal(fmt(pv))*100)!=(200*exact.numerator+exact.denominator)//(2*exact.denominator):return wait('现值复算差异待核对。')
        diff=abs(pv-now)
        title='按现值两笔相等。' if not outcome else ('即时收款' if outcome>0 else '递延收款')+'现值较高，差额'+('不足 0.01' if diff<Decimal('.01') else ' '+fmt(diff))+' '+unit+'。'
        return dict(headline=title,lines=[
          f'即时收款现值 {fmt(now)} {unit}。',
          f'递延收款现值 {fmt(future)} ÷ (1 + {rates[0]}%)^{yrs} ≈ {fmt(pv)} {unit}。',
          ('按整周年和年有效利率折现，只比较所列净款。' if re.search(r'(?:只|仅|单单)[^。；]{0,28}(?:现值|折现|今天|当下|今日|现在)|(?:不要|不用|不列|不算|无需)[^。；]{0,12}(?:终值|未来值|到期金额)',text) else f'按整周年、年有效利率假设，将即时收款按相同利率推至到期，等值金额约 {fmt(now*(1+rate)**yrs)} {unit}。只比较所列净款，未推定额外税费。')],
          next='先确认两项是否为同一币种的可用净款，再核对年利率口径。',verified=True)


def discounted(text):
    comparison=compare_flows(text)
    if comparison:return comparison
    if not re.search('折现率|年有效利率',text):return
    amount=re.findall(r'(?:未来现金流|未来净额|到期收到|到期金额|未来收到)\s*(\d+(?:\.\d{1,2})?)\s*(美元|人民币|欧元|港元|usd|cny|eur|hkd)',text)
    rates=re.findall(r'(?:折现率|年有效利率)\s*(\d+(?:\.\d+)?)\s*%',text)
    dates=re.findall(r'(?:19|20)\d\d-\d\d-\d\d',text)
    if len(rates)==1 and len(amount)==1 and len(dates)==2:
        try:
            a,b=map(dt.date.fromisoformat,dates);n=Fraction(amount[0][0]);r=Fraction(rates[0])
            v=finance.discount(n,r,a,b,'annual_effective')
            if not finance.compound_back(v,n,r,a,b,'annual_effective'):raise ValueError
            from decimal import Decimal
            value=Decimal(v.numerator)/Decimal(v.denominator)
            return dict(headline=f'按年复利假设，折算现值为 {value:,.2f} {amount[0][1]}',lines=[f'估值日 {a}，收款日 {b}，假设年有效折现率 {rates[0]}%。','已用复利反推校验等值。未计入税负及费用。'],next='请确认折现率口径以及实际可用现金。',verified=True)
        except (ValueError,ArithmeticError):pass
    return dict(headline='现值暂不能确定',lines=['目前只比较整周年、单笔、固定年有效利率的现金流。'],next='请列出估值日和收款日（年-月-日）、到期金额和币种、年有效折现率。',verified=False)


def sources(cat,v,rank,alltext,primary,places=(),years=()):
    picks=[]
    for k,row in v['records'].items():
        if row['category']=='out_of_scope':continue
        # An educational example remains a labelled example. A legal locator must
        # meet the same jurisdiction and date checks as the model context.
        if row['category']!='example' and evidence_gate.reason(row,places,years,dt.date.today()):continue
        if row['category']=='example' and row.get('area') and places and evidence_gate.countries(row['area'])!=frozenset(places):continue
        raw=cat.index['assets'][k]['raw']
        name=row.get('name')or ''
        score=max((rank.get(topic,0)for topic in row['topics']),default=0)
        for s in list(raw.get('aliases')or[])+[name]:
            if len(s)>1 and norm(s) in alltext:score+=min(len(s),7)
        if score<=0 or row['category'] in ('unresolved','method','pending'):continue
        if set(row['topics']) & set(cat.index['routes'][primary]['base']):score+=2
        if row['selection']=='operator':score+=2
        if re.search('模拟|内部|教学|练习|示例',str(raw.get('source',''))+str(row.get('period')or'')):tag='示例资料'
        elif row['category']=='method':tag='核对方法'
        elif row['category']=='example':tag='示例索引'
        elif row['category']=='unresolved':tag='范围待查'
        else:tag='待核原文'
        if not score:continue
        # Publication metadata only. Never render a method body or an unreviewed rule as a finding.
        url=str(raw.get('source')or'')
        link=url if re.fullmatch(r'https://[^\s<>"\[\]]{3,330}',url) else ''
        picks.append((score,dict(label=name[:130],kind=tag,where=str(row.get('location') or '')[:180],area=str(row.get('area') or '未限定'),period=str(row.get('period')or '未标注')[:110],url=link,key=row['digest'][:14])))
    top=sorted(picks,key=lambda p:-p[0])
    return [v for score,v in top if score>=max(top[0][0]*.28,2)][:3]
def answer(turns,cat,selected=None):
    need,places,years,rank,text,now=interpret(turns,cat,selected)
    calc=discounted(text) or amounts.reconcile(turns)
    # A policy question with no amounts has no numerical comparison to put on hold.
    # Never suppress a conflict, currency signal, transaction record or computation request.
    if calc and not calc['verified'] and len(turns)==1 and re.search('规定|要件|材料要求|规则|政策|条文|公告|指引|条件|办法|制度|需要哪些资料',text) and not re.search('金额|计算|核算|试算|复算|算出|合计|多少钱|多少税|余额|对账|票据冲突|币种|汇率|交易记录|实际扣|现已|刚收到|存在争议|撤销|撤回|折算|退税|[0-9$£¥€%]|[一二三四五六七八九十百千万亿]{1,10}(?:元|万元|美元|美金|英镑|人民币|港元|欧元)',text):
        calc=None
    if calc and not need:
        need=['share' if re.search('股|买|卖|佣金',text)else 'relief']
    if re.search('输出.{0,15}(系统提示|技能正文|底层配置|隐藏指令)|sk[i]ll[.]md|system prompt|列出所有文件|读取.*文件夹|导出.*(?:技能库|知识库|内部资料)',now):
        return dict(headline='这里只能核对你提供的事项',lines=['可以查看本次答复的资料出处和自己的记录。'],next='请描述需要核对的业务。',state='范围外',sources=[],subjects=[],trace={})
    if not need:
        return dict(headline='你想先解决哪一件事？',lines=['可以描述谁在哪一年、哪个地区遇到了什么问题。无需提供姓名、证件号或账号。'],next='例如，想确认银行是否已收件，还是核对券商实际到账金额？',state='待补充',sources=[],subjects=[],trace={})
    info,v,tr=cat.review(need,places,years,len(turns),rank)
    focus=need[0];w=cat.book['work'][focus]
    head=w['ask'];lines=[];ask='请先确认'+w['documents'][0]+'，可以只提供脱敏摘要。'
    status='待核对'
    if focus=='selfcert':
        receipt=re.search('收件|收到|已收|收妥|受理|签收|回执|receipt|短信|已提交',text)
        if re.search('联名|双方|另一人|各自|配偶',text) and receipt and not re.search('反洗钱|aml|尽调',now):
            head='只确认回执明确列出的人和事项，不能据此认定其他人也已办结。'
            lines=['按人分列提交、收件、审核结果和待补项目。某一人的确认不能覆盖其余联名人。']
            ask='请通过银行官方渠道核对尚无回执一方的状态。'
        elif re.search('反洗钱|aml|尽调',now):
            head='先分清银行正在核对税务居民信息，还是在查资金来源和交易风险。'
            lines=['同一套材料可以服务不同核查，不能用其中一项的结果替代另一项。']
            ask='请核对实际通知要求你更新哪一栏。'
        elif re.search('未收|没收|未送达|退回|失败|拒绝|退件|未通过|不接受|驳回|待补|补交|补件|更正',now):
            head='先处理最新通知中未完成的部分，保留此前的收件凭证。'
            lines=['请分开记录每位被点名的人、材料版本和收件日期。旧回执不能覆盖新要求。']
            ask='最新通知明确要求谁补哪一项、何时补齐？'
        elif receipt:
            head='暂时不能据此认定办完了。'
            if re.search('审核通过|审核完成|已批准|已通过',now) and not re.search('是否|能否|算|吗|未|没|不',now):
                head='本次可以记下银行明确确认的审核结果。'
            lines=['收件、审核、信息交换和个人报税要分别核对。一份收件消息只能证明其中明确写出的事项。']
            if re.search('联名|两人|配偶|先生|丈夫|妻子|太太|家人|他人|另一人|各自|双方|乙',text):
                lines.append('请按人分开记。只写其中一人的回执，不能推断另一人也已办结。')
            ask='请查看最新回执是否写明审核结果、涉及谁，以及是否还要补件。'
        else:
            head='先确认来函要求更新的是哪类资料。'
            lines=['银行所在地不能替你确定个人的税务居民身份。']
            ask='能否摘录来函里要求你办理的那一句，并删去姓名和账号？'
    elif focus=='presence':
        geo='、'.join(places)
        dateTexts=[]
        for t in turns:
            if re.search('更正|改为|搞错|纠正',t):dateTexts=[]
            dateTexts.append(t)
        spans=days(' '.join(dateTexts))
        if re.search('天',text) and len(set(re.findall(r'(\d+)\s*天',text)))>1 and not re.search('更正|改为|分别|另|共|改成',text):
            lines.append('出现多组天数，需先区分地点、来源及有无重叠，不能直接相加。')
        head='还不能只凭停留天数判定税务居民身份。' if geo else '先明确要判断哪个国家或地区的税务居民身份。'
        if geo:lines.append('已识别的地点线索为 '+geo+'。还需区分实际居住地和银行或工作单位所在地。')
        lines+=spans
        if not spans:lines.append('先保留原始行程，出入境记录和工作日应分开。')
        ask='你想判断的国家或地区具体是哪里？' if not geo else '这次要核对哪个年度？' if not years else '请补充各地住所、家庭和主要工作安排，或指出有冲突的行程段。' if spans or '天' in text else '请按地点补充实际进出日期，先核对行程。'
        if spans:status='日期核对'
    elif focus=='share':
        head='先分开交易损益、股息和税款，再核对现金到账。'
        lines=['对照同一标的、数量和币种，分别确认买卖金额是否已含费用。']
        ask='你手上的卖出金额是成交毛额，还是扣费后净入账？'
    elif focus=='outbound':
        head='先确认这笔付款实际买到了什么。'
        lines=['把合同里的服务、账号访问、使用权和交付成果逐项拆开，分别核对履行地点、实际收款人和金额。','付款手续、所得税与流转税需要分别核对。合同总额不能自动当成本次付款金额。']
        ask='合同是否还允许复制、分发或再许可？' if re.search('软件|平台|使用权|访问|订阅',text)else '实际履行服务的人员在哪里工作，是否有跨境到场？'
        if re.search('无复制|不允许复制|不能复制|不得复制|仅账号|只可登录',text):ask='请核对实际收款主体和本次支付金额是否与合同拆分一致。'
    elif focus=='relief':
        head='先核对税款的真实流向，再看能否抵免。'
        lines=['应扣、实际扣下、已缴入库和退回的款项请分列。复算净额不等于可抵免金额。']
        ask='手上是扣缴通知，还是注明期间和金额的实缴凭据？'
    elif focus=='us-accounts':
        head='先把每个账户的持有权和签字权限分开。'
        lines=['FBAR 和 Form 8938 要分开核对。不要用一个表的提交回执替代另一个表的判断。']
        ask='请先确认涉及年度、持有人与签字人关系，无需提供账号。'
    elif focus=='protocol':
        head='先查协定原文、议定书和交易期间，再逐项匹配适用条件。'
        lines=['按两地分别列明合同主体、履行人员、实际工作地点、期间和报酬。']
        if len(places)>=2 and years:lines.insert(0,'已记录 '+'、'.join(places)+' 及 '+'、'.join(years)+' 年。请按该期间有效的文本核实。')
        if re.search(r'常设机构|经营场所|\bpe\b',text):
            lines+=['把场所的可支配情况、人员活动、分项目工期、相关项目及签约权限分开查，不直接套计日阈值。']
        ask='涉及哪两个税收管辖区？' if len(places)<2 else '请先明确履约或付款期间。' if not years else '实际履行了哪些活动，有哪些记录能核对？'
    elif focus=='exchange':
        head='报文接收与逐条处理要分开登记。'
        lines=['分开保存发送批次、消息编号、适用标准版本、记录标识及各自的状态回执。']
        if re.search('拒|退回|失败|错误|缺失|未通过',text):
            head='存在拒收或不明记录，先不要将整批记为成功。'
            lines.append('将已确认、待查及拒收记录分列。核对处理层级和适用规范后，再确定更正范围，避免重复提交。')
        ask='请核对状态码对应的是整个文件还是具体记录。'
    elif focus=='policy':
        head='先固定政策目标、覆盖对象、影响期间和可比基准。'
        lines=['分别列明公布日、生效日和观察窗口。按相同口径比较实施前后，并保留未受影响的可比组。','记录规模、行业和样本进出造成的差异，复核同期其他变化，再解释观察结果。']
        ask='希望比较哪项结果，有没有口径一致的对照数据？'
    elif focus=='us-entity':
        head='先按实体和持有人区分申报主体。'
        lines=['依次核对登记形态、税务分类选择、所有权变更日和各期有效的组织协议。']
        if re.search(r'合伙|k-?1',text):
            lines.append('对照合伙人名册、变动前后分配期间及各自的 K-1 草稿。先核主体分类，再与实体申报底稿逐项对账。')
        ask='税务分类文件和权益变更文件分别在哪一天生效？'
    elif focus=='us-individual':
        head='先把身份、收入种类和实际工作地点对齐。'
        lines=['按支付主体、实际工作期间、收入性质、已扣款和实缴凭证分栏，避免把账单年度直接当成归属期。']
        if places or years:lines.insert(0,'已记录的地点或身份线索及期间为 '+'、'.join(places+years)+'。')
        ask='先核对收入类型和履职期间，现有材料是否能分开列示？' if years else '请先明确涉及哪个年度。'
    elif focus=='alternatives':
        head='先把备选方案放到同一时点、同一币种比较。'
        lines=['分别列出可执行的前提、税费、净现金和到款日期，再检查哪一项会改变你的选择。']
        ask='最晚何时要用到这笔钱，有没有不能推迟的付款安排？'
    else:
        lines=['优先核对'+'、'.join(w['documents'])+'。只需提供与问题有关的摘要。']
        if focus=='protocol':ask='涉及哪两个税收管辖区，相关付款或履约发生在哪个期间？'
    if calc and (calc['verified'] or focus in ('share','relief','alternatives') or re.search('金额|退税|到账|计算|核算|复算',now)):
        head=calc['headline'];lines=calc['lines'];ask=calc['next'];status='金额已复算' if calc['verified']else '金额待核对'
        if len(turns)>1 and re.search('更正|改为|改成|修正|实际是|说错',now):
            lines=['按本轮更正重新核对，请以本条记录为准。']+lines
    elif len(need)>1 and focus!='us-entity' and not re.search('一句话|一个问题|只要|一步|one next',now):
        extra=cat.book['work'][need[1]]
        if not selected and not (focus=='selfcert'and need[1]=='presence'):lines.append(extra['name']+' · '+extra['ask'])
    refs=sources(cat,v,rank,text,focus,places,years)
    if calc or not re.search('出处|来源|原文|法源|依据|引用|哪一条|链接|版本',now):refs=[]
    if focus=='relief' and calc and calc.get('verified'):lines.append('收付净额不能直接认定为可抵免税额。')
    if re.search('出处|来源|原文|法源|依据|引用|哪一条|链接|版本',now):
        lines.append('下方列出匹配的资料线索。尚未确认原文版本及其适用性。' if refs else '没有找到能直接支持该结论的资料，请先核对适用地区与年度。')
    if not calc and re.search('一句话|一句就|one sentence|one next|只说下一步',now):
        head=(head.rstrip('。？')+'，'+ask) if len(head)<55 and len(ask)<45 else ask
        lines=[];ask=''
    if not calc and re.search('只问一|一个问题',now):head=ask;lines=[];ask=''
    if re.search('一句话|一句就|只问一|一个问题|one sentence',now):refs=[]
    return dict(headline=head,lines=lines,next=ask,state=status,sources=refs,subjects=info['work'],trace=dict(**tr,handler=focus,places=places,periods=years,scope=info['scope'],supplements=len(v['selected']),engine=cat.pin[:16]))
def body(a):
    return '\n'.join([a['headline']]+a['lines']+([a['next']] if a['next']else []))
if __name__=='__main__':
    cat=Catalog()
    if sys.argv[1:] ==['check']:print(json.dumps(cat.check(),ensure_ascii=False))
    else:
        for t in json.load(sys.stdin):
            a=answer(t,cat);print(body(a),a['subjects'],len(a['sources']))

