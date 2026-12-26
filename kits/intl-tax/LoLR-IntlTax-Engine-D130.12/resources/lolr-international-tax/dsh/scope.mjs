// DSH composition boundary only. No domain knowledge, no inference and no writes to any profile.
import {same,isRoute} from './policy.mjs'
export function preference(value){
  if(value===undefined)return
  if(!isRoute(value)||Object.keys(value).some(k=>!['provider','model','reasoningEffort'].includes(k))||
    Object.values(value).some(s=>typeof s!=='string'||!s.trim()||s.length>512||/[\p{C}]/u.test(s)||s.includes('://')||s.startsWith('sk-')))
    throw Error('INTL_TAX_PREFERENCE')
  return Object.freeze({...value})
}
function around(target,method,make){
  const value=target[method],prior=Object.getOwnPropertyDescriptor(target,method)
  if(typeof value!=='function')throw Error('INTL_TAX_SDK')
  const wrapper=make(value)
  Object.defineProperty(target,method,{value:wrapper,writable:true,configurable:true})
  return ()=>{
    if(Object.getOwnPropertyDescriptor(target,method)?.value!==wrapper)return
    if(prior)Object.defineProperty(target,method,prior)
    else delete target[method]
  }
}
// Session-local DSH route. Never submitted to model/selection, never a real inference provider.
export const LOCAL=Object.freeze({provider:'lolr-service',model:'LoLR TaxEngine(Local)'})
export const isLocal=v=>same(v,LOCAL)
export function bindScope(ctx,{mode,route,record,prefs}){
  const isTax=agent=>ctx.agentPresets.composedPreset(agent.ctx)===mode
  const reserved=s=>s?.provider===route.provider
  const inScope=new WeakSet(), states=new Map(), defaults=ctx.get('agentDefaultModel')
  const restore=defaults?around(defaults,'saveSelection',save=>function(next,...args){
    if(reserved(next)||inScope.has(next))return Promise.resolve()
    return save.call(this,next,...args)
  }):()=>{}
  // Missing credentials produce an empty directory. A failed lookup is NOT an empty directory.
  async function available(){
    if(typeof ctx.llm.listProviders!=='function'||typeof ctx.llm.listModels!=='function')return null
    const providers=ctx.llm.listProviders().filter(p=>p.id!==route.provider)
    const results=await Promise.allSettled(providers.map(p=>ctx.llm.listModels(p.id)))
    const candidates=[]
    for(const [i,res] of results.entries()){
      if(res.status!=='fulfilled'||!Array.isArray(res.value))return null
      for(const m of res.value)candidates.push({provider:providers[i].id,model:m.id})
    }
    return candidates
  }
  function track(agent){
    const existing=states.get(agent)
    if(existing)return existing
    const s={inside:false,busy:false,empty:null,revision:0,previous:undefined,sweep:0}
    const raw=agent.model.current.bind(agent.model)
    s.raw=raw
    const changeChoice=around(agent.model,'select',select=>function(value,...args){
      const active=isTax(agent)
      if(reserved(value))throw Error('INTL_TAX_RESERVED_ENTRY')
      const result=select.call(this,value,...args)
      s.revision++
      s.empty=false
      if(active&&value)inScope.add(value)
      return result
    })
    // Only the tax loop may obtain LOCAL. A DSH request header can outlive that preset.
    const read=around(agent.model,'current',current=>function(...args){
      const v=current.apply(this,args)
      const normal=isRoute(v)?v:undefined
      if(!isTax(agent)){
        if(!reserved(v))return v
        const prev=defaults?.currentSelection?.()
        return isRoute(prev)?prev:undefined
      }
      if(s.empty===true)return LOCAL
      if(normal)return normal
      if(s.empty===false&&s.defaultLive)return s.defaultLive
      return LOCAL
    })
    s.drop=()=>{changeChoice();read()}
    states.set(agent,s)
    return s
  }
  async function refresh(agent,s){
    const rev=s.revision,ticket=++s.sweep
    if(!s.inside||!isTax(agent))return
    if(s.busy){s.defer=true;return}
    const rows=await available().catch(()=>null)
    if(s.sweep!==ticket||states.get(agent)!==s||!s.inside||!isTax(agent))return
    if(s.busy){s.defer=true;return}
    if(s.revision!==rev)return
    const d=defaults?.currentSelection?.()
    s.empty=rows===null?(typeof ctx.llm.listProviders==='function'?null:!isRoute(s.raw())):!rows.length
    s.defaultLive=rows?.some(r=>same(r,d))?d:undefined
    if(s.empty===false&&s.defaultLive&&!isRoute(s.raw()))agent.model.select({...s.defaultLive})
  }
  async function change(agent,next,fresh=false){
    const s=track(agent)
    if(s.busy||s.inside===next)return
    const current=s.raw()
    const rev=++s.revision
    s.inside=next;s.empty=null;s.defaultLive=undefined
    const stale=()=>s.revision!==rev||s.busy||isTax(agent)!==next||states.get(agent)!==s
    if(!next){
      const previous=s.previous??defaults?.currentSelection?.()
      s.previous=undefined
      await Promise.resolve()
      if(stale())return
      if(isRoute(previous)){
        agent.model.select(previous)
        record({event:'preset_preference',outcome:'restored'})
      }
      return
    }
    s.previous=isRoute(current)?current:undefined
    const resume=fresh&&s.resumed
    // Only this entry handler sees the guide preference. No role in dispatch or response acceptance.
    if(!resume){
      const version=prefs.revision()
      await Promise.resolve()
      const preferred=await prefs.propose()
      const ok=preferred&&await prefs.usable(preferred)
      if(stale())return
      if(ok&&version===prefs.revision()){
        if(!same(preferred,current)||preferred.reasoningEffort!==undefined&&preferred.reasoningEffort!==current?.reasoningEffort)
          agent.model.select({...preferred})
        s.empty=false
        record({event:'preset_preference',outcome:'applied'})
        return
      }
    }
    await refresh(agent,s)
  }
  ctx.on('agent/created',async({agent,source})=>{
    const s=track(agent)
    s.resumed=['resume','compact'].includes(source)
    if(isTax(agent))await change(agent,true,true)
  },{global:true})
  ctx.on('agent/status',({agent,status})=>{
    const s=states.get(agent)
    if(!s)return
    s.busy=status==='running'
    if(s.busy)s.revision++
    else if(s.defer){s.defer=false;void refresh(agent,s).catch(()=>{})}
  },{global:true,prepend:true})
  for(const key of ['llm/adapters-updated','llm/models-updated','settings/document-updated','credentials/record-updated','credentials/reference-updated']){
    ctx.on(key,()=>Promise.all([...states].map(([agent,s])=>refresh(agent,s).catch(()=>{}))),{global:true})
  }
  ctx.on('agent-preset/selected',(id,preset)=>{
    const agent=ctx.agents.get(id)
    if(!agent||!states.has(agent)||states.get(agent).busy)return
    return change(agent,preset===mode).catch(()=>record({event:'preset_preference',outcome:'unavailable'}))
  },{global:true})
  ctx.on('agent/disposed',({agent})=>{states.get(agent)?.drop();states.delete(agent)},{global:true})
  ctx.on('dispose',()=>{restore();for(const s of states.values())s.drop();states.clear()})
  return {
    epoch:agent=>states.get(agent)?.revision,
    localReady:agent=>states.get(agent)?.empty===true
  }
}
