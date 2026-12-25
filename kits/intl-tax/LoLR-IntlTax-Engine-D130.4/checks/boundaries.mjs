// Local packaging checks. No SDK dependency or inference. Includes simulated target selection.
import {realpathSync,mkdtempSync,rmSync,readFileSync,existsSync} from 'node:fs'
import {join,dirname} from 'node:path'
import {tmpdir} from 'node:os'
import {parseArgs} from 'node:util'
import {fileURLToPath,pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
const {values:a}=parseArgs({options:{python:{type:'string'},module:{type:'string'}}})
const modulePath=realpathSync(a.module||join(dirname(fileURLToPath(import.meta.url)),'..','module'))
const load=(path)=>import(pathToFileURL(join(modulePath,path)).href)
const api=await load('index.mjs'),os=await load('platform.mjs')
const {serial,hash}=await load('dsh/transport.mjs')
const root=realpathSync(mkdtempSync(join(tmpdir(),'未登录 集成 ')))
const cfg={python:a.python,stateDir:api.stateRoot(root),pin:api.pin,syntheticCloud:false}
const state=cfg.stateDir
const table=[['darwin','arm64',true],['darwin','x64',true],['win32','x64',true],['win32','arm64',true],['linux','x64',true],['linux','arm64',true],['freebsd','arm64',false],['win32','ia32',false]]
let link
try{
  for(const [p,arch,v] of table)assert.equal(os.supported(p,arch),v)
  assert.equal(os.bridgePlan,undefined)
  assert.throws(()=>os.workerPlan({...cfg,syntheticCloud:true}),/CLOUD_DISABLED/)
  assert.throws(()=>api.stateRoot('relative'),/ABSOLUTE/)
  const patch=api.internationalTaxPatch({...cfg,sdkEntry:fileURLToPath(import.meta.url)})
  const rows=[{id:'agent-default-model',config:{provider:'unchanged'}}]
  const before=JSON.stringify(rows)
  assert.deepEqual(api.mergeInternationalTax(rows,{enabled:false}),rows)
  const applied=api.mergeInternationalTax(rows,{...cfg,sdkEntry:fileURLToPath(import.meta.url)})
  assert.equal(JSON.stringify(rows),before)
  assert.equal(applied.length,2)
  assert.throws(()=>api.mergeInternationalTax(applied,{}),/DUPLICATE/)
  assert.equal(patch.length,1);assert.deepEqual(Object.keys(patch[0]),['insert'])
  assert.equal(patch[0].insert.length,2)
  assert.equal(patch[0].insert[1].config.id,'international-tax')
  const ids=['caseA','caseB'].map(hash)
  const question='核对资料版本（云端合成演练）'
  // Cloud bridge disabled by the host even if a user supplies an opt-in suffix.
  link=serial(cfg)
  const send=(id,n,turns,replies=[])=>link.send({id,op:hash(String(n)),turns,replies})
  const menu='核对资料版本'
  const x=await send(ids[0],1,[menu])
  assert.ok(x.result.text.includes(api.pin.slice(0,16)))
  await assert.rejects(send(ids[0],1,[menu]),/DUPLICATE_OPERATION/)
  const y=await send(ids[1],2,[menu,'导出本次完整核对记录'],[x.result.text])
  assert.equal(y.result.trace.historyMismatch,true)
  const z=await send(ids[0],3,[menu,'导出本次完整核对记录'],[x.result.text+'!'])
  assert.equal(z.result.trace.historyMismatch,true)
  const q=await send(ids[1],4,[question])
  assert.equal(q.requests,0)
  assert.equal(q.result.trace.issued,false)
  const records=readFileSync(join(state,'jobs/receipts.jsonl'),'utf8').trim().split('\n').map(s=>JSON.parse(s))
  assert.equal(records.length,2)
  assert.ok(records.every(r=>!r.trace.remote&&!r.trace.issued))
  link.stop()
  await assert.rejects(send(ids[0],5,[menu]),/CANCELLED/)
  console.log(JSON.stringify({result:'PASS',targetChecksSimulated:table,actualPlatform:process.platform,arch:process.arch,patchInsertOnly:true,repeatedRegistrationDenied:true,disabledPreserved:true,duplicatesDenied:true,historyMismatchDenied:true,crossSessionDenied:true,stopped:true,modelRequests:0,cloudOptInBlockedByHost:true}))
}finally{link?.stop();rmSync(root,{recursive:true,force:true})}
