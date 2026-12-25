// Lifecycle contract. No models, toolkit files, customer profile or DSH services are required.
import {parseArgs} from 'node:util'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {readFileSync,realpathSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
const {values:{module:location}}=parseArgs({options:{module:{type:'string'},python:{type:'string'}}})
const dir=realpathSync(location)
const file=path=>pathToFileURL(join(dir,path)).href
const {bindScope,preference}=await import(file('dsh/scope.mjs'))
const {route,mode,localName}=await import(file('index.mjs'))
assert.equal(localName,'LoLR TaxEngine')
assert.throws(()=>preference(route))
assert.throws(()=>preference({provider:'p',model:''}))
const fields=[]
const pref={provider:'test-'+randomUUID(),model:randomUUID()+'/stable'}, base={provider:'desktop',model:'ordinary',reasoningEffort:'low'}
const manual={provider:'private',model:'any'}
const events={},saved=[],registry=new Map(), records=[]
let wait,listed=true
const defaults={currentSelection:()=>base,saveSelection:async s=>{saved.push(s)}}
const ctx={
  agents:{get:id=>registry.get(id)},agentPresets:{composedPreset:context=>context.preset},
  get:key=>key==='agentDefaultModel'?defaults:null,on:(event,fn)=>events[event]=fn,
  llm:{async isModelInCatalog(p,m){assert.equal(p,pref.provider);assert.equal(m,pref.model);if(wait)await wait;return listed},
       async resolveCallConfig(r){assert.deepEqual(r,pref)}}
}
const save=defaults.saveSelection
bindScope(ctx,{mode,route,config:{taxModel:pref,modelAccess:'selected'},record:e=>records.push(e)})
async function open(preset,source='startup',previous){
  let next=previous
  const agent={id:randomUUID(),ctx:{preset},model:{select:x=>{next=x},current:()=>next??base,recordedSelection:()=>next??null}}
  registry.set(agent.id,agent)
  await events['agent/created']({agent,source})
  return agent
}
function change(agent,to){agent.ctx.preset=to;return events['agent-preset/selected'](agent.id,to)}
async function choose(agent,choice){let next={...choice};agent.model.select(next);await defaults.saveSelection(next)}
function test(agent,expected,id){assert.deepEqual(agent.model.current(),expected);fields.push(id)}
const a=await open('standard'),b=await open(mode)
test(a,base,'ordinary-default')
test(b,pref,'new-tax')
await choose(b,route)
test(a,base,'parallel-sessions')
await change(b,'standard')
test(b,base,'restore-after-engine')
assert.throws(()=>b.model.select(route))
assert.equal(saved.length,0)
for(const other of ['standard','ptc','minimal','chat','cordis']){
  await change(a,mode)
  test(a,pref,other+'-enter')
  await choose(a,manual)
  await change(a,mode)
  test(a,manual,other+'-preserve')
  await change(a,other)
  test(a,base,other+'-leave')
}
assert.equal(saved.length,0)
await choose(a,manual)
assert.deepEqual(saved,[manual])
listed=false
await change(a,mode)
test(a,manual,'missing-no-switch')
assert.ok(records.some(e=>e.outcome==='unavailable'))
listed=true
test(await open(mode,'resume',manual),manual,'reopen-user-choice')
test(await open(mode,'resume',route),route,'reopen-local')
test(await open(mode,'startup',manual),manual,'do-not-overwrite-recorded')
let resolve
const c=await open('chat')
wait=new Promise(ok=>resolve=ok)
const pending=change(c,mode)
await choose(c,manual)
resolve()
await pending
test(c,manual,'manual-wins-async')
await change(c,'standard')
wait=new Promise(ok=>resolve=ok)
const pending2=change(c,mode)
await change(c,'chat')
resolve()
await pending2
test(c,base,'leave-wins-async')
const z=await open('standard')
events['agent/status']({agent:z,status:'running'})
await change(z,mode)
test(z,base,'never-switch-at-send')
events.dispose()
assert.equal(defaults.saveSelection,save)
const runtime=readFileSync(join(dir,'dsh','package.json'),'utf8')
assert.ok(JSON.parse(runtime).dsh.client.inject.includes('@deepseek-ai/dsh-client-ui-model-selection'))
console.log(JSON.stringify({result:'PASS',type:'offline lifecycle contract',modelRequests:0,globalWritesSuppressed:true,checks:fields}))
