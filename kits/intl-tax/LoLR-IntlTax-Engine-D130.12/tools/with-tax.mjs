import {checkLibrary} from './verify-tax.mjs'
// Copy this helper into your DSH host bootstrap, outside the immutable module tree.
// Call before assembling Cordis. Do not use any renderer-supplied paths.
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {createRequire} from 'node:module'
import {realpathSync} from 'node:fs'
export async function withInternationalTax(original, host) {
  if (!host.enabled) return {patches:original, available:false, code:'OFF'}
  try {
    const entry=realpathSync.native(host.sdkEntry)
    const require=createRequire(entry)
    require.resolve('@deepseek-ai/dsh-llm')
    require.resolve('@deepseek-ai/dsh-agent-preset')
    const file=join(host.resources,'lolr-international-tax','index.mjs')
    checkLibrary(join(host.resources,'lolr-international-tax'))
    const api=await import(pathToFileURL(file).href)
    const options={
      locale:host.locale,python:host.python, sdkEntry:entry,
      stateDir:api.stateRoot(realpathSync.native(host.userData)),
      // Optional trusted, real provider route. No implicit third-party or preview fallback.
      taxModel:host.taxModel??undefined,taxDownload:host.taxDownload,modelAccess:host.modelAccess, allowedModels:host.allowedModels, expertReview:host.expertReview??false, syntheticCloud:false
    }
    const patches=api.mergeInternationalTax(original,options)
    const proof=await api.probeInternationalTax(options)
    return {patches,available:true,proof,modelAccess:patches.at(-1).insert[0].config.modelAccess,configuredModels:options.allowedModels?.length??null,reviewRequested:options.expertReview}
  } catch (error) {
    const reason=String(error?.message)
    const code=/^INTL_TAX_[A-Z_]+$/.test(reason)?reason:'INTL_TAX_HOST'
    if(code==='INTL_TAX_DUPLICATE') throw error
    return {patches:original,available:false,code}
  }
}
