import {spawn} from 'node:child_process'
import {createHash} from 'node:crypto'
import {createInterface} from 'node:readline'
import {workerPlan} from '../platform.mjs'
export const hash=s=>createHash('sha256').update(s).digest('hex')
function launch(plan,signal){
  if(signal.aborted)throw Error('CANCELLED')
  const proc=spawn(plan.file,plan.args,{...plan.options,signal})
  proc.stdin.on('error',()=>{})
  proc.stderr.resume()
  const closed=new Promise(resolve=>{
    proc.once('error',()=>resolve(-1))
    proc.once('close',code=>resolve(code))
  })
  return {proc,closed}
}
async function once(req,config,signal,handoff){
  const wire=JSON.stringify(req)+'\n'
  if(Buffer.byteLength(wire)>550000)throw Error('FRAME_TOO_LARGE')
  const {proc,closed}=launch(workerPlan(config),signal)
  const stream=createInterface({input:proc.stdout,crlfDelay:Infinity})
  let result,requests=0
  try{
    proc.stdin.write(wire)
    for await(const line of stream){
      if(signal.aborted)throw Error('CANCELLED')
      if(result||Buffer.byteLength(line)>256000)throw Error('INVALID_REPLY')
      const msg=JSON.parse(line)
      if(msg.type==='error')throw Error(msg.code)
      if(msg.type==='consult'){
        if(typeof handoff!=='function'||req.dispatch!=='selected'||config.syntheticCloud||++requests!==1||
           msg.op!==req.op||msg.routeKey!==req.routeKey)throw Error('MODEL_DENIED')
        const answer=await handoff(msg.payload,signal)
        if(signal.aborted)throw Error('CANCELLED')
        proc.stdin.write(JSON.stringify({type:'consultReply',answer})+'\n')
      }else if(msg.type==='reply'){
        result=msg.result
        proc.stdin.end()
      }else throw Error('BAD_FRAME')
    }
    if(await closed!==0||!result)throw Error('SERVICE_UNAVAILABLE')
    const t=result.trace
    if(!t||!result.text||result.op!==req.op)throw Error('INVALID_REPLY')
    if(t.hash){
      if(t.issued!==false||t.hash!==hash(result.text)||t.data!==config.pin.slice(0,16)||t.caseRef!==req.id.slice(0,16)||
         t.n!==req.turns.length||t.priorVerified!==req.replies.length)throw Error('INVALID_RECEIPT')
    }else if(!t.historyMismatch&&req.turns.length<=60&&req.turns.join('').length<=24000)throw Error('MISSING_RECEIPT')
    return {result,requests}
  }finally{
    stream.close()
    if(proc.exitCode===null)proc.kill()
  }
}
export function serial(config) {
  const life=new AbortController()
  let queue=Promise.resolve()
  return {
    stop:()=>life.abort(),
    send(req,signal=life.signal,handoff){
      const run=queue.then(async()=>{
        const timeout=AbortSignal.timeout(req.dispatch==='selected'?115000:30000)
        const combined=AbortSignal.any([signal,life.signal,timeout])
        const task=new AbortController()
        try{return await once(req,config,AbortSignal.any([combined,task.signal]),handoff)}
        catch(e){if(timeout.aborted)throw Error('TIMEOUT');if(combined.aborted)throw Error('CANCELLED');throw e}
        finally{task.abort()}
      })
      queue=run.catch(()=>{})
      return run
    }
  }
}
