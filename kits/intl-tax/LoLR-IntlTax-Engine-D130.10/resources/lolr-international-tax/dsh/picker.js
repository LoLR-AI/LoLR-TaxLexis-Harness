// LoLR TaxHarness · International Tax | D130.10 candidate. No virtual models.
window.__ModuleLoader__.load({
  id:'@lolr/dsh-international-tax',factory:require=>{
    const React=require('react'),h=React.createElement
    const {useState,useEffect,useRef}=React
    const logo='data:image/png;base64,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'
    const mark=n=>h('img',{alt:'',width:n,height:n,src:logo,style:{objectFit:'contain',flex:'none'}})
    const mix=(c,n)=>'color-mix(in srgb, '+c+' '+n+'%, transparent)'
    const blue='light-dark(#204ab1,#a3beff)',teal='light-dark(#006a5b,#72dec7)',muted='color-mix(in srgb,currentColor 69%,transparent)'
    const edge='1px solid '+mix('currentColor',14)
    const row={display:'flex',alignItems:'center',gap:10,flexWrap:'wrap'}
    const card={border:edge,padding:'16px 18px',borderRadius:16,margin:'10px 0',lineHeight:1.6,fontSize:14,overflowWrap:'anywhere',color:'inherit',textAlign:'left'}
    const small={fontSize:13,color:muted,lineHeight:1.6},title={fontSize:19,lineHeight:1.4,fontWeight:660,letterSpacing:'-.02em'}
    const box=(style,...children)=>h('div',{style},...children)
    const btn=(text,onClick,primary=false,disabled=false,other={})=>h('button',{type:'button',disabled,onClick,style:{
      cursor:disabled?'default':'pointer',opacity:disabled?.55:1,fontFamily:'inherit',fontWeight:540,border:primary?'1px solid #2249b3':edge,
      background:primary?'#2249b3':'transparent',color:primary?'white':'inherit',fontSize:13,lineHeight:'21px',
      borderRadius:10,padding:'7px 12px',textAlign:'left'},...other},text)
    const note=(...t)=>box(small,...t)
    const head=(text,n=28)=>box({...row,flexWrap:'nowrap'},mark(n),h('strong',{style:title},text))
    const modes=()=>box({display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(190px,100%),1fr))',gap:8,margin:'14px 0'},
      ...[['快速决策计算模式','条件清楚、可独立复核的计算由本机完成。本轮不请求大模型。',teal],
        ['混合推理模式','遇到歧义、方案比较或复杂语义，由所选模型理解和组织答案，引擎核对依据与计算。',blue]].map(([a,b,c])=>
        box({background:mix(c,6),borderRadius:12,padding:'12px 14px'},h('strong',{style:{color:c}},a),note(b))))
    function parts(rows){
      return box({marginTop:10},...[2,4,6].map(i=>box({borderTop:edge,padding:'10px 0',display:'grid',
        gridTemplateColumns:'repeat(auto-fit,minmax(min(165px,100%),1fr))',gap:4},box({},h('strong',null,rows[i]),note(['开源客户端','仅提供部署包','开源领域模型'][i/2-1]+' · Beta v0.8')),box({fontSize:14},rows[i+1]))))
    }
    function apply(ctx){
      const mode='international-tax'
      function inMode(id){
        try{return !!id&&ctx.sessions.binding(id)?.session.projections.faceOf('agentPreset').getSnapshot()===mode}catch{return false}
      }
      function read(props,n){
        if(props.streaming||props.meta||typeof props.code!=='string'||props.code.length>1536)return
        if(props.sessionId&&!inMode(props.sessionId))return
        const lines=props.code.trim().split(/\r?\n/)
        if((n?lines.length===n:lines.length>=3&&lines.length<=7)&&lines.every(s=>s&&s.length<=144&&!/[<>\x60\u0000-\u001f]/.test(s)))return lines
      }
      function Summary(props){
        const r=read(props,7)
        if(!r||!/^LoLR (· 国际税 · Beta v0\.8|Tax(?:Engine|Lexis Model) · V0\.8 Beta)$/.test(r[0]))return props.children
        const [brand,status,scene,audience,usage,mount,detail]=r
        const valid=['混合推理模式','快速决策计算模式','待确认','协同未完成']
        if(!valid.includes(status)&&!brand.includes('V0.8 Beta'))return props.children
        const tone=status===valid[0]?blue:status===valid[1]?teal:muted
        return h('details',{style:{...card,margin:'4px 0 18px',padding:'12px 16px',background:mix(tone,4),border:'1px solid '+mix(tone,19)}},
          h('summary',{style:{...row,cursor:'pointer',listStyle:'none'}},mark(25),
            h('strong',{style:{fontSize:16,color:tone}},status),box({fontSize:13},scene+' · '+audience),
            box({...small,marginLeft:'auto',color:tone},'处理详情')),
          box({marginTop:9,paddingTop:10,borderTop:edge},box({},usage),note(mount),box({marginTop:6},detail),note(brand)))
      }
      function About(props){
        const [index,set]=useState(0),r=read(props,12)
        if(!r||!r[0].startsWith('LoLR 国际税混合模型体系'))return props.children
        return box(card,head(r[0],35),box({margin:'10px 0'},r[1]),parts(r),modes(),note(r[8]),
          box({...row,marginTop:14},...['核对价差','梳理流程','模拟练习'].map((a,i)=>btn(a,()=>set(i),index===i,false,{key:i,'aria-pressed':index===i}))),
          h('div',{'aria-live':'polite',style:{marginTop:10,fontSize:15}},'“'+r[9+index]+'”'),
          props.sessionId&&box({marginTop:12},h(Trigger,{id:props.sessionId,enabled:true,auto:false})))
      }
      function Diagram(props){
        const [index,focus]=useState(0), r=read(props,0)
        if(!r||!['流程','要点','关系','判断条件','对照'].includes(r[0]))return props.children
        const kind=r[0],entries=r.slice(1).map(e=>e.split('␟'))
        const detail=entries.every(x=>x.length===2)
        if(entries.some(x=>x.length!==(detail?2:1)||!x[0]||x[0].length>36||x[1]?.length>96))return props.children
        const linear=kind==='流程',branch=kind==='关系'||kind==='判断条件'
        const active=index<entries.length?index:0
        return h('figure',{style:{...card,margin:'18px 0 8px'}},
          h('figcaption',{style:row},mark(21),h('strong',null,kind+'图'),note(detail?'选择节点查看原文':linear?'按序阅读':'并列查看')),
          branch&&box({width:'62%',margin:'16px auto 0',height:10,border:edge,borderBottom:0,borderRadius:'8px 8px 0 0'}),
          box({display:'grid',gridTemplateColumns:linear?'1fr':'repeat(auto-fit,minmax(min(135px,100%),1fr))',gap:8,marginTop:branch?0:12},
            ...entries.map(([s],i)=>{
              const style={display:'flex',alignItems:'center',gap:10,borderRadius:10,padding:'10px 14px',font:'inherit',textAlign:'left',
                border:detail&&i===active?'1px solid '+blue:edge,background:mix(i%2?blue:teal,6),color:'inherit',cursor:detail?'pointer':'default'}
              return h(detail?'button':'div',{key:i,style,...detail?{type:'button','aria-pressed':active===i,onClick:()=>focus(i)}:{}},
                h('span',{'aria-hidden':true,style:{fontVariantNumeric:'tabular-nums',color:i%2?blue:teal}},linear&&i?'↓':('0'+(i+1))),h('strong',{style:{fontWeight:550}},s))
            })),
          detail&&h('div',{'aria-live':'polite',style:{marginTop:12}},entries[active][1]))
      }
      const fence='conversation.chat.markdown.fence'
      for(const [key,component] of [['lolr-view',Summary],['lolr-profile',About],['lolr-map',Diagram]])
        ctx.slots.inject(fence,()=>ctx.slots.register({name:fence,key,id:'@lolr/dsh-international-tax/'+key},component))

      const dismissKey='lolr.intlTax.onboarding.0.8.hide',seen=new Set()
      const remember=()=>{try{return localStorage.getItem(dismissKey)==='1'}catch{return false}}
      const release='/api/lolr-international-tax/setup-v1',center='/api/local-model-center'
      const same=(a,b)=>!!a&&!!b&&a.provider===b.provider&&a.model===b.model
      async function data(url,body){
        const headers=url===release?{'X-LoLR-Client':'tax-setup-v1'}:{}
        if(body)headers['Content-Type']='application/json'
        const res=await fetch(url,{method:body?'POST':'GET',credentials:'same-origin',mode:'same-origin',redirect:'error',
          cache:'no-store',headers,body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(30000)})
        if(!res.ok)throw Error(String(res.status))
        if(url.endsWith('engine/download'))return {}
        return await res.json()
      }
      const labels=['了解体系','准备本地环境','选择协同模型']
      function Guide({id,close}){
        const [step,goto]=useState(0),[hide,hideNext]=useState(remember),[busy,wait]=useState(false)
        const [p,pref]=useState(null),[models,items]=useState([]),[target,pick]=useState(null)
        const [msg,say]=useState(''),[engines,show]=useState(null),[confirm,confirmTask]=useState(null)
        const dialog=useRef(null),alive=useRef(false),running=useRef(false)
        const directory=()=>ctx.modelDirectories.directoryFor(id)
        async function operation(f){
          if(running.current)return
          running.current=true
          wait(true);say('')
          try{await f()}catch(e){say(e.message==='409'?'设置已在其他窗口更新，请刷新。':e.message==='422'?'模型已不可用，请刷新目录后重新选择。':'操作未完成。请检查本地推理和模型设置后重试。')}
          finally{running.current=false;wait(false)}
        }
        function refresh(){
          return operation(async()=>{
            const server=await data(release).catch(()=>null)
            if(!alive.current)return
            pref(server)
            const local=await data(center+'/engines').catch(()=>null)
            if(!alive.current)return
            show(Array.isArray(local?.engines)?local.engines:[])
            let list
            if(id&&inMode(id))list=await directory().load()
            else{const out=await ctx.remote.models.catalog();if(out.ok)list=out.value}
            if(!alive.current)return
            const options=(list?.groups||[]).flatMap(g=>g.id==='lolr-service'?[]:g.models.map(m=>({
              provider:g.id,model:m.id,label:(g.name||g.id)+' / '+(m.name||m.id)
            }))).filter(m=>!server?.allowed||server.allowed.some(a=>same(a,m)))
            items(options);pick(options.find(m=>same(m,server?.preferred))||null)
            if(!server)say('当前环境未提供本地偏好设置。可在会话中手动选择模型。')
            else if(list?.failures?.length)say('部分服务未返回目录，可在模型设置中检查。')
          })
        }
        useEffect(()=>{
          alive.current=true
          const el=dialog.current
          if(!el.open)el.showModal()
          return ()=>{alive.current=false;if(el.open)el.close()}
        },[])
        useEffect(()=>{if(step>0&&engines===null&&!running.current)refresh()},[step])
        function finish(){
          if(id)seen.add(id)
          close()
        }
        function setHide(value){
          try{localStorage.setItem(dismissKey,value?'1':'0');hideNext(value)}
          catch{say('客户端暂时无法保存显示偏好，本次仍可关闭。')}
        }
        function download(task){
          return operation(async()=>{
            const result=await data(center+task.api,task.payload)
            if(task.api==='/download'&&!result?.task)throw Error('download')
            confirmTask(null)
            say('已提交下载请求。请在「设置 → 本地推理」查看进度，完成后加载模型并刷新目录。')
          })
        }
        function save(reset=false){
          return operation(async()=>{
            const selection=reset?null:target&&{provider:target.provider,model:target.model}
            if(!selection&&!reset)return
            if(p){
              const result=await data(release,{version:p.version,preferred:selection})
              pref(result)
              if(reset){
                pick(models.find(x=>same(x,result.preferred))||null)
                say('已清除个人默认设置。下一次进入将按发布配置选择，当前会话不变。');return
              }
            }
            if(id){
              if(!alive.current||!inMode(id))return say('会话已切换，本次未更改会话模型。')
              const ok=await directory().select(selection).then(x=>x.ok).catch(()=>false)
              if(!ok)return say(p?'已保存默认值，当前会话未切换。请在下方模型菜单选择。':'未切换，请在下方模型菜单选择。')
            }
            say(p?(id?'已保存并应用到本会话。可随时在模型菜单改选。':'已保存，下次进入国际税模式时生效。'):'已应用到当前会话，本次未保存默认值。')
          })
        }
        const overview=box({},box({...title,marginTop:6},'一个入口，两种处理方式'),
          box({margin:'10px 0'},'选择「国际税模式」后，直接说出要解决的问题。系统会根据条件的完整程度和语义难度，逐轮选择处理方式。'),
          modes(),parts([null,null,'LoLR TaxHarness','管理对话、模型和本地推理环境，呈现结果和交互卡片。','LoLR TaxEngine','识别需求、调度专业技能，核对计算、规则与依据。','LoLR TaxLexis','国际税领域大语言模型，理解复杂语境，解释方案与差异。也可选择第三方模型。']),
          note('只需本机处理时，输入「仅本机」。需要重新启用自动调度时，输入「恢复自动」。'))
        const d=p?.download
        const install=box({},box(title,'准备本地推理环境'),note('已在客户端配置其他模型？可直接跳到下一步。此页不会自动启动下载。'),
          box(card,h('strong',null,'先选择适配本机的推理框架'),
            ...(engines?.length?engines.map(e=>{
              const state=e.download?.status
              return box({...row,borderTop:edge,padding:'8px 0',marginTop:6,justifyContent:'space-between'},
                box({},h('strong',null,e.name+(e.recommended?' · 推荐':'')),note([e.backendDesc,e.size].filter(Boolean).join(' · '))),
                ['completed','downloading','paused'].includes(state)?note({completed:'已下载',downloading:'下载中',paused:'已暂停，请到本地推理继续'}[state]):
                btn('下载框架',()=>confirmTask({api:'/engine/download',payload:{engineId:e.id},name:e.name+' '+(e.size||'')}),false,busy||!!confirm))
            }):[note(engines?'未检测到适配的框架。请在「设置 → 本地推理」查看设备支持情况。':'正在读取本地环境…')])),
          box(card,h('strong',null,'再准备 LoLR TaxLexis Beta v0.8'),
            d?box({marginTop:5},note(d.source+' · '+d.modelId+' · '+d.quantization),
              btn('下载领域模型',()=>confirmTask({api:'/download',payload:{modelId:d.modelId,source:d.source,quantization:d.quantization,verifySha256:true},name:d.modelId+' '+d.quantization}),false,busy||!!confirm)):
              note(p?'未配置正式权重下载源。已有权重可在本地推理中导入，或先选择已配置的模型。':'下载源信息暂不可用，请查看本地推理设置。')),
          confirm?box(card,h('strong',null,'确认联网下载 '+confirm.name+'？'),note('请确认来源、许可、网络和磁盘空间。关闭向导不会取消已提交的任务。'),
            box({...row,marginTop:12},btn('确认下载',()=>download(confirm),true,busy),btn('取消',()=>confirmTask(null),false,busy))):
            note('下载完成后，在「设置 → 本地推理」选择兼容的框架并加载模型。返回向导后刷新列表。'))
        const choose=box({},box(title,'进入国际税模式时，默认用哪个模型？'),
          box({margin:'9px 0'},'推荐 LoLR TaxLexis Beta v0.8。列表来自客户端的可用模型，也支持第三方服务。'),
          box(card,h('label',null,h('strong',null,'默认协同模型'),
            h('select',{style:{width:'100%',background:'Canvas',color:'CanvasText',margin:'10px 0',font:'inherit',padding:10,border:edge,borderRadius:9},
              disabled:busy||!models.length,value:target?String(models.indexOf(target)):'',
              onChange:e=>pick(e.target.value===''?null:models[Number(e.target.value)])},
              h('option',{value:''},models.length?'请选择模型':'暂无可选项，请先配置并刷新'),
              ...models.map((m,i)=>h('option',{value:String(i),key:i},m.label+' · '+m.model)))),
            target&&note(target.provider+' / '+target.model),
            p&&!p.ready&&note('默认模型尚未就绪。不会替你改用其他服务。'),
            note('只影响国际税新会话。会话中手动切换优先，不改其他模式。选择远程模型时，协同请求会发送到相应服务商。请先移除敏感信息。'),
            box({...row,marginTop:12},btn(!p?'仅应用到本会话':id?'保存并应用':'保存默认模型',()=>save(),true,busy||!target||(!id&&!p)),
              p?.saved&&btn('恢复推荐设置',()=>save(true),false,busy))),
          note('在输入框下方的模型菜单可以随时更换。每次回答的状态卡只说明本轮实际使用的方式。'))
        return h('dialog',{ref:dialog,'aria-label':'国际税模式设置',onCancel:e=>{e.preventDefault();finish()},
          style:{boxSizing:'border-box',width:'min(640px,94vw)',maxHeight:'90dvh',padding:0,margin:'auto',border:edge,borderRadius:22,
            color:'CanvasText',background:'Canvas',boxShadow:'0 26px 110px rgba(18,35,70,.25)',textAlign:'left',fontSize:14,lineHeight:1.62}},
          box({padding:'22px clamp(16px,4vw,30px)'},box({...row,justifyContent:'space-between'},head('国际税模式 · Beta v0.8',34),btn('关闭',finish)),
            box({...row,margin:'20px 0'},...labels.map((s,i)=>btn('0'+(i+1)+'  '+s,()=>{goto(i);say('')},step===i,busy||!!confirm,{key:i,'aria-current':i===step?'step':undefined}))),
            [overview,install,choose][step],
            h('div',{'aria-live':'polite',style:{color:blue,marginTop:8}},busy?'正在处理，可关闭向导。已确认的下载将继续。':msg),
            box({...row,marginTop:15,paddingTop:15,borderTop:edge},h('label',{style:row},h('input',{type:'checkbox',checked:hide,onChange:e=>setHide(e.target.checked)}),'下次不显示'),
              box({flex:1}),step>0&&btn('刷新列表',refresh,false,busy||!!confirm),
              btn(step===2?'关闭向导':step===1?'选择模型':'下一步',step===2?finish:()=>{goto(step+1);say('')},step!==2,busy||!!confirm))))
      }
      function Trigger({id,enabled,auto}){
        const [open,display]=useState(false)
        useEffect(()=>{
          if(!enabled){display(false);return}
          if(auto&&id&&!remember()&&!seen.has(id)){
            seen.add(id)
            if(seen.size>300)seen.delete(seen.values().next().value)
            display(true)
          }
        },[id,enabled,auto])
        if(!enabled)return null
        return h(React.Fragment,null,btn(box({...row,gap:5},mark(17),id?'向导':'打开国际税设置向导'),()=>display(true),false,false,{'aria-label':'打开国际税设置向导'}),
          open&&h(Guide,{id,key:id||'setup',close:()=>display(false)}))
      }
      function Launcher({sessionId,useSessions,useSessionRetainInfo}){
        const main=useSessionRetainInfo(info=>(info?.retainedBy?.mainView??0)>0)
        const preset=useSessions(s=>s.byId[sessionId]?.projectionValues?.agentPreset)
        const blank=useSessions(s=>s.byId[sessionId]?.projectionValues?.sessionListMetadata?.blank)
        const child=ctx.sessions.subagentAddress?.(sessionId)
        if(!main||child||preset!==mode)return null
        return h(Trigger,{key:sessionId,id:sessionId,enabled:true,auto:blank===true})
      }
      function Section(){
        return box({padding:20},head('国际税模式 · Beta v0.8'),box({margin:'12px 0'},'查看工作方式、准备本地推理环境或设置国际税默认模型。'),
          h(Trigger,{enabled:true,auto:false}))
      }
      for(const [name,view,props] of [['conversation.input.left',Launcher,{order:9}],['settings.section',Section,{order:21,label:()=>'国际税模式'}]]){
        ctx.slots.inject(name,()=>ctx.slots.register({name,id:'lolr-international-setup',...props,inject:()=>({})},view))
      }

      // Use the host's registered card surface. No HTML from answers is executed.
      if(ctx.actionCards?.register&&typeof require==='function'){
        const h=require('react').createElement
        function Body({proposal,summary,fallback,decision,act}){
          if(proposal.details?.version!==1)return fallback
          const phase=decision?.phase
          const item=(verb,text)=>h('button',{type:'button',onClick:()=>act(verb),
            'aria-pressed':phase===verb,style:{cursor:'pointer',borderRadius:9,background:phase===verb?'#3166d7':'transparent',
            color:phase===verb?'white':'inherit',border:'1px solid #94a3b8',padding:'6px 12px',fontSize:13}},text)
          return h('div',{style:{display:'grid',gap:10,padding:'8px 2px'}},summary,
            h('div',{style:{display:'flex',gap:8,flexWrap:'wrap'}},item('method','查看复算方法'),item('documents','核对交易凭据'),item('dismiss','收起卡片')),
            phase==='method'?h('div',{role:'status'},'原币价差按卖出成交总额减买入成交总额计算。换算时，每笔按自己的报价折算，再核对同一币种的费用。'):
            phase==='documents'?h('div',{role:'status'},'核对两份成交单上的币种、成交总额、各自汇率和费用。请勿在对话中提交完整账号或证件。'):null)
        }
        ctx.effect(()=>ctx.actionCards.register({action:'lolr_tax_review',locale:'actionCards',Body}),'TaxEngine review card')
      }
    }
    return {inject:['sessions','modelDirectories','actionCards','slots'],apply}
  },
  meta:()=>({stylesheets:{}})
})
