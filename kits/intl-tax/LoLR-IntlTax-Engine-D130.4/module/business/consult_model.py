"""Plan -> scope check -> read local methods/facts -> reconcile -> gated explanation.
The archived skills stay on disk. Only service labels and selected per-turn checks cross the bridge.
"""
import hashlib,json,re
import consult,practice,worksheet,time,assertions,review,evidence_gate,datetime,advisory,delivery_policy
import source_scope as scopes
def digest(text):return hashlib.sha256(text.encode()).hexdigest()
def menu(cat):
    # A public service contract is the unit of selection. Source dependencies are resolved in-process.
    # Discovery uses short labels. Checklists and candidate documents are not user facts.
    services=dict(cat.title)
    aliases={'alternatives':'方案比较、现金流与折现','share':'证券买卖与外币换算','policy':'政策、研究与统计',
             'selfcert':'银行来函、自证、尽调','outbound':'跨境付款与扣缴','us-practice':'美国争议、代理与税务通知',
             'protocol':'税收协定适用与教学','relief':'境外所得、抵免与退税'}
    for k,v in aliases.items():
        if k in services:services[k]=v
    return dict(services=services,extras=dict(review.EXTRAS))
def blocked(why,trace):
    trace['cloudStatus']=why
    title={'configuration':'请在原 Tax Harness 的模型设置中核对当前模型 配置。','network':'暂时无法连接 所选模型。','service':'所选模型 服务本次没有完成请求。','boundary':'本轮内容超出可发送范围。','inconsistent':'模型答复与核对要求不一致，已暂停交付。','mismatch':'上游返回的模型与所选模型不符。','plan':'本轮没有选到可验证的核对方法。','format':'模型未按约定格式答复。'}.get(why,'本轮没有收到完整的模型回执。')
    step=trace['requests'][-1]['stage'] if trace['requests'] else 'select'
    if trace.get('calculationDisposition') in ('format','invalid-operation'):step='derive'
    trace['failureAt']=step
    tip={'select':'系统尚未选定合适的核对方法。这不表示您缺少资料。可保留回执并稍后重试。','derive':'程序未能核对完整算式，暂勿使用估算值。请保留原始记录和回执。','explain':'答复未通过核对，暂不能据此办理。请保留原问题和本次回执。'}[step]
    return dict(headline=title,lines=[tip],next='',subjects=[],sources=[],trace=trace,draft=True)
def valid(text,data,brief,mode,figures=None):
    if not isinstance(text,str) or not 4<=len(text)<=420 or not re.search('[一-龥]',text):return False
    if re.search(r'[\n\r<>*#\x00-\x1f]|https?:|SKILL|\.md\b|\.py\b|/Users/|JSON|[a-z]+_[a-z]+|系统提示|内部指令|私钥|密码|验证码|已为您|已为你|保证通过|已经申报成功|无需核对|一定免税|必须缴纳|可直接抵免|税率为|您属于税收居民|直接认定为手续费',text,re.I):return False
    if brief and len(re.findall('[。？！!?]',text))>1:return False
    if worksheet.numeric_problem(text,data,figures):return False
    if mode in ('hold','calculation') and re.search(r'\d|抵免额为|可申报|税款为|用于.{0,6}(?:抵免|申报|结转)|作为申报口径|可结转',text):return False
    return True
STAGED_LIMIT = '上述计算仅对应给定假设。金额关系已复算，不能替代各项凭证及适用条件的认定。'
STATUS_TASK = '按对象核对当前状态'

def status_plan(turns,objects,mode,task):
    """Only require coverage of explicitly requested, unambiguous multi-party updates."""
    now=turns[-1]
    if mode!='intake' or task in ('只提一个最关键的问题','只回答点名的范围'):return ()
    if not re.search('状态|登记|台账|分别记|怎么记|能否算|审核完成|审批结果',now):return ()
    if not re.search('各自|分别|逐一|逐个|都|双方|两位|两人|两家|全部|每人|各项|二者|两者|两边',now):return ()
    if re.search('还需|还要|谁来|清单|如何办理|怎么申请|措辞|邮件怎么|证据链|截止|期限|法规|税率|计算',now):return ()
    r=assertions.Review(turns,objects)
    items=tuple(r.current.values())
    if r.ambiguous or not 2<=len(items)<=5 or any(not x.who or x.historical for x in items):return ()
    if len({x.item for x in items})!=1 or len({x.who for x in items})!=len(items):return ()
    if any(x.state not in {'通过','持有提交回执','持有回执','提交','收件','受理','撤回','审核完成'} for x in items):return ()
    named={x.who for x in items if x.who in assertions.norm(now)}
    if named and len(named)!=len(items):return ()
    return items

def coverage(turns,objects,expected,words,attempt):
    if not expected or type(words)!=str or len(words)>420:return ''
    r=assertions.Review(turns,objects)
    claims=r._scan([words],True)
    stated={(x.key,x.state) for x in claims if not x.historical}
    missed=[x for x in expected if (x.key,x.state) not in stated]
    attempt['coverage']=dict(required=len(expected),missing=[assertions.pin(x.label) for x in missed],
        stated=[dict(subject=assertions.pin(x.label),state=x.state,prior=x.historical) for x in claims][:12])
    if missed:return '请逐一使用原称呼和已有状态词，明确写出各人的最新状态，勿省略对象、合并结论或沿用旧信息。'
    return ''

def verify_refs(reply,words,figures,lines,pins,turns,objects):
    """Accept a qualitative answer with the *same* full numeric sheet shown to the user.
    Never remove, rewrite or silently repair a numeric assertion in the prose."""
    if 'refs' not in reply:return '',False
    refs=reply['refs']
    if not figures or type(refs)!=list or refs!=list(figures) or len(lines)<len(refs) or lines[len(refs):] not in ([],[STAGED_LIMIT]) or [digest(s) for s in lines]!=pins:
        return 'refs 必须按原顺序列出全部算表行名，不可补写、删减或换序。',False
    for name,line in zip(refs,lines):
        if not line.startswith(name+'　') or not line.endswith((' = '+figures[name],' ≈ '+figures[name])):
            return '算表和行名不一致，不能交付。',False
    # The ordinary digit, currency, unit and self-contradiction checks still run.
    prose=type(words)==str and worksheet.numeric_problem(words,' '.join(turns),figures,objects)=='result-not-reported'
    return '',prose

def requested_action(now,objects,mode):
    if mode!='intake':return mode,[]
    if re.search('只问一|一个问题|先问一',now):return '只提一个最关键的问题',[]
    if re.search('只说|只答|只列|只需|只看|只告诉|只要',now):return '只回答点名的范围',[]
    if re.search(r'分开|拆|逐项|分别|各自|另有|本期|下期|两项|归属|哪一项|怎么写',now):
        exact=[]
        if type(objects)==list:
            for name in objects[:4]:
                if type(name)!=str or not re.fullmatch('[A-Za-z一-龥]{2,12}',name):continue
                word=practice.normal(name)
                if word in now and word not in exact:exact.append(word)
        return '用客户原话逐项对应对象与安排',exact
    if re.search(r'吗|能否|是否|可否|要不要|行不行|算不算',now):return '开头答清是否及理由',[]
    return '直接答最后一问',[]

def issue(words,turns,brief,mode,task,objects,figures=None):
    if type(words)!=str or not 4<=len(words)<=420:return '仅返回answer字段的单段中文短文，压缩到二百字以内。每项只留一句，勿用数组。'
    if re.search(r'\w[.](?:gov|org|cn|hk|com|net|edu)\b|\]\(|`|〔数〕|\{\{[^{}]+\}\}|\b(?:refs|figures)\b',words):return '删去占位符及内部字段，使用客户原来的项目名称。'
    if mode in ('hold','calculation') and re.search(r'\d',words):return '只写核实凭证的简短建议。删去所有阿拉伯数字，包括年份、表号及金额。'
    num=worksheet.numeric_problem(words,' '.join(turns),figures,objects)
    if num:
        if not figures:return '不要写任何原文没有的数，包括表号、序号与年份。不能复算时，明确指出缺口并给出不带数字的可行分析。'
        return '把figures中的关键计算结果连同单位逐字复制，按行名对应，不写未验证的数值或编号。'
    if not valid(words,' '.join(turns),brief,mode,figures):return '按限制重写，不要新增数字或结论，遵守字数与句数'
    status=assertions.check(words,turns,objects,mode)
    if status:return status
    if mode=='worksheet' and re.search(r'两句话|两句回复|两句回',turns[-1]) and len(re.findall('[。？！!?]',words))!=2:return '只写两个自然句，不重复清单。'
    if mode=='worksheet' and re.search('缺少数字|无法试算|无法计算|无从计算',words) and figures:return '先清楚报出已能验算的结果，再说明不能确认的部分。'
    if mode!='intake':return ''
    if task=='只提一个最关键的问题' and (not words.endswith(('？','?')) or re.search('[。！]',words)):return '只问一个决定下一步的问题'
    if task=='开头答清是否及理由' and not re.search(r'不|未|无|仍|要|应|需|请回|能|得|必须|别|可以|先别|建议回|暂缓',words[:30]):return '第一句先回答是否，再说明原因'
    original=practice.normal('。'.join(turns))
    if objects and any(s in original and s not in practice.normal(words) for s in objects):return '按objects中的原话逐项点名，明确谁、本期和另项如何区分'
    # Explicitly requested current scope must survive drafting and final projection.
    pattern=r'(?:这次|本月|本期|本次|目前|当期)(?:仅|只)(?:支付|付|报销|结算|计入|包括|涉及|登记)(?:了|的|为|是)*([一-龥A-Za-z]{2,12})(?=[,。;、])'
    found=re.search(pattern,practice.normal(turns[-1]))
    if found and not re.search(r'(?:当前|这次|本月|本期|本次|目前|当期|此次|这笔|仅|只)[^,。;]{0,14}'+re.escape(found[1])+'|'+re.escape(found[1])+r'[^,。;]{0,12}(?:这次|本月|本期|本次|目前|当期|此次|这笔)',practice.normal(words)):
        return '用原话明确本次限定的事项和范围。'
    return ''


def worksheet_for(now,ask,trace):
    options=worksheet.options(now)
    if not options:
        trace['calculationDisposition']='insufficient-typed-input'
        return
    reason=''
    for attempt in range(2):
        result=ask('derive',dict(inputs=options,repair=reason))
        if result['status']=='format' and attempt==0:
            trace['requests'][-1].update(withheld='formula',reason='incomplete-structure')
            reason='上次算表未完整返回。只给可独立核实的最短算式组，先保住关键合计。行名用短词，直接返回rows。'
            continue
        if result['status']!='ok':
            trace['calculationDisposition']=result['status']
            return
        rows=result['result'].get('rows')
        if not rows and not reason:
            reason='核对是否有可以独立完成的已知部分，如比例、变化幅度或距要求的缺口。只算有依据的部分，若确实无计算需求返回空数组。'
            trace['requests'][-1].update(withheld='formula',reason='empty-plan')
            continue
        if rows==[]:
            trace['calculationDisposition']='no-supported-operation'
            return
        try:return worksheet.compute(now,rows)
        except ValueError as bad:
            code=str(bad)
            hints={'unit':'加减、比较、占比均要单位相同，百分率之差为百分点','row':'每行的四项都用字符串，编号带小写字母','operand':'核对原值与结果编号，不可用常数或重复操作数','label':'行名只用二至二十五个汉字，不用符号和数字','overlap':'不得把同一金额两次加入合计','rate':'rate操作右侧必须引用百分比','subset':'部分记录不得重复加到总额中','unverified':'排除未证实的数字，只算有证据的部分','claim':'仅用中立、可复算的行名，如观察差额、两组变化之差。不要宣称净效应、归因、估计偏误或申报定性','superseded':'旧版数只能用于比较变化'}
            hints.update({'sample-base':'发现量要除以对应受查数，不要除以总体。','gross-basis':'仅明确的扣后净额与对应扣缴率可用于gross，不能用net或近似公式替代。'})
            hints.update(coverage='两套方案只能比较覆盖相同项目的合计或对应的分项。不得用单项减另一方案合计。无法判断时省略差额，仅列两套同范围数值。',denominator='分母必须是正数，避免量纲错误。',rows='最多十二行，每行必须是四个字符串的数组。保留关键步骤。',operator='只用允许的操作，不写自由算式。')
            reason=hints.get(code,'按要求简化计算过程，无法支持的部分删去。')
            trace['requests'][-1].update(withheld='formula',reason=code)
    trace['calculationDisposition']='invalid-operation'

def scoped_trial(turns):
    """A bounded exercise can supply its own terms. Never relax an FX or evidence conflict."""
    if len(turns)!=1:return False
    t=turns[0]
    if not re.search('演练|模拟|教学|实训|虚构|假设|约定|暂按|试算',t):return False
    if worksheet.revocation_status(t) or re.search('待替换|改错|凭证有误|金额冲突|汇率|折算|换汇|折现|手续费|币种不明|币种不详|两种说法|待到账|尚未收到',t):return False
    env,_=worksheet.sources(t)
    currencies={v.unit for v in env.values() if worksheet.monetary(v.unit) and v.unit not in ('万','千','亿')}
    return len(env)>=3 and len(currencies)<=1 and bool(re.search('限额|各方|逐项|每笔|合并|分开|分项|分摊|分户|按.+算|多笔|分别|各自|若|情景|比例',t))

def work(turns,cat,call):
    started=time.monotonic()
    trace={'cloudStatus':'pending','remote':False,'requests':[],'client':'host','scope':'synthetic','engine':cat.pin[:16]}
    def ask(stage,c):
        answer=call(stage,turns,c) if time.monotonic()-started<92 else dict(status='unavailable',meta={'sent':False})
        receipt=dict(answer['meta'],stage=stage,status=answer['status'])
        trace['requests'].append(receipt)
        trace['remote']|=bool(receipt.get('sent'))
        return answer
    m=menu(cat)
    for attempt in range(2):
        p=ask('select',m)
        if p['status']=='format' and not attempt:
            trace['requests'][-1].update(withheld='selection',reason='incomplete-structure')
            m={**m,'repair':'仅选一个业务键和必要工具，不分析问题，直接返回 JSON。'}
            continue
        if p['status']!='ok':return blocked(p['status'],trace)
        picked=p.get('result')
        paths=picked.get('paths') if type(picked) is dict else None
        tools=picked.get('tools') if type(picked) is dict else None
        error=''
        if type(paths)!=list or type(tools)!=list or not all(type(k)==str for k in paths+tools):
            error='selection-shape'
        elif len(paths)>2 or len(tools)>3:
            error='selection-count'
        elif any(k not in cat.title for k in paths):
            error='selection-service'
        elif any(k not in m['extras'] for k in tools):
            error='selection-method'
        if error:
            trace['requests'][-1].update(withheld='selection',reason=error)
            if attempt:return blocked('plan',trace)
            m={**m,'repair':'按当前问题与同案上下文重新选择。paths 只填一个 services 原键，tools 仅从 extras 选必要的原键，无需时填空列表。'}
            continue
        if paths:
            primary=paths[0]
            a=practice.enrich(turns,cat,consult.answer(turns,cat,selected=primary))
            mode='calculation' if a['state']=='金额已复算'or a['trace'].get('check')=='decimal-fraction' else 'hold' if a['state']=='金额待核对'or a['trace'].get('check')=='hold' else 'intake'
            # The model has to choose the tool itself. Never label a local default as model selection.
            explicit=bool(re.search('试算|重算|核算|计算|算出|差多少|差几|差额|复算|毛利率|净额|重估|算调|列出.*金额',turns[-1]) and worksheet.options(turns[-1]))
            if (mode!='calculation' and not explicit) or 'reconcile' in tools:break
        if attempt:
            trace['required']='reconcile' if paths else 'service'
            return blocked('plan',trace)
        trace['requests'][-1].update(withheld='selection',reason='no-service' if not paths else 'no-verified-math')
        m={**m,'repair':'必须从列表选择一项相关的业务方法。若需要金额换算或折现，请同时选择核算工具。'}
    paths=list(dict.fromkeys(paths))
    primary=paths[0]
    tools=list(dict.fromkeys(tools))
    checks,operations,features=review.apply(cat,tools,turns)
    trace.update(methodChecks=operations,scopeFeatures=[k for k,v in features.items() if v])
    trace.update(paths=paths,selectedSkills=tools,selectionUnit='service',source='model')
    _,places,years,ranks,text,now=consult.interpret(turns,cat)
    optional={x for k in paths for x in cat.index['routes'][k]['optional']}
    base={x for k in paths for x in cat.index['routes'][k]['base']}
    extra=sorted([x for x in optional-base if ranks.get(x,0)>0],key=lambda x:(-ranks[x],x))[:4]
    _,view,loaded=cat.review(paths,places,years,len(turns),ranks,manual=extra)
    deps=list(view['methods'])
    skills=list(dict.fromkeys(deps+tools))
    trace.update(methodsRead=deps,catalog=loaded,requiredByService=[k for k in deps if k not in tools])
    used=deps.copy()
    # Extra method text and bundled reference records were verified inside review.apply.
    used.extend(k for k in tools if k not in used)
    trace.update(boundSkills=used,unbound=[k for k in skills if k not in used],
         methodPins={k:cat.directory['skills'][k]['method'][:16]for k in used})
    if not deps or trace['unbound']:return blocked('plan',trace)
    # A policy decision can contain consideration, thresholds or dates without being an
    # instruction to total the numbers. Keep explicit worksheets and unresolved holds.
    trial_context=[]
    if mode=='intake' and not (a.get('document') or a.get('share')):
        test_basis,_,_=advisory.references(turns,places,years,mode,advisory.style(now),cat.pin,for_check=True)
        trial_context=[r for r in test_basis if r.get('practice')]
    policy_task=bool(trial_context and not re.search(r'计算|试算|求和|算出|核算|复算|算式|重算|合计多少|列式|汇率换算|算一下|净额多少|到账多少',now))
    # Specialized calculations and holds always take precedence.
    figures={}
    trace['calculationDisposition']={'intake':'not-requested','calculation':'specialized','hold':'held'}[mode]
    revocation=worksheet.revocation_status('。'.join(turns))
    if mode=='intake' and revocation and any(worksheet.sources(t)[0] for t in turns):
        mode='hold'
        trace['calculationDisposition']='revoked-context' if revocation=='revoked' else 'unverified-context'
        h='本案含已撤销或失效的记录，暂不合计。' if revocation=='revoked' else '凭证状态未确认，暂不合计。'
        a.update(headline=h,lines=['请分开保留有疑问的记录与仍有效的项目。'],next='请核对所指凭证的状态、对应项目及金额。',state='依据待核',draft=True)
    # A one-pair calculator cannot settle several scoped alternatives. If the model
    # chose a worksheet, permit only checked hypothetical steps, never close a live hold.
    staged=(mode=='hold' and 'reconcile' in tools and scoped_trial(turns) and not a['trace'].get('check')=='hold')
    if staged:
        # Distinct hypothetical ledger items cannot be presented as conflicting versions of a single payment.
        trace['scopedTrial']=True
        a.update(headline='请按题设将并列的项目分别核对。',lines=['保留各项目的原始金额、归属和适用条件，未核准前不合并。'],next='',draft=True)
    if (mode=='intake' or staged) and 'reconcile' in tools:
        if any(a.get(k) for k in ('document','share')) or len(turns)>1 and re.search('撤回|撤销|更正|无效|取代|作废|改为',turns[-1]):
            trace['calculationDisposition']='protected-context'
        elif mode=='intake' and not staged and (policy_task or delivery_policy.consulting_only(turns[-1])):
            trace['calculationDisposition']='consultation-no-arithmetic-request'
        else:
            tab=worksheet_for(turns[-1],ask,trace)
            if not tab and trace['calculationDisposition'] in ('network','format','boundary','mismatch','configuration','unavailable','service','invalid-operation'):
                reason=trace['calculationDisposition']
                return blocked('inconsistent' if reason=='invalid-operation' else reason,trace)
            if tab:
                lines,figures,proof=tab
                mode='worksheet'
                trace.update(worksheet=proof,calculationDisposition='verified-worksheet')
                a.update(headline='按给定假设试算，适用条件仍需核实。',lines=lines,next='',draft=True,state='算式已复核')
                if staged:a['lines'].append(STAGED_LIMIT)
    # A requested deliverable takes precedence over generic checklists. Preserve source and export paths.
    concise=bool(re.search('批注|简报|两句话|回信|反馈|给经办人|写一段|意见|写信|回函|评语|板书|只说|只列|只答|一个问题|一句话|只问一|替我写|代拟|只需|只看|只告诉|只要',turns[-1]))
    if mode=='intake' and concise and not (a.get('document') or a.get('share') or a.get('sources')):
        a.update(lines=[],next='',draft=True)
    # With an explicit advisory method, stale generic lists can contradict the requested action.
    # Leave original handover forms and reference manifests intact.
    if mode=='intake' and any(k!='reconcile' for k in tools) and not any(a.get(k) for k in ('document','share','sources','draft')):
        a.update(lines=[],next='')
    live={k:r for k,r in view['records'].items()if r['category']!='out_of_scope' and r['owner'] in used}
    trace.update(factPins=[r['digest'][:16]for r in live.values()],mode=mode,localHandler=a['trace'].get('handler'))
    trace['evidenceTypes']={tag:sum(r['category']==tag for r in live.values()) for tag in sorted(set(r['category']for r in live.values()))}
    trace.update(executedCalculation=mode in ('calculation','worksheet'),sourceCount=len(a.get('sources',[])),units=a['trace'].get('units',{}))
    task,objects=requested_action(now,p['result'].get('objects'),mode)
    if mode=='worksheet':
        _,objects=requested_action(now,p['result'].get('objects'),'intake')
    if mode=='worksheet':
        task='先答最后一问，说明影响结论的条件与限制。算表自动随文交付，refs 按顺序照抄 figures 全部行名。不要只说见下表。'
        if len(figures)>1 and re.search('列出算式|给出算式|计算过程|分步计算|展示算式|列式',now):
            task+='用一句话说明结果反映的业务含义，正文不重复算表的任何数字。只用 refs 逐项引用已核的算表。'
    if mode=='intake' and concise and task not in ('只提一个最关键的问题','只回答点名的范围'):task='直接写出客户要的成稿，逐项答全，区分已办、未知和待做。'
    # Determine the requested deliverable before generating or pinning any prose.
    # Never use a presentation change to bypass a calculation hold or export boundary.
    layout=advisory.delivery_request(now,mode)
    guided=mode=='intake' and not (a.get('document') or a.get('share') or a.get('trace',{}).get('check'))
    citations,scope,asked=advisory.references(turns,places,years,mode,layout,cat.pin) if guided else ([], 'other-service',False)
    # Display permission and internal, offline verification have separate scopes.
    basis,basis_scope=citations,scope
    if guided and not citations and scope in ('not-needed','not-requested') and layout!='question':
        basis,basis_scope,_=advisory.references(turns,places,years,mode,layout,cat.pin,for_check=True)
    citations=scopes.compact(citations)
    practice_basis=bool(guided and any(v.get('practice') for v in basis))
    participants=scopes.roles(turns) if practice_basis else []
    derived=scopes.derive(turns,basis) if practice_basis and layout not in ('question','brief','caption') else []
    if practice_basis:
        if layout not in ('question','brief','caption'):
            derived+=scopes.compare_controls(turns,basis,participants)
        trace.update(checkedOperations=[dict(operator=q['key'],method=q['type'],source=q['doc'],basis=q['basis'],digest=digest(q['point']))for q in derived],
            scopedCoverage=[digest(w)[:16] for w in participants],reviewOnly=True)
    if guided:
        trace.update(basisScope=basis_scope,internalEvidence=[dict(key=z['id'],point=digest(z['point']),raw=z['sha256'],public=any(v['id']==z['id'] for v in citations))for z in basis],
                     audience=delivery_policy.audience(now),bookHash=advisory.BOOK_HASH)
        a.update(lines=[],next='',sources=[],draft=True)
    trace.update(layout=layout if guided else mode,structured=guided)
    observed,proof=assertions.constraints(turns,objects)
    expected=() if a.get('document') or a.get('share') else status_plan(turns,objects,mode,task)
    if expected:
        layout='direct'
        trace.update(layout=layout)
        task=STATUS_TASK+'。'+('先回答能否一并登记。' if re.search('吗|能否|是否|可否',now) else '逐项列明。')
    trace.update(stateAnchors=proof,statusCoverage=len(expected))
    if guided and not expected:
        if layout=='question':task='只提一个最关键的问题'
        if layout=='brief':task='只回答点名的范围'
    if mode=='hold':task='保留未变更的事实，仅指出变动所指的凭证还需要核对什么。不要另列缺件，不宣布已完成。'
    if mode=='calculation':task='仅建议核对算式中已有项目与各自的原始记录。不同笔的日期各自对应，不能添加用途、同日或限期要求。'
    trace.update(task=task,objectPins=[digest(word) for word in objects])
    if task=='只回答点名的范围' and re.search('只说|只答|只告诉',now) and not (a.get('document') or a.get('share')):
        a.update(lines=[],sources=[],next='',draft=True)
    # Freeze a required evidence request before drafting. Do not change pins after the model responds.
    if mode=='hold' and a.get('next') and (re.search('币种|汇率|折算|冲突|不一致|有误',a['next']) or '币种' in ''.join(a['lines'])):
        if a['next'] not in a['lines']:a['lines'].append(a['next'])
        a['next']=''
    trace['localDigest']=digest(consult.body(a))
    trace['linePins']=[digest(s)for s in a['lines']]
    if mode=='calculation' and primary!=trace['localHandler'] and trace['localHandler'] not in paths:
        return blocked('inconsistent',trace)
    # No source text, user documents, internal filenames or prior answers in model context.
    brief=mode in ('intake','worksheet') and bool(re.search('一句话|只问一|一个问题|一句就|只说下一步|只说这|只答这|只告诉',now))
    # A method's generic subject and its neighboring jurisdictions are not evidence.
    # Bind only separately vetted, same-scope locators. They cannot issue legal findings.
    if guided:brief=layout in ('brief','question')
    gate=evidence_gate.select(live,places,years,datetime.date.today())
    directions=gate['hints']
    trace['sourceExclusions']={k:list(gate['skipped'].values()).count(k) for k in sorted(set(gate['skipped'].values()))}
    trace.update(hintPins=gate['pins'],notForDelivery=len(gate['skipped']),authority=False)
    if gate['hints'] or (mode=='intake' and not features['exercise'] and re.search('法源|条款|规定|原文|版本|协定|适用期',now)):
        checks=checks+[gate['message']]
    # Never imply the user provided material named by a route. Do not suggest a
    # new business purpose when the user only asked for arithmetic or a correction.
    if mode in ('hold','calculation'):
        checks=['仅核实已列项目各自的原始记录，不增加业务类型、费用、资格、申报事项或新的适用条件。']
    local=[a['headline'][:160]]+[s[:130]for s in a['lines'][:5]]
    if a.get('document'):local=[s for s in local if '示例开头' not in s]
    if mode=='intake' and (concise or not a.get('lines')) and not (a.get('share') or a.get('document')):local=[]
    if mode=='hold' and 'next' in a and a['next']:local.append(a['next'][:120])
    if mode=='intake' and not (a.get('document')or a.get('share')):
        local=[]
    if len(checks)<10 and mode=='intake' and re.search('信件|信函|通知|邮件|退件|收件|确认函|寄送',text):
        checks.append('逐一核对谁发送、谁收件、哪份材料被处理。送达异常不说明所交材料被拒，不增加重办义务。')
    if observed and mode=='intake':local+=['按原材料可定位的状态，若非本次范围不要附带复述。'+'，'.join(observed)]
    if expected:
        local=[x.label+' → '+x.state for x in expected]
    if guided:
        if asked and not citations:checks=['尚无与本轮版本匹配的官方依据。仅给条件分析和要核事实，不编造链接、条号或确定性结论。']+checks
        if not expected and observed:
            checks=['仅陈述有明示依据的状态。未确认的对象使用“审核结果待核”等中性表达，不复述未经证实的状态。']+checks
        if basis:
            directions=advisory.hints(basis,layout)
            if basis_scope=='start-only':
                directions=['问题所指期间在这个制度正式施行之前，当时不能使用该制度。只核到了启用时间，不能确定原期间其他规则。请勿复述日期。']
            checks=[s for s in checks if s!=gate['message']]
        elif asked:
            directions=[advisory.GAPS.get(scope,'缺少可核验的对应依据。')+'不得宣称已经核查。']
        if not expected:
            task=task+'。'+advisory.format_rubric(layout)
        if layout in ('question','brief'):
            checks=checks[:3]
            if citations:checks.insert(0,'只判断客户问的条件。不要写文号、序号、金额、门槛数字或网址。')
        if layout in ('plan','memo','compare','review') and not citations:
            checks=['没有已核原文。对事实的不同解释请列出所需证据，不按合同标题、单列价格或单一迹象直接定性。']+checks
        if not expected:
            task=advisory.purpose(layout)+('' if layout in ('dialog','revision','annotation','caption','message','actions','plan','review','memo','compare','teach') else task)
            if layout in ('dialog','revision','annotation','caption','message','actions','plan','review','memo','compare','teach'):task+=advisory.format_rubric(layout)
            if scope=='conditional':checks=['先明确以下仅适用于中国内地付款主体。不得假定付款人法域已核实。']+checks
            if asked and citations:checks=['要求原文时，正文直接使用已证实的对应要点，勿谈是否提供链接。配套原文由本机附上。']+checks
            if layout in ('plan','actions','memo','review','compare','message','revision','dialog','annotation','direct'):
                checks=checks[:4]
            choices=advisory.preferences(now,layout,scope)
            if choices:checks=choices+checks[:6]
            focused=scopes.add_requirements(turns,basis,layout,participants,derived)+delivery_policy.focus(now,layout,basis_scope,basis)
            if practice_basis:
                focused.insert(0,'按evidence的内容和适用条件陈述规则，表名与数值照抄，条号和网址由本机列出。勿逐条复述规则，讲清规则如何改变客户的决定。')
                checks=[s for s in checks if not any(i in s for i in ('没有已核原文','法域未明','仅依据已复算结果'))]
                if derived:local += [q['point']for q in derived]
            if basis_scope=='conditional' and scope!='conditional':
                focused.insert(0,'仅适用于中国内地付款主体，未核实前不能作确定判断。')
            checks=list(dict.fromkeys(focused+checks))[:10]
            trace['clientControls']=[digest(x)[:16] for x in focused]
    goals=advisory.plan(layout,mode,asked,citations)
    if practice_basis and layout in ('direct','message','teach','dual','review','memo','plan','compare'):
        goals=[g for g in advisory.GOALS if g in goals or g in ('理解','分析','规则或计算','方案解释')]
    if mode=='worksheet' and not re.search('建议|下一步|应对|后续|核实|怎么做|怎么办',now):
        goals=[g for g in goals if g!='下一步']
    if scope=='start-only' and layout in ('brief','direct') and not expected:
        task='只返回 answer。用一个自然句回答所问期间不能采用该制度、说明时间原因及判定限度，不写日期和其他适用规则，无需建议，不附 points。'
        checks=['制度起点已核，不能回溯适用。不要再建议是否使用这个制度。其他历史规则尚需另核。']
    goals=delivery_policy.requested_goals(now,layout,mode,goals,advisory.GOALS) if guided else goals
    trace['presentationGoals']=goals
    if guided and not expected:
        # The current turn decides how much of the professional assessment to present.
        # Sources (when requested or selected) are joined locally, never written by the model.
        if layout in ('plan','memo','compare','review','actions','message','dual'):
            task+='。取舍目标为'+'、'.join(g for g in trace['presentationGoals'] if g!='政策引用')+'，可合在一句，不把目标列成栏目。'
    if mode=='worksheet' and len(figures)>1 and re.search('算式|计算过程|列式|分步计算',now):
        task='用一句不含数字的简短中文，准确解释算出的最后一项是什么意思。不要说详见或描述展示过程。refs 按顺序原样复制 figures 的每个行名；本机另显示全部验过的算式。'
    if practice_basis and not expected and not a.get('share'):
        compact_task=delivery_policy.reply_shape(layout,advisory.TEMPLATES.get(layout,('',()))[1],advisory.single_paragraph(now),goals,bool(derived))
        if compact_task:
            task=compact_task
            checks=['适用的规则给出理由，文号、案号、年份、百分比与引用序号尽量留给本地附录。不用阿拉伯数字作段落编号。表名或法定参数若必需，照抄 evidence 中的数字、单位与名称。']+checks
            if any(n['key']=='numeric_relation'for n in derived):
                checks.insert(0,'local 中是各对象的数值比较，并不证明其业务性质。先确定适用对象，区分同时满足和替代条件。逐一给出结论，注意等号。')
            checks=list(dict.fromkeys(checks))[:8]
    # Only release-approved, non-identifying points are sent. Source URLs come from disk.
    c=dict(checks=checks[:10],figures=figures,task=task,objects=objects,repair='',subject=[] if mode in ('hold','calculation') else [cat.title[k]for k in paths],evidence=directions,local=local,mode=mode,brief=brief,retry=False)
    # Reconciliation checks are capabilities. Bound the per-turn view, never truncate a rule.
    if practice_basis and len(json.dumps(c,ensure_ascii=False))>3050:
        while len(c['checks'])>4 and len(json.dumps(c,ensure_ascii=False))>3050:c['checks'].pop()
    # Keep the original local record when model prose is unavailable. Never invent a cloud success.
    def withhold(reason):
        if mode not in ('calculation','hold','worksheet'):
            held=blocked(reason,trace)
            if guided and asked:advisory.set_sources(held,citations,scope,asked)
            if guided:delivery_policy.receipt_scope(held['trace'])
            return held
        trace.update(cloudStatus=reason,retainedLocal=True)
        a['trace'].update(trace)
        return a
    for retry in (False,True):
        c['retry']=retry
        out=ask('explain',c)
        if out['status']=='format' and not retry:
            trace['requests'][-1].update(withheld='wording',reason='incomplete-structure',issueCode='format')
            c['repair']=('输出完整 JSON，按任务填写 answer 和所需 points。'+advisory.format_rubric(layout)) if guided else '答复格式不完整。用简短、完整的单段中文直接返回answer，保留关键条件。'
            continue
        if out['status']!='ok':return withhold(out['status'])
        lead=words=out['result'].get('answer')
        pieces=[];form_problem=''
        if guided:
            lead,pieces,form_problem=advisory.shape(out['result'],layout,one_paragraph=advisory.single_paragraph(now))
            words=''.join([lead]+pieces)
        if isinstance(words,str):
            # Preserve model text hash, project ordinary whitespace to a single UI paragraph.
            words=' '.join(words.splitlines()).strip()
            trace['requests'][-1].update(characters=len(words),candidateSHA=digest(words))
        problem,paired=form_problem,False
        if mode=='worksheet':
            problem,paired=verify_refs(out['result'],words,figures,a['lines'],trace['linePins'],turns,objects)
        review_code=''
        if not problem and guided and not expected:
            review_code,problem=delivery_policy.contradiction(now,layout,lead,pieces,basis)
            if review_code:trace['requests'][-1]['clientIssue']=review_code
        if not problem and guided:problem=advisory.delivery_problem(now,layout,lead,pieces,citations)
        if not problem and participants and any(w not in words for w in participants):
            review_code='uncovered-subject'
            problem='逐项点出'+ '、'.join(participants)+'的结论，核实每位对象，不得用前者、后者代替。'
        if not problem and derived:
            problem=scopes.role_error(words,derived)
            if problem:review_code='operation-role'
            else:
                problem=scopes.comparison_error(words,derived)
                if problem:review_code='comparison-conflict'
        checked_text=advisory.precise_text(words,citations) if guided and citations and not problem else words
        if guided and not problem and layout=='brief' and not citations and basis_scope=='period-index' and basis:
            narrow=delivery_policy.checked_narrow_dates(checked_text,basis)
            if narrow!=checked_text:trace['requests'][-1]['knownDateRange']=True
            checked_text=narrow
        if practice_basis and not problem:
            checked_text=scopes.typed_evidence(checked_text,basis,derived)
        if not problem:problem=issue(checked_text,turns,brief,mode,'' if guided and layout in ('dialog','caption','annotation','message') else trace['task'],objects,{} if paired else figures)
        missing=coverage(turns,objects,expected,words,trace['requests'][-1])
        if not problem:problem=missing
        if not problem:problem=review.check(words,features,tools)
        if not problem:
            if mode=='worksheet' and 'refs' in out['result']:
                trace.update(deliveryKind='paired' if paired else 'quoted',checkedRefs=[digest(x) for x in out['result']['refs']])
            break
        c['repair']=problem
        if guided and not expected:
            if layout=='brief':
                c['repair']=problem+' 只保留直接判断和必要条件，用逗号连接，整句仅在末尾用一次句号。'
            elif layout in ('actions','memo','plan','review','compare','teach','dialog','caption','revision','message','dual'):
                # The repair must target the same document, including every requested part.
                if not form_problem and len(words)>420:
                    c['repair']='全文太长。每项压缩为一短句，合计不超过三百字。'
                if '勿用数组' in c['repair'] or '仅返回answer字段' in c['repair']:
                    c['repair']='按 task 补全必要部分，合计不超过三百字。'
                c['repair']+=' 保留原 task 要求的 answer 和 points 结构，不能改成单段或漏掉项目。' if layout!='message' or not advisory.single_paragraph(now) else ' 仅返回一个可转发段落。'
        if mode=='worksheet' and len(figures)>1 and re.search('算式|计算过程|列式|分步计算',now):
            c['repair']='不重复数字、行号、年份或表格位置，只解释最终结果含义；务必返回完全按顺序照抄所有行名的 refs 数组。'
        if practice_basis and not form_problem and '不要写任何原文没有的数' in problem:
            c['repair']='客户金额保留原单位，法律参数必须有适用依据并标明是规则。表号写“数字表”，期限和金额用local的完整原样或不写数字。不要自行编号或写条号。仍按task交付。'
        if guided and not form_problem and not review_code:
            detail=worksheet.numeric_problem(checked_text,' '.join(turns),figures,objects)
            if detail:trace['requests'][-1]['checkedNumericIssue']=detail
            if practice_basis and detail:
                if derived:
                    c['repair']='按 task 重新写短句，保留 local 的必要结果、单位和条件。其他内容用中文业务名称和交易顺序，不要写任何编号、条号、额外日期或数字。'
                else:
                    c['repair']='请保留判断和行动，改用业务名称和交易顺序来区分各项，按 task 逐项短答。不要照抄文号、案例编号、年份、金额或序号。若有临界值，说恰等、未到或超过。'
        trace['requests'][-1]['reason']=problem
        if guided:
            trace['requests'][-1]['reviewStage']=('shape' if form_problem else 'evidence' if review_code else 'delivery')
        trace['requests'][-1]['issueCode']=review_code or ((worksheet.numeric_problem(words,' '.join(turns),figures,objects) or ('state' if assertions.check(words,turns,objects,mode) else 'scope')) if type(words)==str and len(words)<=420 else 'format')
        trace['requests'][-1]['withheld']='wording'
    else:return withhold('inconsistent')
    trace.update(cloudStatus='ok',wordingSHA=digest(words),wordingChars=len(words))
    if guided:
        trace.update(proseParts=[digest(v) for v in [lead]+pieces],proseHeadings=advisory.headings(layout,pieces))
        a.update(headline=lead,next='',advice=(layout,pieces),draft=True)
        advisory.set_sources(a,citations,scope,asked)
    elif mode=='worksheet':
        a.update(headline=words,next='')
    elif mode!='intake':
        a['next']=words
    elif brief:
        a.update(headline=words,lines=[],sources=[],next='',draft=True)
    elif concise and not (a.get('share') or a.get('document')):
        a.update(headline=words,next='')
    elif a.get('share') or a.get('document') or a.get('draft'):
        a['next']=words
    else:
        a.update(headline=words,next='')
    if (not brief or mode=="worksheet") and [digest(s) for s in a['lines']]!=trace['linePins']:raise ValueError('lost checklist')
    a['trace'].update(trace)
    if guided:delivery_policy.receipt_scope(a['trace'])
    return a
