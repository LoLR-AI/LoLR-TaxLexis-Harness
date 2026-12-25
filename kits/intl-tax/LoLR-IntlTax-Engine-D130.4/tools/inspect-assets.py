"""Write an internal audit view. The DSH runtime never reads this copy."""
import argparse,sys,os,json,zipfile,hashlib,tempfile
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
import pack
os.umask(0o077)
parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('--out',required=True)
args=parser.parse_args()
root=pack.ROOT
pack.need(sys.flags.isolated and sys.dont_write_bytecode and __debug__,'python3 -IB required')
src=root/'module'
m=pack.read(root/'MANIFEST.json')['files']
files=pack.inventory(root);files.pop('MANIFEST.json')
pack.compare(files,m)
pack.validate(src,{n[7:]:h for n,h in m.items() if n.startswith('module/')})
out=Path(args.out).expanduser()
pack.need(not out.is_symlink(),'unexpected output symlink')
out=out.resolve()
pack.need(not out.exists() and out!=root and root not in out.parents,'use a new output directory outside the kit')
out.parent.mkdir(parents=True,exist_ok=True)
with tempfile.TemporaryDirectory(dir=out.parent) as t:
    temp=Path(t)/'audit'
    inventory={}
    def save(n,b):
        p=temp/n
        pack.need(temp in p.resolve().parents and not p.exists(),'unsafe entry')
        p.parent.mkdir(mode=0o700,parents=True,exist_ok=True)
        p.write_bytes(b)
        inventory[n]=pack.sha(b)
    with zipfile.ZipFile(src/'business/engine.bin') as z:
        for n in z.namelist():
            if n.startswith(('engine/operator/domain/','engine/kernel/private/rules/')) and n.endswith(('.md','.txt','.json')):
                save(n,z.read(n))
            elif n in ('engine/operator/origins.json','engine/operator/desk.json','archive/withdrawn.json'):
                save(n,z.read(n))
            elif n.startswith('originals/'):
                b=z.read(n)
                # Inert file name for archived web pages. Never render active content in the app.
                save(n+('.pdf' if b.startswith(b'%PDF-') else '.html.txt'),b)
    save('official.json',(src/'business/official.json').read_bytes())
    (temp/'AUDIT.json').write_text(json.dumps(dict(issued=False,reviewOnly=True,engine=pack.BLOB,files=inventory),indent=2)+'\n',encoding='utf8')
    pack.need(not out.exists() and not out.is_symlink(),'destination not empty')
    os.rename(temp,out)
print(json.dumps(dict(result='PASS',reviewOnly=True,files=len(inventory),skills=len(list(out.rglob('SKILL.md'))),references=len(list(out.rglob('facts.json'))),originals=len(list((out/'originals').iterdir())))))
