// Disposable SDK test provider, never staged. Counts dispatches and verifies request minimization.
import {createRequire} from 'node:module'
import {pathToFileURL} from 'node:url'
import {appendFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
export const name='selection-test-only'
export const inject=['llm','agents','agentPresets']
export async function apply(ctx,cfg){
  const {LlmAdapter}=await import(pathToFileURL(createRequire(cfg.anchor).resolve('@deepseek-ai/dsh-llm')).href)
  const hash=s=>createHash('sha256').update(s).digest('hex')
  class Test extends LlmAdapter{
    async listModels(provider){return (provider==='another-user-route'?[cfg.arbitrary]:['snapshot','unreported','named','request-error','provider-error','alpha','beta','down','truncated','empty','blocked','link','slow']).map(id=>({provider,id,name:id}))}
    async *stream(o){
      const agent=ctx.agents.currentInitiator()
      const txt=o.messages.at(-1).content[0].text
      const raw=JSON.stringify(o.messages)
      const current=agent.model.current()
      const row={selected:[current.provider,current.model],adapter:[o.provider,o.model],id:hash(txt),tools:o.tools?.length||0,
        size:o.messages.length,scoped:o.sessionId===agent.id&&ctx.agentPresets.composedPreset(agent.ctx)==='international-tax',
        old:txt.includes('SAMPLE_OLD'),previous:txt.includes('SAMPLE_TOPIC'),hidden:/\.bin|SKILL\.md|\/Users\/|runtime-context|回执 [0-9a-f]{12}/i.test(raw)}
      appendFileSync(cfg.log,JSON.stringify(row)+'\n',{mode:0o600})
      if(o.model==='down')throw Error('SIMULATED_FAILURE')
      if(o.model==='slow')await new Promise(r=>setTimeout(r,500))
      if(o.model!=='empty')yield{type:'text-delta',index:0,text:o.model==='link'?'请看 https://example.invalid/link':'FIXTURE_'+o.model+' '+row.id.slice(0,12)}
      const response={
        snapshot:{kind:'pi-ai',version:2,model:o.model,responseModel:'snapshot-2026-12'},
        named:{model:o.model,responseModel:o.model},
        'request-error':{kind:'pi-ai',version:2,model:'wrong-request'},
        'provider-error':{requestedProvider:'wrong-provider',model:o.model}
      }[o.model]
      yield{type:'finish',reason:{kind:o.model==='truncated'?'length':'stop'},...(response?{replayState:{response,blocks:[]}}:{})}
    }
  }
  ctx.llm.registerAdapter(['selection-probe','another-user-route'],new Test())
}
