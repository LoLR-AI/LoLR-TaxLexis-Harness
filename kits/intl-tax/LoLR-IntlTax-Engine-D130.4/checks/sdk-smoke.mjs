// Run with the host's Node and SDK CLI. Uses an empty disposable user profile.
import {mkdtempSync,writeFileSync,readFileSync,readdirSync,realpathSync,mkdirSync,rmSync,existsSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,resolve,dirname} from 'node:path'
import {pathToFileURL,fileURLToPath} from 'node:url'
import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
import {randomUUID,createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {parseArgs} from 'node:util'
const {values:args}=parseArgs({options:{runtime:{type:'string'},python:{type:'string'},module:{type:'string'}}})
const entry=realpathSync(args.runtime),python=realpathSync(args.python)
const source=realpathSync(args.module||join(dirname(fileURLToPath(import.meta.url)),'..','module'))
const api=await import(pathToFileURL(join(source,'index.mjs')).href)
const {cleanEnv}=await import(pathToFileURL(join(source,'platform.mjs')).href)
const root=realpathSync(mkdtempSync(join(tmpdir(),'LoLR SDK 验证 ')))
const conf=join(root,'profile/profiles/sdk-preset'),stateDir=api.stateRoot(join(root,'private'))
const data=p=>JSON.parse(readFileSync(p,'utf8'))
const lines=p=>readFileSync(p,'utf8').trim().split('\n').map(s=>JSON.parse(s))
const sha=s=>createHash('sha256').update(s).digest('hex')
const sid=randomUUID()
const options={python,stateDir,sdkEntry:entry}
const result={sdk:'sdk-preset',node:process.version,platform:process.platform,arch:process.arch,pin:api.pin}
function profile(tax,ordinary=false){
  mkdirSync(conf,{recursive:true,mode:0o700})
  const write=(name,obj)=>writeFile(join(conf,name),JSON.stringify(obj,null,2))
  function writeFile(p,s){writeFileSync(p,s,{mode:0o600})}
  write('package.json',{name:'dsh-profile-sdk-preset',private:true,dependencies:{},dsh:{profile:{bundles:['@deepseek-ai/dsh-base','@deepseek-ai/dsh-sdk-app','@deepseek-ai/dsh-sdk-preset']}}})
  write('cordis.yml',[])
  const patch=ordinary===true?api.mergeInternationalTax([],options):tax?api.isolatedSdkPatch(options):[]
  if(ordinary)patch.push({insert:[{id:'local-test-only',name:new URL('./ordinary-sentinel.mjs',import.meta.url).href,config:{anchor:entry}}]})
  write('cordis.patch.yml',patch)
}
function start(){
  const cp=spawn(process.execPath,[entry,'--profile','sdk-preset'],{cwd:root,stdio:['pipe','pipe','pipe'],
    windowsHide:true,env:{...cleanEnv(root),
    DSH_SKIP_ENV:'1',DSH_HOME:join(root,'profile'),DSH_TELEMETRY_DISABLED:'1',DSH_PRIMARY_RUNTIME:'',DSH_PERMISSION_MODE:'read-only',DSH_AGENTS_HOME:join(root,'agents')}})
  let no=0,log='',events=[]
  const queue=new Map()
  cp.stderr.setEncoding('utf8')
  cp.stderr.on('data',txt=>log=(log+txt).slice(-17000))
  cp.stdin.on('error',()=>{})
  const rd=createInterface({input:cp.stdout,crlfDelay:Infinity})
  rd.on('line',s=>{
    let x
    try{x=JSON.parse(s)}catch{log+=s.slice(-250);return}
    if(x.method==='session.event')events.push(x.params.event)
    const fn=queue.get(x.id)
    if(fn){queue.delete(x.id);fn(x)}
  })
  const closed=new Promise(ok=>cp.once('close',code=>{for(const f of queue.values())f({error:{message:'SDK_EXIT'}});ok(code)}))
  async function rpc(method,params={}){
    const id=++no
    return new Promise((ok,bad)=>{
      const tm=setTimeout(()=>{queue.delete(id);bad(Error(method+' timed out'))},40000)
      queue.set(id,x=>{clearTimeout(tm);if(x.error)bad(Error(method+' '+String(x.error.message).slice(0,440)));else ok(x.result)})
      cp.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method,params})+'\n')
    })
  }
  return {cp,events,rpc,closed,log:()=>log}
}
async function testRound(n) {
  const s=start()
  try{
    if(n===5){
      const testCase=randomUUID()
      await s.rpc('initialize',{cwd:root,provider:'test-local-only',model:'offline-probe'})
      await s.rpc('session/prompt',{sessionId:testCase,contentBlocks:[{type:'text',text:'核对资料版本'}]})
      await s.rpc('session/wait',{sessionId:testCase})
      assert.ok(JSON.stringify(s.events).includes(api.pin.slice(0,16)),'inventory operation completed locally')
      assert.equal(lines(join(stateDir,'jobs/receipts.jsonl')).length,3)
      const last=lines(join(stateDir,'local-events.jsonl')).at(-1)
      assert.equal(last.modelRequests,0)
      assert.equal(last.selection.provider,'test-local-only')
      assert.equal(last.selection.model,'offline-probe')
      assert.equal(last.delivery,'local')
      result.externalSelectionPreserved=true
    }else if(n===4){
      const control=randomUUID()
      await s.rpc('initialize',{cwd:root,provider:'test-local-only',model:'offline-probe'})
      await s.rpc('session/prompt',{sessionId:control,contentBlocks:[{type:'text',text:'control ping'}]})
      await s.rpc('session/wait',{sessionId:control})
      assert.ok(JSON.stringify(s.events).includes('ORDINARY_ADAPTER_INTACT'))
      assert.equal(lines(join(stateDir,'jobs/receipts.jsonl')).length,2)
      result.standardPresetWithStub=true
    }else if(n===3){
      await assert.rejects(s.rpc('initialize',{cwd:root,...api.route}),/no adapter registered/)
      result.stopped=true
    }else{
      await s.rpc('initialize',{cwd:root,...api.route})
      if(n===2)await s.rpc('session/resume',{sessionId:sid})
      const text=n===1?'核对资料版本':'导出本次完整核对记录'
      const out=await s.rpc('session/prompt',{sessionId:sid,contentBlocks:[{type:'text',text}]})
      assert.ok(out.messageId)
      await s.rpc('session/wait',{sessionId:sid})
      const client=lines(join(stateDir,'local-events.jsonl')).filter(x=>x.event==='answered')
      const ledger=lines(join(stateDir,'jobs/receipts.jsonl'))
      assert.equal(client.length,n)
      assert.equal(ledger.length,n)
      const c=client.at(-1),b=ledger.at(-1)
      assert.equal(c.op,b.op);assert.equal(c.output,b.trace.hash);assert.equal(c.modelRequests,0)
      assert.equal(b.trace.priorVerified,n-1);assert.equal(b.trace.data,api.pin.slice(0,16))
      assert.equal(b.trace.issued,false)
      const eventText=JSON.stringify(s.events)
      assert.ok(eventText.includes(b.op.slice(0,12)),'receipt in SDK response')
      if(n===1){
        assert.ok(eventText.includes(api.pin.slice(0,16))&&eventText.includes('207')&&eventText.includes('145'),'displayed inventory')
        result.inventory=true
      }else{
        const files=readdirSync(join(stateDir,'exports'))
        assert.equal(files.length,1)
        const f=readFileSync(join(stateDir,'exports',files[0]))
        assert.equal(sha(f),b.trace.sha256)
        assert.ok(f.toString().includes('核对资料版本')&&f.toString().includes(ledger[0].op.slice(0,12)))
        result.resume=true;result.exportVerified=true
      }
      ;(result.rounds??=[]).push({n,op:b.op.slice(0,12),data:c.data,responseDigest:c.output,priorVerified:b.trace.priorVerified,modelRequests:c.modelRequests,issued:b.trace.issued})
    }
    await s.rpc('shutdown')
    const stop=setTimeout(()=>s.cp.kill(),7000)
    const exit=await s.closed;clearTimeout(stop);assert.equal(exit,0)
  }catch(e){
    if(process.env.LOLR_TEST_DIAGNOSTICS==='1'){
      console.error(s.log().slice(-4100))
      console.error(s.events.map(x=>x.type).slice(-22))
      const log=join(stateDir,'local-events.jsonl')
      if(existsSync(log))console.error(readFileSync(log,'utf8').slice(-650))
    }
    throw e
  }finally{if(s.cp.exitCode===null)s.cp.kill()}
}
try{
  profile(true);await testRound(1);await testRound(2)
  profile(true,true);await testRound(4)
  profile(true,"with-control");await testRound(5)
  profile(false);await testRound(3)
  console.log(JSON.stringify({...result,result:'PASS',desktop:false,modelRequests:0}))
}finally{rmSync(root,{force:true,recursive:true})}
