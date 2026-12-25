"""A one-byte Win32 range lock. Report ERROR_LOCK_VIOLATION separately from ACL/I/O errors."""
import ctypes as C, errno, msvcrt
LOCK_SH=1
LOCK_EX=2
LOCK_NB=4
LOCK_UN=8
P=C.c_void_p
D=C.c_uint32
class Overlapped(C.Structure):
    _fields_=[('internal',P),('high',P),('offset',D),('offset_high',D),('event',P)]
kernel=C.WinDLL('kernel32',use_last_error=True)
lock=kernel.LockFileEx
lock.argtypes=[P,D,D,D,D,P]
lock.restype=D
unlock=kernel.UnlockFileEx
unlock.argtypes=[P,D,D,D,P]
unlock.restype=D
def flock(file,mode):
    fd=file if isinstance(file,int) else file.fileno()
    handle=msvcrt.get_osfhandle(fd)
    block=Overlapped()
    if mode==LOCK_UN:
        ok=unlock(handle,0,1,0,C.byref(block))
    elif mode in (LOCK_SH,LOCK_EX,LOCK_SH|LOCK_NB,LOCK_EX|LOCK_NB):
        flags=(2 if mode & LOCK_EX else 0)|(1 if mode & LOCK_NB else 0)
        ok=lock(handle,flags,0,1,0,C.byref(block))
    else:raise ValueError('unknown mode')
    if not ok:
        code=C.get_last_error()
        if mode!=LOCK_UN and code==33:raise BlockingIOError(errno.EAGAIN,'lock held')
        raise C.WinError(code)

