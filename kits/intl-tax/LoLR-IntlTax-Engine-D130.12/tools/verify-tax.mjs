import {verify,createHash} from 'node:crypto'
import {readFileSync,readdirSync,lstatSync} from 'node:fs'
import {join} from 'node:path'
const pub='MCowBQYDK2VwAyEA1MfCj+4rfTNhqv3vKxuQJJfhCBVPp3C0RypKXgEdFqQ='
export const fingerprint=createHash('sha256').update(Buffer.from(pub,'base64')).digest('hex')
export function checkLibrary(root) {
 const fail=()=>{throw new Error('INTL_TAX_INTEGRITY')}
 if (!lstatSync(root).isDirectory())fail()
 const files=new Map()
 function walk(p=''){
  for(const d of readdirSync(join(root,p),{withFileTypes:true})){
   const n=p+d.name, path=join(root,n)
   if (d.isDirectory()){walk(n+'/'); continue}
   if (!d.isFile()||d.isSymbolicLink())fail()
   if (n==='release.json'||d.name==='.DS_Store')continue
   files.set(n,createHash('sha256').update(readFileSync(path)).digest('hex'))
  }
 }
 walk()
 let data
 try {data=JSON.parse(readFileSync(join(root,'release.json'),'utf8'))} catch {fail()}
 const {signature,...stamp}=data
 if(typeof signature!=='string'||!verify(null, Buffer.from(JSON.stringify(stamp)),{format:'der',type:'spki',key:Buffer.from(pub,'base64')},Buffer.from(signature,'base64')))fail()
 if(stamp.build!=='D130.12-S1.3'||stamp.schema!==1||files.size!==Object.keys(stamp.files).length)fail()
 for(const [n,h] of files)if(stamp.files[n]!==h)fail()
 if(!files.has('index.mjs')||!files.has('tax.dat')||!files.has('service/worker.py'))fail()
 return {base:stamp.base,build:stamp.build,archive:stamp.archive,files:files.size+1}
}

