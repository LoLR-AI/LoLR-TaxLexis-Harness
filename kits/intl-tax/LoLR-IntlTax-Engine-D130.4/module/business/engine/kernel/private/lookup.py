"""Search topics by descriptive years. Nothing here grants legal applicability.
Full coverage is always reported separately, with zero automatic issuance.
"""
import re
from collections.abc import Mapping
import reference_filter as rf
from service.source import require

# Dates and identifiers cannot be repurposed as a period. Only complete period tokens are eligible.
_DOC=re.compile(r"公告|印刷|出版日|出版时间|出版日期|印发|成立|制订|修订|修正|版本|修编|更新|截止|检索|核对日|核验日|发布日期|发布于|发布日|发布年|发布|文号|编号|生效日|实施日|印制|版次|年版|查询日|第\s*[0-9]+号|考期|样卷|考试|打印|复核日|访问日|原口径|录入日|(?:\b(?:revision|printed|published|updated|edition|as of|date|accessed|version|last revised)\b)|(?:[0-9]{4}\s*年\s*[0-9]+月)|(?:[0-9]{4}[.\/-][0-9]{1,2}[.\/-][0-9]{1,2})")
_WORD=re.compile(r"(?:业务|申报|所属|经营|评税|纳税|自然|会计|日历|审计|适用|资料|报告|统计|数据|收入|课税|税务|项目|服务|归档)?(?:年度|期间|税年|财年)|\b(?:tax year|financial year|fiscal year|calendar year|fy|cy|period|reporting year)\b")
_RANGE=re.compile(r"(?<![a-z0-9])([1-9]\d{3})\s*年?度?\s*(至|到|through|to|~|–|—|-|/)\s*([1-9]\d{3}|\d{2})(?!\d)\s*年?度?")
_ONE=re.compile(r"(?<![a-z0-9])([1-9]\d{3})(?!\d)")
def token(value):
    span,reason=rf._period(value)
    if span:return span,'明确期别'
    label=rf._normalize(value)
    if not label or len(label)>240 or _DOC.search(label) or rf._OPEN.search(label):
        return None,reason
    # Never choose one year out of a multi-year sentence unless it is a single bounded range.
    spans=list(_RANGE.finditer(label))
    if spans:
        m=spans[0]
        if len(spans)!=1 or _ONE.search(label[:m.start()]+' '+label[m.end():]):return None,reason
        if m[2]=='/'and re.match(r'\s*[/.-]\s*\d',label[m.end():]):return None,reason
        if m[2]in ('–','—','-') and '年'not in m[0]and not _WORD.search(label):return None,reason
        span,_=rf._period(m[0].strip())
        if span:return span,'仅作主题区间检索'
        return None,reason
    hits=list(_ONE.finditer(label))
    if len(hits)!=1:return None,reason
    m=hits[0];before=label[:m.start()].strip();after=label[m.end():].strip()
    if re.match(r'^[./-]\s*\d|^年\s*\d',after)or re.search(r'(?:v|no|编号|第)[.:# -]*$',before):return None,reason
    if re.match(r'^年(?:度)?',after)or _WORD.search(label)or (not before and rf._TRAINING.search(after)):
        return ('annual',int(m[1]),int(m[1])),'仅作主题年份检索'
    return None,reason

_SEPARATE=re.compile(r"[,，;；。()（）【】\[\]。\n]+")
_NOT_PERIOD=re.compile(r"成册|发文|再版|印制|开印|建档|录课|制表|制作|印刷|入档|发表|存档|刊登|出版(?:时间|日期|年|于)|最后修改|归档日|录制|上传|资料库|编号|序号|录入|扫描|装订|校对|签发|导出|编印|第?\d+\s*版|印版|[0-9]{4}年[0-9]+月|(?:[0-9]{4}[-./][0-9]{1,2}[-./][0-9]{1,2})")
def subject(value):
    label=rf._normalize(value)
    if len(label)>240:return None,'期间标签过长'
    explicit=rf._period(value)
    if explicit[0]is not None:return explicit
    chunks=[s.strip()for s in _SEPARATE.split(label) if s.strip()]
    candidates=[]
    for part in chunks:
        if _NOT_PERIOD.search(part)or _DOC.search(part):continue
        if not _ONE.search(part):continue
        v,why=token(part)
        if v is None:return None,why
        if v not in candidates:candidates.append(v)
    if len(candidates)==1:return candidates[0],'只用于定位所指期间的资料'
    return None,'期间缺失或含多个不同期间'

def requested(value):
    exact=rf._period(value)
    if exact[0] is not None:return exact
    if not _WORD.search(rf._normalize(value)):return exact
    return subject(value)
def overlap(card,request):
    a,b=card[0],request[0]
    if a and b and a[0]==b[0]=='annual':
        return (1 if max(a[1],b[1])<=min(a[2],b[2]) else -1),'按区间交集定位'
    return rf._time(card,[request])
def search(selected,places,periods):
    """Union across requested years. Report yearly provenance, no promotion to authority."""
    regions=[rf._scope(p)for p in rf._array(places)]
    known=frozenset().union(*regions);unknown=any(not e for e in regions)
    years=[(x,requested(x))for x in rf._array(periods)]
    r={'candidates':[],'excluded':[],'unresolved':[],'signed':False,'reasons':{},'matchedPeriods':{},'illustrative':[]}
    for k,meta in selected.items():
        if not isinstance(meta,Mapping):meta={}
        geo,g=rf._geography(rf._scope(meta.get('scope')),known,unknown)
        label=meta.get('period')
        s=subject(label)
        checks=[(name,overlap(s,scope)) for name,scope in years]
        matched=[name for name,(v,_) in checks if v==1]
        period=1 if matched else -1 if checks and all(v<0 for _,(v,_)in checks)else 0
        state='excluded'if min(geo,period)<0 else 'candidates' if geo==period==1 else 'unresolved'
        r[state].append(k)
        why='与部分请求期间有交集'if matched and len(matched)<len(years)else '与各请求期间有交集'if matched else '期间不符'if period==-1 else '期间待核'
        r['reasons'][k]=g+'。'+why+'。'+(s[1]or '按标签匹配')+'。'
        if state=='candidates':r['matchedPeriods'][k]=matched
        if rf._TRAINING.search(rf._normalize(label)):r['illustrative'].append(k)
    require(sorted(r['candidates']+r['excluded']+r['unresolved'])==sorted(selected),'bad search partition')
    return r
