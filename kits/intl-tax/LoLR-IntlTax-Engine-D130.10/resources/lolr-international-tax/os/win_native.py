"""Windows launch and access control. No shell, external service, password or global ACL change.
Called by the trusted host for setup, and once per request to start a restricted worker.
All handles are process-local. The owner must stage the worker runtime on a local NTFS volume.
"""
import os,sys,ctypes as C,stat,subprocess
from pathlib import Path
from contextlib import contextmanager
D=C.c_uint32
P=C.c_void_p
W=C.c_wchar_p
Z=C.c_size_t
ref=C.byref
NAME='LoLR.InternationalTax.Worker.v1'
MODULE=Path(__file__).resolve().parents[1]

class Security(C.Structure):
    _fields_=[('length',D),('descriptor',P),('inherit',D)]
class Caps(C.Structure):
    _fields_=[('sid',P),('caps',P),('count',D),('reserved',D)]
class Startup(C.Structure):
    _fields_=[('cb',D),('reserved',W),('desktop',W),('title',W),
              ('metrics',D*7),('flags',D),('show',C.c_uint16),('bytes',C.c_uint16),('buf',P),
              ('input',P),('output',P),('error',P),('attrs',P)]
class Process(C.Structure):
    _fields_=[('process',P),('thread',P),('pid',D),('tid',D)]
class BasicLimit(C.Structure):
    _fields_=[('per_process',C.c_int64),('per_job',C.c_int64),('flags',D),('minWS',Z),
              ('maxWS',Z),('active',D),('affinity',Z),('priority',D),('schedule',D)]
class JobLimit(C.Structure):
    _fields_=[('basic',BasicLimit),('io',C.c_uint64*6),('memory',Z*4)]

def ensure(b):
    if not b:raise PermissionError('Windows policy')
def ok(value):
    if not value:raise C.WinError(C.get_last_error())
    return value
def api(lib,name,out,*args):
    fn=getattr(lib,name)
    fn.argtypes=list(args)
    fn.restype=out
    return fn

if sys.platform=='win32':
    k=C.WinDLL('kernel32',use_last_error=True)
    adv=C.WinDLL('advapi32',use_last_error=True)
    env=C.WinDLL('userenv',use_last_error=True)
    close=api(k,'CloseHandle',D,P)
    free=api(k,'LocalFree',P,P)
    me=api(k,'GetCurrentProcess',P)()

def sidstr(sid):
    ensure(sid)
    v=W()
    ok(api(adv,'ConvertSidToStringSidW',D,P,P)(sid,ref(v)))
    try:return v.value
    finally:free(C.cast(v,P))

@contextmanager
def package(create=False):
    sid=P()
    result=0x800700b7
    if create:
        result=api(env,'CreateAppContainerProfile',D,W,W,W,P,D,P)(NAME,NAME,'International tax local worker',None,0,ref(sid))
    if result==0x800700b7:
        result=api(env,'DeriveAppContainerSidFromAppContainerName',D,W,P)(NAME,ref(sid))
    ensure(result==0 and sid.value)
    try:yield sid
    finally:api(adv,'FreeSid',P,P)(sid)

def token_info(cls):
    token=P()
    ok(api(adv,'OpenProcessToken',D,P,D,P)(me,8,ref(token)))
    try:
        get=api(adv,'GetTokenInformation',D,P,D,P,D,P)
        n=D()
        get(token,cls,None,0,ref(n))
        ensure(0<n.value<=65536)
        b=C.create_string_buffer(n.value)
        ok(get(token,cls,b,n.value,ref(n)))
        return b
    finally:close(token)
def token_sid(cls):
    data=token_info(cls)
    return sidstr(P.from_buffer(data).value)

def enter():
    ensure(D.from_buffer(token_info(29)).value==1 and D.from_buffer(token_info(30)).value==0)
    with package() as sid:ensure(token_sid(31)==sidstr(sid))
    return 'AppContainer-no-capabilities'

def check_acl(path,user,app=None,access='host',handle=None):
    owner,acl,sd=P(),P(),P()
    if handle is None:
        error=api(adv,'GetNamedSecurityInfoW',D,W,D,D,P,P,P,P,P)(str(path),1,5,ref(owner),None,ref(acl),None,ref(sd))
    else:
        error=api(adv,'GetSecurityInfo',D,P,D,D,P,P,P,P,P)(handle,1,5,ref(owner),None,ref(acl),None,ref(sd))
    if error:raise C.WinError(error)
    try:
        ensure(acl.value and sidstr(owner)==user)
        count=C.c_uint16.from_address(acl.value+4).value
        allow={user,'S-1-5-18'}
        if access=='secret':allow.add('S-1-5-32-544')
        if app and access in ('branch','root'):allow.add(app)
        seen=set()
        for i in range(count):
            ptr=P()
            ok(api(adv,'GetAce',D,P,D,P)(acl,i,ref(ptr)))
            # Refuse null DACLs, unknown ACE types or extra readers. No inherited broad grants.
            ensure(C.c_ubyte.from_address(ptr.value).value==0)
            who=sidstr(ptr.value+8)
            ensure(who in allow)
            mask=D.from_address(ptr.value+4).value
            if who==app:
                maximum=0x1200a9 if access=='root' else 0x1301bf
                ensure((mask & ~maximum)==0)
            seen.add(who)
        ensure(user in seen and (access not in ('root','branch') or app in seen))
    finally:free(sd)

def checked_path(p,dir_required):
    ensure(p.is_absolute() and p.drive and len(p.drive)==2 and p.resolve()==p)
    for part in (p,*p.parents):
        st=part.lstat()
        ensure(not st.st_file_attributes & 0x400)
    st=p.lstat()
    ensure(stat.S_ISDIR(st.st_mode) if dir_required else stat.S_ISREG(st.st_mode) and st.st_nlink==1)

def create_dir(p,user,app,branch):
    # Root lists only. Worker may write below jobs and exports. New files inherit that ACL.
    grants='OICI;0x1301bf' if branch else ';0x1200a9'
    label='S:(ML;OICI;NW;;;LW)' if branch else ''
    sddl=f'O:{user}D:P(A;OICI;FA;;;{user})(A;OICI;FA;;;SY)(A;{grants};;;{app})'+label
    sd=P()
    ok(api(adv,'ConvertStringSecurityDescriptorToSecurityDescriptorW',D,W,D,P,P)(sddl,1,ref(sd),None))
    try:
        sa=Security(C.sizeof(Security),sd,0)
        if not api(k,'CreateDirectoryW',D,W,P)(str(p),ref(sa)) and C.get_last_error()!=183:
            raise C.WinError(C.get_last_error())
    finally:free(sd)

def prepare(state,app):
    ensure(C.sizeof(P)==8 and state.is_absolute() and len(state.drive)==2 and len(str(state))<=184)
    ensure(MODULE!=state and MODULE not in state.parents and state not in MODULE.parents)
    fs=C.create_unicode_buffer(32)
    ensure(api(k,'GetDriveTypeW',D,W)(state.anchor)==3)
    ok(api(k,'GetVolumeInformationW',D,W,P,D,P,P,P,P,D)(state.anchor,None,0,None,None,None,fs,len(fs)))
    ensure(fs.value=='NTFS')
    user=token_sid(1)
    state.parent.mkdir(parents=True,exist_ok=True)
    checked_path(state.parent,True)
    for p in (state,state/'jobs',state/'exports'):
        if not p.exists():create_dir(p,user,app,p!=state)
        checked_path(p,True)
        check_acl(p,user,app,'root' if p==state else 'branch')
    for p in (state/'jobs/lock',state/'jobs/receipts.jsonl',state/'local-events.jsonl'):
        if p.exists() or p.is_symlink():
            checked_path(p,False)
            check_acl(p,user,app,'host' if p.parent==state else 'branch')

def run(cmd,state,package_sid):
    # Only three pipe handles cross this boundary. A kill-on-close job ties child lifetime to Node.
    ensure(C.sizeof(Startup)==112 and C.sizeof(JobLimit)==144)
    job=ok(api(k,'CreateJobObjectW',P,P,W)(None,None))
    limit=JobLimit()
    limit.basic.flags=0x2000|0x8
    limit.basic.active=1
    ok(api(k,'SetInformationJobObject',D,P,D,P,D)(job,9,ref(limit),C.sizeof(limit)))
    size=Z()
    init=api(k,'InitializeProcThreadAttributeList',D,P,D,D,P)
    init(None,3,0,ref(size))
    attrs=C.create_string_buffer(size.value)
    ok(init(attrs,3,0,ref(size)))
    si=Startup()
    si.cb=C.sizeof(si)
    si.attrs=C.addressof(attrs)
    si.flags=0x100
    handles=(P*3)()
    for i,field in enumerate(('input','output','error')):
        h=api(k,'GetStdHandle',P,D)(0xfffffff6-i)
        dupe=P()
        ok(api(k,'DuplicateHandle',D,P,P,P,P,D,D,D)(me,h,me,ref(dupe),0,1,2))
        handles[i]=dupe.value
        setattr(si,field,dupe.value)
    caps=Caps(package_sid.value,None,0,0)
    jobs=(P*1)(job)
    update=api(k,'UpdateProcThreadAttribute',D,P,D,Z,P,Z,P,P)
    for key,val in ((0x20009,caps),(0x20002,handles),(0x2000d,jobs)):
        ok(update(attrs,0,key,ref(val),C.sizeof(val),None,None))
    info=Process()
    childenv={'SystemRoot':os.environ['SystemRoot'],'WINDIR':os.environ['SystemRoot'],
              'PATH':str(Path(os.environ['SystemRoot'])/'System32'),'HOME':str(state),'USERPROFILE':str(state)}
    block=C.create_unicode_buffer('\0'.join(f'{a}={b}' for a,b in sorted(childenv.items()))+'\0')
    create=api(k,'CreateProcessW',D,W,P,P,P,D,D,P,W,P,P)
    line=C.create_unicode_buffer(subprocess.list2cmdline(cmd))
    ok(create(cmd[0],line,None,None,1,0x08080400,block,str(MODULE),ref(si),ref(info)))
    api(k,'DeleteProcThreadAttributeList',None,P)(attrs)
    for h in handles:close(h)
    close(info.thread)
    try:
        ensure(api(k,'WaitForSingleObject',D,P,D)(info.process,210000)==0)
        code=D()
        ok(api(k,'GetExitCodeProcess',D,P,P)(info.process,ref(code)))
        return code.value
    finally:
        close(info.process)
        close(job)
def main(args):
    ensure(sys.flags.isolated and sys.dont_write_bytecode and sys.flags.utf8_mode and __debug__)
    if args==['sid']:
        with package() as sid:print(sidstr(sid))
        return 0
    if len(args)==2 and args[0]=='prepare':
        with package(True) as sid:prepare(Path(args[1]),sidstr(sid))
        print('READY')
        return 0
    ensure(args[0]=='run' and Path(args[1])==MODULE/'service/worker.py' and args[3]=='local')
    ensure(args[4:] in ([],['--probe'],['--check-lock']))
    with package() as sid:
        prepare(Path(args[2]),sidstr(sid))
        return run([sys.executable,'-IBS','-X','utf8',*args[1:]],Path(args[2]),sid)
if __name__=='__main__':
    try:sys.exit(main(sys.argv[1:]))
    except Exception as e:
        print('WINDOWS_NATIVE_API_MISSING' if isinstance(e,AttributeError) else 'WINDOWS_POLICY_FAILURE',type(e).__name__,getattr(e,'winerror',0),file=sys.stderr)
        sys.exit(1)

