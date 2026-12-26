// Shared startup check. Runs the real restricted worker with no case, model or network.
import {createHash} from 'node:crypto'
import {readdirSync,readFileSync} from 'node:fs'
import {join} from 'node:path'
import {promisify} from 'node:util'
import {execFile} from 'node:child_process'
import {root,workerPlan} from './platform.mjs'
const exec=promisify(execFile)
import {checkLibrary} from './integrity.mjs'
export function verifyRuntime(){return checkLibrary(root)}
export async function probeInternationalTax(options){
  const verified=verifyRuntime()
  const plan=workerPlan({...options,syntheticCloud:false})
  let reply
  try{
    const {stdout}=await exec(plan.file,[...plan.args,'--probe'],{...plan.options,timeout:30000,maxBuffer:8192,encoding:'utf8'})
    reply=JSON.parse(stdout)
  }catch{throw Error('INTL_TAX_PROCESS_POLICY_OR_RUNTIME')}
  if(reply.type!=='ready'||reply.data!==verified.archive||!reply.policy||reply.issued!==false||
     reply.records!==207||reply.skills!==21||reply.methods!==20||reply.topics!==145||reply.originals!==13||
     reply.coverage!==64)throw Error('INTL_TAX_SELF_CHECK')
  return Object.freeze({...verified,...reply,modelRequests:0})
}
