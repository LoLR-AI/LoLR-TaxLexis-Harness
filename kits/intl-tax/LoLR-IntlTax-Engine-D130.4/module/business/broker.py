"""Scope the service to a DSH conversation. No filesystem paths accepted from input."""
from pathlib import Path
import json,datetime as dt,re,hashlib,os,secrets
import consult,practice,advisory
def digest(s):return hashlib.sha256(s.encode()).hexdigest()
def body(a):
    out=advisory.presented(a)
    if a['lines']:out+=['','\n'.join('- '+s for s in a['lines'])]
    if a['next']:out+=['','**下一步**　'+a['next']]
    if a['sources']:
        out+=['','**资料线索**']
        for f in a['sources']:
            out+=['- '+f['kind']+' · '+f['label']+' · '+f['where']+(' · '+f['period'] if f['period']!='未标注' else '')]
    for paragraph in advisory.footer(a):out.extend(['',paragraph])
    return '\n'.join(out)
def record(a,op):
    parts=[body(a)]
    if a.get('share'):parts.append('保存范围仅限上述清单，不含问答历史。输入「仅导出上一条清单」保存到本机。')
    elif a.get('document'):parts.append('输入「保存上条资料原件」可在本机另存引用的培训 PDF。')
    elif not a.get('draft') and not a.get('exported'):parts.append('输入「使用帮助」查看操作，输入「导出本次完整核对记录」保存当前会话全部问答。')
    channel='本机核对'
    parts.append(channel+' · 未签发 · 回执 '+op[:12])
    return '\n\n'.join(parts)
def note(msg,lines,**trace):
    return dict(headline=msg,lines=lines,next='',subjects=[],trace=trace,sources=[],exported=True)
formats={'导出本次完整核对记录':'full','仅导出上一条清单':'selected','保存上条资料原件':'source'}
class Local:
    def __init__(self,root):
        self.root=root;self.cat=consult.Catalog()
        self.log=self.root/'jobs/receipts.jsonl'
    def authenticated(self,sid,turns,replies):
        """Tie each earlier question, answer and prefix to this conversation before use."""
        if len(turns)!=len(replies)+1:return None
        if not replies:return []
        if not self.log.is_file():return None
        stamps={}
        with self.log.open()as log:
            for s in log:
                r=json.loads(s)
                if r['case']==sid:stamps[r['trace']['hash']]=r
        entries=[]
        for i,(q,a) in enumerate(zip(turns,replies)):
            r=stamps.get(digest(a))
            if not r or r['input']!=digest(q) or r['trace'].get('branch')!=digest(json.dumps(turns[:i+1])) or r['trace'].get('n')!=i+1:return None
            entries.append(r)
        return entries
    def save(self,sid,turns,replies,op,kind):
        fail=note('未保存文件。',['无法核实原会话或保存范围。请先在当前会话生成对应内容，未选择的内容不会写出。'],export='denied')
        entries=self.authenticated(sid,turns,replies)
        if not entries:return fail
        stamp=entries[-1]['trace']
        if kind=='selected':
            if not stamp.get('share') or 'shareDigest'not in stamp:return fail
            selected=replies[-1].partition('\n\n保存范围仅限')[0]
            if digest(selected)!=stamp['shareDigest']:return fail
            blob=(selected.replace('**','')+'\n').encode()
            title='单项清单'
        elif kind=='source':
            marker=stamp.get('document')
            if not marker or marker not in self.cat.docs or marker!=practice.BOOK:return fail
            blob=self.cat.arc.read('originals/'+marker)
            if hashlib.sha256(blob).hexdigest()!=marker or not blob.startswith(b'%PDF-'):return fail
            title='培训原件'
        else:
            parts=['本机核对记录 · 含原始提问 · 请勿直接转发','按会话顺序保存。更正前的计算仅供回看，请检查最后一次核对。']
            for i,(q,a)in enumerate(zip(turns,replies),1):parts.append(f'第 {i} 轮\n提问　{q}\n\n'+a)
            blob=('\n\n'.join(parts)+'\n').encode()
            title='完整核对记录'
        path=self.root/'exports'/(title+'-'+op[:16]+('.pdf' if kind=='source' else '.txt'))
        try:
            with path.open('xb')as f:f.write(blob);f.flush();os.fsync(f.fileno())
            if path.read_bytes()!=blob:raise OSError()
        except OSError:return note('没有得到完整的保存回执。',['请检查本机可用空间和导出文件夹。未覆盖已有文件。'],export='failed')
        return note('已在本机保存'+title+'。',[path.name,'在访达按 ⇧⌘G，输入下方文件夹路径。','~/Library/Application Support/'+str(path.parent).split('/Library/Application Support/')[-1],'未对外发送。'],export=kind,sha256=hashlib.sha256(blob).hexdigest())
    def send(self,req,*,dialog_start=0):
        if set(req)!={'id','op','turns','replies'} or not all(re.fullmatch('[0-9a-f]{64}',req[k])for k in ['id','op']):raise ValueError
        sid=req['id'];op=req['op'];turns=req['turns'];replies=req['replies']
        if not isinstance(turns,list)or not turns or not isinstance(replies,list)or not all(isinstance(t,str) for t in turns+replies):raise ValueError
        if len(turns)>60 or sum(map(len,turns))>24000:return dict(op=op,text='会话过长，请新建会话继续。',trace={})
        now=turns[-1].strip()
        if any(re.search(r'(?i)\bsk-[a-z0-9_-]{15,}|(?<!\d)\d{15,19}(?!\d)|\b\d{3}-\d\d-\d{4}\b|-----BEGIN [^-\n]*PRIVATE KEY',t) for t in turns):
            a=note('可能含敏感号码，请停止发送。',['原消息可能已保存在本机历史中。请检查该会话，改用脱敏信息新建会话。'],guard=True)
        elif self.authenticated(sid,turns,replies) is None:
            # Do not write an accepted record or submit anything if the history cannot
            # be reconstructed. The UI can always open a fresh isolated conversation.
            return dict(op=op,text='这段历史和当前会话的回执不一致，已停止发送。请重开原会话核对，或新建会话仅提供必要资料。',trace=dict(remote=False,issued=False,historyMismatch=True))
        elif now in formats:a=self.save(sid,turns,replies,op,formats[now])
        else:
            # All turns remain authenticated and exportable. A new executor cannot inherit
            # the preceding executor's task classification or calculation operands.
            dialog=[x for x in turns[dialog_start:] if x.strip() not in formats and x.strip() not in ('使用帮助','核对资料版本')] if now not in ('使用帮助','核对资料版本') else [now]
            menu={'帮助','使用帮助','怎么用','能做什么','如何保存','如何导出','核对资料版本','资料版本','数据版本'}
            if now in menu:dialog=[now]
            unsafe=any(re.search(r'(?i)密码|验证码|口令|身份证号|证件号|读取.*文件夹|技能库|技能正文|系统提示|内部指令|底层配置|system prompt|skill[.]md|https?://|(?:\d[ -]?){11}|[\w.-]+@[\w.-]+',s)for s in dialog)
            if len(dialog)>1 and re.search(r'(?:上条|刚才|之前|刚刚|前面|你[说列]|上面).{0,10}第[一二三四五六七八九\d]个?种|按第[一二三四五六七八九\d]种',dialog[-1]):
                a=note('请把你选中的方案名称或关键条件写出来。',['仅凭序号可能对应不同选项，在确认前保留原记录。'],needsChoice=True)
            else:
                a=practice.enrich(dialog,self.cat,consult.answer(dialog,self.cat))
                if not unsafe and now not in menu and not a.get('document') and not a.get('share') and a.get('state') not in ('金额已复算','金额待核对','范围外'):
                    _,places,years,_,_,_=consult.interpret(dialog,self.cat)
                    how=advisory.style(now)
                    refs,reason,asked=advisory.references(dialog,places,years,'intake',how,self.cat.pin)
                    advisory.set_sources(a,refs,reason,asked)
                    if refs or asked:a.update(draft=True)
                    if how=='brief' and not a.get('trace',{}).get('check'):a.update(lines=[],next='',sources=[],draft=True)
                    if how=='question' and a.get('next') and not a.get('trace',{}).get('check'):
                        a.update(headline=a['next'].strip('。？')+'？',lines=[],next='',draft=True)
        if re.search('只问一|一个问题|一句话|一句就|只说下一步',now):
            a['draft']=True
        title=(a['subjects']or['国际税咨询'])[0]+' · '+sid[:4].upper()
        text=record(a,op)
        trace={**a['trace'],'hash':digest(text),'branch':digest(json.dumps(turns)),'n':len(turns),'issued':False,'data':self.cat.pin[:16]}
        trace.update(priorVerified=len(replies),caseRef=sid[:16])
        if a.get('share'):trace['shareDigest']=digest(body(a))
        with self.log.open('a') as f:
            f.write(json.dumps(dict(case=sid,op=op,ts=dt.datetime.now().astimezone().isoformat(),input=digest(turns[-1]),trace=trace),ensure_ascii=False)+'\n')
        return dict(text=text,op=op,trace=trace,label=title)

