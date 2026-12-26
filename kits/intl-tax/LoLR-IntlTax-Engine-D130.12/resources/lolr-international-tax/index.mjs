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
export function internationalTaxPatch({locale,python,stateDir,sdkEntry,taxModel,taxDownload,modelAccess,allowedModels,expertReview=false,syntheticCloud=false}={}) {
  preflight()
  if(!isAbsolute(stateDir)||!isAbsolute(sdkEntry)||typeof syntheticCloud!=='boolean')throw Error('INTL_TAX_CONFIG')
  if(JSON.parse(readFileSync(join(root,'baseline.json'),'utf8')).data!==pin)throw Error('INTL_TAX_PIN')
  const access=policy({modelAccess,allowedModels,expertReview})
  if(syntheticCloud)throw Error('INTL_TAX_LEGACY_CLOUD_DISABLED')
  const config={...access,...taxModel===undefined?{}:{taxModel:preference(taxModel)},taxDownload:downloadOptions(taxDownload),python:pythonPath(python),stateDir:resolve(stateDir),sdkEntry:realpathSync(sdkEntry),syntheticCloud,pin}
  const uri=n=>pathToFileURL(join(root,'dsh',n+'.mjs')).href
  // DSH takes literal custom preset labels at registration, independently of the web view.
  const labels={"zh":["国际税模式","从一笔交易到一份跨境合同，罗拉按问题选择处理方式，让您看清判断依据、计算过程和待核实的事实。"],"en":["International tax","Describe your cross-border question. See which facts, sources and calculations support the answer and what still needs checking."],"ja":["国際税務モード","国際税務の疑問をお聞かせください。事実、根拠、計算を結び付け、結論の理由と未確認事項を示します。"],"es":["Fiscalidad internacional","Plantea un caso transfronterizo. Revisa los hechos, las fuentes y los cálculos que respaldan la respuesta y lo que falta comprobar."],"fr":["Fiscalité internationale","Exposez votre cas transfrontalier. Retrouvez les faits, les sources et les calculs qui étayent la réponse, ainsi que les points à vérifier."],"de":["Internationales Steuerrecht","Schildern Sie Ihren Fall. Sie sehen, welche Fakten, Quellen und Berechnungen die Antwort stützen und welche Fragen offen sind."],"pt":["Tributação internacional","Descreva seu caso internacional. Veja os fatos, as fontes e os cálculos que sustentam a resposta e o que ainda falta verificar."],"ru":["Международное налогообложение","Опишите ситуацию. Вы увидите, на какие факты, источники и расчёты опирается вывод и что ещё нужно проверить."]}
  const lang=String(locale||process.env.LC_ALL||process.env.LC_MESSAGES||process.env.LANG||Intl.DateTimeFormat().resolvedOptions().locale||'en').toLowerCase().split(/[_\-.]/)[0]
  const [name,description]=Object.hasOwn(labels,lang)?labels[lang]:labels.en
  return [{insert:[
    {id:'lolr-international-tax-host',name:uri('host'),config},
    {id:'preset-lolr-international-tax',name:'@deepseek-ai/dsh-agent-preset',config:{
      id:mode,name,description,order:12,plugins:[{id:'lolr-international-tax-guard',name:uri('review-preset')}]}}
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
