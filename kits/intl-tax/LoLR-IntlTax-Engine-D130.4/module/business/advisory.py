"""Offline evidence navigation and content-aware client presentation. No network, no case IDs."""
from pathlib import Path
import datetime as dt, hashlib, json, re
import source_scope as scopes
from urllib.parse import urlsplit
from functools import lru_cache

def sha(text):return hashlib.sha256(text.encode('utf-8')).hexdigest()
ROOT=Path(__file__).resolve().parent
BOOK_HASH='28b6e82475fcd6c7546612c6b299120f54667df30a63deda23e3a35461e1a6f9'
HOSTS={'fgk.chinatax.gov.cn','www.mof.gov.cn','www.govinfo.gov','uscode.house.gov','www.irs.gov','www.ird.gov.hk','www.gov.uk','www.iras.gov.sg','www.oecd.org','www.canada.ca','www.chinatax.gov.cn','www.taxpayeradvocate.irs.gov','www.ustaxcourt.gov','home.treasury.gov','eur-lex.europa.eu','taxation-customs.ec.europa.eu'}
def approved_url(link):
    try:
        x=urlsplit(link)
        return (x.scheme=='https' and x.netloc in HOSTS and (not x.query or x.netloc=='eur-lex.europa.eu' and re.fullmatch('/legal-content/(EN|FR)/TXT/(HTML/)?',x.path) and re.fullmatch('uri=CELEX(?::|%3A)[A-Z0-9-]{6,32}',x.query)) and not x.fragment and len(x.path.strip('/'))>4
          and '..' not in x.path and not re.search(r'[^a-zA-Z0-9_/%.~-]',x.path) and not re.search('%(?!28|29)',x.path))
    except (ValueError,TypeError):return False

@lru_cache(maxsize=1)
def book():
    raw=(ROOT/'official.json').read_bytes()
    if hashlib.sha256(raw).hexdigest()!=BOOK_HASH:raise ValueError('reference snapshot')
    obj=json.loads(raw)
    if obj['schema']!=1 or any(not approved_url(v['url']) or k!=v['id'] or not v['anchors']
            or not re.fullmatch('[a-f0-9]{64}',v['sha256']) for k,v in obj['registry'].items()):
        raise ValueError('unverified official resource')
    return obj

SOURCE=re.compile(r'依据|原[文址]|出处|官方|法源|条文|(?:政策|法规|官方|法律|原|具体|附|依据|提供|哪一?|对应|适用|第.{1,6})条款|法规|法条|引用|链接|网址|官网|第.{1,6}条|政策文件|一手资料|来源链接|文号|法律根据|权威来源')
NO_SOURCE=re.compile(r'(?:不需要|不必|不要|不用|无需|无须|请勿|免去|省略|不附|不列|别)(?:再|给我|提供|附上|列出|单独|额外|具体|标明|标注|给|加|附|带|写|贴|放|官方|政策){0,4}(?:引用|链接|网址|出处|法条|原文|文号)(?![一-龥]*(?:吗|么)[？?])')
def single_paragraph(q):
    return bool(re.search('(?:只|仅|就|用|写|给|发).{0,6}一(?:小)?段(?:话|文字|能|可|就|直|$)|不分段|限一段|一段.{0,6}(?:转发|发给)',q))

def style(question):
    if scopes.split_output(question):return 'dual'
    # Explicit deliverables outrank incidental words in case descriptions.
    if re.search('先.{0,8}(?:问|追问).{0,9}(?:一个问题|一件事)|只问一',question):return 'question'
    if re.search('(?:模拟|情景|两轮|三轮|多轮|一段|写).{0,10}对话|角色扮演|一问一答',question):return 'dialog'
    if re.search('另写|再写|栏目名|小标题',question) and re.search('一句|说明|注释',question):return 'caption'
    if re.search('替换|改写|改成|草拟|修订|重写',question) and re.search('措辞|条文|文案|文字|条款|指引|规定|通知',question):return 'revision'
    if re.search('批注|旁注|评语',question):return 'annotation'
    if re.search('只要.{0,4}(结论|结果)|只回答结果|只用一句|一句话|只需一句|简明扼要',question):return 'brief'
    if re.search('短函|致客户|客户信|给客户的信',question) or single_paragraph(question):return 'message'
    if re.search('复核意见|审阅意见|审核意见|核查意见',question):return 'review'
    if re.search('只问一|只追问|只提一个|问我一个|一个问题|仅问一|先问一|先问我|先澄清一',question):return 'question'
    if re.search('一句|只说|只答|只告诉|几个字|简短回答|直接给.{0,4}(?:结论|结果)|只给.{0,4}(?:结论|答案|结果)|简明扼要|别展开|不展开|仅需结论|仅回答',question):
        return 'brief'
    if re.search('系统性|体系化|系统分析|全面分析|完整分析|详细分析|全面评估|方案论证|系统地|综合咨询|决策建议|分析备忘录|系统梳理|咨询方案|分析路径|推理过程|写出判断过程',question):return 'plan'
    if re.search('系统(?!看到|中|内|里|显示|提示|录入|生成)|制度评审|政策短评|体系|完整|全面|备忘录|研究|政策评估|深入|多角度|分析框架|分析报告|决策建议|诊断报告|结构化|论证|方案书|政策简报|内部意见|专题|分层分析|培训提纲',question):return 'memo'
    if re.search('清单|步骤|逐项|待办|办理顺序|行动项|按顺序|怎么操作|列.{0,4}事项|每一步|逐条|先做什么.*再|操作流程|分工|条列',question):return 'actions'
    if re.search('回函|回信|邮件|函件|转发|回一封|回复.{0,6}客户|写给|发给|给.{0,5}(?:拟|写)|对客|微信|话术',question):return 'message'
    if re.search('讲义|课堂|教案|科普|教学|学生|授课|培训|通俗|小白',question):return 'teach'
    if re.search('比较|优劣|利弊|对比|差别|怎么选|区别|区分|异同|搭配|区别|分辨|方案',question):return 'compare'
    if len(re.findall('[?？]',question))>1 or len(question)>=110 and re.search('风险|建议|核实|分析|考虑|筹划|判断',question):return 'memo'
    return 'direct'
def delivery_request(q,mode):
    s=style(q)
    if mode in ('hold','calculation','worksheet'):return mode
    return s
TEMPLATES={
 'dual':('分别写给两类收件人。answer 只放第一份可直接使用的答复，180字以内，保留各事项的关键结论和例外。points 仅一条，放给第二位收件人的一句核实说明。',('复核说明',)),
 'plan':('首句概括要决定什么，给出暂时立场。依次解释先区分哪些事项、每项事实与条件如何对应、事实改变时至少两种有区别的处理、谁凭什么做哪一步。不用“现在能定的是”等引言。',('分析路径','规则如何适用','方案与取舍','下一步')),
 'caption':('第一段只给可采用的短名称。第二段是一句解释，指出数据的用途和局限。',('说明',)),
 'dialog':('只写角色对话，answer 为第一位说话人的第一句，其余每次换人用独立一项 points，每条都加角色名。按指定顺序与轮数，每轮双方各说一次。不可虚构客户情况。',()),
 'revision':('answer 先简短评判拟修订口径。points 仅一段，不超过一百五十字。只写可替换原句的新文本，明确前提、规则与例外，不扩展无关条款或编辑建议。',('建议改为',)),
 'annotation':('最多九十字，直接写一小段批注，用通俗的话纠正误解，解释适用条件，不用引言、链接说明或额外小节。',()),
 'review':('首句明确复核意见，随后分别列明已知依据、尚缺证据和可执行的复核动作。',('判断理由','仍待核实','复核动作')),
 'memo':('给出系统分析，首句写关键判断。再依次写判断依据、会改变结论的事实或例外、具体建议，避免套话。',('判断依据','影响结论的条件','建议行动')),
 'actions':('先给一句有条件的结论。再按先后列三到五项，写清责任人、核对凭据及后续动作。不能认定事实时保留判断分支。',()),
 'teach':('先讲通俗结论。再用日常语言解释原理和容易弄反的边界，按需用简短例子。',('怎么理解','容易混淆的地方')),
 'compare':('先答最重要的区别或选择。再按对应范围说明区别，最后写判断边界与下一步。',('分别怎么看','如何判断')),
 'message':('写给当事人本人，用您，不写请他或建议客户。首句先回答关键问题。若只为澄清，用一句短问即可。需要多项内容时务必分段，写明时间、限制及下一步所需最少资料。',()),
 'brief':('只用一个简短自然句答最后一问，结论在前，不要加清单或引言。',()),
 'question':('只提一个最关键的澄清问题，只收集一项新事实，一个问号，不给答案、建议或清单。不要索取身份信息。',()),
 'direct':('首句不超过八十字，先直答，再给一个简短理由或下一步。没有必要不追问。',())}
def format_rubric(s):
    if s not in TEMPLATES:return ''
    desc,labels=TEMPLATES[s]
    if labels:return desc+' JSON 的 answer 为首句，points 为恰好'+str(len(labels))+'项短文字符串数组，依次提供'+'、'.join(labels)+'，不含小标题。'
    if s=='direct':return desc+' JSON 包含 answer（首句），需要补充才用 points 列一至三条短句，没有时可传空数组。'
    if s=='message':return desc+' JSON 包含 answer（首句）和 points（剩余段落的字符串数组，没有时传空数组）。'
    if s=='dialog':return desc+' JSON 包含 answer 和 points 数组。'
    if s=='actions':return desc+' JSON 的 answer 是首句，points 是其余各条的字符串数组，各写一条，不写序号。'
    return desc+' 只返回 answer。'
def shape(response,layout,one_paragraph=False):
    if not isinstance(response,dict):return '',[],'按约定字段提供答复。'
    lead=response.get('answer')
    parts=response.get('points',[])
    # Normalize representation only when no content is dropped. No free text, markdown or object fallback.
    if parts is None or parts=='':parts=[]
    if type(lead)==list and len(lead)==1 and type(lead[0])==str:lead=lead[0]
    if type(parts)==str and parts.strip() and '\n' not in parts:parts=[parts]
    if layout=='dual' and isinstance(lead,str) and len(lead)>180:return '',[],'面向第一位收件人的部分限一百八十字。'
    if not isinstance(lead,str) or type(parts)!=list or any(type(s)!=str for s in parts):return '',[],'用单段中文填写 answer，要点用字符串数组 points。'
    lead=' '.join(lead.splitlines()).strip()
    parts=[' '.join(s.splitlines()).strip() for s in parts]
    labels=TEMPLATES.get(layout,('',()))[1]
    if (labels and len(parts)!=len(labels)) or (layout=='actions' and not 2<=len(parts)<=6) or (layout=='message' and len(parts)>5) or (layout=='dialog' and not 1<=len(parts)<=9):
        return '',[],format_rubric(layout)
    if layout=='direct' and len(parts)>3:return '',[],'首句放 answer，补充最多三项放入 points。'
    if parts and not (labels or layout in ('actions','message','dialog','direct')):return '',[],'仅返回 answer，不要另外增加段落。'
    # A heading already in the prose is retained verbatim, with no redundant label above it.
    if one_paragraph and layout=='message':
        # Merge only intact, complete sentences on request; never cut, deduplicate or rewrite content.
        blocks=[lead]+parts
        if len(blocks)!=len(set(blocks)) or not all(s.endswith(('。','！','？','!','?')) for s in blocks[:-1]):
            return '',[],'一段完整成稿，不拆分句子或重复表述。'
        lead,parts=''.join(blocks),[]
    elif layout in ('direct','message') and (not parts or layout=='direct') and len(lead)>100:
        # Preserve the model's exact wording and only break at sentence boundaries.
        chunks=[s for s in re.split(r'(?<=[。！？])(?=\S)',lead)if s]
        if len(chunks)>1 and ''.join(chunks)==lead:
            lead,tail=chunks[0],chunks[1:]
            if len(set(chunks+parts))!=len(chunks+parts):return '',[],'每项只说一遍，勿重复前句。'
            # Use full sentence boundaries, no deletion or shortening of user-facing words.
            packed=[]
            for line in tail:
                if packed and len(packed[-1])+len(line)<=98:packed[-1]+=line
                else:packed.append(line)
            parts=packed+parts
        elif len(lead)>174:return '',[],'请用两到三句短句，先给判断。'
    if layout=='dialog' and not all(re.match(r'^[^，。？！：:]{1,12}[：:]',x) for x in [lead]+parts):return '',[],'每人每次发言一段，从角色名称开头。'
    if layout=='revision' and any(len(s)>170 for s in parts):
        return '',[],'新文本不超过一百五十字，仅保留原句的事项、相关条件和例外，去掉引言、编号和其他规定。'
    if not lead or len(set([lead]+parts))!=len(parts)+1 or any(not s or len(s)>205 or re.match(r'^[-*#]|^\d+[.、)]',s) for s in parts):
        return '',[],'结论和各段分开填写，不要重复、加编号或加标题。'
    if layout=='direct' and len(parts)>3:return '',[],'先用短句答核心问题，补充最多三项。'
    if layout!='dual' and len(lead)>105 and parts:return '',[],'首句简短直接，细节放在 points。'
    if layout in ('brief','question','annotation') and parts:return '',[],'只写一个短段。'
    if layout=='question' and (not lead.endswith(('？','?')) or len(re.findall('[?？。；;！!]',lead))!=1):return '',[],'只写一个简短、明确的问句。'
    if layout=='brief' and len(re.findall('[?？。！!]',lead))>1:return '',[],'只写一个自然句。'
    return lead,parts,''

def choose(text,area):
    has=lambda s:re.search(s,text,re.I)
    keys=[]
    if area=='CN':
        if has('境外|外国|外资|海外|国外|境外留存|外币|美股|港股|外国公司|海外公司|境外公司|在外') and has('股息|分红|红利|派息') and not has('居民企业|企业所得税|企业取得|本公司'):
            keys+=['cn-classified','cn-iit-credit']
        if has('付汇|对外支付|境外支付|服务贸易|支付备案|跨境付|汇出|境外.*(?:软件|服务费)|向境外.*付|税务备案.{0,8}编号'):
            if has('备案|付汇|服务贸易|对外支付|办理|分期'):keys+=['cn-pay','cn-pay-update']
            if has('所得税|劳务发生|许可|使用费|预提|扣缴'):keys+=['cn-eit-source','cn-eit']
        if has('CRS|银行.{0,6}(?:自证|尽调)|自我证明|自证|非居民金融账户|账户.{0,6}(?:涉税|交换)|反洗钱'):
            if has('托管账户|赎回|出售|销售金融资产|收入总额|交易总额'):keys+=['cn-crs-proceeds']
            elif has('存量|老账户|旧账户|存续账户'):keys+=['cn-crs-existing']
            else:keys+=['cn-crs']
        if has('抵免|境外完税|境外已缴|外国税收|境外所得|海外所得|海外收入|境外收入|境外分红|境外退税'):
            if has('企业所得税|居民企业|企业境外|境内公司|集团|分公司|法人|公司在境外'):keys+=['cn-corp-credit','cn-corp-method']
            elif has('个人|自己|我在|我有|我去|我从|工资|红利|薪金|本人|我持|个税|留学|雇员'):keys+=['cn-foreign','cn-iit-credit']
        if has('居民身份证明|居民证明|税收居民证'):keys+=['cn-certificate']
        if has('转让定价|关联交易|可比非受控|成本加成|特别纳税调整'):keys+=['cn-tp']
        if has('受益所有人|实际受益人'):keys+=['cn-bo']
        if has('协定待遇|享受协定'):keys+=['cn-treatment']
        if has('港股通|深港通|沪港通|互联互通'):keys+=['cn-hk-connect']
        if has('股权激励|数月奖金|无住所.*工资|无住所.*薪金'):keys+=['cn-employ']
        if has('税收居民|税务居民|个人居民|居民个人|税居|居住天数|无住所|个人所得税居民|个税居民|居留时间|停留天数|在华天数|境内居住|习惯性居住|183天|居民身份') and not has('居民企业|企业所得税|公司税收居民'):
            keys+=['cn-home']
            if has('计日|入境|离境|出境|一天|24小时|天数|无住所|停留|满天|183天'):keys+=['cn-days']
            keys+=['cn-domicile']
    if area=='US':
        if has('FBAR|FinCEN') and has('填报|表式|如何报|怎么办|截止|时间|日期|期限|几月|旧表|申报方式|何时|哪天|延期|递交|邮寄|纸质|在线|电子|改版'):keys+=['us-fbar-filing']
        if has('exempt individual|豁免个人|免税个人|不计入|排除天数|学生签证|[FJMQ][-‐‑ ]?1') and has('居民|在美|居留|签证|学生|天数|exempt individual'):
            keys+=['us-day-exclusion']
            if has('一条|只附一|只给一|批注|术语'):return keys
        if has('FBAR|8938|海外账户|外国账户|海外金融|境外金融|境外账户|签字权|FinCEN'):
            keys+=['us-compare']
            if has('FBAR|FinCEN|签字权|海外账户|境外账户|外国账户'):keys+=['us-fbar-rule','us-5314-law','us-fbar']
            if has('8938|指定境外|指定外国'):keys+=['us-8938-law']
        if has('居民|绿卡|实质居留|在美天数|在美停留|在美国住|在美住|签证'):keys+=['us-status','us-presence']
        if has('境外所得|外国税|境外税|排除|抵免'):keys+=['us-credit']
    if area=='HK' and has('CRS|AEOI|自证|自动交换|自我证明|银行.*税'):
        if has('多地|两地|多个|身份|身分|居留|国籍|居民地|永久|税务编号|TIN'):keys+=['hk-disclosure']
        if has('OECD|经合组织|国际标准|经济合作与发展组织'):keys+=['crs-standard']
        keys+=['hk-crs']
    if area=='SG':
        if has('CRS|自证|自动交换|自我证明'):keys+=['sg-crs']
        if has('税居|居民|居住|工作天数'):keys+=['sg-status']
    if area=='UK' and has('FIG|境外收入|境外所得|境外利得|四年制'):keys+=['uk-fig']
    return list(dict.fromkeys(keys))

def references(turns,places,years,mode,style_name,pin,today=None,*,for_check=False):
    now=turns[-1];text='。'.join(turns);today=today or dt.date.today()
    ask=bool(SOURCE.search(now))
    # A request not to use later guidance *as the law in force then* is different
    # from a prohibition on showing sources. An explicit link ban still takes priority.
    boundary_request=bool(re.search('(?:当作|作为|套用|倒推|替代).{0,6}(?:当时|当年|历史|往年|之前)',now))
    restricted=re.sub('(?:不要|不能|勿)引用[^，。！？]{0,23}(?:当作|作为|倒推|替代).{0,5}(?:当时|当年|历史|往年|之前)', '', now)
    if NO_SOURCE.search(restricted):
        if not for_check:return [],'not-requested',False
        ask=False
    boundary_request=boundary_request or bool(re.search('起算|生效|施行|实行|推出|开始实施|实施日期|追溯|当时|往年|适用吗|能否使用|可否享受',now))
    if re.search('(?:去年|前年|去年同期|往年|当年|上个年度|次年|上一年|明年|下一年)',text) and not years:return [],'period-mismatch',ask
    if mode!='intake' or (not ask and ((not for_check and style_name in ('question','brief','dialog','caption')) or re.search('纯假设|虚构|题设|纯演练|按题|只按|模拟规则|假想|审批结果|如何登记|怎么登记',now))):
        return [],'not-needed',False
    if style_name=='question':return [],'question',False
    try:b=book()
    except (OSError,ValueError):return [],'unavailable',ask
    if pin!=b.get('base') or today>=dt.date.fromisoformat(b['until']):return [],'not-current',ask
    matched=scopes.choose(b,turns,places,years,today,ask)
    if matched is not None:return matched
    if len(years)>1:return [],'multiple-periods',ask
    yr=int(years[0]) if years and re.fullmatch('(?:19|20)[0-9]{2}',str(years[0])) else None
    if yr and yr>today.year:return [],'future',ask
    # A named reporting regime is local to its issuing jurisdiction. Unqualified CRS isn't.
    areas=set(places)
    if re.search('FBAR|FinCEN|8938',text,re.I):areas.add('US')
    if re.search('沪港通|深港通|港股通',text) and not areas:areas.add('CN')
    if re.search('税收协定|双边协定|协定居民|双重居民|择一规则|加比规则|常设机构',text):
        return [],'treaty-not-bound',ask
    # Match the jurisdiction of the requested obligation, not the location of an asset or counterparty.
    triggers=[]
    def has(p):return re.search(p,text,re.I)
    cn_filing=has('税务备案|对外支付备案|付汇备案') and has('对外支付|付汇|汇出|向境外|支付给境外')
    cn_facts=has('中国|内地|大陆|我国|在华|沪港通|港股通|深港通')
    inferred=False
    if has('FBAR|FinCEN|8938'):triggers.append('US')
    if has('香港.{0,5}(?:开户|银行|金融机构|税务局)') and has('CRS|AEOI|自证|自我证明'):triggers.append('HK')
    if has('中国(?:个税|个人所得税|居民个人|税收居民|税务居民|官方|税务局)|内地(?:个人|税收|居民|税务)|我国(?:个税|居民)') and has('境外|海外|外国|外资|在外|国外|股息|分红|抵免'):triggers.append('CN')
    if cn_filing and not has('境外付款人|其他国家|香港公司|境外公司向|境外企业向|香港付款|新加坡公司|美国公司向|外国公司向'):
        if not areas or cn_facts or has('向.{0,10}(?:境外|海外|外国)|给.{0,13}(?:供应商|境外|海外)|境外收款'):triggers.append('CN')
    if len(set(triggers))>1 or len(areas)>1 and has('分别.{0,10}(?:规则|政策|当地法|税法)|两地.{0,5}(?:申报|义务|规则|政策)|两国.{0,5}(?:申报|义务|规则|政策)'):return [],'multi-area',ask
    if triggers:
        inferred=triggers[0]=='CN' and not cn_facts
        areas={triggers[0]}
    if len(areas)!=1:return [],'multi-area' if areas else 'area-required',ask
    area=next(iter(areas))
    if area=='CN' and not (cn_facts or inferred):return [],'area-required',ask
    subject=now if len(turns)>1 and choose(now,area) else text
    ids=choose(subject,area)
    if inferred:ids=[k for k in ids if k in ('cn-pay','cn-pay-update')]
    # Omit secondary topical matches that do not support the requested action.
    if 'cn-foreign' in ids or 'cn-classified' in ids:
        ids=[k for k in ids if k not in ('cn-home','cn-domicile') or re.search('是否为居民|有无住所|如何认定居民|身份判定',subject)]
    if 'crs-standard' in ids and 'hk-disclosure' in ids:ids=[k for k in ids if k!='hk-crs']
    if 'us-fbar-filing' in ids and not re.search('8938|签字权|金融权益|谁要|申报人范围',subject):ids=['us-fbar-filing']
    if not ids:return [],'unmatched',ask
    try:b=book()
    except (OSError,ValueError):return [],'unavailable',ask
    if pin!=b.get('base') or today>=dt.date.fromisoformat(b['until']):return [],'not-current',ask
    rows=[]
    for key in ids:
        r=b['registry'].get(key)
        if not r or (r['region']!=area and not (r['region']=='INT' and 'hk-disclosure' in ids)) or r['verified']>today.isoformat():continue
        if yr and (yr>r['end'] or (r['start'] and yr<r['start']) or (r['start']==None and yr!=today.year)):continue
        if not yr and (r['end']<today.year or r['start'] and r['start']>today.year):continue
        if yr==r['start'] and yr and any(k in r['edition'] for k in ('04-01','04-06','06-29','7 月起')) and not re.search(str(yr)+r'年(?:[1-9]|1[012])月|2025[/—-]26',text):
            continue
        if key in ('cn-crs','cn-crs-existing','cn-crs-proceeds') and yr==2017 and not re.search('2017年(?:[789]|1[012])月',text):continue
        if key=='cn-bo' and yr==2018 and not re.search('2018年(?:[4-9]|1[012])月',text):continue
        if key in ('cn-pay','cn-pay-update') and yr==2021 and not re.search('2021年(?:[789]|1[012])月',text):continue
        if key=='cn-certificate' and yr==2025 and not re.search('2025年(?:[4-9]|1[012])月',text):continue
        if key=='uk-fig' and yr==2025 and not re.search('2025年(?:[5-9]|1[012])月|2025[/—-]26',text):continue
        if not any(x['url']==r['url'] for x in rows):rows.append(r)
    if not rows and yr and ask and boundary_request and not inferred and len(ids)==1:
        # Only an independently verified launch date of the named scheme can establish
        # non-retroactivity here. A revision year or data coverage date is insufficient.
        boundaries=[r for r in b['registry'].values() if r.get('boundaryOf')==ids[0] and r['region']==area
            and r['verified']<=today.isoformat() and r['start']<=today.year<=r['end']
            and yr<r['start'] and any(w.casefold() in now.casefold() for w in r['names'])]
        if len(boundaries)==1:return boundaries,'start-only',True
    if not rows:return [],'period-mismatch',ask
    if 'us-fbar-filing' in ids and not any(x['id']=='us-fbar-filing' for x in rows):return [],'version-gap',ask
    if 'crs-standard' in ids and not any(x['id']=='crs-standard' for x in rows):return [],'version-gap',ask
    if 'us-compare' in ids and len(rows)==1 and rows[0]['id']=='us-fbar-rule' and re.search('8938',text):
        return [],'version-gap',ask
    if 'cn-pay' in ids and len({x['id'] for x in rows}&{'cn-pay','cn-pay-update'})!=2:
        return [],'version-gap',ask
    # The general comparison does not replace a same-year statute. Keep one direct path per obligation.
    if 'us-8938-law' in ids and any(x['id']=='us-8938-law' for x in rows) and len(rows)>3:
        rows=[x for x in rows if x['id']!='us-fbar']
    return rows[:3],'conditional' if inferred else 'period-index' if yr else 'lookup-only',ask

# These are customer-visible communication goals. They are never private reasoning traces.
GOALS=('理解','分析','规则或计算','方案解释','政策引用','下一步')
def plan(layout,mode,asked=False,refs=()):
    if mode=='hold':keys=(0,5)
    elif mode in ('calculation','worksheet'):keys=(2,3,5)
    elif layout=='question':keys=(0,5)
    elif layout in ('brief','caption'):keys=(3,)
    elif layout in ('plan','memo','review','compare','dual'):keys=(0,1,2,3,5)
    elif layout in ('actions','message','dialog'):keys=(0,3,5)
    elif layout in ('revision','annotation','teach'):keys=(2,3)
    else:keys=(0,3)
    return [v for i,v in enumerate(GOALS)if i in keys or i==4 and (asked or refs)]
def preferences(q,layout,scope):
    # Last-turn formatting requests take precedence over earlier conversational habits.
    notes=[]
    if layout=='message':
        if single_paragraph(q):
            notes.append('只发一个可原样转发的段落，不要说明或分点。只填 answer，保留必要条件，points 传空数组。')
        elif re.search('短函|邮件|信函|回信|回函|客户信',q):
            notes.append('正式短函以“您好，”等得体称呼开头，同句回答顾虑，随后分段。不可虚构姓名。')
        if re.search('微信|短信|短讯',q):
            notes.append('像发微信给本人，简短自然，不写“微信里先问”等提词。只问影响判断的少数事实。')
    if scope=='start-only':
        notes.append('这一资料仅证明制度施行起点。直接答所问期间能否用该制度，避免写其他日期，不推断历史应纳税额或豁免。')
    if layout=='brief':notes.append('简答尽量在六十字以内。依据已直接说明的条件要答清，不让客户自己查结论。')
    if layout in ('plan','memo','review','dialog','actions','compare','message'):
        if scope in ('area-required','multi-area','treaty-not-bound','conditional','unmatched'):
            notes.append('法域未明，先核主体归属、事项实际发生地及期间。资金流向不能代替履行地点，尚不明确就给条件分支。')
        if layout in ('plan','memo','actions'):
            notes.append('身份、合同或任务有变时，重新评估适用条件与例外，不能直接推出必须办理。解释每一方案会改变哪一步。')
        if layout=='review':
            if re.search('更正|重算|变动|变化|退还|退回|退给|退税|补缴|修正|冲销|撤销',q):
                notes.append('将变动与原记录按主体和期间匹配，说明对现有处理的影响，不只列资料。')
            else:notes.append('从已明确的身份和记录出发，只要求补足确实缺失的条件。没有变更事实不要假定存在更正记录。')
        if layout=='dialog':
            notes.append('不可在客户台词中补出未提供的新事实；追问用问句。')
    if layout=='question':notes.append('提问要中立，不要自行添加交易对方的类型或身份。')
    if layout=='caption':notes.append('名称不能含答语或编辑建议。说明限定一个清楚的短句。')
    return notes

def purpose(layout):
    if layout in ('brief','question'):return '直答或只问一个关键缺口，不复述题面。'
    return ('围绕客户要作的决定选用必要内容，第一句先说现在能决定什么。资格尚未确认时先让客户核实，不把所有候选都当成已成立。'
            '不同事项直接点名对应，避免用前者后者或一份另一份。不要为了凑选项建议先办后核。'
            '需要分析时只给可检查的事实、判断标准和依据，说明适用条件、例外及方案影响。'
            '有实际行动才建议谁拿什么做什么。不要机械列六项，不陈述内部工作过程。')
def hints(rows,layout):
    # Thresholds are legal conditions, never an amount paid by the client.
    # Expose them in the reference itself, keep them out of the transaction ledger.
    if any(r.get('practice')for r in rows):return [r['point']for r in rows]
    points=[r['point']for r in rows]
    if layout in ('brief','actions','message','review'):points=[re.sub(r'超过等值[0-9]+万(?:美元|元)','超过适用门槛',x)for x in points]
    return points
def precise_text(t,rows):
    # Only complete month/day and form identifiers verbatim in a curated point.
    # Amounts, currency, years, deadlines not in evidence, and article numbers stay checked.
    for r in rows:
        for m in re.finditer(r'(?<![0-9])(?:[0-9]{1,2}月[0-9]{1,2}日|Form [0-9]+)(?![0-9])',r['point']):
            t=re.sub(r'(?<![0-9])'+re.escape(m[0])+r'(?![0-9]|元|美元|块|万|%|％)','核验日期或表名',t)
    return t
def delivery_problem(q,layout,answer,parts,rows):
    if not answer:return '回答缺少核心内容。'
    text=answer+''.join(parts)
    if re.search('附上地址|不写网址|自行检索|无法.{0,6}(?:链接|官网|网址)|链接.{0,9}(?:附|提供|入口|参见)|链接见|查看下方|官方入口|见随附|另附原文',text):
        return '删除关于链接、系统或输出格式的说明，直接写客户可用的内容。'
    if any('boundaryOf' in row for row in rows):
        # A publication establishing a launch date only supports exclusion.
        # Do not reopen that choice, even in a follow-up action or subordinate clause.
        if not re.search('不适用|尚未|未生效|未开始|未实行|尚无|不在|早于|无法适用|尚不|不属于|不能(?:用|使用|适用|享受|用于|按)|不可(?:用|以|适用)',answer):
            return '该年度早于已核实的制度起点，应排除该制度；不得据此判定当年如何征税。'
        if re.search(r'不能(?:确认|判定|判断|确定).{0,10}(?:能否|是否)(?:使用|适用|享受)|能否.{0,8}(?:待核|待确认)',text):
            return '区分起点已经排除的制度与其余待核规则，不能把两者统称未定。'
        for clause in re.split(r'[。；，！？,;!?]',text):
            if re.search(r'不得|不应|无需|不能|不可|不再|不适用|无法|不可以|未实施|不用于|避免|尚未',clause):continue
            if re.search(r'(?:决定|考虑|确认|核对|判断|研究).{0,8}(?:是否|能否|可否).{0,16}(?:用|采用|按|选择|适用|申请|享受|办理|套用)|(?:可|建议|再|直接|应|仍|尝试|能够|不妨).{0,4}(?:使用|享受|尝试|申领|适用|改用|采用|按此)|仍有机会|仍有可能',clause):
                return '不得将已排除的选项作为下一步建议。只说明不适用及其他期间规则另核。'
        if layout in ('direct','brief') and (parts or len(answer)>100):
            return '只在 answer 写一个短段，不追加建议或 points。'
    if layout=='dual' and (len(parts)!=1 or len(re.findall('[。？！!?]',parts[0]))>1):return '第二位收件人的核实说明使用一个句子。'
    if layout=='dialog':
        m=re.search('([一二两三四五1-5])轮',q)
        if m and 1+len(parts)!=2*int(m[1].translate(str.maketrans('一二两三四五','122345'))):return '按要求轮次，每轮双方各一句，首句在 answer，其余各句在 points。'
    if layout=='message' and re.search('请他|让他|请该客户|告诉对方|建议客户|该名纳税人',text):return '直接用第二人称写给收信人，不要用转述。'
    if layout=='message' and single_paragraph(q) and parts:
        return '只写一段成稿，points 为空数组，不加前言。'
    if layout=='message' and not single_paragraph(q) and re.search('短函|信函|客户信',q) and not re.search('您好|你好|尊敬的|先生|女士|各位好',answer[:16]):
        return '用简短称呼开头，直接向收信人答复。'
    if layout=='annotation' and len(answer)>100:return '只写一句解释和必要限制，合计九十字以内。'
    if layout=='brief':
        m=re.search('([1-9][0-9]{0,2})个?字',q)
        if not m:
            zh=re.search('([二三四五六七八九])十个?字',q)
            if zh and len(answer)>10*('零一二三四五六七八九'.index(zh[1])):return '遵守指定字数，去掉复述。'
        if m and len(answer)>int(m[1]):return '缩短到客户指定字数以内，只点结论。'
    if layout=='message' and not single_paragraph(q) and not parts and len(answer)>174:return '多项内容请按 JSON points 分成短段，第一句放 answer。'
    # Check action polarity across paragraphs. An unresolved prerequisite cannot
    # justify a categorical action up front even if a later paragraph hedges.
    if layout in ('memo','plan','compare','review','actions','message'):
        if (re.search('(?:应当|必须|务必|需|应|要|立即|直接).{0,9}(?:办理|补交|补缴|退补|缴纳|转账|转款|履约|提交|签署|执行|付款|赔付|申报|纳税|重算)',answer)
            and not re.search('如果|仅当|凡是|情形下|若|才|一旦|符合|在.{0,12}内|先.{0,6}(?:核|确定)|待核|后再|前提|不得|无需|不应|不能|是否|应否|不必|不代表|不意味着|尚未|不能确定',answer)
            and re.search('(?:还|仍|现有.{0,5}|目前)?(?:不能|无法|尚未|尚不).{0,4}(?:确定|确认|判定)|(?:是否|能否).{0,15}待核', ''.join(parts))):
            return '先说哪些执行前提尚未核实，把必须办理或执行的动作改成条件分支。'
        advice=re.search(r'(?:建议|倾向|应当|应|务必|需要|可以|最好|直接|立即|优先).{0,9}(?:全部|一律|同时|一并|全都|所有|都).{0,5}(?:办理|填|列|申报|处置|认定|登记|计入|支付|减免|授权|确认|通过|排除)',answer)
        pending=re.search(r'是否|各自.{0,6}条件|先.{0,5}确认|尚未|待核|未确定|未明确|未指明|须核实|还需核|另行核对', ''.join(parts))
        if advice and pending and not re.search('若|只有|仅限|经核实|已经确认|已核实|已确定|不能|不要|不宜|不应|不建议|不意味着|未经|先核|先确认',answer):
            return '首段应先核资格再行动，不要对尚未确定的范围给无条件或整体办理建议。'
        if re.search(r'(?:先办后|可先|先付|先交|先执行|先签|先报).{0,10}(?:后补|再核|后查|后核|再补|后再确认)',text) and not re.search(r'不要|不应|不得|不宜|不能|不推荐|避免|切勿|不可|禁止',text):
            return '执行前须核实前提。不要建议未核实即先操作后补手续。'
    if re.search('您提供的|给出的|已有的|根据|核对|自证',text) and re.search('(?:已确认|已查明|必然|当然)(?:符合|适用|免于|缴纳|需要支付)',text):
        return '不要代替机构作认定。需给出可核验事实及适用条件。'
    if not rows and re.search('根据.{0,12}(?:公告|协定)第|已查阅官方|依据原文|官方原文已|据官方原文',text):return '未核到原文，仅给有条件的建议。'
    return ''
GAPS={'multi-area':'涉及多个法域，需要按问题分别核对各地依据。','area-required':'请先明确适用的国家或地区。','multiple-periods':'涉及多个年度，应分别核对各期版本。','treaty-not-bound':'还需核对相关双方协定、议定书和适用日期。','period-mismatch':'现有版本无法对应所问期间。','not-current':'本地资料已到复核期或数据版本不符。','future':'所问期间尚未核实。','version-gap':'原文件与修订文件未能完整配对。'}
def set_sources(a,rows,reason,required):
    tr=a['trace']
    tr.update(citationScope=reason,sourceRequested=required,citations=[
        {k:v[k] for k in ('id','url','role','locator','sha256','verified','anchors')} for v in rows])
    if rows:a['official']=rows
    elif required:a['sourceGap']=GAPS.get(reason,'本地尚未核得对应文件和条款。')
    if required or rows:a['sources']=[]

def footer(a):
    if a.get('sourceGap'):return ['**原文待核**　'+a['sourceGap']+' 暂不引用未经核实的地址。']
    if not a.get('official'):return []
    b=['**官方出处**'+('　仅核对制度开始时间，不作为该年度计税依据' if a['trace'].get('citationScope')=='start-only' else '　以下仅供中国内地付款人核对，先确认付款主体' if a['trace'].get('citationScope')=='conditional' else '　供查阅，适用年度待确认' if a['trace'].get('citationScope')=='lookup-only' else '　请结合生效日期和例外核对')]
    for v in a['official']:
        if v.get('practice'):
            b.extend([v['title']+' · '+v['locator']+'（'+v['edition']+'）','<'+v['url']+'>'])
            continue
        b.extend([v['role']+' · '+v['title']+' · '+v['locator']+'（'+v['edition']+'）',v['point'], '<'+v['url']+'>'])
    return b

def headings(style,parts):
    titles=TEMPLATES[style][1]
    return [None if re.match(re.escape(h)+r'\s*[:：]',p)else h for h,p in zip(titles,parts)]
def presented(a):
    headline=a['headline']
    if not a.get('advice'):return ['**'+headline+'**']
    style,parts=a['advice']
    if not parts:return ['**'+headline+'**']
    blocks=['**'+headline+'**']
    titles=headings(style,parts)
    if titles:
        if len(titles)!=len(parts):raise ValueError('layout mismatch')
        for name,part in zip(titles,parts):
            if name:blocks.extend(['','**'+name+'**'])
            blocks.extend(['',part])
    elif style=='actions':blocks+=['','\n'.join('- '+s for s in parts)]
    else:
        for part in parts:blocks.extend(['',part])
    return blocks
