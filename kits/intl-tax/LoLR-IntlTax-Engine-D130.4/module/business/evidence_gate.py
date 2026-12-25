"""Separate source discovery, unissued locators and actual authority."""
import re,datetime,unicodedata
from urllib.parse import urlsplit

def filled(v):
    if isinstance(v,(list,tuple)):return bool(v) and all(filled(x) for x in v)
    if type(v)!=str:return False
    z=unicodedata.normalize('NFKC',v).strip().casefold()
    # Bare administrative workflow states cannot supply a version, location or factual qualification.
    phase = r'(?:复?审[核查批]?|复?核[实定验对]?|校验|确认|签发|登记|编制|整理|编辑|更新|补[充全]?|填[报写]|发布)'
    if re.fullmatch(r'(?:(?:正[在]?|正在)?'+phase+r'(?:中|进行中)|(?:尚|暂)?未(?:经)?'+phase+r'|(?:情况|内容|信息|版本)?不(?:明|详|清楚|明确))',z):return False
    return (any(c.isalnum() for c in z) and not any(unicodedata.category(c) in ('Cf','Cc','Cs') for c in v)
            and not re.fullmatch(r'(?:(?:尚|暂时|暂)?未(?:填[写充]?|提供|录入|确认|登记|注明|定|知|披露)|(?:有)?待(?:填[写充]?|复?(?:审[查核]?|核[实定验]?|查)|补[充全]?|定|确认|完善|更新|录入)|缺失|暂缺|暂无|空白|无内容|tbd|todo|tba|pending|unknown|n/?a|none|null|not\s+(?:available|provided|specified|recorded|applicable))',z))

def locator(row):
    if not isinstance(row.get('digest'),str) or not re.fullmatch('[a-f0-9]{64}',row['digest']):return 'invalid-pin'
    for name in ('name','location','revision','period','conditions','exceptions'):
        if not filled(row.get(name)):return 'placeholder-'+name
    if not all(isinstance(row.get(k),str) for k in ('name','period','source','reviewOn')):return 'invalid-field'
    try:
        u=urlsplit(row['source'])
        if (u.scheme!='https' or not u.hostname or u.username is not None or u.password is not None
                or u.port not in (None,443) or not filled(row['source']) or '\\' in row['source']):return 'not-a-locator'
    except ValueError:return 'not-a-locator'
    return ''
def countries(value):
    if not isinstance(value,str) or not re.fullmatch(r'[A-Z]{2,3}(?:-[A-Z]{2,3})?',value):return frozenset()
    bits=value.split('-')
    if len(set(bits))!=len(bits):return frozenset()
    return frozenset(bits)
def reason(r,places,years,today):
    # The caller must split distinct domestic and treaty questions before using this exact-match gate.
    if not isinstance(r,dict) or not isinstance(r.get('category'),str):return 'invalid-entry'
    if r['category'] in ('method','example'):return r['category']+'-only'
    if r['category'] not in {'lead','pending'}:return 'scope-unresolved'
    problem=locator(r)
    if problem:return problem
    if not 1<=len(places)<=2 or not all(isinstance(z,str) and re.fullmatch(r'[A-Z]{2,3}',z)for z in places):return 'not-a-single-question'
    area=countries(r.get('area'))
    if not area or area!=frozenset(places):return 'different-territory'
    if len(years)!=1 or not re.fullmatch(r'(?:19|20)\d\d',str(years[0])):return 'ambiguous-period'
    if r.get('issues')!=[]:return 'unreviewed-metadata'
    if not all(r.get(k) for k in ('digest','name','period','revision','location','conditions','exceptions','reviewOn','source')):return 'missing-metadata'
    if not re.fullmatch(r'https://[^\s<>"\[\]]+',str(r['source'])):return 'missing-source'
    try:due=datetime.date.fromisoformat(r['reviewOn'])
    except (ValueError,TypeError):return 'review-date'
    if due<=today:return 'review-due'
    # Resolve only unambiguous calendar year or year-range metadata locally.
    m=re.fullmatch(r'((?:19|20)\d{2})(?:年)?(?:\s*(?:至|—|-)\s*((?:19|20)\d{2})年?)?',str(r['period']).strip())
    if not m:return 'needs-period-review'
    if not int(m[1])<=int(years[0])<=int(m[2] or m[1]):return 'different-period'
    if not isinstance(r['name'],str)or not (1<=len(r['name'])<=110)or re.search(r'[\x00-\x1f<>]',r['name']):return 'bad-title'
    return ''
def select(records,places,years,today):
    # Never use the topic title as a substitute for the record label. Titles may cover several jurisdictions.
    eligible={};dropped={}
    for k,row in records.items():
        problem=reason(row,places,years,today)
        if problem:dropped[k]=problem
        else:eligible[k]=row
    shown=list(eligible)[:4]
    return dict(hints=['检索线索，未经签发 · '+eligible[k]['name']for k in shown],
                pins=[eligible[k]['digest'][:16] for k in shown],skipped=dropped,
                message='线索只供寻找原文，不得当作生效规则或用户事实。' if shown else '未取得可用的同法域同期间依据。仅作条件分析，不能推定其他法域、年份或材料。',
                authority=False)

