"""Read-only report from captured counters and real MCP replay receipts."""
from pathlib import Path
from statistics import mean,median
import json
R=Path('receipts')
usage=json.loads((R/'usage.json').read_text())
groups={'p':['p'+d+'0' for d in 'abc']}
for g in 'sw':
    groups[g]=[g+d+n for d in 'abc' for n in '123']
    groups[g+'4']=[g+d+'4' for d in 'abc']
assert set(usage)==set(sum(groups.values(),[]))
u={}
for k,vs in usage.items():
    assert len(vs)==1
    v=vs[0]
    assert v['model']=='gpt-6.3-astra' and v['effort']=='high'
    assert v['total_tokens']==v['input_tokens']+v['output_tokens']
    files=Path('authors')/k
    u[k]=dict(seconds=v['ms']/1000,output=v['output_tokens'],uncached=v['total_tokens']-v['cached_input_tokens'],
              total=v['total_tokens'],bytes=sum(f.stat().st_size for f in [files/'decision.mjs',files/'batch.json',files/'refusal.json'] if f.exists()))
for g,ks in groups.items():
    print(g,'mean',{field:round(mean(u[k][field] for k in ks),2) for field in u[ks[0]]},
          'median seconds',median(u[k]['seconds'] for k in ks))
for field in u['pa0']:
    p,s,w=[sum(u[k][field] for k in groups[g]) for g in 'psw']
    wins=sum(u[k][field]>u['w'+k[1:]][field] for k in groups['s'])
    print(field,'pioneers',round(p,2),'sparse',round(s,2),'shared',round(w,2),'saving %',round(100*(1-w/s),2),
          'paired reductions',wins,'of 9')
for d in 'abc':
    print(d,'mean s/w seconds',[round(mean(u[g+d+n]['seconds'] for n in '123'),2) for g in 'sw'])
raw=json.loads((R/'results.json').read_text())
authors={a['tag']:a for a in raw['authors']}
assert set(authors)==set(usage)
for g,ks in groups.items():
    print(g,{k:sum(authors[t].get(k,0) for t in ks) for k in ['search','show','contracts','integrations','reused','minimal','discovered','abstained']})
    for k in ks:
        if 'error' in authors[k]: print('ERROR',k,authors[k]['error'])
    if g.endswith('4'): continue
    for phase in ['current','future']:
        rows=[r for r in raw['results'] if r['tag'] in ks and r['phase']==phase]
        positives=[r for r in rows if r['mode']=='valid']
        controls=[r for r in rows if r['mode']!='valid']
        correct=sum(r['correct'] for r in positives)
        complete=sum(sum(r['correct'] and r['tag']==k for r in positives)==6 for k in ks)
        print(g,phase,'positive',correct,'/',len(ks)*6,'all dossiers',complete,'/',len(ks),
              'controls',sum(r['correct'] for r in controls),'/',len(ks)*(5 if phase=='current' else 4),
              'calls',sum(len(r['calls']) for r in rows),'call mismatches',sum(not r['reads'] for r in rows))
        bad=[(r['tag'],r['mode'],r['k']) for r in rows if not r['correct']]
        if bad: print('failures',bad)

def pins(k):
    f=Path('authors')/k/'subscription.json'
    if not f.exists():return []
    return sorted((r['contract'],r['pin']) for r in json.loads(f.read_text())['roles'])
print('shared subscriptions matching pioneer IDs and pins',
      sum(bool(pins(k)) and pins(k)==pins('p'+k[1]+'0') for k in groups['w']),'/ 9')
