import {downloadOptions} from './dsh/preferences.mjs'
import {preference} from './dsh/scope.mjs'
import {policy} from './dsh/policy.mjs'
import {join,isAbsolute,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {readFileSync,realpathSync} from 'node:fs'
import {root,preflight,pythonPath} from './platform.mjs'
export {stateRoot} from './platform.mjs'
export {probeInternationalTax,verifyRuntime} from './readiness.mjs'
export const mode='international-tax'
export const route=Object.freeze({provider:'lolr-service',model:'taxlexis-engine'})
export const pin='1bbe6ef24b43fb1b7ddc00474b00d132035480ab7d2eae722a9856c1eec9eb7a'
export function internationalTaxPatch({python,stateDir,sdkEntry,taxModel,taxDownload,modelAccess,allowedModels,expertReview=false,syntheticCloud=false}={}) {
  preflight()
  if(!isAbsolute(stateDir)||!isAbsolute(sdkEntry)||typeof syntheticCloud!=='boolean')throw Error('INTL_TAX_CONFIG')
  if(JSON.parse(readFileSync(join(root,'baseline.json'),'utf8')).data!==pin)throw Error('INTL_TAX_PIN')
  const access=policy({modelAccess,allowedModels,expertReview})
  if(syntheticCloud)throw Error('INTL_TAX_LEGACY_CLOUD_DISABLED')
  const config={...access,...taxModel===undefined?{}:{taxModel:preference(taxModel)},taxDownload:downloadOptions(taxDownload),python:pythonPath(python),stateDir:resolve(stateDir),sdkEntry:realpathSync(sdkEntry),syntheticCloud,pin}
  const uri=n=>pathToFileURL(join(root,'dsh',n+'.mjs')).href
  const description='LoLR 国际税混合模型体系 · Beta v0.8。明确核算在本机完成，复杂问题由 TaxEngine 与当前所选模型协同。可随时改选模型。使用远程模型时请先脱敏。'
  return [{insert:[
    {id:'lolr-international-tax-host',name:uri('host'),config},
    {id:'preset-lolr-international-tax',name:'@deepseek-ai/dsh-agent-preset',config:{
      id:mode,name:'国际税模式',description,order:12,plugins:[{id:'lolr-international-tax-guard',name:uri('review-preset')}]}}
  ]}]
}
// Only for an empty, disposable SDK test profile. No writes, secrets or default changes to an existing host.
export function isolatedSdkPatch(options) {
  return [...internationalTaxPatch({...options,syntheticCloud:false}),
    {id:'agent-preset-registry',config:{default:mode,selectedDefault:mode}},
    {id:'session-title-llm',disabled:true}]
}

// For pre-boot assembly. Always pass the host's original patch list.
// Never overwrite user configuration or other preset definitions.
export function mergeInternationalTax(existing,options){
  if(!Array.isArray(existing))throw Error('INTL_TAX_PATCH_ARRAY_REQUIRED')
  if(options?.enabled===false)return [...existing]
  const occupied=new Set(['lolr-international-tax-host','preset-lolr-international-tax'])
  function visit(rows){
    for(const r of rows){
      if(!r||typeof r!=='object')continue
      if(occupied.has(r.id)||(r.name==='@deepseek-ai/dsh-agent-preset'&&r.config?.id===mode))
        throw Error('INTL_TAX_DUPLICATE')
      if(Array.isArray(r.insert))visit(r.insert)
    }
  }
  visit(existing)
  return [...existing,...internationalTaxPatch(options)]
}
