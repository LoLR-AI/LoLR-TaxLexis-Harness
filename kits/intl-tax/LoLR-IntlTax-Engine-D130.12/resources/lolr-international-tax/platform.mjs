// OS boundary. Both patch-based and SDK callers use the same host contract.
import {join,resolve,isAbsolute,sep,dirname,relative,win32,posix} from 'node:path'
import {lstatSync,realpathSync,mkdirSync,accessSync,constants} from 'node:fs'
import {homedir,release} from 'node:os'
import {fileURLToPath} from 'node:url'
import {spawnSync} from 'node:child_process'
export const root=realpathSync.native(dirname(fileURLToPath(import.meta.url)))
const windows=process.platform==='win32'
const pythonFlags=['-IBS','-X','utf8']
export const supported=(p=process.platform,a=process.arch)=>
  ['darwin','linux','win32'].includes(p)&&['arm64','x64'].includes(a)
export function preflight(){
  if(!supported())throw Error('INTL_TAX_PLATFORM')
  const [major,minor,build]=release().split('.').map(Number)
  if(process.platform==='darwin'){
    if(major<23)throw Error('INTL_TAX_MAC_POLICY')
    accessSync('/usr/bin/sandbox-exec',constants.X_OK)
  }else if(windows && (major<10||(major===10&&build<19045)))throw Error('INTL_TAX_WINDOWS_POLICY')
  else if(process.platform==='linux'&&(major<6||(major===6&&minor<2)))throw Error('INTL_TAX_LINUX_POLICY')
}
// Lexical validation can be tested on a different OS. Disk checks always use the local OS.
export function absolute(s,target=process.platform){
  if(typeof s!=='string'||!s||/[\0-\x1f]/.test(s))return false
  if(target==='win32'){
    if(!/^[a-zA-Z]:[\\/]/.test(s)||s.length>235)return false
    const parts=s.slice(3).split(/[\\/]/)
    return parts.every(k=>k&&!/[. ]$|[:<>"|?*]/.test(k)&&!/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(k))&&win32.isAbsolute(s)
  }
  return posix.isAbsolute(s)&&!s.startsWith('//')
}
function within(parent,child){
  const rel=relative(parent,child)
  return !isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+sep)
}
export function stateRoot(userData){
  if(!absolute(userData))throw Error('INTL_TAX_ABSOLUTE_USER_DATA_REQUIRED')
  const state=join(userData,'lolr-international-tax','v1')
  if(windows&&state.length>184)throw Error('INTL_TAX_STATE_PATH_LENGTH')
  return state
}
export function pythonPath(file){
  if(!absolute(file))throw Error('INTL_TAX_PYTHON_ABSOLUTE')
  const p=realpathSync.native(file)
  if(!absolute(p)||!lstatSync(p).isFile()||p.split(sep).some(n=>n.toLowerCase().endsWith('.asar'))||
     (windows&&!p.toLowerCase().endsWith('.exe')))throw Error('INTL_TAX_PYTHON_LAYOUT')
  accessSync(p,constants.X_OK)
  return p
}
export function cleanEnv(home,temp=home){
  const base={HOME:home,LANG:'C.UTF-8',TMPDIR:temp}
  if(!windows)return {...base,PATH:'/usr/bin:/bin:/usr/sbin:/sbin',LANG:process.platform==='darwin'?'en_US.UTF-8':'C.UTF-8'}
  const sys=process.env.SystemRoot
  if(!absolute(sys))throw Error('INTL_TAX_SYSTEMROOT')
  return {...base,Path:join(sys,'System32')+';'+sys,SystemRoot:sys,WINDIR:sys,
    USERPROFILE:home,LOCALAPPDATA:join(home,'AppData','Local'),APPDATA:join(home,'AppData','Roaming'),TEMP:temp,TMP:temp}
}
function opts(home){
  return {cwd:root,env:cleanEnv(home),windowsHide:true,shell:false,stdio:['pipe','pipe','pipe']}
}
function canonicalState(location){
  if(!absolute(location)||within(root,location)||within(location,root)||resolve(location)===dirname(resolve(location))||
     (windows&&location.length>184))throw Error('INTL_TAX_STATE_LOCATION')
  let p=location
  while(p!==dirname(p)){
    const s=lstatSync(p,{throwIfNoEntry:false})
    if(s&&(s.isSymbolicLink()||!s.isDirectory()||relative(realpathSync.native(p),p)!==''))throw Error('INTL_TAX_CANONICAL_STATE_REQUIRED')
    if(s)break
    p=dirname(p)
  }
  return resolve(location)
}
export function privateState(location,python){
  preflight()
  const state=canonicalState(location)
  if(windows){
    const p=spawnSync(pythonPath(python),[...pythonFlags,join(root,'os','win_native.py'),'prepare',state],
      {...opts(homedir()),timeout:15000,encoding:'utf8',maxBuffer:4096,stdio:'pipe'})
    if(p.stderr?.includes('WINDOWS_NATIVE_API_MISSING'))throw Error('INTL_TAX_WINDOWS_NATIVE_API')
    if(p.status!==0||p.stdout.trim()!=='READY')throw Error('INTL_TAX_WINDOWS_ACL')
  }else{
    for(const p of [state,join(state,'exports'),join(state,'jobs')]){
      mkdirSync(p,{recursive:true,mode:0o700})
      const s=lstatSync(p)
      if(!s.isDirectory()||s.uid!==process.getuid()||(s.mode&0o077))throw Error('INTL_TAX_STATE_PERMISSIONS')
    }
    for(const n of ['jobs/receipts.jsonl','jobs/lock','local-events.jsonl']){
      const st=lstatSync(join(state,n),{throwIfNoEntry:false})
      if(st&&(!st.isFile()||st.uid!==process.getuid()||st.nlink!==1||(st.mode&0o077)))throw Error('INTL_TAX_STATE_FILE')
    }
  }
  if(relative(realpathSync.native(state),state)!=='')throw Error('INTL_TAX_CANONICAL_STATE_REQUIRED')
  return state
}
export function workerPlan(config){
  if(config.syntheticCloud)throw Error('INTL_TAX_LEGACY_CLOUD_DISABLED')
  const python=pythonPath(config.python),state=privateState(config.stateDir,python)
  const options=opts(state)
  const args=[...pythonFlags,join(root,'service','worker.py'),state,'local']
  if(process.platform==='darwin'){
    const q=JSON.stringify
    const rules=['(version 1)','(allow default)','(deny network*)','(deny process-fork)',
      '(deny file-write*)','(deny file-read* (subpath '+q(join(homedir(),'.tax'))+'))',
      '(allow file-write* (literal "/dev/null") (subpath '+q(join(state,'jobs'))+') (subpath '+q(join(state,'exports'))+'))'].join('\n')
    return {file:'/usr/bin/sandbox-exec',args:['-p',rules,python,...args],options}
  }
  if(windows){
    // The parent creates the restricted child and never reads the business request.
    return {file:python,args:[...pythonFlags,join(root,'os','win_native.py'),'run',...args.slice(3)],options:opts(homedir())}
  }
  return {file:python,args,options}
}
