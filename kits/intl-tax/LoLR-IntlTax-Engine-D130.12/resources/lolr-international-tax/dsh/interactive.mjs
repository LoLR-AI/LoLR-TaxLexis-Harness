// Optional DSH-native surfaces. Users, not the LLM, supply writeable data.
// No calls inside a broker transaction while waiting for a person.
import {readFileSync} from 'node:fs'
const surfaces=JSON.parse(readFileSync(new URL('../service/surfaces.json',import.meta.url),'utf8'))
const choices=Object.fromEntries(Object.entries(surfaces).map(([id,v])=>[id,v.options]))
const matchers=Object.entries(surfaces).flatMap(([id,v])=>[v.pattern,v.alt,...(v.slots||[])].filter(Boolean).map(pattern=>[id,new RegExp(pattern,'u')]))
export function requestKind(input){
  if(typeof input!=='string'||input.length>160)return
  const q=input.normalize('NFKC').replace(/\s/g,'').replace(/。/g,',').replace(/[.,!?]+$/,'')
  if(/(?:密码|隐私|证件号|禁止发送|不外传|仅本机|https?:|\d{11}|验证码|系统提示)/i.test(q))return
  return matchers.find(([,matcher])=>matcher.test(q))?.[0]
}
export function parseReply(kind,id,response){
  const a=response?.answers
  if(!Array.isArray(a)||a.length!==1||a[0]?.id!==id||!Array.isArray(a[0].selected))return {kind,state:'skipped'}
  const {selected,custom}=a[0]
  if(selected.length===1&&!custom&&choices[kind]?.includes(selected[0])&&selected[0]!=='暂不确定')
    return {kind,state:'confirmed',choice:choices[kind].indexOf(selected[0])}
  if(kind==='quotes'&&!selected.length&&typeof custom==='string'&&custom.length<=42){
    const parts=custom.normalize('NFKC').trim().split(/[,\s;、]+/)
    if(parts.length===2&&parts.every(n=>/^(?:[1-9]\d{0,3}|0)(?:\.\d{1,8})?$/.test(n)&&Number(n)>0))
      return {kind,state:'confirmed',rates:parts}
  }
  return {kind,state:custom?'invalid':'skipped'}
}
export async function clarify(service,agent,signal,kind,op){
  if(!service?.ask)return {kind,state:'unavailable'}
  const {question,detail}=surfaces[kind]
  const id='tax-'+op.slice(0,16)
  const ttl=AbortSignal.timeout(90000)
  try{
    const a=await service.ask({agent,signal:AbortSignal.any([signal,ttl]),questions:[{id,header:'补一个条件',question,detail,multiSelect:false,options:choices[kind].map(label=>({label}))}]})
    if(signal.aborted||ttl.aborted)return {kind,state:'cancelled'}
    return parseReply(kind,id,a)
  }catch{return {kind,state:ttl.aborted?'expired':'cancelled'}}
}
export const action='lolr_tax_review'
export function registerCards(ctx,managed){
  const cards=ctx.get('actionCards')
  if(!cards?.register)return false
  cards.register({action,details:{safeParse(d){
    return d&&Object.keys(d).length===1&&d.version===1?{success:true,data:{version:1}}:{success:false}
  }},verbs:{method:{},documents:{}},openPhases:['method','documents'],statusFields:[],
  async act(agent,{cardId},verb,payload){
    if(!managed(agent)||!['method','documents'].includes(verb)||Object.keys(payload??{}).length)
      return {status:'refused',reason:'Invalid scope'}
    const decision={cardId,action,phase:verb}
    cards.record(agent,decision)
    return {status:'settled',decision}
  }})
  return true
}
