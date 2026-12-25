// Shared startup check. Runs the real restricted worker with no case, model or network.
import {createHash} from 'node:crypto'
import {readdirSync,readFileSync} from 'node:fs'
import {join} from 'node:path'
import {promisify} from 'node:util'
import {execFile} from 'node:child_process'
import {root,workerPlan} from './platform.mjs'
const exec=promisify(execFile)
const sha=b=>createHash('sha256').update(b).digest('hex')
const frozen='2f750843ab37a277081482043b1a819e3e3fef7f54ef4fbb046a18299d6daede'
export function verifyRuntime(){
  const files={}
  function scan(prefix=''){
    for(const d of readdirSync(join(root,prefix),{withFileTypes:true})){
      const n=prefix+d.name
      if(d.isDirectory())scan(n+'/')
      else if(!d.isFile())throw Error('INTL_TAX_FILE_TYPE')
      else if(n!=='release.json'&&d.name!=='.DS_Store')files[n]=sha(readFileSync(join(root,n)))
    }
  }
  scan()
  const release=JSON.parse(readFileSync(join(root,'release.json'),'utf8'))
  const original=JSON.parse(readFileSync(join(root,'baseline.json'),'utf8'))
  if(files['baseline.json']!==frozen||release.base!==original.baseline||
     Object.keys(release.files).length!==Object.keys(files).length||
     !Object.entries(files).every(([n,h])=>release.files[n]===h)||
     !Object.entries({...original.originalFiles,...original.migratedFiles}).every(([n,h])=>files[n]===h))
    throw Error('INTL_TAX_INTEGRITY')
  return {base:release.base,build:release.build,files:Object.keys(files).length+1,archive:original.data}
}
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
