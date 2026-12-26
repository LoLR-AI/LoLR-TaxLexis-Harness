import {fileURLToPath} from 'node:url'
import {checkLibrary,fingerprint} from './verify-tax.mjs'
const root=fileURLToPath(new URL('../resources/lolr-international-tax/',import.meta.url))
const checked=checkLibrary(root)
console.log(JSON.stringify({result:'PASS',fingerprint,...checked}))
