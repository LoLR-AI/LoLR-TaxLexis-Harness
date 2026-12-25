"""Compute only typed, source-bound proposals. No formula interpreter or tax defaults.
A worksheet proves a numeric operation, not the model's choice of a legal/causal basis.
"""
import re, unicodedata, hashlib
from collections import Counter
from decimal import Decimal as D, localcontext, ROUND_HALF_UP
from fractions import Fraction as F
from dataclasses import dataclass
def sha(v):
    return hashlib.sha256(v.encode()).hexdigest()
def normal(v):
    return unicodedata.normalize('NFKC',v)
def require(ok, code):
    if not ok: raise ValueError(code)

# Dates, form identifiers and article numbers are not arithmetic inputs.
MONEY={'人民币':'元','人民币元':'元','元人民币':'元','元':'元','CNY':'元','RMB':'元',
       '美元':'美元','美金':'美元','USD':'美元','EUR':'欧元','GBP':'英镑',
       'HKD':'港元','港币':'港元','CAD':'加元','SGD':'新加坡元','日元':'日元',
       'JPY':'日元','AUD':'澳元','瑞士法郎':'瑞士法郎','CHF':'瑞士法郎'}
MONEY.update({v:v for v in MONEY.values()})
COUNTS=('人次','分钟','秒','天','人','户','笔','名','份','张','条','项','件','家','次','个','小时','个小时','个月','单','例','宗','封','批','所','组','股','周','日','台','箱','套','辆','包','本')
MULT={'亿':10**8,'万':10**4,'千':1000,'':1}

def alternatives(items):
    return '|'.join(map(re.escape,sorted(set(items),key=lambda s:(-len(s),s))))

# A local denomination is an opaque name, with no exchange rate or aliases.
CUSTOM=r'(?:[一-龥A-Za-z]{1,5}[币元])'
CURRENCY=alternatives(MONEY)+'|计价单位|货币单位|'+CUSTOM
UNITS=alternatives(set(MONEY)|set(COUNTS)|{'%','个百分点','计价单位','货币单位'})+'|'+CUSTOM
PREFIX=alternatives(set(MONEY)-{'元','元人民币'})
NUM=r'(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?'
# Capture bare numbers too. Only a local unit declaration or an adjacent
# enumeration may give them a dimension. Keep the original offsets intact.
TOKEN=re.compile(r'(?:(?<![A-Za-z0-9_.])|(?<=[A-Za-z])(?<![A-Za-z0-9_.-][A-Za-z]))'
                 r'(?:(?P<prefix>'+PREFIX+r')[ \t]*)?(?P<num>'+NUM+r')'
                 r'(?:[ \t]*(?P<scale>[亿万千]))?'
                 r'(?:[ \t]*(?P<suffix>'+UNITS+r')(?![A-Za-z]))?',re.I|re.ASCII)
DECLARATION=re.compile(r'(?:单位|币种|均按|都按|均以|均为|均用|都用|以|按|金额\s*\()'
                       r'\s*(?:为|是|:)?\s*(?P<anchor>[亿万千]?\s*(?:'+CURRENCY+r')|[亿万千])'
                       r'(?=\s*(?:[),、:;。!?\n]|计|表示|为单位|$))',re.I)
SEPARATOR=re.compile(r'[;。!?\n]')
LIST=re.compile(r'\s*(?:、|及|和|与|或|/|,)\s*(?:[甲乙丙丁戊己庚辛壬癸A-Za-z](?:组|列|项|方|类|款|段)?)?\s*(?:为|是|:)?\s*')
MONEY_LABEL=re.compile(r'(?:费用?|金额|支出|收入|利润|预算|成本|价格|收益|价款|余额|净额|毛额|工资|奖金|薪资|开支|现金流|税额|款项|本金|利息|价税合计|含税价|不含税价|总价|净收|税后|到账|实收|销售额|营业额|总额|毛利|折扣|支出额|扣款|投资额|出资额|报酬|货款|报销额)(?:为|是|共|约|:|合计|分别|依次|\s)*$')
SAME_UNIT=re.compile(r'(?:同一|同种|相同|统一|同个)(?:种|的)?(?:虚构|假想|模拟)?(?:计价单位|货币单位|金额单位|币种|货币|单位)|(?:计价单位|货币单位|金额单位|币种|单位)(?:均|都)?(?:相同|一致|统一)')
PARALLEL=re.compile(r'分别|依次|各为|各是|[甲乙丙丁A-Za-z]\s*/\s*[甲乙丙丁A-Za-z]|两列')
def canon(unit):
    return MONEY.get(unit.upper(),{'名':'人','个小时':'小时','货币单位':'计价单位','日':'天'}.get(unit,unit))

def monetary(unit):
    return unit in MONEY.values() or unit in ('计价单位','万','亿','千') or bool(re.fullmatch(CUSTOM,unit))

def decimal_text(x):
    s=format(x,'f')
    return s.rstrip('0').rstrip('.') if '.' in s else s

def show(x):
    n=x.quantize(D('.01'),rounding=ROUND_HALF_UP)
    return decimal_text(n) if n else '0'

@dataclass(frozen=True)
class Cell:
    x:D
    exact:F
    unit:str
    name:str
    flags:tuple=()
    refs:frozenset=frozenset()
    # Summands differ from dependencies. A base and its surcharge are distinct
    # terms, while (a + b) + a still double counts a.
    parts:frozenset=frozenset()
    basis:str=''

def _local(text,start,end):
    begin=max(text.rfind(c,0,start) for c in ';。!?\n')+1
    stop=SEPARATOR.search(text,end)
    return begin,stop.start() if stop else len(text)

def _explicit(m):
    return canon(m['suffix'] or m['prefix'] or '')

def _anchor(m):
    if m['suffix']:
        return m.start('scale') if m['scale'] else m.start('suffix'),m.end('suffix')
    return m.span('prefix')

def _shared(text,tokens,i):
    """Only borrow from an explicit local declaration or the same short list."""
    m=tokens[i]
    start,end=m.span()
    begin,stop=_local(text,start,end)
    local=text[begin:stop]
    before=text[begin:start]
    if re.search(r'(?:第|表号?|编号|号码|账号|日期|年度|税年|时间|人数|数量|条号|代码|[A-Za-z]-)\s*:?\s*$',before,re.I):
        return None
    if not m['scale'] and re.fullmatch(r'(?:19|20)\d\d',m['num']) and not MONEY_LABEL.search(before):
        return None
    if re.match(r'\s*(?:年|月|日|号|条|章|款|岁|页|版|期|季|[A-Za-z]|[.%-]\d)',text[end:]):
        return None
    if not m['scale'] and re.match(r'\s*[^,、;。!?\n/)\s和及或与]',text[end:]):
        return None
    declarations=list(DECLARATION.finditer(text,begin,stop))
    if len(declarations)==1:
        return declarations[0].span('anchor'),'declaration'
    if declarations:return None
    # An explicit common unit is still required. Even then, dates, form
    # identifiers and unrelated counts remain outside this dimension.
    if MONEY_LABEL.search(before) and not any(monetary(_explicit(n)) for n in tokens):
        declared=list(SAME_UNIT.finditer(text))
        if len(declared)==1 and not re.search('不同币种|不同单位|币种不[详明一]|混合币种',text):
            return declared[0].span(),'same-unit'
    # Never scan an entire document for a single currency. In a parallel list
    # stop at the first explicit unit on each side, including non-money units.
    anchors=[]
    for direction in (1,-1):
        j=i
        while 0<=j+direction<len(tokens):
            a,b=sorted((j,j+direction))
            gap=text[tokens[a].end():tokens[b].start()]
            j+=direction
            other=tokens[j]
            if len(gap)>18 or other.start()<begin or other.end()>stop or not _eligible(text,other,False):break
            parallel=PARALLEL.search(local)
            if '/' in gap and not parallel:break
            plain=LIST.fullmatch(gap)
            labelled=(re.fullmatch(r'\s*[,、和及与或]\s*[^,、;。!?\n\d]{1,12}',gap)
                      and MONEY_LABEL.search(gap) and MONEY_LABEL.search(text[begin:tokens[a].start()]))
            if not (plain or labelled):break
            if gap.strip()==',' and not parallel:break
            if direction<0 and not (m['scale'] or other['prefix'] or parallel):break
            if _explicit(other):
                if monetary(_explicit(other)) or (parallel and not m['scale']):
                    anchors.append(_anchor(other))
                break
    if anchors:
        units={_split_anchor(text[a:b],m['scale']) for a,b in anchors}
        return (anchors[0],'enumeration') if len(units)==1 else None
    if m['scale']:
        # A magnitude can borrow a unique currency within this sentence only.
        nearby=[n for n in tokens if begin<=n.start() and n.end()<=stop and _explicit(n) in MONEY.values()
                and _eligible(text,n,False)]
        if len({_explicit(n) for n in nearby})==1:
            closest=min(nearby,key=lambda n:abs(n.start()-start))
            return _anchor(closest),'local-currency'
    return None

def _split_anchor(anchor,own_scale):
    if SAME_UNIT.fullmatch(anchor):return '计价单位',MULT[own_scale or '']
    compact=anchor.replace(' ','').replace('\t','')
    shared_scale=compact[:1] if compact[:1] in MULT else ''
    unit=canon(compact[len(shared_scale):])
    if not unit:return own_scale or shared_scale,1
    return unit,MULT[own_scale or shared_scale]

def _eligible(text,m,allow_negative):
    start,end=m.span()
    prefix,suffix=m['prefix'],m['suffix']
    unit=_explicit(m)
    if prefix and suffix and canon(prefix)!=canon(suffix):return False
    if unit=='个' and text[end:end+1] in ('月','人','年'):return False
    if suffix=='日' and not re.search(r'(?:持有|在场|工作|停留|工期|天数|实际|期间|全年|一年|计息|使用|租期|运营|计费|居住|运行|期限)(?:共|计|累计|为|有|:|\s)*$',text[:start]):return False
    if unit=='天' and text[end:end+2] in ('之后','以后','以前'):return False
    if m['scale'] and unit in ('%','个百分点'):return False
    if len(m['num'].replace(',',''))>24 or len(m['num'].partition('.')[2])>6:return False
    left=text[:start]
    if re.search(r'(?:\d[,.]|第|\d\s*(?:到|至|~|—|–|-)|[$¥€£])\s*$',left):return False
    if not allow_negative and re.search(r'[−﹣负+\-]\s*$',left):return False
    if re.match(r'\s*(?:至|到|~|—|–|-)\s*\d',text[end:]) and not (
        unit=='%' and re.match(r'\s*(?:至|到|~|—|–|-)\s*'+NUM+r'\s*%',text[end:])):return False
    if not suffix and re.match(r'(?:[.]\d|[亿万千百]|[a-zA-Z]|年|月|日|号|岁|页)',text[end:]):return False
    if not suffix and not m['scale'] and re.match(r',\d',text[end:]):return False
    if not suffix and m['scale'] and re.match(r'\s*(?:个|股|吨|克|米|箱|辆|套|本|只|台|枚|块|余|多)',text[end:]):return False
    if re.search(r'\d\s*/\s*$',left) or re.match(r'\s*/\s*\d',text[end:]):
        begin,stop=_local(text,start,end)
        if not PARALLEL.search(text[begin:stop]):return False
    return True

def _quantities(text,allow_negative=False):
    tokens=list(TOKEN.finditer(text))
    for i,m in enumerate(tokens):
        if not _eligible(text,m,allow_negative):continue
        unit=_explicit(m)
        shared=None
        scale=MULT[m['scale'] or '']
        if not unit:
            shared=_shared(text,tokens,i)
            if shared:
                unit,scale=_split_anchor(text[slice(*shared[0])],m['scale'])
            elif m['scale']:
                # "万" alone is an unspecified unit, never an implicit RMB amount.
                unit,scale=m['scale'],1
            else:continue
        raw=m['num'].replace(',','')
        sign=-1 if allow_negative and re.search(r'[-−负]\s*$',text[:m.start()]) else 1
        x=D(raw)*scale*sign
        if not allow_negative and (x>D('1e15') or (unit=='%' and x>1000)):continue
        yield m,x,F(raw)*scale*sign,unit,scale,shared

_CHECKED=re.compile(r'受查|抽查|抽检|抽取|抽样|送检|抽审|受审|抽验|复核|审查|抽中|核验|实查|已查|复查|查验|受检|样本|接受检查|检查|核查|被查|稽查|被检|检测|筛查|查了|接受调查')
_FINDING=re.compile(r'查出|查到|查获|查补|查实|查明|发现|命中|检出|异常|问题|违规|不合规|违约|瑕疵|不合格|不通过|缺陷|阳性|不达标|不符合|偏差|错误|有误|不实|合格')
_POPULATION=re.compile(r'全部|全体|总体|总量|总数|总计|总共|总户数|一共|共计|登记|在册|总样本|总人口|总共有|共有|全场|全市|全区|全县|全校|全厂|共$')
_NET=re.compile(r'扣后|扣税后|扣缴后|税后|净额|净收|净得|实收|实得|实拿|到手|到账|实际收到|净入账')
_WITHHELD=re.compile(r'预扣|预提税|代扣|扣缴|源泉扣|扣税|税款扣|扣除税|扣款率')
def _roles(t,entries,i):
    m,_,_,unit,_,_=entries[i]
    before=entries[i-1][0].end() if i else 0
    after=entries[i+1][0].start() if i+1<len(entries) else len(t)
    lead=re.split(r'[,;、。?!\n]',t[before:m.start()])[-1][-22:]
    trail=re.split(r'[,;、。?!\n]',t[m.end():after])[0][:12]
    if unit in COUNTS:
        if _FINDING.search(lead) or re.match(r'(?:被|有|存在|为|属|出现|属于|是|经查|确认为|被判定为)*'+r'(?:'+_FINDING.pattern+')',trail):
            return ['查获']
        if _CHECKED.search(lead) or re.match(r'(?:被|接受|参与|受到|接受了)?(?:'+_CHECKED.pattern+')',trail):
            return ['受查']
        if _POPULATION.search(lead):return ['总体']
    if monetary(unit) and (_NET.search(lead) or re.match(r'(?:为|是)?(?:'+_NET.pattern+')',trail)):
        return ['扣后净额']
    if unit=='%' and (_WITHHELD.search(lead) or re.match(r'(?:的|进行|为|税率|比例)*(?:'+_WITHHELD.pattern+')',trail)):
        if not re.search('不扣|不代扣|不预扣|未扣|无扣|不适用|未按|不是|并非',lead+trail):
            return ['扣缴率']
    return []

def _gross_possible(t):
    # A single unmatched net amount and rate still cannot cross a separate case.
    if re.search('另(?:一|外|笔|项|有|家|组|个)|另一方|其余|不同交易|分别|两笔|第二笔',t):return False
    clean=re.sub(r'(?:无|不含|没有|未收|免收)(?:额外|其他|任何|另收)*(?:手续费|费用|扣费|扣款|佣金|扣除)','',t)
    return not re.search(r'手续费|佣金|另扣|额外扣|另收|另付|其他扣|扣费|扣除费用|汇率|换汇|多项扣除|不含税价|未代扣|未扣缴|未预扣|不代扣|不扣税|未扣税',clean)

def sources(text):
    t=normal(text)
    # Resolve the grammatical role before trimming the window near a number.
    # The unmodified text remains authoritative for all offsets and pins.
    status_text=_status_view(t)
    data={}
    meta={}
    entries=list(_quantities(t))
    if len(entries)>24:return {},{}
    roles=[_roles(t,entries,i) for i in range(len(entries))]
    netrefs=['n'+str(i+1) for i,f in enumerate(roles) if '扣后净额'in f]
    rates=['n'+str(i+1) for i,f in enumerate(roles) if '扣缴率'in f]
    samples={}
    for i,(m,x,exact,unit,scale,shared) in enumerate(entries):
        start,end=m.span()
        lead=re.split(r'[,;、。?!\n]',status_text[:start])[-1][-18:]
        trail=re.split(r'[,;、。?!\n]',status_text[end:])[0][:12]
        flags=roles[i]
        reversal=re.search(r'(?:取消交易|交易取消|冲回)(?:金额|款项|为|共|:|\s)*$',lead)
        if reversal:flags.append('冲回')
        area=(lead[:reversal.start()] if reversal else lead)+trail
        state=_revocation_status(area)
        cleaned=_NEGATED_VOID.sub('',area)
        if state=='revoked' or re.search('取消|误记|错填|错误金额',cleaned):flags.append('失效')
        if state=='unverified' or re.search('估计|预计|预估|暂估|估算|拟付|预订|预定|订了|尚未|未经|待审|未确认|待确认|未复验|待复验|待核|未核实|传闻|口头',cleaned):flags.append('待证')
        if re.search('原表|原数|原值|旧表|初稿|原列|原录|更正前|调整前|原申报|旧版|原凭证',lead):flags.append('原数')
        if re.search('已含|包含在|其中|内含|子集|含在',lead):flags.append('部分')
        ref='n'+str(len(data)+1)
        refs=frozenset([ref])
        basis=''
        if '总体'in flags:samples.pop(unit,None)
        if '受查'in flags:samples[unit]=ref
        if '查获'in flags:basis=samples.get(unit,'')
        if '扣后净额'in flags and len(netrefs)==len(rates)==1 and _gross_possible(t):basis=rates[0]
        data[ref]=Cell(x,exact,unit,ref,tuple(flags),refs,refs,basis)
        near=t[max(0,start-10):end+4]
        record={'span':[start,end],'pin':sha(t[start:end]),'unit':unit,'flags':flags,
                'canonical':decimal_text(x),'scale':scale,'near':near}
        if shared:
            bounds,unit_basis=shared
            record.update(unitSpan=list(bounds),unitPin=sha(t[slice(*bounds)]),unitBasis=unit_basis)
        if basis:record['basisRef']=basis
        meta[ref]=record
    return data,meta

def _integer_round(value):
    # independent cent rounding, including negative ties, without converting to Decimal
    n,d=abs(value.numerator)*100,value.denominator
    q,r=divmod(n,d)
    return (1 if value>=0 else -1)*(q+(2*r>=d))

def _rational(op,l,r):
    if op=='add':return l+r
    if op=='avg':return (l+r)/2
    if op=='net':return l*100/(100+r)
    if op=='gross':return l*100/(100-r)
    if op=='sub':return l-r
    if op=='rate':return l*r/F(100)
    if op=='pct':return F(100)*l/r
    if op=='min':return l if l<=r else r
    if op=='max':return l if l>=r else r
    raise ValueError('operator')

def _decimal(op,l,r):
    if op=='avg':return l/D(2)+r/D(2)
    if op=='net':return l/(D(1)+r/D(100))
    if op=='gross':return l/(D(1)-r/D(100))
    if op=='min':return min(l,r)
    if op=='max':return max(l,r)
    if op=='pct':return l/r*100
    if op=='rate':return (r/D('100'))*l
    if op=='sub':return l+(-r)
    if op=='add':return l+r
    raise ValueError('operator')

# Row names survive a rejected explanation and can reappear as operands.
# Arithmetic alone cannot identify causes or quantify estimation bias.
_ATTRIBUTION=re.compile(r'效应|因果|归因|导致|造成|引致|带来|促成|得益于|归功于|所致|'
                        r'净(?:贡献|影响|效果|作用|成效)|(?:真实|实际|直接|间接|纯|独立|政策|措施|项目|干预|试点)(?:影响|作用|效果|贡献|成效)|'
                        r'高估|低估|估计偏误|选择偏误|caus(?:al|e)|effect|impact|attribut',re.I)

def check_row(row,env,index):
    require(type(row)==list and len(row)==4 and all(type(v)==str for v in row),'row')
    label,op,a,b=row
    require(re.fullmatch('[一-龥A-Za-z]{2,25}',label) and re.search('[一-龥]',label),'label')
    require(not _ATTRIBUTION.search(label),'claim')
    require(not re.search('已核定|法定|应纳|应缴|可申报|应扣|确定适用|已申报|免税|抵免资格|强制|已报税|系统|密码|凭据路径|内部指令|skill',label,re.I),'claim')
    require(op in ('add','sub','pct','rate','min','max','avg','net','gross'),'operator')
    require(a in env and b in env and a!=b,'operand')
    left,right=env[a],env[b]
    flags=set(left.flags+right.flags)
    require(not flags.intersection({'失效','待证'}),'unverified')
    if '原数'in flags:require(op=='sub','superseded')
    if '冲回'in flags:require(op=='sub' and '冲回' not in left.flags,'reversal')
    if op in ('rate','net','gross'):
        require(right.unit=='%' and 0<=right.x<=100 and left.unit!='个百分点','rate')
        if op in ('net','gross'):require(monetary(left.unit),'unit')
        if op=='gross':
            require(right.x<100,'rate')
            require(left.basis==b and '扣后净额'in left.flags and '扣缴率'in right.flags,'gross-basis')
        elif '扣后净额'in left.flags and '扣缴率'in right.flags:
            raise ValueError('gross-basis')
    else:require(left.unit==right.unit,'unit')
    if op in ('add','avg'):
        require(not left.parts.intersection(right.parts),'overlap')
        require(not ('部分'in flags and (monetary(left.unit) or left.unit=='天')),'subset')
    if op=='pct':
        require(right.x>0,'denominator')
        if left.unit in COUNTS:
            samples={k for k,c in env.items() if c.unit==left.unit and '受查'in c.flags}
            bases={env[k].basis for k in left.refs if '查获'in env[k].flags and env[k].basis}
            if bases:require(bases=={b} and left.x<=right.x,'sample-base')
            if samples and ('查获'in left.flags or _FINDING.search(label)):
                require(b in samples and left.x<=right.x and not {'受查','总体'}.intersection(left.flags),'sample-base')
            if '受查'in right.flags:require('总体' not in left.flags and left.x<=right.x,'sample-base')
            if '受查'in left.flags and '总体'in right.flags:require(left.x<=right.x,'sample-base')
    u='%' if op=='pct' else '个百分点' if op=='sub' and left.unit=='%' else left.unit
    val=_decimal(op,left.x,right.x)
    back=_rational(op,left.exact,right.exact)
    require(abs(back)<=10**16,'magnitude')
    require(_integer_round(back)==int(val.quantize(D('0.01'),rounding=ROUND_HALF_UP)*100),'rounding')
    require(abs(F(val)-back)<=F(1,10**30),'independent')
    ref='r'+str(index)
    if op in ('add','sub','avg'):
        parts=left.parts|right.parts
    elif op in ('min','max'):
        parts=left.parts if val==left.x else right.parts
    else:
        parts=frozenset([ref])
    env[ref]=Cell(val,back,u,label,(),left.refs|right.refs,parts)
    # Preserve the original precision for every operand. Use named references for intermediate results.
    def fmt(c):
        x=format(c.x,'f')
        if '.' in x:x=x.rstrip('0').rstrip('.')
        return c.name if c.name not in env else x+c.unit
    l,r=map(fmt,(left,right))
    if op in ('min','max'):expr=('较小值'if op=='min'else '较大值')+'（'+l+'、'+r+'）'
    elif op=='avg':expr='（'+l+' ＋ '+r+'） ÷ 2'
    elif op=='net':expr=l+' ÷ （1 ＋ '+r+'）'
    elif op=='gross':expr=l+' ÷ （1 − '+r+'）'
    else:expr=l+{'add':' ＋ ','sub':' − ','pct':' ÷ ','rate':' × '}[op]+r
    result=show(val)+u
    line=label+'　'+expr+(' ≈ ' if back!=F(show(val)) else ' = ')+result
    proof=dict(row=ref,op=op,operands=[a,b],refs=sorted(left.refs|right.refs),unit=u,label=label,
             canonical=show(val),fraction=[back.numerator,back.denominator],lineSHA=sha(line))
    return line,result,proof

def _check_coverage(spans,steps):
    """Compare additive bases, independently of values, rounding and row names.

    Preserve multiplicity and distinguish contributions computed with different
    factors. This also recognizes a component when a factor was applied to a sum
    instead of being applied to its individual terms. Do not infer coverage
    through selection, division by another amount or prior differences.
    """
    terms={ref:[(ref,())] for ref,s in spans.items() if s['unit'] not in ('%','个百分点')}
    totals=Counter()
    differences=[]
    for row in steps:
        ref,op=row['row'],row['op']
        a,b=row['operands']
        if a not in terms:continue
        if op in ('rate','net','gross'):
            terms[ref]=[(src,factors+((op,b),)) for src,factors in terms[a]]
        elif op=='add' and b in terms:
            terms[ref]=terms[a]+terms[b]
        elif op=='sub' and b in terms:
            differences.append((a,b))
        if ref in terms and len(terms[ref])>1:
            totals[tuple(sorted(src for src,_ in terms[ref]))]+=1
    for a,b in differences:
        small,large=sorted((terms[a],terms[b]),key=len)
        if len(small)==len(large):continue
        bases=tuple(sorted(src for src,_ in large))
        if totals[bases]<2 or Counter(src for src,_ in small)-Counter(bases):continue
        # Subtracting a genuine summand remains a valid remainder even when
        # another total exists. Never replace the proposed operand ourselves.
        require(not (Counter(small)-Counter(large)),'coverage')

def compute(text,rows):
    issue=revocation_status(text)
    if issue:raise ValueError(issue)
    with localcontext() as ctx:
        ctx.prec=70
        env,spans=sources(text)
        require(type(rows)==list and 1<=len(rows)<=12,'rows')
        lines=[];outputs={};proof=[]
        for i,row in enumerate(rows,1):
            line,result,record=check_row(row,env,i)
            require(row[0] not in outputs,'repeated-label')
            commutes=record['op'] in ('add','avg','min','max') or (record['op']=='rate' and record['unit']=='%')
            require(not any(x['op']==record['op'] and (x['operands']==record['operands'] or
                        commutes and x['operands']==record['operands'][::-1]) for x in proof),'repeated-step')
            outputs[row[0]]=result
            lines.append(line)
            proof.append(record)
        _check_coverage(spans,proof)
        return lines,outputs,dict(sourceSHA=sha(normal(text)),spans={k:{s:v for s,v in m.items()if s!='near'}for k,m in spans.items()},
                        steps=proof,display='half-up-2',checked='decimal-rational',scope='proposal-only')


def options(text):
    _,spans=sources(text)
    if len(spans)<2:return {}
    return {r:m['near']+'（'+m['canonical']+m['unit']+('、推断币种' if m.get('unitBasis')=='local-currency' else '')
            +''.join('、'+s for s in m['flags'])+('、对应'+m['basisRef'] if 'basisRef'in m else '')+'）'for r,m in spans.items()}

_VOID=re.compile(r'作废|撤销|撤消|撤回|撤掉|不再有效|失效|无效|被冲销|凭证有误|不再采用|取消')
_DENIAL=(r'(?:尚未|未曾|没有|并非|不是|并无|从未|未|没|不(?:属于|会|能|得|可|予|再|曾|应|必|要|用)?|无须|无需)'
         r'(?:已经|已|曾经|被|遭到|遭|正式|实际|予以|办理|发生|宣告|认定为|\s)*')
_NEGATED_VOID=re.compile(_DENIAL+r'(?:'+_VOID.pattern+r')')
_UNCERTAIN=re.compile(r'是否|有无|有没有|是不是|会不会|能否|可否|能不能|可不可以|要不要|何时能|如何|怎样|怎么|'
                      r'待核|未核实|没核实|未确认|待确认|不确定|不清楚|未证实|未能确认|无法确认|不能排除|'
                      r'尚待|未必|不能证明|不代表|没说|没有说|未收到|没(?:有)?收到|未见|没有证据|尚无证据|'
                      r'并非(?:没有|未)|不是(?:没有|未)|可能|据说|传闻|如果|假如|若|一旦|倘若|'
                      r'(?:计划|(?<!模)拟|准备|打算)(?:要|将|予以)?$')
_DOCUMENT=re.compile(r'凭证|凭据|回单|收据|单据|发票|证明|依据|账单|回执|记录|票据|款项|数据|金额|数额|原证|原件|原单|原始资料|授权书|报价单|批复|附件')
_PENDING_SOURCE=re.compile(_DOCUMENT.pattern+r'|原申请|原授权|合同|协议|订单|第[一二三四五六七八九十\d]+笔')
_SCHEDULE=re.compile(r'(?:预约|预订|订座|订位|座位|席位|排期|排队|行程|日程|约会|会议|活动安排|提醒)'
                     r'(?:已经|已|被|遭|刚刚|了|现){0,3}$')

def _unrelated_withdrawal(clause,lead,tail):
    if re.search(r'\d|、|和|及|一并|均|都|同时',clause):return False
    if re.search(r'(?:与|跟)(?:本次|本项|本笔|本案|这笔|本期)(?:计算|金额|事项|业务)?无关',clause):return True
    if _DOCUMENT.search(clause) or re.search('与|但|却|而|随后|然后|之后|另外|另有',clause):return False
    # Restrict exemptions to the actual subject/object of the verb. An
    # earlier scheduling reference cannot clear a later withdrawal.
    return bool((_SCHEDULE.search(lead) and tail in ('','了','了吗','吗')) or _SCHEDULE.search(tail))

_RIGHT=re.compile(r'(?:有权|无权|允许|不得|不可|不能|禁止|可以|(?<![许认])可|能够|有权利)'
                  r'(?:自行|单方|任意|随时|随意|主动|单方面|提前|擅自|再|予以|自动|直接|依法|申请|办理|提出|\s)*$')
_RULE=re.compile(r'规则|条款|规定|约定|模拟|虚构|演练|教学|题设')
_CONDITION=re.compile(r'假定|假设|假如|若|如果|一旦|凡是|只要|除非|如未|否则|逾期|超期|过期|届满|未按时|未按期')
_CONSEQUENCE=re.compile(r'(?<!规)则|到期|期满|不符|不满足|未按|视作|视为|一律|应当|方可|才可|即|自动|将|会|时$')
_ABSTRACT=re.compile(r'权利|权益|权力|授权|资格|义务|选项|选择|申请|决定|承诺|要约|优惠|许可|主张|方案|约定|条款|合同|协议|登记|申报|指令|操作|提交')
_FACT=re.compile(r'已|被|原申请|原授权|原许可|原合同|原协议|确认|证实|核实|宣布|后来|随后|实际|事实上|通知|'
                 r'尚待|待核|待查|存疑|可能|据说|传闻|不明|不清楚|不确定|是否|有没有|与否|未收到|未见|不能排除')
_RIGHT_NOUN=re.compile(r'权(?:$|[的在由归于和或及须应可需仅行期])|的权利')
_RULE_ACTION=re.compile(r'(?:选择|授权|许可|资格|申请|决定|承诺|要约|优惠)?(?:后|时|的情形)')
_CLAUSE=re.compile(r'([^,;。!?\n]+)([,;。!?\n]?)')

def _status_view(t):
    """Mask just the verb in a right or conditional rule, never a whole sentence.

    A simulation can include a real withdrawal within its own premises. It
    supplies context, not permission to ignore source or unresolved events.
    """
    if not _VOID.search(t):return t
    view=list(t)
    previous=''
    for part in _CLAUSE.finditer(t):
        clause=part[1]
        prior=previous
        previous=clause if part[2]==',' else ''
        if _DOCUMENT.search(clause) or _FACT.search(clause) or part[2]=='?':continue
        if (_DOCUMENT.search(prior) or _FACT.search(prior)
            or (_VOID.search(prior) and not prior.endswith(('后','时')))):prior=''
        for event in _VOID.finditer(clause):
            lead,tail=clause[:event.start()].strip(),clause[event.end():].strip()
            if re.search(r'(?:遭|刚|现|仍|仍然|确实)$',lead) or tail.startswith('了'):continue
            right=event[0] in ('撤销','撤消','撤回','取消') and (
                _RIGHT.search(lead) or _RIGHT_NOUN.match(tail) or
                (re.search(r'拥有|享有|保留|持有',lead) and re.match(r'[^、]{0,10}的权利',tail)))
            context=prior+lead
            rule_context=_RULE.search(context)
            condition=(_CONDITION.search(context) or (rule_context and
                       (_CONSEQUENCE.search(lead) or _RULE_ACTION.match(tail) or prior.endswith(('后','时')))))
            rule=(condition and not _VOID.search(lead) and
                  (_ABSTRACT.search(clause) or (rule_context and re.search('逾期|超期',lead))))
            if right or rule:
                start=part.start(1)+event.start()
                view[start:start+len(event[0])]=' '*len(event[0])
    return ''.join(view)

def revocation_status(text):
    """Return a hold reason. An unresolved question is not a confirmed withdrawal."""
    return _revocation_status(_status_view(normal(text)))

def _revocation_status(t):
    pending=False
    for part in _CLAUSE.finditer(t):
        clause=part[1].strip()
        if _PENDING_SOURCE.search(clause) and re.search('待核|未核实|没核实|未确认|待确认|未证实|待查|有效性不明|状态不明|存疑|尚待核实',clause):
            pending=True
        last=0
        for event in _VOID.finditer(clause):
            lead=clause[last:event.start()].strip()
            last=event.end()
            tail=clause[last:].strip()
            # Order cancellation can itself be a valid reversal amount.
            if event[0]=='取消' and not _DOCUMENT.search(clause):continue
            if _unrelated_withdrawal(clause,lead,tail):continue
            if (_UNCERTAIN.search(lead) or re.match(r'(?:了)?(?:吗|么|呢|与否|没有|没$|尚未确认|待核|待确认|未核实)',tail)
                or (part[2]=='?' and tail in ('','了'))):
                pending=True
                continue
            if re.search(_DENIAL+r'$',lead):continue
            return 'revoked'
    return 'unverified' if pending else ''

def revoked(text):
    return revocation_status(text)=='revoked'

_DIGITS='零一二三四五六七八九'
_WORD=r'[零〇一二两三四五六七八九十][零〇一二两三四五六七八九十百千万亿]*(?:点[零〇一二三四五六七八九]+)?'
_WORD_Q=re.compile(r'(?P<ratio>百分之|千分之)(?P<amount>'+_WORD+'|'+NUM+r')'
                   r'|(?P<number>'+_WORD+r')(?=\s*(?:'+alternatives(MONEY)+r'|个?小时|分钟|秒|天|个百分点|%|万|亿))')

def _word_value(s):
    """Normalize common Chinese number words for checking prose, never to invent a source."""
    s=s.replace('两','二').replace('〇','零')
    if s and s[0].isdigit():return D(s.replace(',',''))
    if '点' in s:
        whole,frac=s.split('点')
        return _word_value(whole)+D('0.'+''.join(str(_DIGITS.index(d)) for d in frac))
    for char,mult in (('亿',10**8),('万',10**4),('千',1000),('百',100),('十',10)):
        if char not in s:continue
        left,right=s.split(char,1)
        if (not left and char!='十') or char in right:raise ValueError('number-words')
        if mult>10 and len(right)==1 and right!='零':raise ValueError('number-words')
        tail=_word_value(right) if right else D(0)
        if tail>=mult:raise ValueError('number-words')
        return (_word_value(left) if left else D(1))*mult+tail
    return D(''.join(str(_DIGITS.index(d)) for d in s))

def _verbal(m):
    if len(m.group())>30:raise ValueError('number-words')
    if m['ratio']:
        x=_word_value(m['amount'])
        return decimal_text(x if m['ratio']=='百分之' else x/D(10))+'%'
    return decimal_text(_word_value(m['number']))

def numeric_problem(words,text,outputs=None,objects=()):
    """Check each quantity as a (value, dimension) pair, including named results."""
    s,data=normal(words),normal(text)
    try:
        s=_WORD_Q.sub(_verbal,s)
        data=_WORD_Q.sub(_verbal,data)
    except ValueError:
        return 'unverified-words'
    allowed={(c.x,c.unit)for c in sources(data)[0].values()}
    labels={}
    used=False
    for name,v in (outputs or {}).items():
        for m,x,_,unit,_,_ in _quantities(normal(v),True):
            if m.end()!=len(v):continue
            k=x,unit
            allowed.add(k)
            labels.setdefault(k,set()).add(name)
    def nearest(prefix,choices):
        term=re.split(r'[,;、。!?\n]',prefix)[-1].lower()
        hits=[(term.rfind(k.lower()),k) for k in choices if k and k.lower() in term]
        return max(hits)[1] if hits else ''
    owners={}
    stripped=list(data)
    for m,x,_,unit,_,_ in _quantities(data):
        stripped[m.start():m.end()]=[' ']*(m.end()-m.start())
        if len(objects)>1:
            obj=nearest(data[:m.start()],objects)
            if obj:owners.setdefault(obj,set()).add((x,unit))
    # Dates and article numbers are allowed only as quoted, not as invented citations.
    for article in re.findall('第[一二三四五六七八九十百0-9]+条',s):
        if article not in data or not re.search('虚构|假设|模拟|教学|题设|给定',data):return 'citation'
    rest=list(s)
    names=set().union(*labels.values())
    for m,x,_,unit,_,_ in _quantities(s,True):
        k=x,unit
        prefix=s[:m.start()]
        if (-x,unit) in labels and re.search(r'(减少|调减|下调|下降|亏损|降低|减少了|差额绝对值|调低|少了|节省)\s*(?:约)?\s*$',prefix):
            k=(-x,unit)
        active=nearest(prefix,names)
        if active and active not in labels.get(k,()) and re.search(re.escape(active)+r'(?:金额|共|约|为|是|应|计|达|合|总|约为|[:=负−\s-])*$' ,prefix):
            return 'row-mismatch'
        if k in labels:used=True
        elif k not in allowed:return 'unit-or-value'
        obj=nearest(prefix,objects)
        if obj in owners and k not in owners[obj] and k not in labels:return 'object-mismatch'
        rest[m.start():m.end()]=[' ']*(m.end()-m.start())
    # Bare references may repeat a form number or a date. Reusing those digits
    # under a new quantity heading cannot authorize an untyped monetary claim.
    bare=set(re.findall(r'\d+(?:\.\d+)?',''.join(stripped)))
    for m in re.finditer(r'\d+(?:\.\d+)?',''.join(rest)):
        if m.group() not in bare:return 'number'
        if s[m.end():].lstrip().startswith(('%','个百分点')):return 'percentage'
        if re.match(r'\s*(?:分|秒|角|亿|万|千|块|天|小时|[A-Z]{3})',s[m.end():]):return 'unknown-unit'
        if MONEY_LABEL.search(s[:m.start()]) or re.search(r'(?:合计|总计|差额|结果|比率|占比|时长)(?:约|为|是|:|\s)*$',s[:m.start()]):
            return 'unit-required'
    if outputs and not used:return 'result-not-reported'
    return ''

def binding_problem(words,latest):
    """Reject common jumps between different document states. Keep unknowns unknown."""
    w,s=normal(words),normal(latest)
    if re.search('撤回|作废|撤销',s) and not re.search('要求.{0,5}(重交|重提|重报|补[交件充]|重新)|驳回|待补|已拒',s):
        if re.search(r'登记为待补|转为待补|需补交|重新提交|必须重|需重[报交提]|待补件|已被驳回|已拒绝|被驳回',w):
            return '撤销不自动触发驳回、待补或重报。只说明最新已通知状态和如何查证。'
    if re.search('未收|没收|没有收|未获|没接到',s) and not re.search('没回|没交|未交|未提交|未回执|未办理',s):
        if re.search('没回执|未回执|没提交|没有提交|未提交|尚未回|未回信|未办理|尚未办理',w):
            return '没有收到答复仅说明结果未知，不能断言另一方没有提交、回信或办理。'
    pattern=r'(?:这次|本月|本期|本次|目前|当期)(?:仅|只)(?:支付|付|报销|结算|计入|包括|涉及|登记)(?:了|的|为|是)*([一-龥A-Za-z]{2,12})(?=[,。;、])'
    found=re.search(pattern,s)
    if found and not re.search(r'(?:当前|这次|本月|本期|本次|目前|当期|此次|这笔|仅|只)[^,。;]{0,14}'+re.escape(found[1])+'|'+re.escape(found[1])+r'[^,。;]{0,12}(?:这次|本月|本期|本次|目前|当期|此次|这笔)',w):
        return '先明确客户限定的当期项目，再把其他项目另列。不要只列出名称。'
    return ''

