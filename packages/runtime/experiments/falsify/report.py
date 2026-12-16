"""Reproduce the counters, scale probes and first-attempt outcomes."""
import json
from pathlib import Path
from statistics import median
from itertools import product
from collections import Counter
def load(name):
    return json.loads(Path('receipts',name+'.json').read_text())
usage=load('usage')
assert set(usage)=={''.join(t) for t in product('ht','abc','xyur')}
u={}
for k,values in usage.items():
    assert len(values)==1
    r=values[0]
    assert r['model']=='gpt-6.3-astra' and r['effort']=='high'
    assert r['total_tokens']==r['input_tokens']+r['output_tokens']
    u[k]=[r['ms'],r['total_tokens']-r['cached_input_tokens'],r['output_tokens'],r['total_tokens']]
print('milliseconds, uncached including output, generated, total tokens')
for group in ['x','y','u','r','xy','xur','xyur']:
    for ds in (['abc','a','b','c'] if group=='xyur' else ['abc']):
        h,t=[[sum(row[i] for k,row in u.items() if k[0]==m and k[1] in ds and k[2] in group)
              for i in range(4)] for m in 'ht']
        print(group,ds,h,t,'H savings %',[round(100*(1-x/y),2) for x,y in zip(h,t)])
scale=load('scale')
for size in [100,1000,5000]:
    ds=[d for d in scale if d['size']==size]
    assert len(ds)==3
    print(size,'load/index',*[median(d[k] for d in ds) for k in ['buildH','indexT']],
          'search',*[median(r[k] for d in ds for r in d['columns']) for k in 'ht'],
          'growth',all(d['growth'] for d in ds))
for m in 'ht':
    report=load(m)
    authors=report['details']
    print(m,'found',sum(a['found'] for a in authors),'qualified',
          sum(p['qualified'] for a in authors for p in a['phases'].values()),'rejected drift',
          sum(a['rejectedDrift'] for a in authors))
    print('convergence',{k:sum(v[k] for a in authors for v in a['agreements'])
                         for k in ['matching','total','id','shape','claims','tests']})
    print('blocked before installation',[(a['d'],a['blocked']) for a in authors if 'blocked' in a])
    for phase,n in [('original',18),('independent',18),('maintained',144)]:
        rows=[r for r in report['out'] if r['phase']==phase]
        positive=[r for r in rows if r['mode']=='valid']
        controls=[r for r in rows if r['mode']!='valid']
        print(m,phase,'exact',sum(r['correct'] for r in positive),'/',n,
              'refused',sum(not r['exact'] and not r['wrong'] for r in positive),
              'not installed',n-len(positive),'wrong answers',sum(r['wrong'] for r in rows),
              'controls',sum(r['correct'] for r in controls),'/',len(controls),
              'calls',sum(r['calls'] for r in rows),'unexpected',sum(r['unexpected'] for r in rows))
        print('misses',Counter((r['d'],r['mode'],r['k']) for r in rows if not r['correct']))

guarded=load('guarded')
ordinary=load('t')
assert guarded['out']==[r for r in ordinary['out'] if r['phase']!='independent']
print('supplemental declaration check, blocked groups',
      [r['d'] for r in guarded['details'] if 'blocked' in r],
      'unchanged baseline and maintained checks',len(guarded['out']))
