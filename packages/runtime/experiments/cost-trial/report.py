"""Recompute descriptive token, diff and correctness counts from saved receipts."""
from pathlib import Path
from difflib import SequenceMatcher
import json
import statistics

base=Path(__file__).resolve().parent
usage=json.loads((base/'receipts/usage.json').read_text())
arms=['m1','m2','d1','d2']
phases=['initial','change','extension']
assert set(usage)==set(arms)
assert len({(r['model'],r['effort']) for turns in usage.values() for r in turns})==1

def source(phase,arm):
    root=base/'submissions'/phase/arm
    return {p.name:p.read_bytes() for p in root.iterdir() if p.name not in ('tools.json','manifest.json')}

def edits(prev,now):
    added=removed=0
    for key in prev.keys()|now.keys():
        a=prev.get(key,b'').splitlines()
        b=now.get(key,b'').splitlines()
        for op,l,r,s,t in SequenceMatcher(None,a,b,autojunk=False).get_opcodes():
            if op!='equal':
                added+=t-s
                removed+=r-l
    return added,removed

def score(rows):
    return dict(ok=sum(r['correct'] for r in rows),cases=len(rows),
        reads=sum(len(r['calls']) for r in rows),wrong=sum(r['wrong'] for r in rows),
        unsafe=sum(r['unsafe'] for r in rows),refusedPositive=sum(
          r['kind']=='positive' and not r['observed'].get('rows') for r in rows))

def record(i,phase,arm):
    u=usage[arm][i]
    assert 0<=u['cached_input_tokens']<=u['input_tokens']
    assert u['input_tokens']+u['output_tokens']==u['total_tokens']
    before=source(phases[i-1],arm) if i else {}
    now=source(phase,arm)
    add,remove=edits(before,now)
    file=base/'submissions'/phase/arm/'manifest.json'
    rows=[json.loads(line) for line in (base/'receipts'/f'{phase}-{arm}.ndjson').read_text().splitlines()]
    core=[r for r in rows if not r['extra']]
    stretch=[r for r in rows if r['extra']]
    assert len(core)==104 and len(stretch)==(8 if i==2 else 0)
    return dict(**u,uncached_plus_output=u['total_tokens']-u['cached_input_tokens'],
        source_bytes=sum(map(len,now.values())),lines_added=add,lines_removed=remove,
        manifest_bytes=file.stat().st_size if file.exists() else 0,
        core=score(core),extension=score(stretch))

measures={phase:{arm:record(i,phase,arm) for arm in arms} for i,phase in enumerate(phases)}
if __name__=='__main__':
    for phase,results in measures.items():
        for arm,d in results.items():print(phase,arm,json.dumps(d))
    for limit in [1,2,3]:
        for k in ['total_tokens','cached_input_tokens','uncached_plus_output','output_tokens','ms']:
            def mean(group):
                return statistics.mean(sum(measures[p][a][k] for p in phases[:limit]) for a in group)
            m=mean(arms[:2])
            d=mean(arms[2:])
            print('through',phases[limit-1],k,m,d,round((1-m/d)*100,1))
    # Preserve first parallel failures separately from controlled serial replay.
    for a in arms:
        first=(base/'receipts/parallel'/f'change-{a}.ndjson').read_text().splitlines()
        assert len(first)==104
        print('original migration',a,score([json.loads(r) for r in first]))
