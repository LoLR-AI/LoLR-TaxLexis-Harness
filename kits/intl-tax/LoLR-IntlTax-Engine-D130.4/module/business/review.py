"""Local method selection and review. Emit bounded check instructions, never the private text."""
import re,hashlib

EXTRAS={
    'reconcile':'计算、数值比较、差额、冲突及撤销处理',
    'planning':'备选方案比较、时间与资格约束、反事实检验',
    'research':'教学、研究指标、样本与因果解释',
    'document':'凭证用途、状态与证明力',
    'handover':'多方交接、撤权或更正复核'}
def digest(s):return hashlib.sha256(s.encode()).hexdigest()
def verify(cat,key):
    if key not in EXTRAS or key not in cat.index['methods']:raise ValueError('unknown method')
    d=cat.directory['skills'][key]
    folder=cat.catalog/'skills'/d['folder']
    for name,k in [('SKILL.md','method'),('references/facts.json','records')]:
        raw=(folder/name).read_bytes()
        if hashlib.sha256(raw).hexdigest()!=d[k]:raise ValueError('method mismatch')
        if k=='method' and raw.decode()!=cat.index['methods'][key]['text']:raise ValueError('method text mismatch')

def flags(turns):
    text='。'.join(turns)
    latest=turns[-1]
    return dict(
       deadline=bool(re.search('必须|最迟|务必|先确保|首要|优先保证|不能晚|不得晚|硬约束|赶不上|资金不足|现金不足|来不及',text)),
       change=bool(re.search('改选|改变|变化|翻转|若|如果|除非|另一|改为|改用|另选|反例|假设',latest)),
       effective=bool(re.search('生效|适用期|施行|原件|签发|作废|追溯|书面|送达|凭证|证据',text)),
       evidenceGap=bool(re.search('不清楚|未知|未能|只有|不确定|还没有|没收到|未经|待核|未见|仅有|没拿到|口头|补证|待查|说法|没有提供|尚未',text)),
       comparison=bool(re.search('分开|合并|分别|比较|备选|方案|不同情况|两种|情景|若|不同口径',text)),
       sample=bool(re.search('受查|复核|抽样|样本|抽查|样本量|总体',text)),
       confounding=bool(re.search('无法排除|同步改变|同期|同期变化|同一时期|非随机|自选|自愿参加|样本改变|非实验|仅观察|选择偏差|并行变化',text)),
       treatment=bool(re.search('因果|效果|政策影响|试点|评估|对照组|归因|随机',text)),
       mixed=bool(re.search('不同|分别|两地|两家|两人|两位|多地|甲.{0,15}乙|各自|每笔|各项|逐项',text)),
       superseded=bool(re.search('作废|撤销|撤回|更正|替换|改口|说错|修正',text)),
       exercise=bool(re.search('试算|虚构|假定|假设|演练|教学|练习|模拟|实训|题设|约定|本例|课堂',text)))
def apply(cat,chosen,turns):
    # Public checklist abstracted from the hash-checked method snapshot. No approval of a tax rule.
    feats=flags(turns); lessons=[]; receipts=[]
    for key in chosen:
        verify(cat,key)
        if key=='planning':
            tasks=['先排除不具备资格或不满足可用时点的方案，再比成本。']
            if feats['deadline']:tasks+=['用全部硬约束逐项检验调整后的备选项，并说明哪些约束仍未满足。']
            if feats['change']:tasks+=['仅在用户询问时说明改变选择所需的条件，区分必要条件和充分条件。']
        elif key=='research':
            tasks=['区分可观察事实、推论和例外。例子应同时满足全部已知条件。']
            if feats['sample']:tasks+=['逐项核准分母。总体、受查量、确认异常量不得互换。']
            if feats['treatment']:tasks+=['未排除同时变化的因素前只能描述差异，不能宣称净效应。']
        elif key=='document':
            tasks=['按材料所载事项判断证据能证明哪一步。无证据不等于反面已成立。']
            if feats['effective']:tasks+=['核实材料所覆盖的期间与主体。区分出具日、生效日和材料明确证明的历史事实。']
        elif key=='handover':
            tasks=['按责任人区分已办、未决及各自办结条件，最小化交接信息。']
            if feats['superseded']:tasks+=['只撤销被更正的事实及依赖它的结论。']
        elif key=='reconcile':
            tasks=['仅依据已复算结果，分开原数、结果、单位和未决条件。']
            if feats['mixed']:tasks+=['先区分并列项目及总体与分项，保留各自的口径。']
        else:raise ValueError('unknown choice')
        lessons.extend(tasks)
        receipts.append(dict(key=key,pin=cat.directory['skills'][key]['method'][:16],
                             checks=len(tasks),checksSHA=digest('\n'.join(tasks))))
    return lessons,receipts,feats

def check(words,feats,tools):
    if re.search(r'(?:所以|因为|原因|但|并且|分别|应当|要求|则|如需|及|和|为|与|、|，|[:：])$',words) or (len(words)>70 and words[-1] not in '。！？!?.”）)」』'):
        return '上一段句子没有收尾。压缩为完整的短句，保留必要条件。'
    if 'planning'in tools and feats['deadline'] and feats['change']:
        if re.search('可以改选|才改选|改选|可以改为|改选另一|可改为|改为选择|可以换成|可改变选择',words):
            if re.search(r'(?:或|只要|或者)[^，。；]{0,16}(?:证明|资格|许可|批件|优惠|批复)[^，。；]{0,12}(?:提前|签发|获批|到手|取得)[^。；]{0,12}(?:改为|改选|换成|选另)',words):
                return '逐个检验改变后的方案。只改善一项手续或优惠能否满足全部硬约束？删除尚不满足原约束的改选理由。'
    if 'research'in tools and feats['treatment'] and feats['confounding']:
        if re.search(r'(?:净效应|净贡献|净影响|净效果|因果效应|真实效果|高估|低估)(?:是|为|了|达|约)?\s*[\d一二三四五六七八九十]',words):
            return '区分描述差异和因果推断。缺少识别前提不能对净效应或估计偏误的大小下结论。'
    if 'document'in tools and feats['effective'] and feats['evidenceGap']:
        if re.search(r'(?:没有|未见|缺少|找不到|仍为|仍指向|仅有)[^。；]{0,20}(?:证明|文件|记录|生效|依据)[^。；]{0,12}(?:即应|应按|应由|即可认定|就应|确定由|确认由)',words):
            return '不能从缺证推出相反结果。分开写已证明某条件不成立与尚未证实是否成立。'
    return ''

