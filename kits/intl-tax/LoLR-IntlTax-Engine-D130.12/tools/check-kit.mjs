import {createHash,verify} from 'node:crypto'
import {readFileSync,readdirSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'
import assert from 'node:assert/strict'
const root=fileURLToPath(new URL('../',import.meta.url))
const read=p=>readFileSync(join(root,p))
const hash=x=>createHash('sha256').update(x).digest('hex')
const key=read('PUBLIC-KEY.der')
assert.equal(hash(key),process.argv[2],'Supply the trusted public key SHA256 as first argument')
const {signature,...body}=JSON.parse(read('manifest.json'))
assert(verify(null,Buffer.from(JSON.stringify(body)),{format:'der',type:'spki',key},Buffer.from(signature,'base64')))
let count=0
function walk(dir=''){
 for(const ent of readdirSync(join(root,dir),{withFileTypes:true})){
  const n=dir+ent.name
  if(ent.isDirectory()){walk(n+'/');continue}
  assert(ent.isFile()&&!ent.isSymbolicLink())
  if(n==='manifest.json'||ent.name==='.DS_Store') continue
  assert.equal(hash(read(n)),body.files[n],n)
  count++
 }
}
walk()
assert.equal(count,Object.keys(body.files).length)
console.log(JSON.stringify({result:'PASS',build:body.build,verifiedFiles:count,publicKeySHA256:hash(key)}))
await import('./check.mjs')

