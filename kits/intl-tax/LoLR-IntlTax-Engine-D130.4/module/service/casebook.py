"""Typed, local-only decision support. No raw input or document content in the receipt."""
import datetime as dt, hashlib, io,json,re,unicodedata,zipfile
from pathlib import Path
from decimal import Decimal as D,ROUND_HALF_UP,localcontext
from fractions import Fraction as Q
from packpin import PIN
def has(p,s):return bool(re.search(p,s,re.I))
def sha(s):return hashlib.sha256(s).hexdigest()
class Book:
    def __init__(self):
        blob=Path(__file__).with_name('intl.pack').read_bytes()
        if sha(blob)!=PIN:raise ValueError('INTL_PACK_MISMATCH')
        with zipfile.ZipFile(io.BytesIO(blob)) as z:
            self.refs=json.loads(z.read('sources.json'))
            self.rules=json.loads(z.read('rules.json'))
            self.plans={}
            for n in z.namelist():
                if n.endswith('/plan.json'):
                    p=json.loads(z.read(n)); self.plans[p['id']]=p
                    if not z.read(n.replace('plan.json','SKILL.md')) or set(p['refs'])-self.refs.keys() or set(p['rules'])-self.rules.keys():raise ValueError('PLAN')
        if any(not v['url'].startswith('https://') or v['issue'] or k!=v['id'] for k,v in self.refs.items()):raise ValueError('CITATION')
        if any(set(r['sources'])-self.refs.keys() for r in self.rules.values()):raise ValueError('RULE')
        self.today=dt.date.today().isoformat()
    def current(self,refs):return all(self.refs[k]['checked']<=self.today<self.refs[k]['reviewBy'] for k in refs)
    def rule(self,k,date):
        r=self.rules[k]
        return self.current(r['sources']) and r['start']<=date<=r.get('end','9999-12-31')
BOOK=Book()
NEW=r'另(?:起|开|算|外)?(?:再)?(?:一|1|个)?(?:笔|单|个问题|件事|个客户|个家庭)|新(?:开|的)?(?:一)?(?:笔|单|问题|事项|案例|交易)|下一笔|换(?:一|个)(?:个)?(?:客户|人|案例|问题)|重新开始|与上笔无关'
FIX=r'更正|改为|改成|改作|纠正|更新为|修正|写错|替换|应为|变更为|确认为|以此为准|重新确认|说错|实际是|确认(?:是|为|买|卖)'
UNKNOWN=r'不再有效|不能确认|无法确认|待确认|暂不能|记不清|尚未确认|尚未核对|未核实|没有凭证|不再认可|取消|未知|不清楚|没查到|尚未核实|未确认|不确定|待核|作废|撤回|无效|撤销'
SHORT=r'只想看|只看结果|一句话|一句就|只说|只答|只报|只给|简答|一句[短询]|简短|直接给|只要结果|只想知道|只算|只看'
def norm(s):
    t=unicodedata.normalize('NFKC',s).lower().strip().replace('−','-')
    t=re.sub(r'(?<=[a-z\u4e00-\u9fff])[\u200b\ufeff\u2060]+(?=[a-z\u4e00-\u9fff])','',t)
    return re.sub(r'(?<=\d),(?=\d{3}(?!\d))','',t)
def money(n):return str(n.quantize(D('.01'),rounding=ROUND_HALF_UP))
def fmt(n):return format(n,'f').rstrip('0').rstrip('.') if '.' in format(n,'f') else str(n)
def checked(n,independent):
    if Q(n)!=independent:raise ArithmeticError('MISMATCH')
    return money(n)
class Record:
    def __init__(self):
        self.v={}; self.changed=set(); self.revoked=set(); self.turns=0
    def put(self,observed,corrections=()):
        self.turns+=1
        for key,vals in observed.items():
            vals=set(vals)
            if not vals:continue
            if None in vals:
                self.v.pop(key,None);self.revoked.add(key)
                if len(vals)>1:self.v[key]=vals
                continue
            if key in corrections:
                self.v.pop(key,None);self.changed.add(key)
            self.revoked.discard(key)
            self.v.setdefault(key,set()).update(vals)
    def drop(self,*keys):
        for k in keys:
            self.v.pop(k,None)
            self.revoked.add(k)
    def conflicts(self):return {k:v for k,v in self.v.items() if len(v)>1}
    def val(self,k):
        v=self.v.get(k,())
        return next(iter(v)) if len(v)==1 else None
class Answer:
    def __init__(self,turns):
        self.turns=[norm(q) for q in turns]
        last=max((i for i,q in enumerate(self.turns) if has(NEW,q)),default=0)
        self.turns=self.turns[last:];self.q=self.turns[-1];self.all='\n'.join(self.turns)
        self.short=has(SHORT,self.q);self.want_source=has('出处|原文|原始|链接|条文|依据|官方|法源|法规',self.q)
        self.rec=Record();self.skills=[];self.rules=[];self.work=[]
    def select(self,name):
        if name not in self.skills:self.skills.append(BOOK.plans[name]['id'])
    def apply(self,key,when):
        if not any(key in BOOK.plans[k]['rules'] for k in self.skills):raise ValueError('RULE_SCOPE')
        if not BOOK.rule(key,when):return None
        self.rules.append(key)
        return BOOK.rules[key]
    def finish(self,lead,lines=(),refs=(),check='answer',ask='',forced=False):
        source=list(dict.fromkeys(refs))
        if any(not any(k in BOOK.plans[p]['refs'] for p in self.skills) for k in source):raise ValueError('REFERENCE_SCOPE')
        if source and not BOOK.current(source):
            lead='本机政策资料已到复核期，暂不能据此判断。请核对适用年度的官方原文。'
            lines=();ask='';check='review';self.rules=[]
        fragments=[lead]
        if lines and (not self.short or forced):fragments+=list(lines)
        if ask:fragments.append(ask)
        if source and (self.want_source or (not self.short and not has('不附|无需引用|不要引用',self.q))):
            fragments+=['**官方依据**\n'+'\n'.join('- ['+BOOK.refs[k]['title']+']('+BOOK.refs[k]['url'].replace('(','%28').replace(')','%29')+')' for k in source)]
        txt='\n\n'.join(f for f in fragments if f).strip()
        if not txt:raise ValueError('EMPTY')
        r=self.rec
        audit=dict(bundle=PIN[:16],steps=self.skills,executedRules=self.rules,action=check,
                   refs=source,scopeTurns=len(self.turns),operations=self.work,
                   fields=sorted(r.v),conflicts=sorted(r.conflicts()),changed=sorted(r.changed),withdrawn=sorted(r.revoked))
        return txt,audit
