"""Verify or stage only LoLR domain resources. No desktop build, SDK download, profile write or inference."""
import argparse,collections,hashlib,json,os,platform,shutil,sys,tempfile,zipfile
from pathlib import Path
ROOT=Path(__file__).resolve().parent.parent
BLOB='1bbe6ef24b43fb1b7ddc00474b00d132035480ab7d2eae722a9856c1eec9eb7a'
BOOK='28b6e82475fcd6c7546612c6b299120f54667df30a63deda23e3a35461e1a6f9'
sha=lambda b:hashlib.sha256(b).hexdigest()
read=lambda p:json.loads(p.read_bytes())
def need(test,reason):
    if not test: raise ValueError(reason)
def plain(p):
    return not p.is_symlink() and not (getattr(p.lstat(),'st_file_attributes',0)&0x400)
def inventory(root):
    need(root.is_dir() and plain(root),'invalid tree')
    out={}
    for path in sorted(root.rglob('*')):
        name=path.relative_to(root).as_posix()
        need(plain(path),'symlink/reparse '+name)
        if path.is_dir(): continue
        if path.name=='.DS_Store': continue
        need(path.is_file(),'nonregular file '+name)
        out[name]=sha(path.read_bytes())
    return out
def compare(actual,expected):
    errors=[n for n in sorted(set(actual)|set(expected)) if actual.get(n)!=expected.get(n)]
    need(not errors, 'inventory mismatch '+str(errors[:4]))
def validate(root,expected):
    files=inventory(root)
    compare(files,expected)
    need(files['baseline.json']=='2f750843ab37a277081482043b1a819e3e3fef7f54ef4fbb046a18299d6daede','frozen manifest mismatch')
    release=read(root/'release.json')
    need(release['base']=='D129.2' and release['build']=='D130.4','wrong adapter')
    compare({k:v for k,v in files.items() if k!='release.json'},release['files'])
    orig=read(root/'baseline.json')['originalFiles']
    migrated=read(root/'baseline.json')['migratedFiles']
    need(len(migrated)==3 and all(files.get(k)==v for k,v in migrated.items()),'adapter migration mismatch')
    need(not (set(orig)&set(migrated)) and len(orig)==58 and all(files.get(k)==v for k,v in orig.items()),'frozen source mismatch')
    need(files['business/engine.bin']==BLOB==read(root/'business/stamp.json')['data'],'engine pin')
    book=read(root/'business/official.json')
    need(files['business/official.json']==BOOK and book['base']==BLOB and book['practiceBuild']['issued'] is False,'official reference mismatch')
    amap=read(ROOT/'docs/asset-map.json')
    with zipfile.ZipFile(root/'business/engine.bin')as z:
        names=set(z.namelist())
        need(len(names)==len(z.namelist())==185 and z.testzip() is None,'inner archive')
        need(all(not Path(n).is_absolute() and '..' not in Path(n).parts and '\\' not in n for n in names),'archive paths')
        need(all(not n.endswith(('.asar','.gguf','.safetensors','.app','.dmg','.exe')) and '/node_modules/' not in n for n in names),'unexpected binary or dependencies')
        d=json.loads(z.read('engine/operator/desk.json'))
        cat=json.loads(z.read('engine/operator/domain/receipt.json'))
        need(cat['signed']==0 and d['signed'] is False and d['issued'] is False,'issuance')
        for f in ['agents.json','role.txt','integration.txt','preset.json','method-cards.json','capabilities.json','rsi-review.mjs.txt','tool-definitions.json']:
            need(bool(z.read('engine/operator/domain/'+f).strip()),'missing '+f)
        need(len(d['topics'])==145 and len(d['routes'])==16 and len(d['methods'])==20,'directory')
        need(set(d['routes'])=={a['id']for a in amap['scenarios']},'scenario registry')
        need(len(amap['skills'])==21 and {a['path']+'SKILL.md'for a in amap['skills']}=={n for n in names if n.endswith('/SKILL.md')},'skill folders')
        need({n.split('/')[1]for n in names if n.startswith('originals/')}==set(amap['originals'])and len(amap['originals'])==13,'originals')
        formats=collections.Counter()
        for k in amap['originals']:
            b=z.read('originals/'+k)
            need(sha(b)==k,'original digest')
            formats['pdf' if b.startswith(b'%PDF-') else 'html' if b.lower().startswith(b'<!doctype html') else 'other']+=1
        need(formats=={'pdf':1,'html':12},'original formats')
        unique=set()
        for item in amap['skills']:
            folder=item['path']
            text=z.read(folder+'SKILL.md')
            rows=json.loads(z.read(folder+'references/facts.json'))
            need(sha(text)==item['digest']and len(rows)==item['cards'],'skill hash')
            if item['routable']:
                m=d['methods'][item['id']]
                need(m['digest']==sha(text) and text.decode()==m['text'],'routed skill')
            else:
                need(item['id'] not in d['methods'] and not rows,'inactive skill')
            for row in rows:
                k=row['id'];e=d['assets'][k]
                need(k not in unique and row==e['raw'] and item['id']==e['owner'] and e['digest']==sha(json.dumps(row,sort_keys=True,ensure_ascii=False,separators=(',',':'),allow_nan=False).encode()),'fact binding')
                unique.add(k)
        need(unique==set(d['assets']) and len(unique)==207,'record count')
        need(collections.Counter(e['group'] for e in d['assets'].values())==cat['groups'],'groups')
    digest=files['service/intl.pack']
    need((root/'service/packpin.py').read_text(encoding='utf-8').strip()=="PIN='"+digest+"'",'extension hash')
    with zipfile.ZipFile(root/'service/intl.pack') as ext:
        need(len(set(ext.namelist()))==len(ext.namelist())==16 and ext.testzip() is None,'extension format')
        refs=json.loads(ext.read('sources.json'));rules=json.loads(ext.read('rules.json'))
        plans=[json.loads(ext.read(n)) for n in ext.namelist() if n.endswith('/plan.json')]
        need(len(plans)==7 and len(rules)==5 and len(refs)==38,'extension counts')
        for plan in plans:
            need(set(plan['refs'])<=set(refs) and set(plan['rules'])<=set(rules) and ext.read('skills/'+plan['id']+'/SKILL.md'),'plan metadata')
        need(set(refs)==set.union(*(set(p['refs']) for p in plans)) and all(set(r['sources'])<=set(refs) for r in rules.values()),'coverage')
    return dict(extension=dict(scenarios=len(plans),official=len(refs),policies=len(rules),digest=digest),base=release['base'],build=release['build'],moduleFiles=len(files),unchangedBusinessFiles=sum(k.startswith('business/') for k in orig),
        unchangedBaselineFiles=len(orig),migratedBusinessCodeFiles=len(migrated),businessFiles=len(orig)+len(migrated),engineSHA256=BLOB,officialSHA256=BOOK,groups=cat['groups'],records=len(unique),skills=21,
        routable=20,topics=145,scenarios=16,originals=13,originalFormats=formats,issued=0,referenceCutoffExclusive=book['until'],hostIncluded=False)
def main():
    need(sys.flags.isolated and sys.dont_write_bytecode and __debug__ and sys.version_info>=(3,9),'run python3 -IB tools/pack.py')
    p=argparse.ArgumentParser(description=__doc__)
    cmds=p.add_subparsers(dest='command',required=True)
    cmds.add_parser('verify',help='read-only validation of distribution')
    cmds.add_parser('stage',help='copy only the runtime to a new directory').add_argument('--out',required=True)
    cmds.add_parser('check-stage',help='validate staged resources').add_argument('--input',required=True)
    args=p.parse_args()
    source=inventory(ROOT); source.pop('MANIFEST.json')
    compare(source,read(ROOT/'MANIFEST.json')['files'])
    expected={n[7:]:h for n,h in source.items() if n.startswith('module/')}
    state=validate(ROOT/'module',expected)
    if args.command=='stage':
        path=Path(args.out).expanduser()
        need(not path.is_symlink(),'destination symlink')
        path=path.resolve()
        need(not path.exists()and path!=ROOT and ROOT not in path.parents,'use a new path outside this kit')
        path.parent.mkdir(parents=True,exist_ok=True)
        with tempfile.TemporaryDirectory(dir=path.parent,prefix='.intl-') as tmp:
            temp=Path(tmp)/'module'
            for n in expected:
                to=temp/n
                to.parent.mkdir(parents=True,exist_ok=True)
                shutil.copyfile(ROOT/'module'/n,to)
            validate(temp,expected)
            need(not path.exists() and not path.is_symlink(),'destination exists')
            os.rename(temp,path)
    if args.command=='check-stage':state=validate(Path(args.input).expanduser().absolute(),expected)
    print(json.dumps(dict(result='PASS',operation=args.command,verifiedKitFiles=len(source),modelRequests=0,**state),indent=2))
if __name__=='__main__':
    try:main()
    except Exception as e:
        print('FAIL',str(e),file=sys.stderr)
        sys.exit(1)
