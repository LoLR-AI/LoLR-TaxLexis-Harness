"""Verify the actual installed/staged module and original SDK. Never installs or calls a model."""
import argparse,datetime,hashlib,json,os,platform,re,sys,subprocess,tempfile
from pathlib import Path
kit=Path(__file__).resolve().parent.parent
def need(ok,label):
    if not ok:raise ValueError(label)
def stamp(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def run(*args,raw=False,expected=None):
    c=subprocess.run(list(map(str,args)),timeout=200,capture_output=True,shell=False)
    if c.returncode:
        codes=re.findall(r'INTL_TAX_[A-Z_]+|MODULE_NOT_FOUND|WORKER_FAILURE|STATE_BUSY|SDK_EXIT|DUPLICATE_OPERATION',c.stderr.decode('utf-8','replace'))
        raise RuntimeError((codes[0] if codes else 'CHECK_FAILED')+' (exit '+str(c.returncode)+')')
    if raw:return c.stdout.decode('utf-8','strict').strip()
    r=json.loads(c.stdout)
    if expected is not None:need(r.get('result')==expected,'check result')
    return r
def main():
    need(sys.flags.isolated and sys.dont_write_bytecode and __debug__,'use python -IB')
    cli=argparse.ArgumentParser(description=__doc__)
    for name in ('node','python','module','sdk-entry','out'):cli.add_argument('--'+name,required=True,type=Path)
    a=cli.parse_args()
    out=a.out.absolute()
    module=a.module.absolute()
    need(not out.exists() and not out.is_symlink() and out.parent.is_dir() and kit not in out.resolve().parents and
         module.resolve() not in out.resolve().parents,'report must be a new external file')
    os.umask(0o077)
    r=dict(result='FAIL',build='D130.4',base='D129.2',started=datetime.datetime.now(datetime.timezone.utc).isoformat(),
           desktopGUI='not_run',training='paused',modelRequests=0,releaseApproved=False)
    try:
        r['step']='files'
        r['kitManifest']=stamp(kit/'MANIFEST.json')
        pack=[sys.executable,'-IB',kit/'tools/pack.py']
        r['verify']=run(*pack,'check-stage','--input',module,expected='PASS')
        r['moduleManifest']=stamp(module/'release.json')
        r['step']='runtimes'
        node=a.node.resolve(strict=True)
        py=a.python.resolve(strict=True)
        entry=a.sdk_entry.resolve(strict=True)
        need(all(x.is_file() for x in (node,py,entry)),'missing runtime')
        host=run(node,'-e',"console.log(JSON.stringify({platform:process.platform,arch:process.arch,version:process.versions.node,os:require('node:os').release()}))")
        r['host']=host
        r['sdkEntrySHA256']=stamp(entry)
        identity=run(py,'-IB','-X','utf8','-c',"import sys,json,platform; print(json.dumps([sys.platform,platform.machine(),platform.python_version()]))")
        r['interpreter']=identity
        need(host['platform']==identity[0] and {'arm64':'arm64','aarch64':'arm64','amd64':'x64','x86_64':'x64'}.get(identity[1].lower())==host['arch'],'architecture mismatch')
        r['step']='patch'
        with tempfile.TemporaryDirectory(prefix='DSH patch ')as user:
            patch=run(node,kit/'tools/print-patch.mjs','--python',py,'--sdk-entry',entry,'--module',module,'--user-data',Path(user).resolve())
        need(len(patch)==1 and len(patch[0]['insert'])==2 and not patch[0]['insert'][0]['config']['syntheticCloud'] and patch[0]['insert'][1]['config']['id']=='international-tax','patch')
        r['insertOnly']=True
        r['step']='bootstrap'
        r['bootstrap']=run(node,kit/'checks/bootstrap.mjs',module,py,entry,expected='PASS')
        args=['--module',module,'--python',py]
        if host['platform']=='win32':
            r['step']='windows-abi'
            r['abi']=run(py,'-IB','-X','utf8',kit/'checks/windows-abi.py',expected='PASS')
        for step,script,extra in [
            ('presetScope','preset-scope',[]),('independent','local-decision',[]),('local','portability',[]),('boundaries','boundaries',[]),('sdk','sdk-smoke',['--runtime',entry]),('switch','model-selection',['--runtime',entry])]:
            r['step']=step
            r[step]=run(node,kit/'checks'/(script+'.mjs'),*args,*extra,expected='PASS')
            need(r[step]['modelRequests']==0,'unexpected model request')
        r['step']='consistency'
        check=r['local']
        need(len(check['actions'])==11 and check['probe']['data']==r['verify']['engineSHA256'] and
             len(r['switch']['turns'])>=30 and len(r['independent']['results'])==26 and len(r['presetScope']['checks'])==26 and r['independent']['sessionIsolation'] and r['independent']['duplicateRejected'] and r['bootstrap']['noListNeeded'] and {t['tag'] for t in r['switch']['turns']} >= {'local-identity','local-unclear','selected-identity','ledger-to-consult','never-listed','identity-snapshot','identity-provider-error','identity-request-error'} and r['sdk']['externalSelectionPreserved'] and r['sdk']['resume'] and r['sdk']['exportVerified'] and r['sdk']['stopped'],'evidence')
        if 'abi'in r:need(r['abi']['actions']==check['actions'] and check['probe']['policy']=='AppContainer-no-capabilities','Windows consistency')
        need(stamp(module/'release.json')==r['moduleManifest'],'runtime changed')
        need(run(*pack,'check-stage','--input',module,expected='PASS')==r['verify'],'resource drift')
        r.update(result='PASS',step='complete')
    except Exception as e:
        r['error']=str(e) if isinstance(e,(ValueError,RuntimeError)) and len(str(e))<90 else type(e).__name__
    r['finished']=datetime.datetime.now(datetime.timezone.utc).isoformat()
    with out.open('x',encoding='utf-8',newline='\n')as f:json.dump(r,f,indent=2,ensure_ascii=False)
    print(json.dumps({k:r.get(k)for k in ('result','host','step','error')}))
    return 0 if r['result']=='PASS' else 1
if __name__=='__main__':sys.exit(main())
