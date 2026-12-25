"""Windows interpreter checks, not a substitute for the AppContainer worker or the DSH test."""
from pathlib import Path
import ctypes as C, os,sys,tempfile,json,subprocess,hashlib
def need(value):
    if not value:raise AssertionError('win32 runtime contract')
need(sys.platform=='win32' and sys.dont_write_bytecode and sys.flags.isolated and sys.flags.utf8_mode and __debug__)
kit=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(kit/'module/os'))
import win_native as w,win_lock
need(C.sizeof(w.Startup)==112 and C.sizeof(w.JobLimit)==144 and C.sizeof(w.Caps)==24 and C.sizeof(w.Process)==24)
need(w.Startup.flags.offset==60 and w.Startup.input.offset==80 and w.Startup.attrs.offset==104)
if len(sys.argv)>1:
    need(len(sys.argv)==2)
    try:
        with Path(sys.argv[1]).open('a+b') as h:
            win_lock.flock(h,win_lock.LOCK_EX|win_lock.LOCK_NB)
    except OSError as e:
        import errno
        need(e.errno in (errno.EACCES,errno.EAGAIN,errno.EDEADLK))
        sys.exit(23)
    sys.exit(0)
with tempfile.TemporaryDirectory(prefix='锁 测试') as t:
    lock=Path(t)/'lock'
    def attempt():
        return subprocess.run([sys.executable,'-IB','-X','utf8',__file__,str(lock)],timeout=15,check=False).returncode
    with lock.open('a+b') as h:
        win_lock.flock(h,win_lock.LOCK_EX|win_lock.LOCK_NB)
        need(attempt()==23)
        win_lock.flock(h,win_lock.LOCK_UN)
    need(attempt()==0)
    blob='复核 · 资料\n'.encode('utf8')
    dest=Path(t)/'交接 清单.txt'
    with dest.open('xb') as f:f.write(blob);f.flush();os.fsync(f.fileno())
    need(dest.read_bytes()==blob)
sys.modules['fcntl']=win_lock
sys.path.insert(0,str(kit/'module/business'))
import broker
catalog=broker.consult.Catalog()
check=catalog.check()
need(catalog.pin==json.loads((kit/'module/baseline.json').read_bytes())['data'])
need((check['methods'],check['skills'],check['records'],check['topics'],check['originals'])==(20,21,207,145,13))
# Check synthetic same-input business output, with no DSH, model, network or Windows kernel claim.
import runtime
digest=lambda s:hashlib.sha256(s.encode('utf8')).hexdigest()
run=[]
with tempfile.TemporaryDirectory(prefix='资料 互验') as t:
    state=Path(t)
    (state/'exports').mkdir()
    (state/'jobs').mkdir()
    local=runtime.make_local(broker,state)
    for key,*questions in json.loads((kit/'checks/replay.json').read_bytes()):
        replies=[]
        for i in range(1,len(questions)+1):
            op=digest(f'portable/v1:{key}:{i}')
            out=local.send(dict(id=digest(key),op=op,turns=questions[:i],replies=replies[:]))
            trace=out['trace']
            need(not trace['issued'] and trace['priorVerified']==i-1 and trace['hash']==digest(out['text']))
            row=dict(id=key,n=i,operation=op[:12],reply=trace['hash'],prior=i-1)
            if 'sha256' in trace:
                f,=(state/'exports').glob('*'+op[:16]+'*')
                payload=f.read_bytes()
                need(hashlib.sha256(payload).hexdigest()==trace['sha256'])
                row.update(export=trace['export'],bytes=len(payload),sha256=trace['sha256'])
            replies.append(out['text'])
            run.append(row)
        if key=='money':need('226.00' in replies[0] and '298.00' in replies[1])
    need([r.get('export') for r in run if 'export' in r]==['full','source','selected'])
print(json.dumps(dict(result='PASS',scope='Windows CPython component test only',python=sys.version.split()[0],
    actions=run,vectorSHA256=digest(json.dumps(run,separators=(',',':'))),
    lockBusyThenRelease=True,unicodeFileRoundTrip=True,packedCatalog=check['records'],
    skills=check['skills'],coverage=len(check['checks']),data=catalog.pin,
    structLayout=True,appContainerTested=False,modelRequests=0)))

