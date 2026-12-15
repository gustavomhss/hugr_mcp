import assert from 'node:assert/strict';
const clay=['clay',-12,-23,98,195];
const orders=[['alto',32,-61,190],['vale',53,-73,165],['luna',78,-110,181]];
const excluded=['mint','ruby','sand','silk'];
export const cases={
  drill:{plan:0,floor:120,rows:[clay,['opal',-8,-14,71,121]],excluded:[...excluded,'onyx'],unknown:['mist']},
  shiftDrill:{plan:0,floor:160,rows:[clay,['mist',-11,-17,77,177],['onyx',-10,-18,88,169]],excluded:[...excluded,'opal'],unknown:[]},
  claims:{plan:1,floor:120},shiftClaims:{plan:1,floor:150},absent:{},
};
export const checks=[
  [{metric:'q.openingChange',op:'gt',value:6},{metric:'b.stageChange',op:'lt',value:-12},{metric:'a.artifactChange',op:'gt',value:70}],
  [{metric:'m.subtotalChange',op:'gt',value:31},{metric:'a.artifactChange',op:'lt',value:-60}],
];

function pairs(extra){
  const result=[];
  for(const [id,...values] of orders){
    const disputes=id==='luna'?[1]:[1,2];
    const errors=id==='luna'&&!extra?[1]:[1,2];
    for(const d of disputes)for(const e of errors)result.push([id,id+'D'+d,id+'E'+e,...values]);
  }
  return result;
}

export function evidence(id,summary,rows,audit,control=false){
  const c=cases[id];
  assert.equal(summary.providerReads,0);
  if(id==='shiftClaims'&&!control){
    assert.equal(summary.status,'inconclusive');
    assert.deepEqual(summary.gaps,['join.max_rows']);
    assert.equal(summary.matchedRows,null);
    assert.deepEqual(rows,[]);
    return;
  }
  assert.equal(summary.status,id==='drill'?'partial':'evaluated');
  const expected=c.rows??pairs(control);
  assert.equal(summary.matchedRows,id==='drill'?null:expected.length);
  if(summary.status==='partial')assert.equal(summary.verifiedRows,expected.length);
  const actual=rows.map(({trace,...row})=>{
    assert.equal(Object.keys(trace).length,5);
    assert.ok(Object.values(trace).every(Number.isInteger));
    return c.plan?[row.pedido,row.contestacao,row.erro,row.excesso,row.bytes,row.atraso]:
      [row.ensaio,row.saldo,row.tempo,row.tamanho,row.atraso];
  });
  assert.deepEqual(actual.sort(),[...expected].sort());
  if(c.plan===0){
    const decisions=audit.filter(x=>x.as==='q');
    assert.equal(decisions.length,8);
    const ids=state=>decisions.filter(x=>x.state===state).map(x=>x.identity.ensaio).sort();
    assert.deepEqual(ids('included'),expected.map(row=>row[0]).sort());
    assert.deepEqual(ids('excluded'),[...c.excluded].sort());
    assert.deepEqual(ids('indeterminate'),c.unknown);
  }
}
