"""Offline decision-specific evidence selection. The book owns the domain vocabulary.
A locator is not an approval. No retrieval from customer files or live web.
"""
from __future__ import annotations
from datetime import date
import re,unicodedata,hashlib

def norm(s):
    return re.sub(r'[\s\u3000]+','',unicodedata.normalize('NFKC',s)).casefold()

def anyterm(text, terms):
    for term in terms:
        t=norm(term)
        if not t:continue
        if t.isascii() and t.isalnum():
            if re.search(r'(?<![a-z0-9])'+re.escape(t)+r'(?![a-z0-9])',text):return True
        elif t in text:return True
    return False

def matches(text, condition):
    return all(anyterm(text,alts) for alts in condition['all']) and not anyterm(text,condition.get('avoid',()))

# Distinguish a rule's publication year, the underlying tax year, and the
# date of an action. An amount, form number or case number is not a year.
YEAR=re.compile(r'(?<![\da-z])((?:19|20)\d{2})(?=年|税年|课税|年度|[./-]\d|版|纳税|财年|申报|$)')
def legal_years(text,axis):
    whole=[];filing=[];action=[]
    for m in YEAR.finditer(text):
        y=int(m[1]);before=text[max(0,m.start()-15):m.start()]; after=text[m.end():m.end()+22]
        if re.match(r'(?:年的?|版)?(?:英文|中文|法文|双语|原文)?(?:旧版|旧法|文本|旧文本|版本|合订本|合并本|合并文本|历史版本|发布的|公布的|签署的|修订的)',after) or re.search(r'(?:公告|合并到|合并至|法令|修订于|修订至|颁布于|签于|签署于|法规版本)$',before):
            continue
        if re.match(r'(?:年|[./-])\d{1,2}(?:月|[./-])\d{1,2}',after) and re.search(r'今天|截至|现在|当下|目前|本日|明天|今日',before[-7:]):
            action.append(y);continue
        if re.match(r'(?:纳税|税|课税|财|会计|报告)?年(度)?',after) and not re.match(r'年\d{1,2}月',after):
            filing.append(y)
        whole.append(y)
    all_years=sorted(set(whole+action))
    if axis=='action' and len(set(action))==1:
        return set(action),all_years
    if axis=='tax' and len(set(filing))==1 and set(whole)==set(filing):
        return set(filing),all_years
    return set(whole or action),all_years

def choose(book,turns,places,years,today,ask):
    sections=book.get('domains',[])
    if not sections:return None
    text=norm('。'.join(turns));latest=norm(turns[-1])
    # A new, fully scoped request must not inherit a different obligation.
    active=[g for g in sections if matches(latest,g)]
    if active:text=latest
    else:
        if len(turns)>1 and (re.search(r'换(?:一|个|到)|另一[个家项]|改问|新问题|另案|不再问|更正.*(?:地点|国家|法域|地区)',latest) or len(places)>2):return None
        active=[g for g in sections if matches(text,g)]
    if not active:return None
    # Siblings sharing a source family may be combined, but independent
    # frameworks may not be collapsed into one multi-jurisdiction rule.
    if len({x['family'] for x in active})>1:return [],'multi-area',ask
    g=active[0]
    when,all_years=legal_years(text,g.get('axis','tax'))
    if (all_years and max(all_years)>today.year) or re.search(r'明年|后年',text):return [],'future',ask
    if not when and years:
        nonmoney=[int(y) for y in years if str(y).isdigit() and not re.search(str(y)+r'(?:元|万|千|美元|欧元|加元|英镑|笔|次|份|户|人|号表|表|件|单|名|港元|%|版|台|个)',text)]
        if nonmoney:return [],'period-mismatch',ask
    if len(when)>1 and (max(when)-min(when)>1 or not g.get('rolling',False)):
        return [],'multiple-periods',ask
    first,last=(min(when),max(when)) if when else (today.year,today.year)
    start=g.get('from')
    if start:
        start=date.fromisoformat(start)
        if first<start.year:return [],'period-mismatch',ask
        if first==start.year and (start.month,start.day)!=(1,1):
            days=re.findall(str(first)+r'年(\d+)月(?:(\d+)日)?',text)
            if not days or any((int(m),int(d or 1))<(start.month,start.day) for m,d in days):return [],'period-mismatch',ask
    wanted=[]
    for unit in g['members']:
        if unit.get('if') and not anyterm(text,unit['if']):continue
        row=book['registry'].get(unit['id'])
        if not row or row['region']!=g['region'] or row['verified']>today.isoformat() or not (row['start']<=first<=last<=row['end']):
            if unit.get('required',True):return [],'version-gap',ask
            continue
        wanted.append(row)
    if not wanted:return [],'version-gap',ask
    # Keep every operative paragraph even when several cite the same document.
    unique={}
    for r in wanted:unique.setdefault(r['url'],[]).append(r)
    if len(unique)>5:return [],'version-gap',ask
    return wanted,'period-index' if when else 'lookup-only',ask

def compact(rows):
    # Same-document excerpts have already been individually bound to a version.
    # Use one clickable original per page, retain the other digest(s) in trace.
    kept=[];seen=set()
    for r in rows:
        if r['url'] not in seen:
            kept.append(r);seen.add(r['url'])
    return kept


def roles(turns):
    """Single account and several facts are not the same as several accounts.
    Only explicit labels can become coverage obligations. No name dictionary or exam mapping."""
    text=norm(turns[-1])
    if re.search(r'只(?:问|要|谈|说|解释|讲|答|看|处理|写)|不必逐|不用逐|无需逐|只需|仅看|仅答',text):return []
    syms=r'[甲乙丙丁戊己庚辛壬癸]'
    names=[]
    for m in re.finditer(r'(?:^|[，。；、：,:;]|分别为|分别是|包括|其中|比如|如|与|和|及|或|以及|另有|再看)('+syms+r')(?=[^烷醇酸醚基肝类级方型]|$)',text):
        names.append(m[1])
    # One bare letter could be a stock, order or line. Require 2+ clearly named peers.
    unique=list(dict.fromkeys(names))
    return unique if 2<=len(unique)<=8 else []

def split_output(text):
    # Multiple audiences, not one extremely terse reply.
    return bool(re.search(r'(?:再|另外?|同时|并)(?:给|为|附|留|请|向|帮|写|补).{0,18}(?:后台|内审|内部|复核|主管|经办|坐席|附注|附录|同事|另一段|对外口径|对客意见|业务员)',text) and re.search(r'一句|一段|口径|话术|简短|回信|供客户|答复',text))

def add_requirements(turns,basis,layout,actors,derived):
    s=norm(turns[-1]);tasks=[]
    if layout in ('brief','question','caption','annotation'):
        if layout=='brief' and re.search('收件|收到|回执|送达|受理|审核|审批',s):
            tasks.append('直接区分已知步骤和未知结果。只陈述凭证实际证明的步骤，后续用“结果还不能确定”，不用“尚未办理”。')
        return tasks
    if actors:
        tasks.append('逐一用原称呼点名'+'、'.join(actors)+'，每个对象分别给结论和决定性事实，不能合并遗漏或反问已知条件。')
    if re.search(r'每笔|每一笔|首笔|第一笔|分次|分批|多笔|分三次|分四次|分两次|分期|另有一笔|分别|两种|各自|每人',s):
        tasks.append('逐个核对行为、主体、例外与边界，按时间或交易顺序逐项落结论，恰等门槛与超过分清。相同合同与其他合同分别判断。')
    if basis and any(x.get('practice') for x in basis):
        tasks.append('区分事件日、资料版本与适用年度。用有效规则回答，提到旧材料时写明替代它的文件和适用界限。已有事实不再索取。')
        tasks.append('先答现时决策和最急的保权动作，分清义务、程序与最终结果。引用可核数字保留原单位，不凭相似制度推断。')
    if derived:
        tasks.insert(0,'local 的本机复算只在其注明的条件下成立。选适用分支给出重要结果及条件，保持金额、日期、单位原样。不要颠倒口径。')
    if layout=='dual':
        tasks.insert(0,'answer直接给第一位收件人可用的话，逐个处理事项。points只放第二位收件人需要的单独说明，勿相互串用。')
    return tasks

def _days_after(stamp,delta):
    from datetime import timedelta
    a=stamp+timedelta(days=delta)
    # Check separately by traversing calendar-month boundaries.
    import calendar
    y,m,d=stamp.year,stamp.month,stamp.day
    count=d+delta
    while count>calendar.monthrange(y,m)[1]:
        count-=calendar.monthrange(y,m)[1]
        y,m=(y+1,1) if m==12 else (y,m+1)
    if a!=date(y,m,count):raise ValueError('calendar disagreement')
    return a

def _stamp(t,year):
    # Anchor a surrounding year only if explicitly established for the current event.
    ps=[]
    for v in re.finditer(r'(?:(?<!\d)((?:19|20)\d\d)年)?(?<!\d)(\d{1,2})月(\d{1,2})[日号]',t):
        if not (year or v[1]):continue
        try:stamp=date(int(v[1]or year),int(v[2]),int(v[3]))
        except ValueError:continue
        left=t[max(0,v.start()-13):v.start()];right=t[v.end():v.end()+18]
        if re.search(r'不是|未核|假定|可能|大约|收到|签收|收信|寄到日|旧版|更正|据说|前后',left[-6:]+right[:4]):continue
        if re.search(r'寄出|寄发|邮寄|发信日|付邮|投邮',left[-6:]) or re.search(r'^(?:美国)?(?:irs|国税局|税局|税务局)?.{0,11}(?:寄出|寄发|邮寄|投邮|寄到|寄给|付邮)',right):
            if not re.search('收到|签收|收信|预计|改期|将于|拟|已撤回',right.split('。')[0][:12]):ps.append(stamp)
    return ps

def _record(k,statement,pieces,evidence,op):
    return {'key':k,'point':statement,'allow':pieces,'doc':evidence['id'],'basis':evidence['sha256'],'type':op}

def payment_preview(text,entry,rule):
    """Only a gross total and independently stated local fee can give a conditional net.
    No waiver inference, currency conversion, undocumented allocation or external execution."""
    from decimal import Decimal,localcontext
    from fractions import Fraction
    if re.search(r'含税倒算|净价|净额合同|税后价|代为承担|全额到手|汇率|折算|已批[准复]|外币|冲突|争议|作废|不可靠|已撤|已获.{0,5}减免|已提供.{0,5}批复|未经核实',text):return []
    if not re.search(r'毛额|税前|总价|未扣|总额|总款|总金额',text):return []
    if not re.search(r'签[署字的]|已签|已确认|已验证|验收|已核|双方确认|约定|分摊凭证',text):return []
    if not re.search(r'非居民|境外.{0,5}公司|外国.{0,4}公司|海外.{0,4}公司|外国.{0,4}企业|独立.{0,5}公司|非雇佣',text):return []
    unit=rule['unit']
    # Every amount must have its own unit. Never infer currency from geography.
    typed=re.findall(r'(?<![\d.,\-])(\d+(?:\.\d{1,4})?)(万|千)?(美元|加元|欧元|人民币|港元|英镑|元|cad|usd|eur)',text)
    if len(typed)!=2 or not all(u in (unit,*rule.get('currencies',())) for _,_,u in typed):return []
    locations='|'.join(map(re.escape,rule.get('local',[rule['region']])))
    if not re.search(r'(?:'+locations+r')(?:省|市|地区|境内|当地|的|提供|进行|完成|做|实地|派员){0,4}(?:现场|工作|服务|施工|调试|安装|执行|履约|培训|提供服务|设计|提供劳务)',text):return []
    vals=[]
    for v,m,u in typed:
        if len(v)>12:return []
        vals.append(Decimal(v)*{'':1,'万':10000,'千':1000}[m])
    if re.search(r'(其他国家|境外|国外|境外履行|境外部分|海外|非当地)(?:提供的|服务|工作|费用|部分|价值|金额|为|占|费|值|合计|设计|劳务|计|是|在){0,6}\d+',text):return []
    if not any(re.search(re.escape(prefix)+r'(?:现场|当地|服务|工作|费用|部分|价值|金额|为|占|费|值|合计|设计|劳务|计|是|在|价|报酬|调试|共|施工){0,7}\d+',text) for prefix in (rule['region'],'现场','当地','在加','境内')):return []
    total,base=vals
    if not (Decimal(0)<base<total) or not re.search('总额|总价|总款|发票|账单|合同',text):return []
    if not re.search(r'(?:现场|当地|在加|境内|'+rule['region']+r')(?:现场|当地|服务|工作|费用|部分|价值|金额|为|占|费|值|合计|设计|劳务|计|是|在|价|报酬|调试|共|施工){0,7}'+re.escape(''.join(typed[1])),text):return []
    rate=rule['percent']
    if rate not in entry['point']:return []
    p=Decimal(rate[:-1])
    with localcontext() as ctx:
        ctx.prec=36
        held=base*p/100;net=total-held
        if held!=held.quantize(Decimal('0.01')) or net!=net.quantize(Decimal('0.01')):return []
        verify=Fraction(base)*Fraction(p)/100
        if Fraction(held)!=verify or Fraction(net)!=Fraction(total)-verify:raise ValueError('money disagreement')
    show=lambda val:format(val.quantize(Decimal('1')) if val==val.to_integral_value() else val.quantize(Decimal('.01')),'f')+unit
    names=list(map(show,[total,base,held,net,total-base]))
    point='仅当总额为税前账单、当地服务分摊可靠、适用普通预扣且无有效减免时，境外部分'+names[4]+'，预扣'+names[1]+'×'+rate+'='+names[2]+'，实付'+names[0]+'−'+names[2]+'='+names[3]+'。'
    return [_record('gross_to_net',point,names,entry,'decimal+fraction')]

def derive(turns,basis):
    if len(turns)!=1:return []
    text=norm(turns[-1]);notes=[]
    if re.search(r'(?:更正|作废|撤销|日期不[确定详]|金额有误|失效|曾经|不再适用|有两种说法|待查明|日期冲突|金额冲突)',text):return []
    for entry in basis:
        op=entry.get('operator')
        if not op:continue
        kind=op['kind']; yearset,years=legal_years(text,'action')
        if kind=='days_after':
            stamps=_stamp(text,next(iter(yearset)) if len(yearset)==1 and (re.search(r'今天|今日|截至|今年',text)or len(years)==1) else None)
            if len(stamps)!=1 or (len(years)>1 and not re.search(r'(?:寄出|邮寄|寄发|发信)(?:时间|日[期子]?)(?:已经|已|经|均已|可以)?(?:确认|核实|核过|查实|无误)|(?:确认|核实|证实|已知)(?:寄发|邮寄|寄出|发信)',text) and not re.search(r'\d{4}年\d{1,2}月\d{1,2}日.{0,12}(?:寄出|寄发|邮寄)',text)):continue
            d=stamps[0]
            if not entry['start']<=d.year<=entry['end']:continue
            for dur in op['durations']:
                if dur not in entry['point']:continue
                n=int(dur[:-1]); a=_days_after(d,n)
                show=f'{a.year}年{a.month}月{a.day}日'
                notes.append(_record('nominal_deadline',f'若寄发日为{d.isoformat()}，加{dur}为{show}。仅日历初算，须核该分支、末日顺延及通知所列日期。',[show,f'{a.month}月{a.day}日'],entry,'date+calendar'))
        if kind=='due_month':
            yr,_=legal_years(text,'tax')
            if len(yr)!=1 or not re.search('日历年|自然年|历年制|12月31日结[账帐]|公历年',text):continue
            y=next(iter(yr))
            if y<entry['start'] or y>entry['end'] or re.search('短税年|非自然年|并非|财年调整',text):continue
            month,day=op['month'],op['day']
            if str(month)+'个月'+str(day)+'日' not in entry['point']:continue
            stamp=date(y+1,month,day)
            short=lambda d:f'{d.month}月{d.day}日'
            full=lambda d:f'{d.year}年'+short(d)
            notes.append(_record('regular_filing','按自然年度，通常原期限为'+full(stamp)+'，节假日及特殊期限另核。',[full(stamp),short(stamp)],entry,'calendar'))
            for ext in basis:
                key=ext.get('operator',{})
                if key.get('kind')!='extend' or key['duration'] not in ext['point']:continue
                dist=month-1+int(key['duration'].split('个')[0])
                future=date(y+1+dist//12,dist%12+1,day)
                notes.append(_record('extended_filing','按时有效延期时通常至'+full(future)+'，不推迟缴税，顺延另核。',[full(future),short(future)],ext,'calendar'))
        if kind=='sum_days':
            terms=re.findall(r'(?:最初|开头|年初|年末|最后|年尾|开年|年终|年尾的|年底|年初的)(\d{1,3})天',text)
            if len(terms)==2 and '连续' in text and len(years)==2 and years[0]+1==years[1] and re.search('最后|年末|年底',text) and re.search('最初|年初|开头',text) and not re.search('重复|重叠|不连续|至多|大约|合计不明',text):
                a,b=map(int,terms)
                if a>0 and b>0 and a+b<=365 and a+b==len(set(range(-a,0)).union(range(0,b))):
                    notes.append(_record('consecutive_days',f'连续两段在同一滚动期间内，按已给天数合计{a}天+{b}天={a+b}天，仍须确认适用期间。',[str(a+b)+'天',str(a+b)+'日'],entry,'sum+interval'))
        if kind=='withholding':notes+=payment_preview(text,entry,op)
    return notes


# Numeric checks apply equally to generated prose and repair. Mask only a
# precise document/period citation or conditional result, never a free digit.
def role_error(words,notes):
    for r in notes:
        if r['key']!='gross_to_net':continue
        orig,base,held,net,other=r['allow']
        for value,right,wrong in ((held,'预扣|扣缴|代扣|扣留|扣款','净付|实付|汇给|付给|转给|支付给|放款|实际支付|到账'),(net,'净付|实付|汇给|付给|转给|支付给|放款|实际支付|到账','扣缴|预扣|代扣|扣留|扣款')):
            if re.search('(?:'+wrong+')(?:(?:金额|额|共|为|税款|款|约|:|：|应|是|税|部分|款项|了|合计|给对方|给供应商|对方|公司|给|款给|供应商|净额|款项|合共|取|计|本次)){0,4}'+re.escape(value),words):return '付款与扣缴的金额口径颠倒，按已核算表分别对应，保留适用前提。'
            if value not in words or not re.search('(?:'+right+').{0,32}'+re.escape(value)+'|'+re.escape(value)+'.{0,8}(?:'+right+')',words):
                return '核对已给付款前提，按local分别明确预扣、实付两项，完整照抄数值及单位，不缩写成万。'
        if not re.search(r'若|如|仅当|按.{0,12}(?:已|可|当|核|资料|分摊|条件)|在.{0,20}(?:时|前提|条件|下)|假定|确认|依据|以.{0,17}为准',words):
            return '保留试算的分摊及减免前提，金额仅在核实后适用。'
    return ''

def typed_evidence(prose,rows,notes):
    """Return a checking projection only. Never substitute a word in the displayed answer."""
    if not any(r.get('practice')for r in rows):return prose
    tokens=[]
    for note in notes:
        for val in note['allow']:tokens.append((val,'date' if '月'in val and '日'in val else 'derived'))
    for row in rows:
        # Only identifiers present in the checked passage can serve as form/case references.
        for term in re.findall(r'(?<![a-zA-Z0-9])(?:[A-Z][A-Z0-9]{0,5}-[0-9]{1,5}/[0-9]{2,4}案|[A-Z][0-9][A-Z]-[A-Z]{1,4})(?![A-Za-z0-9])',row['point']):
            tokens.append((term,'form'))
        for val in row.get('literals',[]):
            if val not in row['point']:continue
            if val.endswith('表'):
                tokens.extend([(val,'form'),('Form '+val[:-1],'form'),('Form'+val[:-1],'form'),('表'+val[:-1],'form'),(val[:-1]+'号表','form'),('表格'+val[:-1],'form')])
            elif val.endswith(('美元','元')) or val.endswith('%'):
                tokens.append((val,'rule'))
                tokens.extend((u,'rule') for u in row.get('aliases',{}).get(val,()))
                if val.endswith('美元')and val[:-2].isdigit() and int(val[:-2])%1000==0:
                    tokens.append((str(int(val[:-2])/10000).removesuffix('.0')+'万美元','rule'))
            elif val.endswith(('次','笔','户','人','件','份','欧元','澳元','英镑','港元','加元')):
                tokens.append((val,'rule'))
            elif val.endswith(('日','天','个月','月底')):
                tokens.append((val,'period'))
                if re.fullmatch(r'\d+[天日]',val):tokens.append((val[:-1]+('天' if val[-1]=='日'else '日'),'period'))
                if '个完整' in val:tokens.append((re.sub('个完整境外日','天',val),'period'))
    s=prose
    for tok,kind in sorted(set(tokens),key=lambda t:-len(t[0])):
        def apply(m):
            prefix=s[:m.start()];suffix=s[m.end():];p=prefix[-24:]
            if re.search(r'[\d.,，]\d$|[\d.]$',prefix) and prefix[-1:] not in '，,':return m[0]
            if re.match(r'[0-9%％‰万千元块折]|美元|加元|欧元|港币|人民币|美金|亿|号|利率',suffix):return m[0]
            if kind=='form' and (re.search('(?:金额|为款|到账|实缴|应缴|实付|实扣|共计|美元|人民币|加元)$',p) or re.match('[一-龥]币',suffix)):return m[0]
            if kind in ('date','period') and re.search(r'(?:用户|你|他|客户|她|申请人|贵方|您)?(?:已|已经|实际)(?:住了|在场|在境外|逗留|住满|已满|等待|待满|停留|缴纳|支付|到账)$',p):return m[0]
            if kind=='rule':
                if re.search(r'(?:实际|已)(?:缴|付|扣|收|交|汇|支付|预缴|申报|入账|扣除|缴纳|收取|到账|缴清)(?:了|税|款|金额|的款|总计|税款|共|约|共计|为|达|[：:]){0,3}$',p):return m[0]
                if not re.search(r'门槛|不高于|不超过|超过|高于|不少于|少于|不低于|以上|以下|达到|低于|限额|上限|至少|起点|标准|不少于|小于|少于|界限|分界|界点|罚款|通常罚|可能罚|罚金|预扣|扣缴|代扣|比例|税率|持股|持有|满|不及|等于|×',p[-13:]+suffix[:5]):return m[0]
            return '已核引用'
        s=re.sub(re.escape(tok),apply,s,flags=re.I)
    return s


# A comparison may be checked from the document and the customer's numbers even
# if a tax classification still has to be made by a qualified professional.
from decimal import Decimal
import operator as _op
_OP = {'不足':_op.lt,'未达':_op.lt,'少于':_op.lt,'低于':_op.lt,'小于':_op.lt,'不满':_op.lt,
       '不超过':_op.le,'未超过':_op.le,'不高于':_op.le,'不多于':_op.le,'至多':_op.le,'小于等于':_op.le,
       '超过':_op.gt,'大于':_op.gt,'高于':_op.gt,'多于':_op.gt,'大于等于':_op.ge,
       '至少':_op.ge,'达到':_op.ge,'不少于':_op.ge,'未少于':_op.ge,'不低于':_op.ge,'不小于':_op.ge,'等于':_op.eq}
_BOUND = re.compile(r'('+'|'.join(sorted(_OP,key=len,reverse=True))+r')(?=\d)')
_SIZE = re.compile(r'(?<![0-9.\-+负±])([0-9]{1,12}(?:\.[0-9]{1,4})?)(万|千)?(天|日|个月|个|次|笔|人|欧元|欧|美元|加元|人民币|英镑|港元|澳元|件|份|户|%)(?![\d.])')
def _dimension(m):
    return Decimal(m[1])*{'万':10000,'千':1000,None:1}[m[2]],{'欧':'欧元'}.get(m[3],m[3])
def _bounds(entry):
    s=norm(entry.get('point',''))
    for sign in _BOUND.finditer(s):
        rhs=_SIZE.match(s,sign.end())
        if rhs and rhs[0] in entry.get('literals',[]) and s[max(0,sign.start()-1):sign.start()] not in ('不','未','非'):
            yield sign[1],rhs
def compare_controls(turns,rows,actors):
    """Numeric relations only. No assumption that an actor is legally in scope."""
    if len(turns)!=1 or not actors:return []
    text=norm(turns[0])
    if re.search(r'作废|更正|撤回|折合|约为|近似|可能|缺失|不确定|部分重叠|合并计算',text):return []
    bounds=[(name,lim,r)for r in rows for name,lim in _bounds(r)]
    if not bounds:return []
    out=[]
    for name in actors:
        fragments=[re.split(r'[，,。;；、]|'+'|'.join(map(re.escape,actors)),f)[0]for f in text.split(name)[1:]]
        available=[f for f in fragments if _SIZE.search(f)]
        if len(available)!=1:continue
        fragment=available[0]
        if re.search(r'不含|约|未|冲突|并非|参考|最多|不到|不超过|至少|低于|超过|高于|少于|不足|[+-]|减|退',fragment):continue
        for sign,lim,row in bounds:
            q,unit=_dimension(lim)
            vals=[v for v in _SIZE.finditer(fragment) if _dimension(v)[1]==unit]
            if len(vals)!=1:continue
            val=vals[0];x=_dimension(val)[0]
            if unit in ('日','个月') and re.search(r'月\d+日|年\d+月',fragment):continue
            ok=_OP[sign](x,q)
            order='<' if x<q else '>' if x>q else '='
            if ok!= {'<':_OP[sign](1,2),'>':_OP[sign](2,1),'=':_OP[sign](1,1)}[order]:raise ArithmeticError('relation')
            point=name+' '+val[0]+order+lim[0]+'，'+('满足' if ok else '不满足')+'“'+sign+lim[0]+'”'
            out.append(_record('numeric_relation',point,[],row,'decimal+order'))
    return out if 0<len(out)<=12 else []
def comparison_error(words,notes):
    checks=[n for n in notes if n['key']=='numeric_relation']
    if not checks:return ''
    text=norm(words)
    for segment in re.split(r'[。!?？!；;]',text):
        for sign in _BOUND.finditer(segment):
            rhs=_SIZE.match(segment,sign.end())
            if not rhs:continue
            remaining=segment[:sign.start()]
            if remaining.endswith(('不','未','非','是否','如果','若','需','能否','应','且','须')):continue
            quantity,unit=_dimension(rhs)
            candidates=[m for m in _SIZE.finditer(remaining)if _dimension(m)[1]==unit]
            if not candidates:continue
            lhs=candidates[-1]
            if len(remaining)-lhs.end()>18 or re.search(r'则|但|假设|还需|要求|限制|门槛|另|如果|需|可能|按|[。？]',remaining[lhs.end():]):continue
            anchor=remaining[:lhs.start()][-12:]
            owners={c['point'].split(' ',1)[0]for c in checks}
            who=max(owners,key=anchor.rfind)
            allowed=tuple(who+lhs[0]+op+rhs[0] for op in ('<','>','='))
            relevant=who in anchor and any(norm(c['point']).startswith(allowed) for c in checks)
            if relevant and not _OP[sign[1]](_dimension(lhs)[0],quantity):
                return '数字大小关系冲突。核对同一对象、同一单位和是否包含等号。先区分适用对象，再逐条件核对。'
    return ''

