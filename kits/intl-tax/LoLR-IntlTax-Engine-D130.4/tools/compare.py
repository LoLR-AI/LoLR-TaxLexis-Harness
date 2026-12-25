"""Cross-check native CLI evidence. Not a signature verifier, installer or GUI certificate."""
import sys,json,hashlib,argparse
from pathlib import Path
def need(v,k):
    if not v:raise ValueError(k)
def main():
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument('reports',nargs='+',type=Path)
    cli.add_argument('--require-all',action='store_true',help='fail if any OS family is absent')
    a=cli.parse_args()
    need(len(a.reports)>=2,'two reports required')
    targets={};previous=None
    root=Path(__file__).resolve().parents[1]
    sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
    for p in a.reports:
        r=json.loads(p.read_bytes())
        os=r['host']['platform']
        arch=r['host']['arch']
        need(os in ('win32','linux','darwin') and arch in ('x64','arm64') and (os,arch) not in targets,'wrong/duplicate target')
        need(r['result']=='PASS' and r['step']=='complete' and r['modelRequests']==0 and r['training']=='paused' and r['build']=='D130.4','nonpassing receipt')
        need(r['kitManifest']==sha(root/'MANIFEST.json') and r['moduleManifest']==sha(root/'module/release.json'),'different build')
        need(r['sdk']['externalSelectionPreserved'] and len(r['switch']['turns'])>=30 and len(r['independent']['results'])==26 and len(r['presetScope']['checks'])==26 and r['independent']['sessionIsolation'] and r['independent']['duplicateRejected'] and r['bootstrap']['noListNeeded'] and {t['tag'] for t in r['switch']['turns']} >= {'local-identity','local-unclear','selected-identity','ledger-to-consult','never-listed','identity-snapshot','identity-provider-error','identity-request-error'} and r['switch']['fixtureCalls']>=10,'switch coverage')
        body=r['local']
        need(r['bootstrap']['activation'] and r['bootstrap']['absentInterpreterSkipped'] and body['platform']==os and body['arch']==arch and r['sdk']['platform']==os and r['sdk']['arch']==arch and
             r['sdk']['resume'] and r['sdk']['exportVerified'] and r['sdk']['stopped'] and body['crossProcessLock'] and
             body['isolatedState'] and body['redirectDenied'] and body['hardlinkDenied'] and len(body['actions'])==11,'coverage')
        policy=body['probe']['policy']
        need((os=='win32' and policy=='AppContainer-no-capabilities' and r['abi']['actions']==body['actions']) or
             (os=='linux' and policy.startswith('landlock-abi-') and policy.endswith('+seccomp')) or
             (os=='darwin' and policy=='sandbox-exec'),'policy')
        rows=body['actions']
        need(hashlib.sha256(json.dumps(rows,separators=(',',':')).encode()).hexdigest()==body['vectorSHA256'],'actions')
        comparison=[r['verify'],body['actions'],body['probe']['data'],body['vectorSHA256']]
        if previous:need(previous==comparison,'business output mismatch')
        previous=comparison
        targets[os,arch]=policy
    missing=sorted({'darwin','linux','win32'}-{os for os,arch in targets})
    print(json.dumps(dict(result='PARTIAL' if missing else 'MATCH',targets={'/'.join(k):v for k,v in targets.items()},
        missing=missing,actions=11,exports=3,vectorSHA256=previous[3],publicReleaseApproved=False)))
    return 1 if missing and a.require_all else 0
if __name__=='__main__':sys.exit(main())
