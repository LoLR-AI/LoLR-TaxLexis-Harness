"""Bounded standalone consultations. Unknowns and conflicting facts never authorize a ruling."""
from casebook import *
import commerce as c
DATE=re.compile(r'(?<!\d)(?:(\d{4})[年./-])?(\d{1,2})[月./-](\d{1,2})(?:日|号)?(?!\d)')
RES=r'税籍|税居|税收居民|税务居民|居住天数|居民身份'
DAY=r'停留|行程|出入境|天数|几天|首尾|抵达|日期|入境|出境|自然日|工作日|居住|到离'
BANK=r'银行|回执|快递|收件|签收|寄出|受理|收妥'
CRS=r'crs|金融账户涉税|共同申报准则|自我证明|税收居民自证'
PAY=r'税务备案|对外付汇|对外支付|境外供应商|向境外付|服务贸易|跨境付汇|付汇备案'
CREDIT=r'抵免|外税抵扣|境外已缴'
STOCK=r'价差|买入|购入|买进|卖出|售出|成本价|炒股|股票交易|证券交易|美股|港股|折算率|卖价|成交总价'
def yearof(t):
    yy={i for i in re.findall(r'(?<!\d)((?:19|20)\d{2})(?=年度?|[./-]\d)',t)}
    if len(yy)==1:return next(iter(yy))+'-01-01'
    return '' if yy else None
def dates(a):
    a.select('calendar');t=a.all
    if has('整理|清单|留存',a.q) and has('出入境|行程|来回|入境|居住',a.q):
        return a.finish('1. 按时间记录每次实际入境、离境的当地日期和时刻。\n2. 标明每段对应的国家或地区，保留相应出入境记录供核对。',check='organize')
    if has('工作日|几晚|住了几夜|过夜',a.q):
        return a.finish('需先明确统计口径。工作日要核对当地假日，过夜数则按实际住宿记录，不能直接按首尾自然日计算。',check='scope')
    if has(r'另一个人|另一人|两个人|夫妻|不同的人|不同主体|不同人员|两位|另有一人|甲(?:在|入境|离境).{0,60}乙(?:在|入境|离境)',t):
        return a.finish('请按每个人的记录分别统计，不能把不同人的行程合并去重。',check='ownership')
    if has('无住所',t) and not has('并非无住所|不是无住所|是否无住所|不确定是否|假如',t) and has('中国|内地|境内',t) and has(RES+'|24小时',a.q) and not has('只.{0,4}自然日|仅.{0,4}自然日',a.q):
        year=yearof(t)
        if not year or not (rule:=a.apply('cn.day',year)):
            return a.finish('请确认本次统计的中国境内居住记录属于哪个公历年度。',refs=['cn4'],check='scope')
        if has('未知|不清楚|未核实|将近|不足一天的日期待定|个半|小时以内|不到24小时的有',t):return a.finish('请先核实各日期的实际停留时间。',refs=['cn4'],check='hold')
        full=re.findall(r'(?<![不未])(?:住满|满|整|达到)\s*24\s*小时(?:的日子|的日期|的天数|共|有|为|是|计|:|\s)*(\d{1,3})\s*[天日]',t)
        full+=re.findall(r'(\d{1,3})\s*[天日](?:每天|均|各|都|每[日天])*(?:满|住满|达到)\s*24\s*小时',t)
        limit=dt.date(int(year[:4]),12,31).timetuple().tm_yday
        if len(full)==1 and int(full[0])<=limit and not has('不确定|预计|可能|约|更正|不是|作废|撤销',t):
            return a.finish(f'按已确认的整日记录，计入中国境内居住日的有 **{int(full[0])} 天**。',['无住所个人按当天在境内满 24 小时计入，未满的当天不计。这里只核已列天数，身份和协定待遇须另判。'],rule['sources'],check='count')
        return a.finish('无住所个人按当天在中国境内满 24 小时计入，未满的当天不计。请按当地日期确认哪些天满 24 小时。',refs=['cn4'],check='scope')
    periods=[];start=True;end=True
    def hold(s):return a.finish('**暂不计日。** '+s,check='hold')
    for u in a.turns:
        # Resolve a verb's explicit target before assigning postposed negation.
        # "count A exclude B" and "A excluded" have distinct object boundaries.
        begin=r'(?:抵达|到达|入境|开始|起始|第[一1]|首|头)'
        final=r'(?:离境|离开|出境|结束|返程|最后|尾|末)'
        suffix=r'(?:的)?(?:当天|当日|这一天|那一天|那天|这天|一天|一日|日|天)?'
        neg=r'(?:不计入|不计算|不用算|不算|不计|不含|排除|剔除)'
        if has(r'(?:含|计入|算上|计算|算)'+begin,u) and not has(neg+begin,u):start=True
        if has(r'(?:含|计入|算上|计算|算)'+final,u) and not has(neg+final,u):end=True
        if has(neg+begin,u):start=False
        if has(neg+final,u):end=False
        tail=r'(?=$|[\s,。;!?]|在内|入内|进去|入统计|入总数|在其中)'
        if has(begin+suffix+neg+tail,u):start=False
        if has(final+suffix+neg+tail,u):end=False
        if has('不含首尾|首尾都不|两头都不|掐头去尾',u):start=end=False
        elif has('含首尾|首尾都算|头尾都算|两头都算|两端都含',u):start=end=True
        if has('两端另算|首日另核|口径待定|除节假|去掉周|去掉假|不算周|不算假|双休日|只算周|不含周',u):return hold('请先明确应排除的日期。')
        if has('去尾',u):end=False
        if has('去头',u):start=False
        if has('只算工作|扣除|排除|减去|除外|暂定|作废|撤回|不确定|尚未确认',u):return hold('请先确定需要计入的有效日期段。')
        ds=[];y=periods[-1][0].year if periods else None
        for match in DATE.finditer(u):
            yy,mm,dd=match.groups()
            if yy:y=int(yy)
            if not y:return hold('请先说明起始年份。')
            try:ds.append(dt.date(y,int(mm),int(dd)))
            except ValueError:return hold('日期不存在，请核对年份和月日。')
        if not ds:continue
        if len(ds)==1 and len(periods)==1 and has(FIX,u):
            b,e=periods[0]
            if has('结束|终点|离开|出境|末日|最后|截止',u):periods=[(b,ds[0])];a.rec.changed.add('end')
            elif has('开始|起始|起点|入境|首日|起算',u):periods=[(ds[0],e)];a.rec.changed.add('start')
            else:return hold('请说明更正的是开始还是结束日期。')
        elif len(ds)%2:return hold('请补全这段记录的起止日期。')
        elif len(ds)==2 and periods and has(FIX,u) and len(periods)==1:
            periods=[tuple(ds)];a.rec.changed.update(('start','end'))
        else:
            if periods and not has('另加|补充|还有|以及|另外|合并|第二段|再加|再计',u):return hold('这是新增的时段还是在更正上一段？')
            for i in range(0,len(ds),2):periods.append((ds[i],ds[i+1]))
    if not periods:return hold('请列出每段的实际开始和结束日期。')
    if len(periods)>50 or any(b>e or (e-b).days>3660 for b,e in periods):return hold('请核对日期先后、跨年年份和每段跨度。')
    if has(RES,t) and not has('自然日|只.{0,4}日期|不判|不认定',t):
        return a.finish('判断税收居民身份还需核对当地规则，不能直接按日历天数判断。请先说明涉及哪些国家或地区。',check='scope')
    spans=sorted((b.toordinal()+int(not start),e.toordinal()-int(not end))for b,e in periods)
    unique=set();total=0;last=0
    for l,h in spans:
        unique.update(range(l,h+1));total+=max(0,h-max(last+1,l)+1);last=max(h,last)
    if len(unique)!=total:raise ArithmeticError('DAY_MISMATCH')
    a.work.append('calendar.union');unit='个不同日期' if len(spans)>1 else '个自然日'
    label=('计入' if start else '不计')+'开始日，'+('计入' if end else '不计')+'结束日'
    return a.finish(f'**共 {total} {unit}**。',[label+('，重叠日期只算一次' if len(spans)>1 else '')+'。仅作日历统计。'],check='calendar')
def bank(a):
    a.select('accounts');state='unknown'
    for u in a.turns:
        if has('没(?:有)?(?:银行|任何|对方|拿到|收到|收到银行|正式|收到对方)*的?(?:收件|回执|签收|确认)|未获|未收|无(?:银行)?(?:回执|收件)|仅有.{0,6}寄出|只有.{0,6}寄出|未签收|撤回',u):
            state='sent' if has('寄出|寄了|已寄|已发|已交|发出',u) else 'unknown'
            a.rec.revoked.add('receipt')
        elif has('快递.{0,8}(?:签收|送达)|物流.{0,8}(?:签收|送达)|签收截图|妥投',u) and not has('未签收|未妥投|银行已确认|银行出具|银行收件回执',u):
            state='courier'
        elif has('(?:我有|已有|拿到|取得|有|收到|持有|出具).{0,6}(?:收件回执|签收回执|收件确认)|银行已(?:经)?(?:收妥|收件|签收)',u):
            state='received';a.rec.revoked.discard('receipt')
        elif has('已寄|寄出|发出',u):state='sent'
    a.work.append('bank.'+state)
    draft=re.search('拟|写|草拟|起草|代拟|怎么问|帮我问|短函|话术|询问.{0,6}的话',a.q)
    if draft:
        # Separate a user's own question from the message the bank will read.
        head=a.q[:draft.start()]
        tail=re.split(r'[?。!]',a.q[draft.end():],maxsplit=1)
        separate=head+(' '+tail[1] if len(tail)>1 else '')
        prefix=''
        if has('批准|获批|通过|审批|办妥|办完|成功|审核|审完|结果|入件|受理|收到吗',separate) and has(r'吗|么|能否|是否|代表|意味着|等于|说明|表示|可否|能证明|\?',separate):
            reason={'received':'收件回执只能证明材料已收到，不能证明银行已审核通过。','courier':'快递签收只能证明物流送达，无法确认银行登记或审批情况。'}.get(state,'现有信息不足以证明银行已收件或审核通过。')
            prefix=reason+'\n\n**可发给银行的询问稿（未发送）**\n\n'
            a.work.append('bank.status')
        a.work.append('bank.draft')
        subject='地址更新资料' if '地址' in a.all else '相关资料'
        req='我已收到收件回执，请问'+subject+'的审核进度如何，是否需要补充材料' if state=='received' else '请问贵行是否已收到'+('我寄出的' if state=='sent' else '我提交的')+subject
        if a.short or has('一句',a.q):return a.finish(prefix+'您好，'+req+'？',check='draft')
        return a.finish(prefix+'**主题｜'+subject+'核对**\n\n您好，'+req+'？'+('如已有审核结论，烦请告知。' if state=='received' else '如尚未收到，烦请告知如何补交。')+'\n\n谢谢！',check='draft')
    if state=='courier':
        return a.finish('快递签收只能说明物流显示已送达，不能证明银行已完成审核。',['请向银行核实是否登记入件和审核结果。'],check='courier')
    if state=='received':return a.finish('收件回执只能证明材料已收到，不能证明银行已审核通过。',['如需核实结果，请查找银行明确写有审核结论的通知。'],check='receipt')
    return a.finish(('寄出记录只能证明已寄出，' if state=='sent' else '现有资料')+'不能确认银行已经收到。',['可请银行确认收件日期或提供收件回执。'],check='sent')
def crs(a):
    a.select('accounts');q=a.q
    refs=['oecd']
    for p,key in [('香港','hk2'),('新加坡','sg3'),('中国|境内|内地','cn5')]:
        if has(p,q):refs.append(key)
    lead='CRS 是金融账户涉税信息自动交换的共同申报准则，金融机构按当地规则识别并报送相关账户信息，由主管机关在适用的交换关系下交换。'
    more=['**谁要做什么**\n- 账户持有人按实际税收居民身份填自证，资料变化时按所在地要求更新。\n- 金融机构核对资料，识别应报告账户，必要时核查实体的控制人。\n- 主管机关按适用安排交换信息。','**对个人的影响**\n信息交换本身不等于产生税款。个人所得申报须按所得、身份和年度另行判断。']
    if has('反洗钱|aml|洗钱',q):
        lead='CRS 关注金融账户涉税信息的识别、报送与交换，反洗钱尽调关注洗钱风险，两者可以共用部分身份材料，但目的不同。'
    elif has('报税|纳税申报|所得申报|个人申报|缴税|补税|申报个税|免申报',q):
        lead='CRS 自证与信息交换不能替代个人报税，是否申报还要按税收居民身份、收入和所属年度另行判断。'
    elif has('自证|自我证明|地址变|税收居民身份声明',q):
        lead='先按实际税收居民身份核对自证，开户地址或银行所在地不能单独决定税收居民身份。'
    if has('控制人|实际控制|控权人|控權人|實際控制|controlling person',q):
        lead='不能用公司的开户地或注册地判定控制人的个人税收居民身份，实体与个人要分别核对。'
        more=['先看账户持有人和实体分类，确认是否涉及控制人自证。需要自证时，核对该个人在相关年度及各地规则下的税收居民身份。']
    elif has('企业|公司|机构账户|组织|实体',q) and has('地址|自证|自我证明|注册地',q):
        lead='公司注册地址变化要核对自证资料，不能只凭新地址确定税收居民身份。' if has('变更|更新|变动|换了|变化',q) else '不能单凭开户地或注册地址确定公司的税收居民身份。'
        more=['先核对实体适用的税收居民规则及原自证，再依金融机构要求更新实体表格。还应核对实体分类以及是否涉及控制人自证。']
    if len(refs)>1:more.append('**属地核对**\n'+'\n'.join(BOOK.refs[k]['point'] for k in refs[1:]))
    return a.finish(lead,more,refs,check='explain')
COUNTRIES=r'香港|澳门|台湾|新加坡|美国|澳大利亚|加拿大|英国|日本|韩国|印度|新西兰|荷兰|法国|意大利|德国|瑞士|西班牙|阿联酋|越南|泰国'
ABROAD='境外|海外|国外|中国香港|'+COUNTRIES
def foreign_only(q):
    foreign=has(COUNTRIES+'|非中国|非我国内地',q)
    mainland=has('中国|内地|大陆|我国|境内|国内|中华人民共和国|来华|国家税务总局|财政部|境内外|中美协定|中新协定',q.replace('中国香港','香港').replace('非中国','海外'))
    return foreign and not mainland
def outside_payer(t):
    # A recipient's jurisdiction or bank location alone says nothing about the payer.
    payer=r'(?:付款|支付|汇款|付汇|汇出)(?:方|人|单位|企业|公司|主体|一方)'
    away=r'(?:'+ABROAD+r')'
    return any(has(p,t) for p in (
        r'(?:无|没有|不涉及|并无|不含|不存在|并不是|并非|不是)(?:任何)?(?:中国)?(?:大陆|境内|内地)(?:的)?'+payer,
        payer+r'(?:的)?(?:所在地|注册地|实际|公司)?(?:是|为|位于|在|来自|设在|系|属于|:|：|不在中国,在){0,3}'+away,
        payer+r'(?:不在|并不在|不属于|并非|不是|不是在)(?:中国)?(?:境内|内地|大陆)',
        r'(?:收付|交易|付款.{0,5}收款|收款.{0,5}付款)(?:双方|方)?(?:都|均|全|都是|均是)?(?:在|位于|来自|属于|为|是)?(?:中国)?(?:境外|海外|国外)',
        r'(?:^|[,。;\n]|本次|这次|实际|一家|我的|我们|本公司是|作为|由)\s*'+away+r'(?:当地|的)?(?:公司|企业|个人|机构|总部|母公司|子公司)(?:负责|直接|作为|实际)?(?:向|支付|付款|付汇|汇款)',
        r'由'+away+r'.{0,8}(?:承担|支付|付款|付汇|汇出)'
    ))
def locators(q):
    candidates=[]
    if has('2019年?第?35号',q.replace(' ','')):
        if has('协定待遇|国家税务总局公告|备查',q):return ['cn9']
        if has('无住所|财政部|奖金|股权激励',q):return ['cn13']
        return ['cn9','cn13']
    if has('香港|港澳|内地与港',q) and has('协定|安排|议定书|避免双重',q):return ['hk1','hk4']
    for p,refs in [
        ('中美.{0,6}协定|美国.{0,6}协定','us4'),('中新.{0,6}协定|新加坡.{0,6}协定','sg1'),
        ('w[- ]?8ben','us5'),('fbar|8938|美国.{0,6}海外账户','us6'),('1116|美国.{0,8}抵免','us7'),
        ('706[- ]?na|美国.{0,6}遗产','us8'),('7701|实质居留|绿卡测试|美国.{0,6}(?:居民|居留)','us1'),
        ('§?865条|美国.{0,8}(?:动产|股票|卖股|资本利得)|非居民.{0,5}美股','us2 us3'),
        ('871条','us3'),('fsie|香港.{0,6}外地','hk3'),('新加坡.{0,6}居民','sg2'),
        ('英国.{0,6}遗产|长期英国','uk3'),('fig\\b|英国.{0,6}(?:境外|四年)','uk2 uk5'),
        ('英国.{0,8}(?:居住|居民)|rdr3|\\bsrt\\b','uk1 uk4'),('加拿大.{0,8}(?:居住|联系|居民|税籍)','ca'),('日本.{0,8}(?:居住|汇入|居民|税籍)','jp'),
        ('无住所.{0,12}(?:薪|工资|奖金|股权)','cn13'),('2019年第34号|无住所.{0,8}(?:24|境内|居住)','cn4'),
        ('协定待遇|非居民享受','cn9'),('受益所有人','cn10'),('企业.{0,8}所得来源|劳务发生地','cn8'),
        ('企业.{0,12}(?:抵免|间接持股)|财税.{0,6}84号','cn15'),
        ('港股通|沪深港通|沪港通|深港通|基金互认','cn14'),('个税法|个人所得税法','cn1 cn2'),
        ('2020年第3号|境外所得|个人.{0,6}抵免','cn3'),('增值税.{0,6}(?:境内|消费|法|实施)','cn11 cn12'),
        ('付汇备案|对外支付|2013年第40号|2021年第19号','cn6 cn7')]:
        if has(p,q):candidates+=refs.split()
    # Generic phrases are not evidence of a Mainland filing nexus. Match a treaty
    # by its own identifier. Do not attach rules from a second country by default.
    if foreign_only(q):
        candidates=[k for k in candidates if not k.startswith('cn')]
    if 'uk3' in candidates and not has(r'rdr3|法定居民测试|srt|所得税|分年',q):
        candidates=[k for k in candidates if k not in ('uk1','uk4')]
    return list(dict.fromkeys(candidates))
def research(a,keys):
    a.select('research')
    if not keys:return a.finish('本机未定位到足以回答这项问题的官方原文，暂不引用其他法域的相近规定。请补充发文机关、文号或适用地区。',check='unsupported')
    if keys==['cn9','cn13']:return a.finish('有两份不同的 2019 年第 35 号文件。您要查非居民协定待遇，还是无住所个人的工资和股权激励？',refs=keys,check='clarify')
    links=[BOOK.refs[k] for k in keys[:4]]
    lead='**可核对的官方资料**'
    if len(links)==1:lead=links[0]['point']
    details=[f"**{r['title']}**\n{r['point']} {r['limit']}" for r in links]
    if len(links)==1:details=[links[0]['limit']]
    if set(keys)=={'uk1','uk4'}:
        lead='先查法定居民测试的法律条文，再用 HMRC 的指引理解操作细节，具体年度还要核对修订。'
    if 'hk4' in keys:
        lead='不能默认签署当天就适用。请按税种分别核对签署日、生效日和两地开始适用的期间。'
    if a.short and len(links)>1:lead='请分别核对'+'、'.join(r['title'] for r in links)+'。'
    if has(r'(?:只|仅)(?:需|想要|想看|需看|提供|给我|给|发|列|附|看|要|列出|发我)?[^,。;!?]{0,36}(?:链接|网址|原文地址|原始地址)',a.q) and not has('解释|说明一下|分析|概述|解读|区分|对比',a.q):
        lead='';details=[];a.want_source=True
    return a.finish(lead,details,keys[:4],check='locate')
def payment(a):
    a.select('payment');t=a.all
    def ask(s):return a.finish(s,check='missing')
    y=yearof(t)
    if has('增值税|境内消费',a.q):
        if not y or y<'2026-01-01' or not (r:=a.apply('cn.vat',y)):
            return ask('请先确认交易发生的年月，以区分 2026 年前后的适用规定。')
        return a.finish('须先确认服务或无形资产在何处消费，付款地本身不足以定案。',['核对购买方、是否境外现场消费、是否直接关联境内货物或不动产，再分别检查应税交易和扣缴条件。'],r['sources'],check='scope')
    if outside_payer(t):
        a.work.append('payer.scope-check')
        return a.finish('不能直接套用中国境内对外支付的备案门槛。请按实际付款主体所在地核对适用要求，如另有境内代付人，应单独核实其角色。',refs=['cn6','cn7'],check='payer-scope')
    # If a project has been named, the missing payment and the project's legal character
    # are separate checks. Never characterize a contract from its price alone.
    project=has(r'(?:[\u4e00-\u9fff]{2,12}服务(?:合同|协议|项目)|(?:采购|购入|提供|购买).{2,14}服务|研究服务|设计服务|维护服务|检验服务|技术支持|管理支持|市场调研|市场研究|培训费|租赁费|版税|劳务报酬)',t)
    known=project or has('服务费|咨询|特许权|服务贸易|股息|利息|运费|技术费|技术服务|货款|货物|软件|佣金|会议费|差旅|劳务|许可费|工资|研究费',t)
    if has(r'不同(?:的)?合同|(?:第二|另一个|新)合同|换了合同|不同收款方|主体变更',t):
        return a.finish('合同或付款主体已变化，请分开核验合同、单笔金额和既往备案，不能沿用原备案结论。',refs=['cn6','cn7'],check='hold')
    if not known and not has('门槛|一般规定|政策|原文|标准',t):
        return ask('这笔付款对应的业务是什么，例如购买货物、咨询服务还是取得使用许可？')
    if has('货款|货物|差旅|运费|境外.{0,5}会议|境外.{0,4}发生|例外|免备案|除外',t) and not has('无例外|不属.{0,3}例外|不涉及例外|已排除',t):
        return a.finish('先核实项目范围和除外情形，不能只看金额决定是否需要备案。',['请按实际发生地、收款人和交易内容逐项对照备案范围与例外。'],['cn6','cn7'],check='scope')
    if has('非境内|境外付款方',t):
        return ask('请先确认付款方所在法域，境内对外支付备案规则不能直接套用。')
    if y=='' or (y and y<'2022-01-01'):
        return ask('需要先确定每笔付款的实际日期及当时适用的备案版本。')
    r=a.apply('cn.payment',y or BOOK.today)
    if not r:return a.finish('当前资料未覆盖拟核对的适用期，请先核对原文版本。',refs=['cn6','cn7'],check='review')
    bound=D(r['amount'])
    if has('同一(?:份|笔)?合同|同一张合同',t) and has('已(?:经|在|按规定|就|于|首次|首笔|付汇前|办妥|办理|完成|过|做过|做了|做)*(?:备案|办过)',t) and not has('未备案|没.{0,4}备案|是否已|尚未|备案了吗|不知道',t):
        return a.finish('同一合同分次付汇，若首次已按规定完成备案，后续不重复备案。',['先复核原备案与本次付款是否属于同一合同，若主体或合同已变更须另核。备案与税款扣缴分开判断。'],r['sources'],check='filed')
    if has('作废|撤回|改为待定|不确定|未确认|记不清',a.q):
        return ask('金额或备案资料存在变更，请确认最新有效的单笔支付金额及币种。')
    for u in a.turns:
        vals=[]
        if has('不确定|暂定|撤回|未确认|作废|疑似',u):
            a.rec.put({'payment':[None]});continue
        for p in re.split('[,;。!?\n]',u):
            if not has('本次|这次|单笔|此次|实付|这笔|首笔|首次|本笔|每笔|实际支付|现付|本期',p):continue
            if has('约|预计|可能|左右|不确定|多笔|分为|未定|估算|超过|以下|不到|[<>≤≥~-]',p):continue
            nums=[m for m in c.AMT.finditer(p) if c.code(m)]
            if len(nums)==1 and (not has('合同总|共计|累计|总价',p) or has('本次|单笔|本笔',p[p.rfind('合同')+2:])):
                vals.append((c.scalar(nums[0]),c.code(nums[0])))
        a.rec.put({'payment':vals},['payment'] if has(FIX,u) else [])
    if a.rec.conflicts():return ask('单笔支付金额有多条不同记录，请确认本次的金额和币种。')
    v=a.rec.val('payment')
    if not v:
        if has('一般规定|门槛|多少.{0,2}美元|标准',a.q):
            return a.finish(f'境内对外支付须先核项目和例外，金额条件是单笔严格超过等值 {fmt(bound)} 美元。',['等于门槛不满足该条件。同一合同多次支付另核首次备案情况。'],r['sources'],check='threshold')
        return ask('本次单笔对外支付的实际金额和币种是多少？')
    n,iso=v
    if iso!=r['currency'] or n<=0:return ask('请先核对该笔支付有效的美元等值金额，不能直接套用另一币种的数值。')
    over=n>bound
    a.work.append('single.'+r['op'])
    text=f'若为中国境内对外支付，本笔 {fmt(n)} 美元'+('超过' if over else '正好等于' if n==bound else '低于')+' '+fmt(bound)+' 美元，'+('满足金额条件，仍需核对备案范围和例外。' if over else '未达到严格超过门槛的条件。')
    details=['以单笔付款核对，合同总额不能替代本笔金额。请另核同一合同是否已经备案。备案结果不决定是否扣缴税款。']
    refs=list(r['sources'])
    if has('许可|特许|版权|授权|使用权',t) and has('服务|咨询|实施|运维',t):
        a.select('research')
        details.append('请把许可涉及的具体权利与服务内容、履行地点分开核实。合同名称或收款地不足以判定所得性质，不能据备案结论免扣税。')
        refs.append('cn8')
    return a.finish(text,details,refs,check='threshold')
def credit(a):
    a.select('credit');t=a.all
    if has('不同个人|两个人|另一个人|另一人|夫妻|两位|夫妇|家庭合并|换了人',t):
        return a.finish('请分人建立抵免记录，暂不合并使用个人抵免限额。',check='ownership')
    if has('企业|公司|法人',t) and not has('居民个人|中国个税',t):
        if not has('中国|境内|我国',t):return a.finish('请确认企业的税收居民法域，企业抵免须按该地规则核验。',check='scope')
        return research(a,['cn15'])
    if not has('中国(?:税收|税务)?居民个人|中国(?:税收|税务)?居民.{0,5}个人|中国个税|中国内地居民个人',t):
        return a.finish('请先确认是哪个国家或地区的居民个人或企业在申请抵免。',check='scope')
    year=yearof(t)
    countries=set(re.findall('美国|英国|德国|法国|新加坡|香港|加拿大|澳大利亚|日本|韩国|意大利|新西兰|荷兰|葡萄牙|西班牙|越南',t))
    if not year or not (len(countries)==1 or has('同一国|同一来源地|同一地区|同一法域',t)) or len(countries)>1 or has('多个国家|多国|跨年|跨期|退款|退回|退税|另一个|不同年度|结转|前期|更改所属',t):
        return a.finish('请按同一来源国或地区、同一纳税年度分列，退款和历史结转另核，本轮暂不合并计算。',refs=['cn3'],check='hold')
    if not (r:=a.apply('cn.credit',year)):return a.finish('这项抵免规则未覆盖该年度，请先核对适用版本。',refs=['cn3'],check='review')
    for u in a.turns:
        facts={'paid':[],'cap':[]};invalid=set()
        for p in re.split('[,;。!?\n]',u):
            if not p:continue
            assessed=has('实缴|已缴|已实际缴|实际缴|实际支付|实际交纳',p)
            cap='限额' in p
            tentative=has(r'应扣|预计|估计|应缴|暂估|预扣|尚未入库|只扣|未缴|代扣|不是实缴|仅扣|无完税|未实缴|没有实缴|无实缴|不合格|不可抵|未提供|没有缴|不再适用|未支付|并未支付|无凭证|缺少凭证|非实缴|待定|有误|凭证不齐|不算实缴|未见凭证|[~≈%]|(?:^|[^0-9])[-负]\s*\d',p)
            if tentative or has(UNKNOWN,p):
                if cap:invalid.add('cap')
                if not cap or assessed:invalid.add('paid')
                continue
            nums=[m for m in c.AMT.finditer(p) if not has('^年',p[m.end():])]
            if not nums:continue
            k='cap' if cap else 'paid' if assessed and has('可抵|符合|合格|已核',p) else None
            if not k:continue
            if len(nums)!=1 or cap and assessed:return a.finish('请把已核实的合格实缴税额与抵免限额分开列明。',check='hold')
            m=nums[0];facts[k].append((c.scalar(m),c.code(m)))
        # Explicit withdrawal has priority over previously verified evidence.
        if not any(facts.values()) and has(FIX,u) and not invalid:invalid.update(('paid','cap'))
        for k in invalid:facts[k]=[]
        a.rec.drop(*invalid)
        a.rec.put(facts,['paid','cap'] if has(FIX,u) else [])
    p,h=a.rec.val('paid'),a.rec.val('cap')
    if a.rec.revoked:
        notice='**已暂停抵免试算，原结果不再沿用。** ' if len(a.turns)>1 else '**当前暂不能确定可抵金额。** '
        return a.finish(notice+('抵免限额' if a.rec.revoked=={'cap'} else '实际缴税依据')+'尚未核实，应扣或预计金额不能当作合格实缴。请先核实相应凭证。',refs=['cn3'],check='withdrawn')
    if a.rec.conflicts():
        key=next(iter(a.rec.conflicts()))
        values='、'.join(sorted(fmt(v[0])+c.LABEL.get(v[1],'') for v in a.rec.conflicts()[key] if v))
        field='境外合格实缴税额' if key=='paid' else '当年抵免限额'
        return a.finish(field+'有不同记录（'+values+'），请核实哪份有效，在确认前暂停试算。',refs=['cn3'],check='conflict')
    if not p or not h:
        return a.finish('请分别核实符合条件的境外实际已缴所得税和抵免限额，应扣、预估或仅有扣款记录不能替代合格实缴税额。',refs=['cn3'],check='missing')
    if p[1]!='CNY' or h[1]!='CNY':return a.finish('请先把两项按适用口径折算成人民币，暂不混用币种。',check='hold')
    v=min(p[0],h[0])
    res=checked(v,(Q(p[0])+Q(h[0])-abs(Q(h[0])-Q(p[0])))/2)
    a.work.append('credit.min')
    return a.finish(f'按已核定的同国同年度金额，本年可抵试算 **{res} 元人民币**，超限部分 {money(p[0]-v)} 元。',[f'合格实缴 {money(p[0])} 元与限额 {money(h[0])} 元取较小值。结转及以前年度抵免须另核。'],r['sources'],check='credit')
def subject(t):
    if has('港股通|沪港通|深港通|沪深港通|基金互认',t) and has('免税|个税|优惠|征税|政策|税款|差价所得|适用',t):return 'connect'
    if has(PAY,t) or has('增值税',t) and has('境外|跨境',t):return 'payment'
    if has(CREDIT,t) and (has('中国|境内',t) or not has('美国.{0,8}抵免|1116',t)):return 'credit'
    if has(CRS,t) and (has('什么|为何|要求|解释|说明|介绍|关系|概述|对比|区别|申报|报税|原文|自证|如何|自我证明|意味着|含义|aml',t) or not has(BANK,t)):return 'accounts'
    if has(BANK,t) and has('询问|拟|寄出|回执|签收|批准|审核|收件|受理|已收|收到吗|送达|更新地址',t):return 'letter'
    if has(c.DIV,t) and has(r'\d|到账|扣税|实收|差额|对得上|到手',t) and not has('协定|税率|是否应|是否可',t):return 'dividends'
    if has(STOCK,t) or has(c.BUY,t) and has(c.SELL,t):return 'trades'
    if has(DAY,t) and (DATE.search(t) or has('行程|出入境|来回|24小时|自然日',t)):return 'calendar'
    if locators(t):return 'research'
    return ''
def compose(turns,selected=False):
    b=Answer(turns);q=b.q;key=subject(q);keys=locators(q)
    consult=has('依据|原文|法规|哪一条|官方|法源|政策|法条|文件|链接|文号|哪一份',q)
    if not selected and not keys and consult and foreign_only(q) and key not in ('trades','dividends','accounts','payment','calendar','letter'):
        return research(b,[])
    if not selected and keys and (key in ('','research') or consult and key not in ('accounts','connect','payment','credit','calendar') and not has('买入|卖出|成交|算出',q)):
        return research(b,keys)
    prev=[];prior=''
    for u in reversed(b.turns[:-1]):
        prevkey=subject(u)
        if not prevkey and has(NEW,u):
            prev.append(u);break
        if prevkey:
            if key and prevkey!=key:break
            if prior and prior!=prevkey:break
            prior=prevkey
        prev.append(u)
    # Interpret a bare quote direction or settlement instruction only within an ongoing trade.
    if not key and prior=='trades' and has(r'(?:每|兑|折合|兑换|折成|折算|两端|报价|人民币差额|人民币收支|计价|换算|报价方向)',q) and not has(NEW,q):
        if has(r'每.{1,12}(?:换|兑|折)|报价|换算方向|(?:人民币|cny|rmb)(?:差额|收支|结果)|两端.{0,12}(?:币|元)',q):
            key=prior
    if not key and prior and has(FIX+'|'+UNKNOWN+'|更改|上笔|这笔|为什么|费用|签收|服务费|咨询费|许可费|佣金|货款|服务贸易|原币|扣费|币种|免收|不算|加上|不计|其余|汇率|这项|实收|实缴|限额|单笔|这次|本次|首笔|退税|寄出|短函|写一句|问银行|进度|到账|补充|扣税|请问是否|只看|只问|只要|另有|剩下|撤销|多少钱|帮我拟|算错',q):key=prior
    if not selected and not key and len(q)<160 and has('怎么用|能处理|使用范围|支持什么',q):
        return None
    if selected and key not in ('trades','dividends','calendar'):return None
    if not key:
        if consult and not selected and has('税|协定|法规|政策|文号|公告',q):return research(b,keys)
        return None
    a=Answer(prev[::-1]+[q])
    if key=='connect':
        a.select('trades')
        y=yearof(a.all)
        cover=BOOK.rules['cn.connect']
        if y and y>cover['end']:
            return a.finish('现有文件的执行期到 '+cover['end'].replace('-','.')+'，不能据此判断 '+y[:4]+' 年的交易可以免税。请核对届时有效的后续规定。',refs=cover['sources'],check='out-of-period')
        if not y or not (r:=a.apply('cn.connect',y)):
            return a.finish('请确认交易年度及具体通道。暂不将现有文件的优惠外推到其他期间。',refs=['cn14'],check='scope')
        return a.finish('这项优惠取决于投资者、交易通道和所得类型，不能仅凭是港股就适用。',['2023 年第 23 号公告对内地个人通过沪港通、深港通投资香港上市股票的转让差价所得延续暂免个税至 2027 年 12 月 31 日。境外券商直购和股息须另核。'],r['sources'],check='scope')
    with localcontext() as ctx:
        ctx.prec=90
        if key=='trades':
            if not has(r'\d',a.all) and not has(UNKNOWN,a.q):return None
            return c.trade(a)
        if key=='dividends':return c.dividend(a)
        if key=='calendar':return dates(a)
        if key=='letter':return bank(a)
        if key=='accounts':return crs(a)
        if key=='credit':return credit(a)
        if key=='payment':return payment(a)
    return None
