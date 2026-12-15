"""Recompute blinded author effort and correctness using only stored records."""
from pathlib import Path
import json,sys
from statistics import mean
base=Path(__file__).parent
methods='htd'
arms=[m+str(i) for m in methods for i in range(1,4)]
def load(path):return json.loads((base/path).read_text())
def score(rows):
    valid=[r for r in rows if r['kind']=='valid']
    return dict(n=len(rows),ok=sum(r['correct'] for r in rows),
        solved=sum(r['correct'] for r in valid),valid=len(valid),
        answers=sum(r['wrongAnswer'] for r in rows),excess=sum(r['unexpectedRead'] for r in rows),
        reads=sum(len(r['calls']) for r in rows))
def scores(arm):
    groups={}
    for stage in ('first','extended'):
        rows=[json.loads(line) for line in (base/f'receipts/{stage}{arm}.ndjson').read_text().splitlines()]
        assert len(rows)==len({r['id'] for r in rows})==400
        for i in range(8):
            key=f'{i:03b}'
            subset=[r for r in rows if r['pair']==key]
            assert len(subset)==50
            groups[stage+key]=score(subset)
        groups[stage]=score(rows)
        groups[stage+'collisions']=score([r for r in rows if r['kind'].startswith('key')])
        groups[stage+'new']=score([r for r in rows if r['pair']!='000'])
        assert groups[stage+'collisions']['n']==72 and groups[stage]['valid']==48
        groups[stage+'failed']=[(r['pair'],r['kind'],r['r'],r['n']) for r in rows if not r['correct']]
    return groups
def costs(usage,arm):
    out={}
    for stage,prefix in [('create',''),('extend','r')]:
        u,=usage[prefix+arm]
        assert u['input_tokens']+u['output_tokens']==u['total_tokens']
        assert u['input_tokens']>=u['cached_input_tokens']>=0
        out[stage]={k:u[k] for k in ['ms','output_tokens','total_tokens','cached_input_tokens']}
        out[stage]['fresh']=u['total_tokens']-u['cached_input_tokens']
        out[stage]['bytes']=sum(f.stat().st_size for f in (base/'submissions'/arm).glob('*.ts')
            if (f.name=='extra.ts')==(stage=='extend'))
    out['sum']={k:out['create'][k]+out['extend'][k] for k in out['create']}
    return out
def totals(usage):
    assert len({(v['model'],v['effort']) for arr in usage.values() for v in arr})==1
    data={a:costs(usage,a) for a in arms}
    for stage in ['create','extend','sum']:
        for k in data['d1'][stage]:
            h,t,d=[mean(data[a][stage][k] for a in arms if a.startswith(m)) for m in methods]
            print(stage,k,*[round(x,2) for x in (h,t,d)],*[round(100*(1-x/y),1) for x,y in ((h,t),(t,d),(h,d))])
if __name__=='__main__':
    usage=load('receipts/usage.json')
    data={a:dict(scores=scores(a),costs=costs(usage,a)) for a in arms}
    if '--json' in sys.argv:print(json.dumps(data,indent=2))
    else:
        for method in methods:
            for group in ['first000','firstnew','extended','extendedcollisions']:
                rows=[d['scores'][group] for a,d in data.items() if a[0]==method]
                print(method,group,{k:sum(r[k] for r in rows) for k in rows[0]})
        print('phase metric H T D savings_pct_H_vs_T T_vs_D H_vs_D')
        totals(usage)
