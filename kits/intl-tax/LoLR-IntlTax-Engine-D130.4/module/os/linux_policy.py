"""Linux-only, 64-bit arm64/x86_64. Reduce privileges before importing the domain."""
import ctypes as C, errno, os, platform, sys
from pathlib import Path

libc = C.CDLL(None, use_errno=True)
libc.syscall.restype = C.c_long
def ok(value):
    if value < 0:
        n = C.get_errno()
        raise OSError(n, os.strerror(n))
    return value

class PathRule(C.Structure):
    _pack_ = 1
    _fields_ = [('allowed_access', C.c_uint64), ('parent_fd', C.c_int32)]
class Filter(C.Structure):
    _fields_ = [('code', C.c_ushort), ('yes', C.c_ubyte), ('no', C.c_ubyte), ('k', C.c_uint32)]
class Program(C.Structure):
    _fields_ = [('len',C.c_ushort),('filter', C.POINTER(Filter))]

def restrict(base, state):
    if C.sizeof(C.c_void_p)!=8 or sys.byteorder!='little':
        raise OSError('unsupported architecture')
    # Audit architecture and native syscall numbers. No pre-opened sockets or io_uring.
    # Deny sockets, exec, fork/clone, tracing and io_uring. Reject x32 ABI aliases.
    arch, denied = {
        'aarch64': (0xc00000b7, (198,199,203,200,201,202,206,211,269,221,281,220,117,270,271)),
        'x86_64': (0xc000003e, (41,53,42,49,50,43,44,46,307,59,322,56,57,58,101,310,311))
    }[platform.machine()]
    ok(libc.prctl(38,1,0,0,0)) # PR_SET_NO_NEW_PRIVS
    abi = ok(libc.syscall(444,0,0,1))
    if abi < 3:
        raise OSError('Landlock ABI 3 required')
    rights = C.c_uint64((1<<15)-1) # EXECUTE through TRUNCATE
    rules = ok(libc.syscall(444,C.byref(rights),C.sizeof(rights),0))
    def grant(p, bits):
        fd = os.open(p,os.O_PATH|os.O_CLOEXEC)
        try:
            path_rule = PathRule(bits,fd)
            ok(libc.syscall(445,rules,1,C.byref(path_rule),0))
        finally:
            os.close(fd)
    read=(1<<2)|(1<<3)
    write=(1<<1)|(1<<8)|(1<<14)
    try:
        folders = {base.resolve(), state.resolve()}
        for path in [*sys.path, '/usr/share/zoneinfo','/usr/lib','/lib','/lib64','/usr/lib64','/usr/share/locale']:
            p = Path(path)
            if p.is_absolute() and p.is_dir() and p.resolve()!=Path('/'):
                folders.add(p.resolve())
        for path in sorted(folders):
            grant(path, read)
        for f in ['/etc/localtime','/etc/ld.so.cache','/dev/urandom','/etc/timezone']:
            if Path(f).exists(): grant(f,1<<2)
        for d in ('exports','jobs'):
            grant(state/d,read|write)
        ok(libc.syscall(446,rules,0))
    finally:
        os.close(rules)
    code=[Filter(0x20,0,0,4),Filter(0x15,1,0,arch),Filter(0x06,0,0,0x80000000),
          Filter(0x20,0,0,0),Filter(0x35,0,1,0x40000000),Filter(0x06,0,0,0x50000|errno.EPERM)]
    for nr in (*denied,425,426,427,435,438):
        code.extend([Filter(0x15,0,1,nr),Filter(0x06,0,0,0x50000|errno.EPERM)])
    code.append(Filter(0x06,0,0,0x7fff0000))
    data=(Filter*len(code))(*code)
    program=Program(len(code),data)
    ok(libc.prctl(22,2,C.byref(program),0,0)) # PR_SET_SECCOMP / FILTER
    return 'landlock-abi-'+str(abi)+'+seccomp'

