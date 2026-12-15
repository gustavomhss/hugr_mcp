"""Summarize persisted outcomes and native author effort. No model reruns."""
import json, statistics
from pathlib import Path
from collections import Counter
from itertools import product

R=Path('receipts')
domains='abc'
usage=json.loads((R/'usage.json').read_text())
expected={s+m+d for s,m,d in product('pir','ht',domains)}
expected.update('u'+m+d+i for m,d,i in product('ht',domains,'1234'))
assert set(usage)==expected
for k,vs in usage.items():
    assert len(vs)==1 and vs[0]['model']=='gpt-6.3-astra' and vs[0]['effort']=='high'
    v=vs[0]
    assert v['input_tokens']+v['output_tokens']==v['total_tokens']
    v['uncached']=v['total_tokens']-v['cached_input_tokens']
    v['seconds']=v['ms']/1000
    who=k[1:3]
    files={'p':['contract']+(['adapter'] if k[1]=='t' else []),'i':['first'],'r':['extra'],'u':['decision'+k[-1]]}
    v['bytes']=sum(Path(who,f+'.ts').stat().st_size for f in files[k[0]])

def summary(keys,n):
    return [round(sum(usage[k][0][field] for k in keys)/n,2)
            for field in ['seconds','output_tokens','uncached','total_tokens','bytes']]

def effort(m):
    keys=[k for k in usage if k[1]==m]
    print('per author or domain: seconds, output, uncached, all tokens, bytes')
    for s in ['p','i','r','u','pir','piru']:
        print(m,s,summary([k for k in keys if k[0] in s],12 if s=='u' else 3))
    print('consumer median seconds',statistics.median(usage[k][0]['seconds'] for k in keys if k.startswith('u')))
    for d in domains:
        print(m+d,summary([k for k in keys if k[2]==d],1))
    for i in range(1,5):
        ks=[k for k in keys if k[0]!='u' or int(k[3])<=i]
        print(i,'per consumer',summary(ks,3*i))

def receipts(stage,arm):
    rows=[json.loads(line) for line in (R/(stage+arm+'.ndjson')).read_text().splitlines()]
    assert len(rows)==len(set(r['id'] for r in rows))==(236 if stage=='first' else 544)
    for r in rows:
        assert r['correct']==(r['reads'] and r['exact'])
    return rows

def outcomes(m):
    win=set()
    for stage in ['first','extended']:
        rows=[r for d in domains for r in receipts(stage,m+d)]
        valid=[r for r in rows if r['kind']=='valid']
        controls=[r for r in rows if r['kind']!='valid']
        print(m,stage,'calls',sum(len(r['calls']) for r in rows),'controls',sum(r['correct'] for r in controls),len(controls),
              'incorrect answers',sum(r['wrongAnswer'] for r in rows),'unexpected reads',sum(r['unexpectedRead'] for r in rows))
        print('control failures',Counter(r['kind'] for r in controls if not r['correct']))
        print('key conflicts',sum(r['correct'] for r in controls if r['kind'].startswith('key')))
        for pair in map(''.join,product('01',repeat=3)):
            group=[r for r in valid if r['pair']==pair]
            assert len(group)==72
            counts=Counter(r['id'].split('@')[0] for r in group if r['correct'])
            print(pair,sum(counts.values()),'complete consumers',sum(v==6 for v in counts.values()),'refusals',
                  sum(r.get('observed')=={'refused':True} for r in group),'calls',sum(len(r['calls']) for r in group))
            if stage=='extended':
                win.update((k,pair) for k,v in counts.items() if v==6)
    print(m,'new full deployments',len([1 for k,p in win if p!='000']))
    print('valid failures',Counter(r['id'].split('@')[0] for r in valid if not r['correct']))

for m in 'ht':
    effort(m)
    outcomes(m)
print('paired consumer seconds lower on H',sum(usage[k][0]['ms']<usage['ut'+k[2:]][0]['ms'] for k in usage if k.startswith('uh')))
