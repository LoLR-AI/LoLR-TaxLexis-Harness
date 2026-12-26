"""OS boundary shared by every scenario. No business data or routing rules here."""
import contextlib, errno, os, socket, stat, sys
from pathlib import Path
WIN = sys.platform=='win32'
BASE=Path(__file__).resolve().parents[1]

def regular(p):
    st = p.lstat()
    if (not stat.S_ISREG(st.st_mode) or st.st_nlink!=1 or
        getattr(st,'st_file_attributes',0)&0x400 or p!=p.resolve()):
        raise PermissionError('untrusted file')
    if not WIN and (st.st_uid!=os.getuid() or st.st_mode&0o077):
        raise PermissionError('not private')

def validate(state):
    if (not sys.flags.isolated or not sys.dont_write_bytecode or not __debug__ or
        not sys.flags.utf8_mode or sys.version_info<(3,11) or sys.maxsize<2**32):
        raise RuntimeError('runtime')
    if (not state.is_absolute() or state!=state.resolve() or state==BASE or
        BASE in state.parents or state in BASE.parents):raise PermissionError('path')
    for p in (state,state/'jobs',state/'exports'):
        st=p.lstat()
        if not stat.S_ISDIR(st.st_mode) or getattr(st,'st_file_attributes',0)&0x400:
            raise PermissionError('directory')
        if not WIN and (st.st_uid!=os.getuid() or st.st_mode&0o077):raise PermissionError('privacy')
    for p in [state/'jobs/lock',state/'jobs/receipts.jsonl']:
        if p.exists() or p.is_symlink():regular(p)

def guard(event,args):
    if event in ('socket.__new__','socket.getaddrinfo','socket.gethostbyname','subprocess.Popen',
                 'os.system','os.spawn','os.fork','os.exec','os.posix_spawn'):
        raise PermissionError('offline worker')
    if event=='open':
        path,_,flags=args
        if not isinstance(path,int) and flags&(os.O_WRONLY|os.O_RDWR|os.O_TRUNC|os.O_CREAT|os.O_APPEND):
            p=Path(os.fsdecode(path))
            if not p.is_absolute() or p.parent not in (_state/'jobs',_state/'exports') or p.resolve()!=p:
                raise PermissionError('outside work folders')
            if p.exists():regular(p)

def prepare(state):
    global _state
    os.umask(0o077)
    _state=state
    if WIN:
        import win_native
        policy=win_native.enter()
        # reader imports fcntl at module import time. Its legacy office CLI is never run.
        # Limit compatibility to this worker, no changes to the installed interpreter.
        import win_lock
        sys.modules['fcntl']=win_lock
    elif sys.platform=='linux':
        validate(state)
        import linux_policy
        policy=linux_policy.restrict(BASE,state)
    elif sys.platform=='darwin':
        policy='sandbox-exec'
    else:raise OSError('unsupported')
    validate(state)
    # Before adding the common audit hook, verify the native restriction. Never send packets.
    if not WIN:
        try:
            s=socket.socket(socket.AF_INET,socket.SOCK_STREAM)
        except PermissionError:
            pass
        else:
            # macOS may allow an unconnected socket. Confirm that binding loopback is forbidden.
            with contextlib.closing(s):
                try:s.bind(('127.0.0.1',0))
                except PermissionError:pass
                else:raise PermissionError('network isolation missing')
    # The host can write here, the worker may only write inside jobs/ and exports/.
    dest=state/('.policy-check-'+os.urandom(10).hex())
    try:
        fd=os.open(dest,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
    except PermissionError:pass
    else:
        os.close(fd)
        dest.unlink()
        raise PermissionError('write isolation missing')
    sys.addaudithook(guard)
    return policy

@contextlib.contextmanager
def transaction(state):
    import fcntl
    p=state/'jobs/lock'
    with p.open('a+b') as handle:
        regular(p)
        try:fcntl.flock(handle.fileno(),fcntl.LOCK_EX|fcntl.LOCK_NB)
        except OSError as e:
            if e.errno in (errno.EACCES,errno.EAGAIN,errno.EDEADLK):raise BlockingIOError() from e
            raise
        try:
            validate(state)
            yield
        finally:
            fcntl.flock(handle.fileno(),fcntl.LOCK_UN)

def make_local(broker,root):
    # Frozen D129.2 uses a Finder-only export hint. Replace just its location
    # before the broker computes the final response and receipt digests.
    class Local(broker.Local):
        def save(self,*args):
            info=super().save(*args)
            if info.get('trace',{}).get('sha256'):
                info['lines']=[info['lines'][0],'可在此工作区的 exports 目录中打开文件。','未对外发送。']
            return info
    return Local(root)
