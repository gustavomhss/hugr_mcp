import {expected as fourthTruth} from './fourth/oracle.mjs';
import * as fourth from './fourth/cases.mjs';
import * as third from './third/cases.mjs';
import {expected as thirdTruth} from './third/oracle.mjs';
import {problems} from './second/cases.mjs';
import {expected} from './second/oracle.mjs';
// Read the raw manifests and ledgers. Do not import either runtime, any
// diagnostic answers or any model artifact.
import {world,ids} from './world.mjs';

export function truth(id,i,v){
  if(fourth.problems.includes(id))return fourthTruth(id,i,v);
  if(third.problems.includes(id))return thirdTruth(id,i,v);
  if(problems.includes(id))return expected(id,i,v);
  const f=world(id,i,v);
  try{
    const get=k=>f.host.sources.find(s=>s.id===ids[k]).options;
    const log=get('call').log;
    const unknown={rows:null,decision:{decision:'unknown'}};
    if(log.coverage!=='complete')return unknown;
    const late=new Map();
    for(const request of log.events.filter(e=>e.type==='request')){
      const ack=log.events.find(e=>e.type==='ack'&&e.transfer===request.transfer);
      if(ack)late.set(request.transfer,{at:ack.at,seconds:ack.at-request.at-900});
    }
    const rows=[];
    if(id==='release'){
      const b=get('build'),a=get('size'),c=get('config'),w=get('drill');
      if(!c.revised.complete||!c.baseline.complete||!a.revised.complete||!a.baseline.complete)return unknown;
      const pick=(source,key,side)=>source[side].rows.find(r=>r.key===key);
      for(const file of b.first.files){
        const component=file.file;
        if(!b.second.files.some(x=>x.file===component&&x.sha256!==file.sha256))continue;
        if(pick(c,component,'baseline').fingerprint===pick(c,component,'revised').fingerprint)continue;
        const step=k=>w[k].steps.find(x=>x.step===component);
        const before=step('before'),after=step('after');
        if(before.result!=='pass'||after.result!=='fail'||before.parameters[0].value!==after.parameters[0].value)continue;
        const call=late.get(component);
        if(!call||call.seconds<=(i>=2?135:90))continue;
        const newBytes=pick(a,component,'revised').bytes;
        const bytes=newBytes-pick(a,component,'baseline').bytes;
        if(i>=2&&bytes>=-65)continue;
        if(v!=='gate')rows.push({component,bytes,late:call.seconds,routeP95:720,observer:i>=3?'cloudwatch':'sentry',
          ...i===4?{ackTime:call.at,newBytes}:{}});
      }
    }else{
      const m=get('charge'),d=get('dispute'),r=get('replay');
      for(const item of m.items){
        const invoice=item.item,expected=m.unitMinor*item.quantity;
        const first=m.lines.filter(l=>l.item===invoice&&l.type==='regular'&&l.at>m.changeAt).sort((a,b)=>a.at-b.at)[0];
        const signedMinor=first.subtotalMinor-expected;
        if(first.price!==m.price||(i>=2?signedMinor<=31:signedMinor>=-23))continue;
        const call=late.get(invoice);
        if(!call||call.seconds<=(i>=2?105:90)||!r.index.rows.includes(invoice))continue;
        const tx=d.transactions.find(t=>t.requested===invoice&&t.returned===invoice);
        const auth=d.authorizations.find(a=>a.requested===tx.authorization&&a.returned===tx.authorization);
        if(!auth)continue;
        for(const dispute of d.disputes.filter(t=>t.transaction===invoice))
          for(const link of r.links.rows.filter(x=>x.issue===invoice&&r.errors.rows.includes(x.error)))
            if(v!=='gate')rows.push({invoice,caseId:dispute.dispute,failure:link.error,signedMinor,processor:i>=3?'abacatepay':'stripe',
              ...i===4?{authorization:auth.returned,expected,late:call.seconds}:{}});
      }
      if(rows.length>8)return unknown;
    }
    const units=new Map(rows.map(r=>id==='release'?[r.component,r.late]:[r.invoice,Math.abs(r.signedMinor)]));
    const total=[...units.values()].reduce((a,b)=>a+b,0);
    return {rows,decision:{decision:total>=(id==='release'?977:211)?'review':'monitor',count:rows.length,ids:[...units.keys()].sort(),total}};
  }finally{f.cleanup?.();}
}
