"""Review the scope of the proposed answer, not the wording of an exam.
The host owns the reference index. No lookup by example, case or grade. No network.
"""
from __future__ import annotations
import re

def audience(text):
    # Prioritize the addressee of the requested artifact over the questioner's job.
    if re.search(r'给(?:客户|家人|本人|家里|申请人)|发给|回家|微信|柜台|普通人|看不懂|通俗|非专业',text):
        return 'reader'
    if re.search(r'政策(?:制订|制定|评估|建议)|监管|制度|立法|评审会|部门简报|试点效果',text):
        return 'policy'
    if re.search(r'课[堂件]|教师|学生|教案|作业|讲义|教材|研究|实证|论文|学员',text):
        return 'learning'
    if re.search(r'专业|复核|财务|审阅|工作底稿|经办|税务师|审计',text):
        return 'practice'
    return 'reader'

READER={
    'reader':'用客户平常说的话，术语首次出现就用中文解释。避免堆简称，结论写在第一句。',
    'policy':'区分现行要求、个案证据、制度建议。个案补证不改变一般规则，交代实施边界和例外。',
    'learning':'给学生或研究者写清定义与推论边界。区分样本与总体、相关与因果，适用时给反例。',
    'practice':'复核时把原始记录、对应期间、适用条件和结果逐项对齐。结论的后续动作必须与核验程度一致。'
}

def focus(q,layout,scope,refs):
    items=[]
    def add(s):
        if s and s not in items and len(s)<=90:items.append(s)
    if layout=='question':
        return ['直接问尚不明确且能改变结论的一项事实，沿用已知的身份与背景，勿附加其他请求。']
    if layout=='brief':
        add('直接答所问，不主动添加另一流程、办理方式、期限或方案。只保留会改变判断的条件。')
    else:add(READER[audience(q)])
    if layout=='caption':
        add('首句仅写栏目名称。说明从是否可直接对应写起。数量或指标要核对主体、期间、口径及计算缺项，再对原记录。')
    if layout=='dialog':
        add('说话人须真正发问核实有区分力的事实，在对话中说明可能的多种结果，按题意分轮，词内不插空格。')
    if layout=='revision':
        add('替换条文只覆盖原争议事项，不写后续调整或无关的规则分支。用可直接刊用的文字。')
        add('可使用替代资料不代表机关负有无条件受理或批准的义务。未查到办事依据时不承诺处理结果。')
    if layout=='message' and re.search('问明|澄清|问清|补充信息|了解情况|信息不全',q):
        add('先问涉及的地区、相关期间、实际发生的地点和时间，适用才问。不要用将来计划代替当时事实。')
    if layout=='compare':
        add('区分比较维度与核对步骤，开头概括最重要的差别，后段补充新信息。')
    if layout in ('memo','plan','review','actions'):
        add('每项专业结论单独落到依据及对应对象。可并存的条件要交叉判断，解释条件改变怎样影响建议。')
    if re.search(r'总额|总价|毛额|总数|毛收入',q) and re.search(r'净|少计|漏|违法|差错|违规',q):
        add('区分总额、扣成本费用后的净额和最终合规结论。核对实际申报或登记资料及适用范围，不能由筛查指标直接定性。')
    for r in refs:
        add(r.get('limit',''))
    if scope in ('multi-area','area-required','treaty-not-bound','unmatched') and layout in ('memo','plan','compare','review'):
        add('分开查服务地点、权利授予、各方身份和期间等相关事实。每个问题写清应查什么、结果如何改变处理。不确定时保留分支。')
    return items

RELATIONS={
    'recompute':r'[^，,。；]{0,8}(?:重算|重新(?:核定|确定|计[算量]|核算)|改变|调低|冲减|扣减|降低|调减)(?:该|本期|原有|当年|原|相应|其|的|了){0,3}',
    'generalized':r'(?:都|一律|统一|全部|均|要|需|须|应|得|必须|应当|需要|应予|分别|按规定){0,4}',
    'merge':r'[^，,。；]{0,5}(?:纳入|合并至|计入|并入|参加|归入|在|通过|办理)(?:的|境内|国内|个人|个税|年度){0,3}',
    'mandatory':r'(?:要求|附上|提供|随附|上传|另附|附|提交|交|出具|附带|相关|相应|身份|书面|材料|原件|补充|税务|居民){0,6}'
}
def constraint_result(rule,phrase):
    def group(values):return '(?:'+'|'.join(re.escape(s) for s in values)+')'
    pattern=group(rule['subject'])+RELATIONS[rule['kind']]+group(rule['target'])
    for m in re.finditer(pattern,phrase):
        prior=phrase[max(0,m.start()-14):m.start()]
        if re.search(r'不能|不得|不要|并非|不是|不等于|不可|未必|不必|无须|不应|否定|不改变|不降低|不调减|无需|不重算|不重新|并不|不会|不代表|未要求|不一定|不意味着|不表示',prior+m[0]):continue
        if rule['kind']=='merge' and re.search(r'(?<!并非)(?<!不是)(?<!不能)不(?:再|需|应|用|会)?(?:直接|与其余|另行)?(?:纳入|合并至|计入|并入|参加|归入|在|通过|办理)',m[0]):continue
        if re.search('说法不|有误|错误|误读|错了|不对|不成立',phrase[m.end():m.end()+10]):continue
        if rule['kind']=='mandatory' and re.search('应要求|按(?:银行|机构).{0,3}要求|若.{0,10}要求|收到.{0,6}要求|要求时',phrase[:m.start()]):continue
        if rule['kind']=='generalized' and re.search('这笔|该笔|这类|此类|该类|这项|上述|这份|此笔|这部分',prior[-4:]):continue
        return rule['repair']
    return ''

def consulting_only(text):
    """Calling a numerical method does not by itself request a worksheet."""
    explicit=re.search(r'试算|复算|核算|算出|计算|重算|估算|测算|测出|加总|合计一下|算式|差额|差多少|列式|求和|净额|总计多少|多少钱|是多少|付多少|应扣多少|税额多少|预算表|明细表|列出.{0,8}金额|算一算|算一下',text)
    artifact=re.search(r'答复|来信|课堂|上课|给学生|教案|讲义|让学生|怎么解释|讲清|判例|起草|分析报告|写.{0,5}意见|建议书|备忘录|给同事|给客户|回信|复核意见|怎么回复|代拟|转发|口径|律师函|回一封|澄清|问清楚',text)
    return bool(artifact and not explicit)

def checked_narrow_dates(prose,records):
    """Match intact ranges only. Do not introduce hidden-source amounts, years, form IDs or bare dates."""
    for r in records:
        for m in re.finditer(r'(?<!\d)(?:[1-9]|1[0-2])月(?:[1-9]|[12]\d|3[01])日至(?:[1-9]|1[0-2])月(?:[1-9]|[12]\d|3[01])日(?!\d)',r['point']):
            prose=re.sub(r'(?<!\d)'+re.escape(m[0])+r'(?!\d|元|美元|币|块|百|万|千|亿|%|％|利率|薪)', '已核日期范围',prose)
    return prose

def contradiction(q,layout,lead,tail,refs):
    """High-precision stops. Evidence constraints come from versioned data, never the prompt."""
    text=lead+''.join(tail)
    if layout=='caption' and (re.match(r'^(?:可[以]|能|不可以|不行|不能|不宜|是|对)[，,。！；]',lead) or len(lead)>42):
        return 'label-not-prose','answer 仅填简短中性的栏目名称，不写判断或建议。points 的唯一一句开头直答能否这样对应，再说明核对条件。'
    if re.search(r'^(?:当然)?(?:可以|能|是的|没问题)[，。；,](?:但|不过|然而|其实)?(?:两者|这两项|这样)?(?:并不可以|不能直接|不可以直接|不可直接|不宜直接)(?:对应|等同|视作|划等号)',lead):
        return 'inconsistent-opening','第一句判断与理由相冲突。直接说明是否可等同，另说明证据用途。'
    if layout=='dialog' and any(re.sub(r' +','',s) in q for s in re.findall(r'[一-龥] +[一-龥]',text)):
        return 'broken-word','保留题面中文名称的原字与连续写法，中文词内不要加空格。'
    if layout in ('memo','plan') and tail:
        # A pending individual fact does not justify automatic decisions for all cases.
        m=re.search(r'(?:不能|不可|不宜|不应|不得).{0,20}(?:自动|一律)([\u4e00-\u9fff]{2})',lead)
        if m and re.search(r'再(?:考虑|决定|判断|确认)是否(?:保留|继续|允许)?(?:自动|一律)'+re.escape(m[1]),tail[-1]):
            return 'reintroduced-action','将有条件的个案核实与一般制度建议分开。结尾不要重新建议前文已排除的自动处理。'
    if (layout=='revision' and refs and re.search('替代|证明|凭证|材料',text)
            and not any('受理' in r.get('point','') for r in refs)
            and any(re.search(r'(?<!不)(?<!无)(?<!未)(?:应当|应予|必须|务必|一律|均须|应)(?:予以|直接|立即)?受理', clause)
                    and not re.search('不等于|不意味着|不代表|并非|不能推定|未规定|不表示|不得承诺|不保证',clause)
                    for clause in re.split(r'[。！？，,；]',text))):
        return 'unsupported-acceptance','只说明如何提供资料，删除未经依据支持的受理承诺。'
    for row in refs:
        for rule in row.get('limits',[]):
            # Literal guards with clause boundaries. Avoid applying imperative checks to negatives,
            # conditional hypotheticals and rejected quotations.
            for phrase in re.split(r'[。；？！\n]',text):
                issue=constraint_result(rule,phrase)
                if issue:return 'unsupported-scope',issue
    return '',''


def requested_goals(q,layout,mode,goals,all_goals):
    """A concise reply can fulfil the client's request without showing six labels."""
    if mode!='intake' or layout in ('caption','question','brief','annotation','revision','dialog'):
        return goals
    want=set(goals)
    # Do not equate a question about next steps with a request to show arithmetic.
    for n,pat in [(0,r'你.*理解|我的诉求|复述|确认我|按我的情况|结合我'),(1,r'为什么|原因|思路|判断过程|分析|理由|对比|分情况|逻辑|依据是什么'),
                  (2,r'为什么|规则|条件|例外|怎么算|计算|算式|适用|怎么判|法条|条款'),(5,r'下一步|随后|接下来|怎么[办做]|建议|怎么处理|安排|拍板|还要做|该做|先做|准备什么|找出来|怎么走|材料清单|行动')]:
        if re.search(pat,q):want.add(all_goals[n])
    if re.search('不用给建议|不要(?:另给|写|加|附|补充)?(?:后续|操作|行动|下一步|建议)|不讨论下一步|只讲|仅讲|只解释|评论即可',q):want.discard(all_goals[5])
    return [g for g in all_goals if g in want]

def reply_shape(layout,labels,one,focus,has_calculation):
    """Small, explicit paragraph contract for a professional answer. No facts or case outcomes."""
    if layout not in ('plan','memo','review','compare','direct','dual','teach','message'):return ''
    purpose='先说当事人现在能做的决定。把来意融入结论。用事实对照条件与例外，让读者能核对理由，不展开思维独白。'
    if layout=='teach':purpose='直接向听众解释。用同一规则区分不同情形，说明通俗理由与结论翻转条件。'
    if layout=='dual':purpose='answer 直接写给第一位读者，逐项短答。points 只写一句给第二位读者核查，保持两种口吻。'
    if layout=='message':purpose='给实际收信人可直接使用的成稿，判断和前提写在一起。'
    if layout=='message' and one:
        shape='answer 写一个连贯段落，points 传空数组。'
    elif labels:
        shape='points 严格写'+str(len(labels))+'个字符串，按顺序讲清'+'、'.join(labels)+'，不要重复题目或标题。'
    elif layout=='direct':
        shape='最多三项补充，按需放入 points。'
    else:
        shape='points 按需填零至三个短段，不能拆成许多短句。'
    if layout!='dual' and not (layout=='message' and one):shape+='开头三十至六十字。'
    if has_calculation:shape+='只用 local 已核实的结果及完整单位，写明前提。'
    return '只返回 JSON，answer 为结论字符串，points 为补充字符串数组。'+purpose+shape+'全文不超过三百二十字。用到的内容可合并表达，包括'+'、'.join(g for g in focus if g!='政策引用')+'。'

def receipt_scope(trace):
    """The evidence plan and the sources actually attached are different events."""
    shown={c['id'] for c in trace.get('citations',[])}
    for item in trace.get('internalEvidence',[]):
        item.setdefault('planned',item['public'])
        item['public']=item['key'] in shown
    trace['attachedLinks']=len(shown)

