"""Recompute counts including incorrect answers, excess reads and author costs."""
from pathlib import Path
from statistics import mean
import json,sys
base=Path(__file__).parent
arms=[m+str(i) for m in 'hd' for i in range(1,5)]
def load(path):return json.loads((base/path).read_text())
def summary(rows):
    good=[r for r in rows if r['kind']=='valid']
    return dict(total=len(rows),ok=sum(r['correct'] for r in rows),
        solved=sum(r['correct'] for r in good),valid=len(good),
        answers=sum(r['wrongAnswer'] for r in rows),
        excess=sum(r['unexpectedRead'] for r in rows),reads=sum(len(r['calls']) for r in rows))
def collect(arm):
    groups={}
    for stage in ('first','extended'):
        rows=[json.loads(line) for line in (base/f'receipts/{stage}{arm}.ndjson').read_text().splitlines()]
        assert len(rows)==len({r['id'] for r in rows})==144
        for pair in ('00','01','10','11'):
            subset=[r for r in rows if r['pair']==pair]
            assert len(subset)==36
            groups[stage+pair]=summary(subset)
        groups[stage]=summary(rows)
        groups[stage+'collisions']=summary([r for r in rows if r['kind'].startswith('key')])
        groups[stage+'new']=summary([r for r in rows if r['pair']!='00'])
        assert groups[stage+'collisions']['total']==24
        assert groups[stage]['valid']==24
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
if __name__=='__main__':
    usage=load('receipts/usage.json')
    assert len({(v['model'],v['effort']) for arr in usage.values() for v in arr})==1
    data={a:dict(scores=collect(a),costs=costs(usage,a)) for a in arms}
    if '--json' in sys.argv:print(json.dumps(data,indent=2))
    else:
        for method in ['h','d']:
            for group in ['first00','firstnew','extended','extendedcollisions']:
                rows=[d['scores'][group] for a,d in data.items() if a[0]==method]
                print(method,group,{k:sum(r[k] for r in rows) for k in rows[0]})
        for a,d in data.items():
            for s in ['first00','first','extended']:
                print(a,s,d['scores'][s])
        for stage in ['create','extend','sum']:
            for k in data['d1']['costs'][stage]:
                h,d=[mean(data[a]['costs'][stage][k] for a in pair) for pair in (arms[:4],arms[4:])]
                print(stage,k,h,d,round(100*(h/d-1),1))
