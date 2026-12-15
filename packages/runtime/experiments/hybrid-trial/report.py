"""Recompute cost and transfer score summaries without dependencies."""
from pathlib import Path
import json
from statistics import mean
from difflib import SequenceMatcher
import sys

base=Path(__file__).parent
arms=['h1','h2','d1','d2']
phases=['initial','change','transfer','reuse']
usage=json.loads((base/'receipts/usage.json').read_text())
assert len({(r['model'],r['effort']) for turns in usage.values() for r in turns})==1

def sources(phase,a):
    p=base/'submissions'/phase/a
    return {f.name:f.read_bytes() for f in p.iterdir() if f.name!='tools.json'}

def measure(phase,a):
    if phase=='transfer':return {}
    u=usage['r'+a][0] if phase=='reuse' else usage[a][phases.index(phase)]
    assert u['input_tokens']>=u['cached_input_tokens']>=0
    assert u['total_tokens']==u['input_tokens']+u['output_tokens']
    now=sources(phase,a)
    old={} if phase=='initial' else sources('initial' if phase=='change' else 'change',a)
    total=sum(map(len,now.values()))
    kept=0
    for key,v in now.items():
        lines=v.splitlines(True)
        matches=SequenceMatcher(None,old.get(key,b'').splitlines(True),lines,autojunk=False)
        for _,i,n in matches.get_matching_blocks():kept+=sum(map(len,lines[i:i+n]))
    return {**u,'fresh':u['total_tokens']-u['cached_input_tokens'],'bytes':total,'kept_bytes':kept}

def score(rows):
    return {'ok':sum(x['correct'] for x in rows),'n':len(rows),
            'wrong':sum(x['wrong'] for x in rows),'unsafe':sum(x['unsafe'] for x in rows),
            'reads':sum(len(x['calls']) for x in rows)}

def record(p,a):
    rows=[json.loads(x) for x in (base/f'receipts/{p}-{a}.ndjson').read_text().splitlines()]
    assert len(rows)==(140 if p in ['transfer','reuse'] else 104)
    assert len(set(x['id'] for x in rows))==len(rows)
    groups={'original':[x for x in rows if not x['held'] and not x['extra']],
            'held':[x for x in rows if x['held'] and not x['extra']],
            'new':[x for x in rows if x['extra']]}
    assert len(groups['original'])==104
    return dict(total=score(rows),**{k:score(v) for k,v in groups.items()},**measure(p,a))

data={p:{a:record(p,a) for a in arms} for p in phases}
if __name__=='__main__':
    if '--json' in sys.argv:
        print(json.dumps(data,indent=2))
        sys.exit()
    for p,stats in data.items():
        for a,r in stats.items():
            print(p,a,r['total'],'held',r['held']['ok'],'new',r['new']['ok'])
    stages=['initial','change','reuse']
    for group in [[p] for p in stages]+[stages]:
        for k in ['total_tokens','cached_input_tokens','fresh','output_tokens','ms']:
            def avg(pair):
                return mean(sum(data[p][a][k] for p in group) for a in pair)
            h=avg(arms[:2])
            d=avg(arms[2:])
            print('+'.join(group),k,h,d,round((1-h/d)*100,1))
