"""Load the actual business resources in the service. Return only aggregate, unsigned counts."""
import hashlib,json
from collections import Counter
def need(ok):
    if not ok:raise ValueError("domain content mismatch")
def stamp(obj):
    return hashlib.sha256(json.dumps(obj,sort_keys=True,ensure_ascii=False,separators=(',',':'),allow_nan=False).encode()).hexdigest()
def trace(domain,view,index,docs):
    load=lambda name:json.loads((domain/name).read_bytes())
    need(len(docs)==load('receipt.json')['originals'] and not view['issued'] and not view['qualified'])
    methods=view['methods']
    need(methods and all((domain/f).read_text().strip() for f in ['role.txt','integration.txt']))
    topics=list(dict.fromkeys(view['primary']+view['selected']))
    wanted={k for t in topics for k in index['topics'][t]['records']}
    need(set(view['records'])==wanted)
    seen=set()
    for k,digest in methods.items():
        method=index['methods'][k];folder=domain/'skills'/method['folder']
        text=(folder/'SKILL.md').read_bytes()
        need(text==method['text'].encode() and hashlib.sha256(text).hexdigest()==digest)
        for row in json.loads((folder/'references/facts.json').read_bytes()):
            key=row['id']
            if key not in wanted:continue
            entry=index['assets'][key]
            need(entry['owner']==k and key not in seen and entry['digest']==stamp(row) and entry['raw']==row)
            seen.add(key)
    need(seen==wanted)
    groups=Counter(index['assets'][k]['group'] for k in wanted)
    return dict(topics=len(topics),methods=len(methods),records=len(wanted),facts=groups['statutory_facts'],
                practice=groups['expert_playbooks'],examples=groups['case_index'],issued=False)
