// Print the two additive rows as a patch list. Does not modify any profile.
import {parseArgs} from 'node:util'
import {dirname,join} from 'node:path'
import {pathToFileURL,fileURLToPath} from 'node:url'
import {realpathSync} from 'node:fs'
import {createRequire} from 'node:module'
const {values:a}=parseArgs({options:{'tax-provider':{type:'string'},'tax-model':{type:'string'},python:{type:'string'},'sdk-entry':{type:'string'},'user-data':{type:'string'},'expert-review':{type:'boolean'},'allow-model':{type:'string',multiple:true},module:{type:'string'}}})
const m=realpathSync(a.module||join(dirname(fileURLToPath(import.meta.url)),'..','module'))
const api=await import(pathToFileURL(join(m,'index.mjs')).href)
const sdkEntry=realpathSync(a['sdk-entry'])
const req=createRequire(sdkEntry)
req.resolve('@deepseek-ai/dsh-llm')
req.resolve('@deepseek-ai/dsh-agent-preset')
const stateDir=api.stateRoot(realpathSync(a['user-data']))
const patch=api.internationalTaxPatch({python:realpathSync(a.python),sdkEntry,stateDir,taxModel:a['tax-provider']===undefined&&a['tax-model']===undefined?undefined:{provider:a['tax-provider'],model:a['tax-model']},expertReview:a['expert-review']??false,allowedModels:a["allow-model"]?.map(s=>{const i=s.indexOf("/");if(i<=0)throw Error("INTL_TAX_MODEL_ENTRY");return {provider:s.slice(0,i),model:s.slice(i+1)}}),syntheticCloud:false})
process.stdout.write(JSON.stringify(patch,null,2)+'\n')
