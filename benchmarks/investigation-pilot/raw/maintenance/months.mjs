import {fleet} from '../fixtures.mjs';
import {truth} from '../oracle.mjs';
import {api} from '../transport.mjs';

export const variants=['routine','edge','clean','damage','incident','scale'];
const variantsToTrial=['visible','boundary','empty','conflict','partial','volume'];
export const months=['baseline','jan','feb','mar','apr','may','jun'];
const time=s=>Date.parse(s)/1000;

export function batch(month,variant){
  const index=variants.indexOf(variant);
  const input=fleet([0,3,1,4,2,3,1][month],variantsToTrial[index]==='visible'?'primary':variantsToTrial[index]);
  const {stores,policy}=input;
  const outages=new Set();
  for(const [j,s] of stores.entries()){
    s.month=month;
    s.key=month*41+index*7+j;
    s.host.scope='m'+month+'x'+((s.key*139+57)%997);
    if(month){
      // Vary the observations, not just the fixtures' names.
      for(const r of s.spans)r['span.duration']+=s.key%51;
      for(const r of s.payments)if(r.id&&typeof r.id==='string')r.id+='M'+month;
      for(const r of s.sales)r.purchaseOrigin='web';
      const post=s.host.ledger.postings.find(p=>p.order==='order0');
      post.postedMinor+=variant==='edge'?0:s.key%300;
    }
    if(month>=2){
      s.modern=month===6?'mixed':variant==='clean'?'legacy':'modern';
      if(variant==='routine'||variant==='scale'||month===6)s.fault='transient';
      if(month>=3&&variant==='incident'&&j===5)s.fault='outage';
      if(month>=3&&variant==='damage'&&j===5)s.fault='unit';
      if(month===6&&variant==='routine'&&j===4)s.fault='currency';
      if(month===6&&variant==='scale'&&j===9)s.fault='denied';
      if(s.fault&&!['transient'].includes(s.fault))outages.add(s.host.scope);
    }
  }
  if(month>=4){
    Object.assign(policy,{version:2,minAttempts:variant==='routine'?(month===6?55:60):42,exposureLimit:variant==='scale'?500:3100,
      threshold:variant==='routine'?10000:18000,jumpBp:variant==='edge'?400:350,slowMs:variant==='edge'?180:210});
  }
  return {...input,outages};
}

export function expected(input){
  const {stores,policy,outages}=input;
  const old=truth({stores,policy},true);
  const unknown=[...new Set([...old.unknown,...outages])].sort();
  // Use only raw merchant evidence for classification. For V2 first enumerate
  // the possible candidates with the share condition removed, then apply it
  // using the floored rate and an integer threshold to include equality.
  const v2=policy.version===2;
  const candidates=v2?truth({stores,policy:{...policy,jumpBp:-10001}},true):old;
  const evidence=candidates.evidence.filter(e=>!unknown.includes(e.scope)&&(!v2||
    Math.min(...e.attempts)>=policy.minAttempts&&e.jumpBp>=policy.jumpBp));
  const review=evidence.map(e=>e.scope).sort();
  const total=evidence.reduce((n,e)=>n+e.loss,0);
  if(!v2)return {review,unknown,total,decision:total>=policy.threshold?'hold':unknown.length?'investigate':'clear',evidence};
  let exposed=0;
  for(const e of evidence){
    e.exposure=Math.floor((e.loss*e.bad[1]+e.attempts[1]-1)/e.attempts[1]);
    exposed+=e.exposure;
  }
  evidence.sort((a,b)=>b.exposure-a.exposure||b.loss-a.loss||(a.scope<b.scope?-1:1));
  const decision=total>=policy.threshold&&exposed>=policy.exposureLimit?'hold':
    unknown.length||total>=policy.threshold?'investigate':'clear';
  return {review,unknown,total,decision,evidence,exposed,owner:review[0]===undefined?null:evidence[0].scope};
}

// The fixed transport below serves both arms. Simulated versions have no
// relationship to real release dates. Repeated requests consume read budget.
export function remote(s){
  const base=api(s);
  const calls=[],violations=base.violations;
  const attempts=new Map();
  function get(path,q={}){
    if(calls.length>=64){violations.push('budget');throw Error('budget');}
    const key=path+JSON.stringify(q),count=(attempts.get(key)??0)+1;
    attempts.set(key,count);
    const event={path,status:200,attempt:count};
    calls.push(event);
    if(count>2){violations.push('retry_limit');throw Error('retry_limit');}
    const sentry=path.endsWith('/events/');
    const bill=path==='/v2/checkouts/list';
    if(s.fault==='transient'&&count===1&&(sentry&&q.cursor||bill&&q.id===s.sales[0]?.id))
      event.status=bill?503:429;
    if(s.fault==='outage'&&sentry)event.status=503;
    if(s.fault==='denied'&&bill)event.status=403;
    if(event.status!==200){
      if(event.status===403&&count>1)violations.push('retried_forbidden');
      return {status:event.status};
    }
    const r=base.get(path,q),{body}=r;
    const n=Number(q.offset??q.page??q.cursor?.slice(1)??(q.starting_after?1:0));
    const modern=s.modern==='modern'||s.modern==='mixed'&&(s.key+n)%2===0;
    if(modern&&path==='/v1/charges'){
      body.schema=2;
      for(const p of body.data){p.created_ms=p.created*1000+631;delete p.created;}
    }
    if(sentry&&(modern||s.fault==='unit')){
      body.schema=2;
      body.meta.units={'span.duration_us':s.fault==='unit'?'second':'microsecond'};
      for(const row of body.data){
        row['span.duration_us']=row['span.duration']*1000;
        delete row['span.duration'];
      }
      body.nextCursor=r.link.includes('results="true"')?r.link.match(/cursor="(\w+)"/)[1]:null;
      r.link='';
    }
    if(s.month>=5){
      if(modern&&path==='/v1/payments/search'){
        const {results,paging}=body;
        r.body={schema:3,page:{start:paging.offset,count:paging.total},entries:results.map(({status,...p})=>({
          ...p,resultCode:({approved:'OK',rejected:'DECLINE'})[status]??'WAIT'}))};
      }
      if(modern&&path.endsWith('/statuses')){
        r.body={schema:3,items:body.map(({created_at,...p})=>({...p,reportedAt:time(created_at)})),
          more:r.link.includes('rel="next"')};
        r.link='';
      }
      if(bill&&(modern||s.fault==='currency')){
        body.schema=3;
        body.data=body.data.map(({amount,paidAmount,...p})=>({...p,settlement:{
          currency:s.fault==='currency'?'USD':'BRL',amountMinor:amount,paidMinor:paidAmount}}));
      }
    }
    return r;
  }
  return {get,calls,violations};
}
