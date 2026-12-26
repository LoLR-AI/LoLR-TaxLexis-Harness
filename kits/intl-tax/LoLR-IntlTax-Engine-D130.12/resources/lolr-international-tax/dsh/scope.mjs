// DSH composition boundary only. No domain knowledge, no inference and no writes to any profile.
import {same,isRoute} from './policy.mjs'
import {hash} from './transport.mjs'
import {join} from 'node:path'
import {readFileSync,writeFileSync,renameSync,unlinkSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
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
export function bindScope(ctx,{mode,route,config,record,prefs}){
  const isTax=agent=>ctx.agentPresets.composedPreset(agent.ctx)===mode
  const isLocal=s=>s?.provider===route.provider
  const inScope=new WeakSet(), states=new Map()
  // A last-used host header alone is not consent to forward later questions.
  const stampPath=a=>join(config.stateDir,'tax-choice-'+hash(a.id)+'.ref')
  const stamp=(agent,v)=>hash(JSON.stringify([agent.id,v.provider,v.model]))
  function remember(agent,v){
    const dest=stampPath(agent),temp=dest+'.'+randomUUID()
    try{
      writeFileSync(temp,stamp(agent,v),{flag:'wx',mode:0o600})
      renameSync(temp,dest)
    }catch{try{unlinkSync(temp)}catch{}}
  }
  function wasChosen(agent,v){
    try{return readFileSync(stampPath(agent),'utf8')===stamp(agent,v)}catch{return false}
  }
  const defaults=ctx.get('agentDefaultModel')
  // This DSH version saves every manual session choice globally. Skip only the exact
  // object just selected in a tax session, or a retired virtual entry.
  const restore=defaults?around(defaults,'saveSelection',save=>function(next,...args){
    if(isLocal(next)||inScope.has(next))return Promise.resolve()
    return save.call(this,next,...args)
  }):()=>{}
  function track(agent){
    const existing=states.get(agent)
    if(existing)return existing
    const s={inside:false,busy:false,revision:0,previous:undefined}
    s.drop=around(agent.model,'select',select=>function(value,...args){
      const active=isTax(agent)
      if(isLocal(value))throw Error('INTL_TAX_RETIRED_ENTRY')
      s.revision++
      const result=select.call(this,value,...args)
      if(active){
        inScope.add(value)
        s.chosen={provider:value.provider,model:value.model}
        remember(agent,value)
      }
      return result
    })
    states.set(agent,s)
    return s
  }
  async function change(agent,next,fresh=false){
    const s=track(agent)
    if(s.busy||s.inside===next)return
    const current=agent.model.current()
    const rev=++s.revision
    s.inside=next
    s.chosen=undefined
    if(!next){
      const previous=s.previous??defaults?.currentSelection()
      s.previous=undefined
      // Preset events are emitted inside session publication. A nested append is forbidden.
      await Promise.resolve()
      if(s.revision!==rev||s.busy||isTax(agent)||states.get(agent)!==s)return
      if(previous&&!isLocal(previous)){
        agent.model.select(previous)
        record({event:'preset_preference',outcome:'restored'})
      }
      return
    }
    s.previous=isLocal(current)?undefined:current
    // Some host releases do not expose the pending choice. Do not overwrite a restored model.
    if(fresh&&current&&!isLocal(current)&&(typeof agent.model.recordedSelection==='function'
       ?agent.model.recordedSelection()!=null:s.resumed)){

      if(wasChosen(agent,current))s.chosen={provider:current.provider,model:current.model}
      else record({event:'preset_preference',outcome:'confirmation_needed'})
      return
    }
    const version=prefs.revision()
    await Promise.resolve()
    const preferred=await prefs.propose()
    const ok=await prefs.usable(preferred)
    if(version!==prefs.revision()||s.revision!==rev||s.busy||!isTax(agent)||states.get(agent)!==s)return
    if(!ok){record({event:'preset_preference',outcome:'unavailable'});return}
    if(!same(preferred,current)||preferred.reasoningEffort!==undefined&&preferred.reasoningEffort!==current?.reasoningEffort)
      agent.model.select({...preferred})
    s.chosen={provider:preferred.provider,model:preferred.model}
    if(s.revision===rev)remember(agent,preferred)
    record({event:'preset_preference',outcome:'applied'})
  }
  ctx.on('agent/created',async({agent,source})=>{
    const s=track(agent)
    s.resumed=['resume','compact'].includes(source)
    if(isTax(agent))await change(agent,true,true)
    else s.inside=false
  },{global:true})
  ctx.on('agent/status',({agent,status})=>{
    const s=states.get(agent)
    if(!s)return
    s.busy=status==='running'
    if(s.busy)s.revision++
  },{global:true,prepend:true})
  ctx.on('agent-preset/selected',(id,preset)=>{
    const agent=ctx.agents.get(id)
    if(!agent||!states.has(agent)||states.get(agent).busy)return
    return change(agent,preset===mode).catch(()=>record({event:'preset_preference',outcome:'unavailable'}))
  },{global:true})
  ctx.on('agent/disposed',({agent})=>{states.get(agent)?.drop();states.delete(agent)},{global:true})
  ctx.on('dispose',()=>{restore();for(const s of states.values())s.drop();states.clear()})
  return {confirmed:(agent,selected)=>same(states.get(agent)?.chosen,selected)}
}
