"""Load the single approved core for a restricted DSH process."""
import sys,platform,os,json
from pathlib import Path
from importlib.machinery import ExtensionFileLoader
from importlib.util import spec_from_file_location,module_from_spec
BASE=Path(__file__).resolve().parents[1]
def start():
    if sys.version_info[:2]!=(3,12) or not (sys.flags.isolated and sys.flags.no_site and sys.dont_write_bytecode and __debug__):
        raise ValueError("unsupported runtime")
    arch={'arm64':'arm64','aarch64':'arm64','amd64':'x64','x86_64':'x64'}[platform.machine().lower()]
    path=BASE/'native'/(sys.platform+'-'+arch)/('kernel.pyd' if sys.platform=='win32' else 'kernel.so')
    if not path.is_file() or path.is_symlink() or path.resolve()!=path:
        raise ValueError('native')
    sys.path.insert(0,str(BASE/'os'))
    spec=spec_from_file_location('_local',str(path),loader=ExtensionFileLoader('_local',str(path)))
    kernel=module_from_spec(spec)
    spec.loader.exec_module(kernel)
    kernel.run()
if __name__=="__main__":
    try:start()
    except BlockingIOError:
        print('{"type":"error","code":"STATE_BUSY"}')
    except Exception:
        print('{"type":"error","code":"WORKER_FAILURE"}')
        sys.exit(1)

