import {withInternationalTax} from '../tools/with-tax.mjs'
import {dirname,basename,resolve,join} from 'node:path'
import {realpathSync,mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import assert from 'node:assert/strict'
const [,,resource,python,sdkEntry]=process.argv
const original=[{id:'agent-default-model',config:{provider:'keep'}}]
const moduleDir=realpathSync.native(resource)
assert.equal(basename(moduleDir),'lolr-international-tax')
const userData=realpathSync.native(mkdtempSync(join(tmpdir(),'税务启用 ')))
const target={enabled:true,resources:dirname(moduleDir),python,sdkEntry,userData}
try {
  assert.equal((await withInternationalTax(original,{enabled:false})).patches,original)
  const fail=await withInternationalTax(original,{...target,python:join(userData,'missing-exe')})
  assert.equal(fail.available,false)
  assert.equal(fail.patches,original)
  const review=await withInternationalTax(original,{...target,expertReview:true})
  assert.equal(review.available,true,review.code)
  assert.equal(review.modelAccess,'selected')
  assert.ok(!('allowedModels' in review.patches.at(-1).insert[0].config))
  const conflict=await withInternationalTax(original,{...target,modelAccess:'selected',allowedModels:[]})
  assert.equal(conflict.code,'INTL_TAX_MODEL_POLICY_CONFLICT')
  const blocked=await withInternationalTax(original,{...target,expertReview:true,allowedModels:[]})
  assert.equal(blocked.available,false)
  assert.equal(blocked.code,'INTL_TAX_REVIEW_NO_MODELS')
  assert.equal(blocked.patches,original)
  assert.equal((await withInternationalTax(original,{...target,allowedModels:[{provider:'*',model:'*'}]})).available,false)
  const installed=await withInternationalTax(original,target)
  assert.equal(installed.available,true,installed.code)
  assert.equal(installed.patches.length,2)
  assert.equal(installed.patches[0],original[0])
  assert.equal(installed.patches[1].insert[1].config.id,'international-tax')
  await assert.rejects(withInternationalTax(installed.patches,target),/DUPLICATE/)
  console.log(JSON.stringify({result:'PASS',activation:true,selectionFromDSH:true,noListNeeded:true,legacyPolicyPreserved:true,disabled:true,absentInterpreterSkipped:true,duplicateRejected:true,
    files:installed.proof.files,policy:installed.proof.policy,modelRequests:0}))
} finally {rmSync(userData,{recursive:true,force:true,maxRetries:3,retryDelay:250})}
