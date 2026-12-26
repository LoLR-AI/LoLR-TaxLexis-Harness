// Per-installation preferences. No provider configuration, prompts, scores or credentials.
import {readFileSync,writeFileSync,renameSync,unlinkSync,lstatSync} from 'node:fs'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {permits,same} from './policy.mjs'
import {preference} from './scope.mjs'
const endpoint='/api/lolr-international-tax/setup-v1'
export function downloadOptions(x){
  if(x==null)return null
  if(!['huggingface','modelscope'].includes(x.source)||x.version!=='0.8'||
    !/^[A-Za-z0-9][\w.-]{0,95}\/[A-Za-z0-9][\w.-]{0,127}$/.test(x.modelId)||
    !/^[A-Za-z0-9_.-]{2,36}$/.test(x.quantization))throw Error('INTL_TAX_RELEASE')
  return {source:x.source,modelId:x.modelId,version:x.version,quantization:x.quantization}
}
function clean(v){
  if(v===null)return null
  if(!v||typeof v!=='object'||Object.keys(v).some(k=>!['provider','model'].includes(k)))throw Error('model')
  const {provider,model}=preference(v)
  return {provider,model}
}
function originOK(req){
  // Desktop only. No cross-origin, remote, file:// or cookie-based writes.
  if(!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress))return false
  if(!/^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(req.headers.host||''))return false
  if(req.headers['x-lolr-client']!=='tax-setup-v1')return false
  if(req.headers['sec-fetch-site']&&req.headers['sec-fetch-site']!=='same-origin')return false
  const origin=req.headers.origin
  return !origin?req.method==='GET':['http://','https://'].some(s=>origin===s+req.headers.host)
}
export function preferences(ctx,config,record){
  const file=join(config.stateDir,'international-default-v1.json')
  let saved=null,invalid=false,rev=0
  try{
    const st=lstatSync(file)
    if(!st.isFile()||st.size>4096)throw Error('invalid')
    const d=JSON.parse(readFileSync(file,'utf8'))
    if(d.schema!==1)throw Error('invalid')
    saved=clean(d.model)
  }catch(e){if(e.code!=='ENOENT')invalid=true}
  const offered=downloadOptions(config.taxDownload)
  const usable=async v=>{
    if(!v||!permits(config,v))return false
    try{
      if(!await ctx.llm.isModelInCatalog(v.provider,v.model))return false
      await ctx.llm.resolveCallConfig({...v})
      return true
    }catch{return false}
  }
  async function propose(){
    if(invalid)return null
    if(saved||config.taxModel)return saved??config.taxModel
    // No name-based selection of a network provider or a historical preview.
    let rows=[]
    try{rows=await ctx.llm.listModels('local-model-center')}catch{}
    const matches=(Array.isArray(rows)?rows:[]).filter(m=>offered?m.id===offered.modelId:
      /^lolr[-_ ]taxlexis(?:[-_ ](?:beta[-_ ])?v?0\.8)?$/i.test(m.id))
    if(matches.length===1)return clean({provider:'local-model-center',model:matches[0].id})
    return null
  }
  function persist(model){
    const tmp=join(config.stateDir,'.default-'+randomUUID()+'.tmp')
    try{
      writeFileSync(tmp,JSON.stringify({schema:1,model}),{mode:0o600,flag:'wx'})
      renameSync(tmp,file)
    }finally{try{unlinkSync(tmp)}catch{}}
    saved=model;invalid=false;rev++
    record({event:'international_preference',outcome:saved?'saved':'reset'})
  }
  ctx.inject(['webServer'],scope=>{
    scope.effect(()=>scope.webServer.register({kind:'exact',path:endpoint,handler:async(req,res)=>{
      const send=(status,obj)=>{
        res.writeHead(status,{'Content-type':'application/json; charset=utf-8','Cache-control':'no-store','X-Content-Type-Options':'nosniff'})
        res.end(JSON.stringify(obj))
      }
      if(!originOK(req))return send(403,{error:'local only'})
      try{
        if(req.method==='POST'){
          if(!/^application\/json\b/i.test(req.headers['content-type']||''))return send(415,{})
          let buf=''
          req.setEncoding('utf8')
          for await(const b of req){buf+=b;if(Buffer.byteLength(buf)>4096)return send(413,{})}
          const next=JSON.parse(buf)
          if(next.version!==rev)return send(409,{error:'changed'})
          const model=clean(next.preferred)
          if(model&&!await usable(model))return send(422,{error:'unavailable'})
          if(next.version!==rev)return send(409,{error:'changed'})
          persist(model)
        }else if(req.method!=='GET')return send(405,{})
        const version=rev
        const preferred=await propose()
        const ready=await usable(preferred)
        if(version!==rev)return send(409,{error:'changed'})
        return send(200,{version,preferred,ready,invalid,saved:!!saved,download:offered,
          allowed:config.modelAccess==='restricted'?config.allowedModels:null})
      }catch{return send(400,{error:'settings'})}
    }}),'LoLR international preference')
  })
  return {propose,usable,revision:()=>rev}
}
