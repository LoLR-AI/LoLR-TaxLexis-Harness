// The D129.2 preset remains in the baseline inventory. Only this revision is active.
export const name='lolr-tax-review-guard'
export const inject=['systemPrompt','tools']
export function apply(ctx){
  ctx.tools.restrict({allow:[]})
  const s=ctx.systemPrompt
  s.section({name:'deployment:persona-prefix',order:s.getSectionOrder('DEPLOYMENT_PERSONA_PREFIX'),complete:true,interpolate:false,
    text:'国际税模式。由 LoLR TaxEngine 自动调度。无需解释的确定任务可在本机复核，复杂请求仅使用用户当前选择的模型。遵守本机保护和模拟教学边界。'})
  s.section({name:'deployment:persona-suffix',order:s.getSectionOrder('DEPLOYMENT_PERSONA_SUFFIX'),text:''})
  s.suppressRuntimeContext()
}
