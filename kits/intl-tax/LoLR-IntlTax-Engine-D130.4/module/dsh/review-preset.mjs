// The D129.2 preset remains in the baseline inventory. Only this revision is active.
export const name='lolr-tax-review-guard'
export const inject=['systemPrompt','tools']
export function apply(ctx){
  ctx.tools.restrict({allow:[]})
  const s=ctx.systemPrompt
  s.section({name:'deployment:persona-prefix',order:s.getSectionOrder('DEPLOYMENT_PERSONA_PREFIX'),complete:true,interpolate:false,
    text:'国际税模式。咨询使用用户选定并已启用的模型。LoLR TaxEngine 仅供手动本机核对。'})
  s.section({name:'deployment:persona-suffix',order:s.getSectionOrder('DEPLOYMENT_PERSONA_SUFFIX'),text:''})
  s.suppressRuntimeContext()
}
