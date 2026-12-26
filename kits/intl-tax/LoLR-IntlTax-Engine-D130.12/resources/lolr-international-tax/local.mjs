// Optional headless, offline facade. No DSH import, token, endpoint or inference callback.
import {randomUUID} from 'node:crypto'
import {realpathSync} from 'node:fs'
import {stateRoot,pythonPath,privateState} from './platform.mjs'
import {pin,route,verifyRuntime} from './index.mjs'
import {hash,serial} from './dsh/transport.mjs'
export function openLocalEngine({python,userData}){
  verifyRuntime()
  python=pythonPath(python)
  const stateDir=privateState(stateRoot(realpathSync.native(userData)),python)
  const service=serial({stateDir,python,pin,syntheticCloud:false})
  const routeKey=hash(JSON.stringify([route.provider,route.model]))
  return Object.freeze({
    close:service.stop,
    async run({sessionId,operationId=randomUUID(),text,history=[]},signal){
      if(![sessionId,operationId].every(s=>typeof s==='string'&&s.trim().length&&s.length<=200)||
        typeof text!=='string'||!Array.isArray(history)||history.length>=60||
        history.some(row=>!row||typeof row.question!=='string'||typeof row.answer!=='string'))throw Error('INVALID_LOCAL_INPUT')
      const id=hash(JSON.stringify(['local',sessionId]))
      const op=hash(JSON.stringify([id,operationId]))
      const turns=[...history.map(t=>t.question),text],replies=history.map(t=>t.answer)
      const {result,requests}=await service.send({id,op,turns,replies,routeKey,dispatch:'local'},signal)
      if(requests||result.trace.delivery==='model'||result.trace.issued)throw Error('INVALID_LOCAL_DELIVERY')
      if(!result.trace.hash)throw Error(result.trace.historyMismatch?'HISTORY_MISMATCH':'INPUT_LIMIT')
      return {text:result.text,receipt:op.slice(0,12),operation:op,issued:false,modelRequests:requests,
        status:result.trace.modelStatus,delivery:result.trace.delivery,version:result.trace.data,
        bodySHA256:result.trace.hash,priorVerified:result.trace.priorVerified,decision:result.trace.decision,worksheet:result.trace.worksheet}
    }
  })
}
