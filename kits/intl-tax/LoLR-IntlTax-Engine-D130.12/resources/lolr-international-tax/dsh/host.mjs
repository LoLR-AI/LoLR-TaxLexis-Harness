// Cordis extension. Keep the selected DSH route. A local receipt is never proof of inference.
import {requestKind,clarify,registerCards} from './interactive.mjs'
import {preferences} from './preferences.mjs'
import {bindScope,isLocal,LOCAL} from './scope.mjs'
import {createRequire} from 'node:module'
import {pathToFileURL} from 'node:url'
import {join} from 'node:path'
import {appendFileSync} from 'node:fs'
import {serial,hash} from './transport.mjs'
import {policy,same,permits,identity} from './policy.mjs'
import {privateState,preflight,pythonPath} from '../platform.mjs'
import {mode,route,pin,verifyRuntime} from '../index.mjs'
export const name='lolr-international-tax-host'
export const inject=['llm','agents','agentPresets','sessionTitle','sessions']
const own=o=>o?.provider===route.provider
// The reserved provider accepts only the private session-local route.
const key=o=>hash(JSON.stringify([o.provider,o.model]))
const textOf=m=>m.content.filter(p=>p.type==='text').map(p=>p.text).join('')
const bad=code=>{throw Error(code)}
export async function apply(ctx,options){
  preflight()
  const proof=verifyRuntime()
  if(!options||options.pin!==pin||options.syntheticCloud!==false)bad('INTL_TAX_BAD_CONFIG')
  const access=policy(options)
  const config=Object.freeze({...options,...access,python:pythonPath(options.python),stateDir:privateState(options.stateDir,options.python)})
  const sdk=createRequire(config.sdkEntry).resolve('@deepseek-ai/dsh-llm')
  const {LlmAdapter,isAgentLoopRequest,createSystemMessage,createUserMessage}=await import(pathToFileURL(sdk).href)
  if([isAgentLoopRequest,createSystemMessage,createUserMessage,ctx.llm.stream].some(f=>typeof f!=='function'))bad('INTL_TAX_SDK')
  const record=row=>appendFileSync(join(config.stateDir,'local-events.jsonl'),JSON.stringify({at:new Date().toISOString(),...row})+'\n',{mode:0o600})
  // The SDK validates a provider before starting an agent. Keep this local adapter
  // out of global catalogs: its only visible row is projected in the tax session.
  if(typeof ctx.llm.registerAdapter==='function'){
    class EngineLocal extends LlmAdapter{
      providerInfo(provider){return {id:provider,name:'LoLR'}}
      async listModels(){return []}
      async resolveModel(provider,id){
        if(!isLocal({provider,model:id}))bad('INTL_TAX_RETIRED_ENTRY')
        return {provider,id,name:LOCAL.model}
      }
      async *stream(){throw Error('INTL_TAX_LOCAL_OUTSIDE_PRESET')}
    }
    ctx.llm.registerAdapter([LOCAL.provider],new EngineLocal())
  }

  const prefs=preferences(ctx,config,record)
  const scope=bindScope(ctx,{mode,route,config,record,prefs})
  const link=serial(config),active=new WeakMap(),pending=new WeakMap(),sessions=new Set(),delegates=new WeakMap()
  const managed=a=>a!=null&&ctx.agentPresets.composedPreset(a.ctx)===mode
  let allowCard=false
  function enableCard(){
    if(!allowCard){
      try{allowCard=registerCards(ctx,managed)}catch{}
    }
    return allowCard
  }
  ctx.on('ready',()=>{enableCard()})
  const permitted=o=>permits(access,o)
  const authorized=(agent,selected,epoch)=>scope.epoch(agent)===epoch&&managed(agent)&&permitted(selected)&&same(agent.model.current(),selected)
  ctx.on('dispose',()=>{link.stop();sessions.clear()})
  ctx.on('agent/status',({agent,status})=>{
    if(!managed(agent))return
    sessions.add(agent.id)
    if(status!=='running'){active.delete(agent);pending.get(agent)?.abort()}
  },{global:true})
  ctx.on('llm/stream',(o,next)=>{
    const agent=ctx.agents.currentInitiator()
    const scoped=managed(agent)
    if(!scoped&&!own(o)&&!sessions.has(o.sessionId))return next()
    const d=delegates.get(o)
    if(d){
      delegates.delete(o)
      if(!scoped||agent!==d.agent||agent.id!==o.sessionId||!same(o,d.selected)||!same(d.visible,agent.model.current())||
         !permitted(o)||!authorized(agent,d.selected,d.epoch)||o.tools?.length||pending.get(agent)!==d.run||o.signal.aborted)bad('INTL_TAX_DELEGATE_DENIED')
      d.invoked=true
      return next()
    }
    if(!scoped||o.purpose!=null||!isAgentLoopRequest(o)||o.tools?.length||o.sessionId!==agent.id||
       own(o)&&!isLocal(o))bad('INTL_TAX_ROUTE_DENIED')
    // Do not forward the original request, runtime context, files or provider replay state.
    return answer(o,agent)
  },{global:true,prepend:true})
  ctx.on('agent/pre-step',async({agent,modelSelection,messages,step},next)=>{
    if(!managed(agent)){sessions.delete(agent.id);return own(modelSelection)?{kind:'reject'}:next()}
    sessions.add(agent.id)
    const m=messages[0]
    if(step!==1||!modelSelection||messages.length!==1||m?.role!=='user'||m.source?.kind!=='user'||
       m.content?.length!==1||m.content[0].type!=='text'){
      record({event:'rejected',kind:'TEXT_ONLY',step})
      return {kind:'reject'}
    }
    const epoch=scope.epoch(agent)
    const x=await next()
    if(x.kind==='reject')return x
    pending.get(agent)?.abort()
    active.set(agent,{epoch,mid:m.id,text:m.content[0].text,selected:Object.freeze({provider:modelSelection.provider,model:modelSelection.model})})
    return {...x,messages:x.messages.filter(z=>!['runtime-context','time-context'].includes(z.source?.kind))}
  },{global:true,prepend:true})
  async function *answer(o,agent){
    const current=active.get(agent)
    active.delete(agent)
    const run=new AbortController()
    const signal=o.signal?AbortSignal.any([o.signal,run.signal]):run.signal
    if(current)pending.set(agent,run)
    let text='**本轮处理未完成**\n\n未取得可核验的答复，请检查本机服务并新建会话。'
    const stats={modelRequests:0,modelCompletions:0}
    try{
      if(!current||scope.epoch(agent)!==current.epoch||!same(current.selected,o)||!same(current.selected,agent.model.current()))bad('SELECTION_MISMATCH')
      const qs=o.messages.filter(m=>m.role==='user'&&m.source?.kind==='user')
      if(!qs.length||qs.at(-1).id!==current.mid||textOf(qs.at(-1))!==current.text||
         qs.some(m=>m.content.length!==1||m.content[0].type!=='text'))bad('SCOPE')
      const turns=qs.map(textOf),replies=o.messages.filter(m=>m.role==='assistant').map(textOf)
      if(turns.length!==replies.length+1)bad('HISTORY')
      const id=hash(agent.id),op=hash(agent.id+'\n'+current.mid)
      const visible=current.selected
      // Exactly the visible DSH route. The preset controls orchestration only.
      const selected=visible
      const {epoch}=current
      if(isLocal(selected)&&!scope.localReady(agent))bad('MODEL_REQUIRED')
      const dispatch=isLocal(selected)?'local':permitted(selected)?'selected':'denied'
      stats.routePermission=dispatch==='selected'?'current':dispatch==='denied'?'restricted':'device'
      const strategy='auto'
      const mount=dispatch==='selected'&&/^[\p{L}\p{N}._:+/-]{1,80}$/u.test(selected.model)?selected.model:undefined
      const handoff=async(payload,deadline)=>{
        if(dispatch!=='selected'||!authorized(agent,selected,epoch)||stats.modelRequests||!same(visible,agent.model.current())||!managed(agent)||
           deadline.aborted||!payload||typeof payload.system!=='string'||typeof payload.question!=='string'||
           Buffer.byteLength(JSON.stringify(payload))>50000)bad('INTL_TAX_DELEGATE_DENIED')
        const ttl=AbortSignal.timeout(90000),bounded=AbortSignal.any([deadline,ttl])
        const call={...selected,sessionId:agent.id,signal:bounded,
          messages:[createSystemMessage(payload.system),createUserMessage({content:[{type:'text',text:payload.question}],source:{kind:'user'}})],
          tools:[]}
        for(const k of ['reasoningEffort','temperature','maxTokens','topP'])if(o[k]!==undefined)call[k]=o[k]
        // Preserve host tuning or omit it. A model may not accept overrides.
        stats.effort=call.reasoningEffort
        stats.temperature=call.temperature
        // Request identity comes from the active DSH selection, never from response metadata.
        for(const k of ['provider','model'])Object.defineProperty(call,k,{value:selected[k],writable:false,configurable:false,enumerable:true})
        const d={agent,run,selected,visible,epoch,invoked:false}
        delegates.set(call,d)
        let raw='',finish,invalid=false
        try{
          for await(const c of ctx.llm.stream(call)){
            if(bounded.aborted)break
            if(c.type==='text-delta')raw+=c.text
            else if(c.type==='usage'){
              stats.usage=Object.fromEntries(Object.entries(c.usage||{}).filter(([k,v])=>
                ['inputTokens','outputTokens','totalTokens','cacheReadTokens','cacheWriteTokens'].includes(k)&&Number.isSafeInteger(v)&&v>=0))
            }else if(c.type==='finish'){
              if(finish!==undefined){invalid=true;break}
              finish=c.reason?.kind
              const r=c.replayState?.response
              if(typeof r?.responseId==='string'&&r.responseId)stats.providerReceipt=hash(r.responseId)
              Object.assign(stats,identity(r,selected,hash))
              const reason=c.reason?.failure?.code
              if(typeof reason==='string'&&/^[A-Z0-9_]{2,65}$/.test(reason))stats.failureCode=reason
            }
            else if(c.type?.includes('tool'))invalid=true
            if(Buffer.byteLength(raw)>24000){invalid=true;break}
          }
          if(!authorized(agent,selected,epoch))return {status:'changed'}
          if(stats.mismatch||!same(call,selected))return {status:'route_conflict'}
          if(ttl.aborted)return {status:'timeout'}
          if(invalid||!d.invoked||finish!=='stop'||!raw.trim())return {status:finish==='length'?'length':'failed'}
          stats.modelCompletions=1
          stats.responseHash=hash(raw)
          return {status:'ok',text:raw,modelIdentity:stats.modelIdentity,reportedModelHash:stats.reportedModelHash}
        }catch{return {status:ttl.aborted?'timeout':'failed'}}
        finally{
          delegates.delete(call)
          stats.modelRequests=Number(d.invoked)
          record({event:'model_dispatch',op,...selected,...stats})
        }
      }
      const kind=strategy&&dispatch!=='denied'&&requestKind(current.text)
      const supplement=kind?await clarify(ctx.get('userQuestions'),agent,signal,kind,op):undefined
      if(signal.aborted||pending.get(agent)!==run||!managed(agent))return
      if(!same(visible,agent.model.current()))bad('SELECTION_MISMATCH')
      if(supplement)record({event:'clarification',op,field:kind,state:supplement.state})
      const interactive=Boolean(strategy&&enableCard())
      const {result}=await link.send({id,op,turns,replies,dispatch,routeKey:key(selected),strategy,mount,supplement,interactive},signal,handoff)
      if(signal.aborted||pending.get(agent)!==run||agent.id!==o.sessionId||!managed(agent))return
      if(!same(visible,agent.model.current())||scope.epoch(agent)!==epoch)bad('SELECTION_MISMATCH')
      const t=result.trace
      if(t.delivery==='model'&&(!authorized(agent,selected,epoch)))bad('SELECTION_MISMATCH')
      if(t.delivery==='model'&&(!stats.modelCompletions||t.rawHash!==stats.responseHash||t.modelRoute!==key(selected)||t.modelIdentity!==stats.modelIdentity||t.reportedModelHash!==stats.reportedModelHash))bad('MISSING_MODEL_RECEIPT')
      text=result.text
      if(result.label&&!ctx.sessionTitle.get(agent.session))ctx.sessionTitle.rename(agent.session,result.label)
      record({event:t.hash?'answered':'held',op,caseRef:id.slice(0,16),n:turns.length,output:hash(text),
        verification:t.verification?.level,reviewNotes:t.reviewNotes,rejection:t.rejectedClaim||t.rejectedTool,restriction:t.restriction,data:t.data,delivery:t.delivery??'local',status:t.modelStatus,selection:visible,reason:t.experience?.reason,strategy,attached:dispatch==='selected'?selected:undefined,invokedRoute:stats.modelRequests?selected:undefined,...stats})
    }catch(e){
      if(signal.aborted||e.message==='CANCELLED')return
      const kind=/^[A-Z_]{2,48}$/.test(e.message)?e.message:'SERVICE_UNAVAILABLE'
      if(kind==='SELECTION_MISMATCH')text='所选模型在处理过程中发生变化。请确认模型后再提问，本轮未交付答复。'
      else if(kind==='MODEL_REQUIRED')text='暂时无法确认当前对话模型。请检查模型列表，选择可用的模型后重试。未发送本轮内容。'
      else if(kind==='HISTORY'||kind==='SCOPE')text='对话记录不完整，已停止处理。请在新会话中重述必要事实。'
      else if(kind==='TIMEOUT'||kind==='STATE_BUSY')text='本次处理超时或本机核对服务正忙。请稍后再试，本轮未交付答复。'
      record({event:'interrupted',kind,...stats})
    }finally{if(pending.get(agent)===run)pending.delete(agent)}
    if(signal.aborted)return
    yield{type:'text-delta',index:0,text}
    if(stats.usage?.totalTokens)yield{type:'usage',usage:stats.usage}
    yield{type:'finish',reason:{kind:'stop'}}
  }
  ctx.on('agent/disposed',({agent})=>sessions.delete(agent.id),{global:true})
  ctx.on('agent-preset/selected',(id,newMode)=>{if(newMode!==mode)sessions.delete(id)},{global:true})
  record({event:'loaded',version:proof.base,adapter:proof.build,modelAccess:access.modelAccess,configuredModels:access.allowedModels?.length??null,syntheticCloud:false})
}
