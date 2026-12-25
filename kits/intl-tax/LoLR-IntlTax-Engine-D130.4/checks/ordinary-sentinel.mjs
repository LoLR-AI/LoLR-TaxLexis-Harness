// Test-only deterministic stub. No network. Never put checks/ in the user application.
import {createRequire} from 'node:module'
import {pathToFileURL} from 'node:url'
export const name='control-example-only'
export const inject=['llm','agents','agentPresets']
export async function apply(ctx,cfg){
  const {LlmAdapter}=await import(pathToFileURL(createRequire(cfg.anchor).resolve('@deepseek-ai/dsh-llm')).href)
  class LocalTest extends LlmAdapter{
    async listModels(provider){return [{provider,id:'offline-probe',name:'local test fixture'}]}
    async *stream(){
      const agent=ctx.agents.currentInitiator()
      if(ctx.agentPresets.composedPreset(agent.ctx)!=='standard')throw Error('TEST_PROVIDER_RECEIVED_TAX_SESSION')
      yield{type:'text-delta',index:0,text:'ORDINARY_ADAPTER_INTACT'}
      yield{type:'finish',reason:{kind:'stop'}}
    }
  }
  ctx.llm.registerAdapter(['test-local-only'],new LocalTest())
}
