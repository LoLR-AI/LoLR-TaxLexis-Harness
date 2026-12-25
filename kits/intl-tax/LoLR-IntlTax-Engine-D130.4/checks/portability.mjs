// Local integration test, using the actual worker; no model, no customer data.
import assert from 'node:assert/strict'
import {tmpdir,release} from 'node:os'
import {resolve,join,dirname} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {createInterface} from 'node:readline'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {parseArgs} from 'node:util'
import {mkdtempSync,realpathSync,readFileSync,rmSync,chmodSync,linkSync,unlinkSync,existsSync,readdirSync,mkdirSync,symlinkSync} from 'node:fs'
const {values:p}=parseArgs({options:{python:{type:'string'},module:{type:'string'}}})
const dir=realpathSync.native(p.module||join(dirname(fileURLToPath(import.meta.url)),'..','module'))
const load=n=>import(pathToFileURL(join(dir,n)).href)
const api=await load('index.mjs')
const {workerPlan,absolute,privateState}=await load('platform.mjs')
const {serial,hash}=await load('dsh/transport.mjs')
const base=realpathSync.native(mkdtempSync(join(tmpdir(),'跨端 QA ')))
const state=api.stateRoot(join(base,'个人 号'))
const cfg={python:realpathSync.native(p.python),pin:api.pin,stateDir:state,syntheticCloud:false}
const outcome={platform:process.platform,arch:process.arch,os:release(),node:process.version,modelRequests:0,actions:[]}
const link=serial(cfg)
let holder,closed
async function run(id,turns,replies=[]){
  const op=hash('portable/v1:'+id+':'+turns.length)
  const {result,requests}=await link.send({id:hash(id),op,turns,replies})
  assert.equal(requests,0)
  const {text,trace}=result
  assert.equal(trace.issued,false)
  assert.equal(trace.hash,hash(text))
  assert.equal(trace.priorVerified,replies.length)
  assert.ok(text.includes(op.slice(0,12))&&!text.includes('访达')&&!text.includes('Library/Application Support'))
  const row={id,n:turns.length,operation:op.slice(0,12),reply:trace.hash,prior:trace.priorVerified}
  if(trace.sha256){
    const list=join(state,'exports')
    const file=readdirSync(list).find(f=>f.includes(op.slice(0,16)))
    assert.ok(file)
    const bytes=readFileSync(join(list,file))
    assert.equal(hash(bytes),trace.sha256)
    row.export=trace.export
    row.bytes=bytes.length
    row.sha256=trace.sha256
    if(trace.export==='source'){
      assert.equal(trace.sha256,'85d627de33310ee10e5cc0fc1ea855cfcaf6559c4f085b77854db45c3c5c49fa')
      assert.equal(bytes.subarray(0,5).toString(),'%PDF-')
    }else{
      assert.ok(!bytes.includes(13))
      assert.equal(bytes.toString().includes(turns[0]),trace.export==='full')
    }
  }
  outcome.actions.push(row)
  return text
}
const rows=JSON.parse(readFileSync(new URL('./replay.json',import.meta.url),'utf8'))
try{
  for(const good of ['C:\\Program Files\\LoLR 业务\\载入','D:/工作组 A/配置'])assert.equal(absolute(good,'win32'),true)
  for(const bad of ['..','/tmp','C:relative','\\\\host\\share\\logs','\\\\?\\C:\\dir','C:\\a:stream','C:\\a\\..\\b','C:\\con.txt','C:\\trail.','C:\\end '])assert.equal(absolute(bad,'win32'),false)
  outcome.pathContracts=12
  assert.throws(()=>privateState(dir,cfg.python),/LOCATION/)
  assert.throws(()=>privateState(join(dir,'data'),cfg.python),/LOCATION/)
  const probe=await api.probeInternationalTax(cfg)
  outcome.probe=probe
  const plan=workerPlan(cfg)
  assert.equal(plan.options.shell,false)
  assert.ok(!['ALIYUN_API_KEY','PYTHONPATH','NODE_OPTIONS','HTTPS_PROXY'].some(k=>Object.hasOwn(plan.options.env,k)))
  holder=spawn(plan.file,[...plan.args,'--check-lock'],plan.options)
  holder.stderr.resume()
  closed=once(holder,'close')
  const stream=createInterface({input:holder.stdout,crlfDelay:Infinity})
  const timer=setTimeout(()=>holder.kill(),20000)
  try{
    const first=await stream[Symbol.asyncIterator]().next()
    assert.ok(!first.done&&JSON.parse(first.value).type==='locked')
    await assert.rejects(link.send({id:hash('a'),op:hash('b'),turns:['核对资料版本'],replies:[]}),/STATE_BUSY/)
    holder.stdin.end('{"release":true}\n')
    assert.equal((await closed)[0],0)
  }finally{clearTimeout(timer);stream.close()}
  outcome.crossProcessLock=true
  const inventory='核对资料版本'
  const answers=new Map()
  for(const [id,...qs] of rows){
    const replies=[]
    for(let i=0;i<qs.length;i++)replies.push(await run(id,qs.slice(0,i+1),replies.slice()))
    answers.set(id,replies)
  }
  for(const [i,amount] of ['226.00','298.00'].entries())
    assert.ok(answers.get('money')[i].includes(amount),'calculation '+i)
  outcome.calculationCNY=['226.00','298.00']
  assert.deepEqual(outcome.actions.filter(x=>x.export).map(x=>x.export),['full','source','selected'])
  const ledger=join(state,'jobs','receipts.jsonl')
  const lines=readFileSync(ledger,'utf8').trim().split('\n').map(s=>JSON.parse(s)).map(x=>x.trace.hash)
  assert.deepEqual(lines,outcome.actions.map(row=>row.reply))
  const other=api.stateRoot(join(base,'第二户'))
  const second=serial({...cfg,stateDir:other})
  try{
    const text=answers.get('isolation')[0]
    const r=await second.send({id:hash('isolation'),op:hash('isolated'),turns:[inventory,'导出本次完整核对记录'],replies:[text]})
    assert.equal(r.result.trace.historyMismatch,true)
    assert.deepEqual(readdirSync(join(other,'exports')),[])
    outcome.isolatedState=true
  }finally{second.stop()}
  const alias=join(base,'副本')
  linkSync(ledger,alias)
  assert.throws(()=>privateState(state,cfg.python),/STATE_FILE|WINDOWS_ACL/)
  unlinkSync(alias)
  outcome.hardlinkDenied=true
  const redirect=join(base,'别名')
  symlinkSync(state,redirect,process.platform==='win32'?'junction':'dir')
  assert.throws(()=>privateState(redirect,cfg.python),/CANONICAL|WINDOWS_ACL/)
  unlinkSync(redirect)
  outcome.redirectDenied=true
  if(process.platform!=='win32'){
    chmodSync(state,0o755)
    assert.throws(()=>privateState(state,cfg.python),/PERMISSIONS/)
    chmodSync(state,0o700)
    outcome.looseModeDenied=true
  }
  outcome.vectorSHA256=hash(JSON.stringify(outcome.actions))
  console.log(JSON.stringify({...outcome,result:'PASS'}))
}finally{
  link.stop()
  if(holder&&holder.exitCode===null)holder.kill()
  if(closed)await closed.catch(()=>{})
  rmSync(base,{force:true,recursive:true,maxRetries:4,retryDelay:200})
}

