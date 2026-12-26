// Per-installation preferences. No provider configuration, prompts, scores or credentials.
import {readFileSync,writeFileSync,renameSync,unlinkSync,lstatSync} from 'node:fs'
import {join} from 'node:path'
import {createHash,randomUUID} from 'node:crypto'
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
  return origin===undefined?['GET','POST'].includes(req.method):['http://','https://'].some(s=>origin===s+req.headers.host)
}
export function preferences(ctx,config,record){
  const file=join(config.stateDir,'international-default-v1.json')
  let saved=null,invalid=false,rev=0,grant=false,signature
  // A second host can keep an old view of the same profile. Refresh at each boundary.
  function sync(){
    let next=null,nextGrant=false,invalidFile=false,digest='empty'
    try{
      const st=lstatSync(file)
      if(!st.isFile()||st.size>4096){digest='unsafe';throw Error('invalid')}
      const bytes=readFileSync(file,'utf8')
      digest=createHash('sha256').update(bytes).digest('hex')
      const d=JSON.parse(bytes)
      if(![1,2].includes(d.schema))throw Error('invalid')
      next=clean(d.model)
      nextGrant=!!next&&d.schema===2&&d.shareWithSelected===true
    }catch(e){
      if(e.code!=='ENOENT'){invalidFile=true;if(digest==='empty')digest='unsafe'}
    }
    if(digest!==signature){
      if(signature!==undefined)rev++
      signature=digest;saved=next;grant=nextGrant;invalid=invalidFile
    }
    return rev
  }
  sync()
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
    sync()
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
  // Selection alone does not grant permission. A legacy preference has no grant.
  // Recheck the live file on both sides of the worker handoff; other windows can revoke.
  function approved(v){
    sync()
    return !invalid&&grant&&same(v,saved)&&permits(config,v)
  }
  function persist(model,share,expected){
    const shareWithSelected=!!model&&share===true
    const tmp=join(config.stateDir,'.default-'+randomUUID()+'.tmp')
    const lock=file+'.lock'
    // Serialize the last read, replace and read-back across desktop hosts.
    try{writeFileSync(lock,String(process.pid),{mode:0o600,flag:'wx'})}
    catch(e){if(e.code==='EEXIST')return false;throw e}
    try{
      if(sync()!==expected)return false
      if(signature==='unsafe')throw Error('settings')
      const serialized=JSON.stringify({schema:2,model,shareWithSelected,writeId:randomUUID()})
      if(Buffer.byteLength(serialized)>4096)throw Error('settings')
      writeFileSync(tmp,serialized,{mode:0o600,flag:'wx'})
      renameSync(tmp,file)
      sync()
      if(signature!==createHash('sha256').update(serialized).digest('hex')||invalid||
        (model?!same(model,saved):saved!==null)||shareWithSelected!==grant)throw Error('readback')
    }finally{try{unlinkSync(tmp)}catch{};unlinkSync(lock)}
    try{record({event:'international_preference',outcome:saved?'saved':'reset'})}catch{}
    return true
  }
  // Some desktop webviews omit Origin on same-origin POST. A signed-in account
  // is not required. Require a fresh, single-use challenge for every write.
  const challenges=new Map()
  function issue(host){
    const at=Date.now()
    for(const [key,value] of challenges)if(value.until<=at)challenges.delete(key)
    while(challenges.size>=16)challenges.delete(challenges.keys().next().value)
    const key=randomUUID()
    challenges.set(key,{host,revision:rev,until:at+10*60*1000})
    return key
  }
  function consume(key,host){
    const value=challenges.get(key)
    if(!value||value.host!==host||value.until<=Date.now()||value.revision!==rev)return false
    challenges.delete(key)
    return true
  }
  ctx.inject(['webServer'],scope=>{
    scope.effect(()=>scope.webServer.register({kind:'exact',path:endpoint,handler:async(req,res)=>{
      const send=(status,obj)=>{
        res.writeHead(status,{'Content-type':'application/json; charset=utf-8','Cache-control':'no-store','X-Content-Type-Options':'nosniff'})
        res.end(JSON.stringify(obj))
      }
      if(!originOK(req))return send(403,{error:'local only'})
      let phase='read'
      try{
        if(req.method==='POST'){
          if(!/^application\/json\b/i.test(req.headers['content-type']||''))return send(415,{})
          let buf=''
          req.setEncoding('utf8')
          for await(const b of req){buf+=b;if(Buffer.byteLength(buf)>4096)return send(413,{})}
          phase='parse';const next=JSON.parse(buf)
          if(next.version!==sync()||next.state!==undefined&&next.state!==signature)return send(409,{error:'changed'})
          const model=clean(next.preferred)
          // An unavailable model must not prevent removing an existing permission.
          const revokeOnly=!!model&&same(model,saved)&&grant&&next.shareWithSelected===false
          if(model&&!revokeOnly&&!await usable(model))return send(422,{error:'unavailable'})
          if(next.version!==sync()||next.state!==undefined&&next.state!==signature)return send(409,{error:'changed'})
          if(!consume(next.confirmation,req.headers.host))return send(403,{error:'refresh'})
          phase='save'
          if(!persist(model,next.shareWithSelected,next.version))return send(409,{error:'changed'})
          challenges.clear()
        }else if(req.method!=='GET')return send(405,{})
        const version=sync()
        const preferred=await propose()
        const ready=await usable(preferred)
        if(version!==sync())return send(409,{error:'changed'})
        return send(200,{version,state:signature,confirmation:issue(req.headers.host),preferred,ready,invalid,shareWithSelected:approved(preferred),saved:!!saved,download:offered,
          allowed:config.modelAccess==='restricted'?config.allowedModels:null})
            }catch(e){record({event:'preference_failed',phase,category:['EACCES','EPERM','ENOENT','EINVAL','ENOSPC'].includes(e?.code)?e.code:'other'});return send(phase==='save'?503:400,{error:'settings'})}
    }}),'LoLR international preference')
  })
  return {propose,usable,approved,revision:sync}
}
