// No model catalog copy. DSH owns provider registration and exact model resolution.
// A pre-existing explicit list still restricts its workspace until that policy is removed.
export const same=(a,b)=>!!a&&!!b&&a.provider===b.provider&&a.model===b.model
const nonempty=s=>typeof s==='string'&&s.length>0
export function isRoute(x){
  return nonempty(x?.provider)&&nonempty(x?.model)&&x.provider!=='lolr-service'
}
function routes(input){
  if(!Array.isArray(input))throw Error('INTL_TAX_MODEL_LIST')
  const seen=new Set()
  return Object.freeze(input.map(item=>{
    const {provider,model}=item??{}
    if(!isRoute(item)||Object.keys(item).some(k=>!['model','provider'].includes(k))||
       [model,provider].some(s=>/[\p{C}*]/u.test(s)||s.includes('://')||s.startsWith('sk-')))throw Error('INTL_TAX_MODEL_ENTRY')
    const k=JSON.stringify([provider,model])
    if(seen.has(k))throw Error('INTL_TAX_DUPLICATE_MODEL')
    seen.add(k)
    return Object.freeze({provider,model})
  }))
}
export function policy({modelAccess,allowedModels,expertReview=false}={}){
  if(typeof expertReview!=='boolean')throw Error('INTL_TAX_CONFIG')
  const access=modelAccess===undefined?(allowedModels===undefined?'selected':'restricted'):modelAccess
  if(access==='selected'){
    if(allowedModels!==undefined)throw Error('INTL_TAX_MODEL_POLICY_CONFLICT')
    return Object.freeze({modelAccess:access,expertReview})
  }
  if(access!=='restricted')throw Error('INTL_TAX_MODEL_POLICY')
  const allowed=routes(allowedModels)
  if(expertReview&&!allowed.length)throw Error('INTL_TAX_REVIEW_NO_MODELS')
  return Object.freeze({modelAccess:access,allowedModels:allowed,expertReview})
}
export const permits=(policy,x)=>isRoute(x)&&(policy.modelAccess==='selected'||policy.allowedModels?.some(r=>same(x,r))===true)

// Provider metadata is untrusted. Never use it as a route or paste it unescaped into the UI.
// The DSH pi-ai v2 envelope uses model as a request echo.
// Other adapters can put the backend model in that field. Do not infer equivalence.
export function identity(r,selected,sha){
  const echo=r?.kind==='pi-ai'&&r.version===2
  if((echo&&nonempty(r.model)&&r.model!==selected.model)||(r?.requestedModel!==undefined&&r.requestedModel!==selected.model)||
    (r?.requestedProvider!==undefined&&r.requestedProvider!==selected.provider))return {modelIdentity:'route_conflict',mismatch:true}
  const reported=nonempty(r?.responseModel)?r.responseModel:
    !echo&&nonempty(r?.model)&&r.model!==selected.model?r.model:undefined
  if(!reported)return {modelIdentity:'not_reported'}
  const safe=reported.length<=160&&/^[\p{L}\p{N}._/:+@ -]+$/u.test(reported)&&
    !reported.includes('://')&&!/^(sk-|bearer |api[_-]?key)|\S+@\S+\.\S+/i.test(reported)
  return {modelIdentity:reported===selected.model?'match':'different',reportedModelHash:sha(reported),
    ...(safe?{reportedModel:reported}:{})}
}
