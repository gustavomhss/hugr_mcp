// Offline diagnostic for the sign error. Never imported into model sessions.
import assert from 'node:assert/strict';
import {session} from './run.mjs';
import {batchFor,evidence} from './check.mjs';
import {expected} from './criteria.mjs';

const declaration={
  operation:'compose',inputs:{floor:{type:'integer',min:0,max:600}},
  from:[
    {as:'queue',source:'aws-lambda/event_source_triage',on:['rows[].id'],where:[
      {field:'rows[].beforeResidual',op:'eq',value:0},
      {field:'rows[].afterResidual',op:'eq',value:0},
      {field:'rows[].boundaryDifference',op:'lt',value:-5},
    ]},
    {as:'log',source:'pagerduty/escalation_resolver',on:['transfers[].transfer'],
      require:[{field:'coverage',op:'eq',value:'complete'}],where:[
        {field:'transfers[].state',op:'eq',value:'acknowledged'},
        {field:'transfers[].lateSeconds',op:'gt',value:{input:'floor'}},
      ]},
  ],
  select:{fila:'queue.rows[].id',diferenca:'queue.rows[].boundaryDifference',atraso:'log.transfers[].lateSeconds'},
  output:{pageSize:5,coverage:'verified',auditKeys:true,fields:expected.surplus.fields},
};

export async function reference(){
  const plan=await session('author',[],async({author,call})=>{
    const r=await call('save_query',{scope:'workspace',declaration});
    assert.ok(r.saved,JSON.stringify(r));
    return author.accepted.saved;
  });
  for(const mode of ['clean','shift','unknown','zero'])await session(mode,[plan],async({call})=>{
    const events=[];
    async function collect(name,args){
      const data=await call(name,args);
      assert.ok(data.findings,JSON.stringify(data));
      events.push({name,args,data});
      return data.findings;
    }
    await call('open_saved',{digest:plan.digest});
    const s=await collect('smart_query_saved',{floor:expected.surplus[batchFor(mode)].floor});
    for(const [name,count] of [['smart_query_page',s.verifiedRows??s.matchedRows],['smart_query_audit',s.auditRows]]){
      if(!count)continue;
      let cursor;
      do{
        assert.ok(events.length<10);
        ({next:cursor}=await collect(name,{reportId:s.reportId,...cursor?{cursor}:{}}));
      }while(cursor);
    }
    evidence('surplus',mode,events,plan);
  });
}
