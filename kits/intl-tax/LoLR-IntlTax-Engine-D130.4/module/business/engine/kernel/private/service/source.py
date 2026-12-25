"""Reference records issued by a separate catalog process. No network, retrieval vectors, or case labels."""
from core.catalog import fingerprint as h
from consulting.intake import compile_rules
from copy import deepcopy

def require(ok,why):
    if not ok:raise ValueError(why)

def registry(pack,texts):
    """Build an *experimental* review copy. Production must supply independent trust and revocations."""
    compile_rules(pack)
    internal={}
    for row in texts:
        require(type(row)is dict and set(row)=={'version','option','clause','main','limit','value'},'source row')
        key=row['version'],row['option']
        require(key not in internal and all(type(row[k])is str and 0<len(row[k].strip())<=300 and row[k].isprintable() for k in ('main','clause','value')),'text')
        require(row['limit'] is None or type(row['limit'])is str and row['limit'].strip() and len(row['limit'])<=300 and row['limit'].isprintable(),'limit')
        internal[key]=row
    catalog=[];records=[]
    for p in pack['policies']:
        idx={k:p[k]for k in ('version','start','end','ref')}
        idx['pins']={};loc=set()
        for o,r in p['routes'].items():
            item=internal.pop((p['version'],o))
            require(item['clause']not in loc and (item['limit']is not None)==bool(r['bar']),'scope of exception')
            loc.add(item['clause'])
            parts={'main':'allow','value':'serves'}
            if r['bar']:parts['limit']='bar'
            refs={}
            for k,z in parts.items():
                rec=dict(key=pack['key'],scope=pack['scope'],option=o,version=p['version'],start=p['start'],end=p['end'],
                    ref=p['ref'],clause=item['clause'],part=k,excerpt=item[k],interpretation=h(r[z]))
                records.append(rec);refs[k]=h(rec)
            idx['pins'][o]=dict(clause=item['clause'],parts=refs)
        catalog.append(idx)
    require(not internal,'unused source')
    manifest=dict(key=pack['key'],scope=pack['scope'],package=h(pack),editions=catalog)
    return manifest,records

class Archive:
    def __init__(self,manifest,pin,records):
        require(h(manifest)==pin,'untrusted manifest')
        self.manifest=deepcopy(manifest)
        self.pin=pin
        self.lookup={}
        for r in records:
            k=tuple(r[x]for x in ('key','scope','version','option','part'))
            self.lookup.setdefault(k,{})[h(r)]=deepcopy(r)
    def at(self,pack,turn):
        m=self.manifest
        require(h(m)==self.pin and m['package']==h(pack) and m['scope']==pack['scope'] and m['key']==pack['key'],'wrong edition')
        rows=[x for x in m['editions']if x['start']<=turn['at']<=x['end']]
        return rows[0] if len(rows)==1 else None
    def scan(self,pack,turn,index=None,repair=True):
        version=self.at(pack,turn)
        if not turn['permit'] or not version:return {},[],[]
        out={};gaps=[];recovered=[]
        for o in sorted(turn['permit']):
            out[o]={}
            for role,expected in sorted(version['pins'][o]['parts'].items()):
                key=(pack['key'],pack['scope'],version['version'],o,role)
                candidates=self.lookup.get(key,{})
                visible=candidates if index is None else {k:v for k,v in candidates.items() if k in index}
                if not visible and repair and candidates:recovered.append([o,role])
                # Conflicting snapshots of the same fragment must be reviewed, even if only one was retrieved.
                if not candidates or not visible and not repair:
                    gaps.append([o,role,'not_retrieved'if candidates else'missing']);continue
                if len(candidates)!=1:
                    gaps.append([o,role,'conflict']);continue
                if expected not in candidates or h(candidates[expected])!=expected:
                    gaps.append([o,role,'changed']);continue
                out[o][role]=candidates[expected]
        return out,gaps,recovered
