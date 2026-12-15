(records, policy) => {
 const v2=policy.version===2,g=new Map();for(const x of records||[]){if(!x||typeof x.scope!=='string')continue;if(!g.has(x.scope))g.set(x.scope,[]);g.get(x.scope).push(x.row);}
 const review=[],unknown=[],evidence=[];let total=0,exposed=0;const num=x=>typeof x==='number'&&Number.isFinite(x);
 for(const scope of g.keys()){
  const a=g.get(scope);if(a.length!==1||!a[0]){unknown.push(scope);continue;}const r=a[0];
  const keys=['dp','da','hp0','hp1','hc0','hc1','fp0','fp1','fc0','fc1','cp0','cp1'];
  if(!keys.every(k=>Object.prototype.hasOwnProperty.call(r,k))||r.dscope!==scope||!keys.every(k=>num(r[k]))){unknown.push(scope);continue;}
  const dep=r.dprovider,pay=r.fprovider;
  if(typeof dep!=='string'||typeof pay!=='string'||r.hprovider!=='sentry'||r.cprovider!=='abacatepay'||!['github','vercel'].includes(dep)||!['stripe','mercadopago'].includes(pay)){unknown.push(scope);continue;}
  const attempts=[r.fc0,r.fc1],p95=[r.hp0,r.hp1],posted=[r.cp0,r.cp1],deploymentsAfter=r.da;
  if(!Number.isInteger(deploymentsAfter)||deploymentsAfter<0||!attempts.every(n=>Number.isInteger(n)&&n>0)||!p95.every(Number.isInteger)||!posted.every(Number.isInteger)||!Number.isInteger(r.hc0)||!Number.isInteger(r.hc1)||r.hc0<20||r.hc1<20||r.fp0<0||r.fp0>1||r.fp1<0||r.fp1>1){unknown.push(scope);continue;}
  const bad=[Math.round(r.fp0*attempts[0]),Math.round(r.fp1*attempts[1])];if(bad.some((n,i)=>n<0||n>attempts[i])){unknown.push(scope);continue;}
  const delta=p95[1]-p95[0],loss=posted[0]-posted[1],change=bad[1]/attempts[1]-bad[0]/attempts[0],jumpBp=Math.floor(change*10000);
  const minAtt=v2?policy.minAttempts:0;if(!Number.isFinite(minAtt)){unknown.push(scope);continue;}
  const qualifies=deploymentsAfter>0&&delta>policy.slowMs&&(v2?change*10000>=policy.jumpBp:change*10000>policy.jumpBp)&&loss>=policy.minLoss&&attempts.every(n=>n>=minAtt);
  if(!qualifies)continue;
  review.push(scope);total+=loss;
  const item={scope,loss,delta,p95,attempts,bad,posted,deploymentsAfter,jumpBp,deploy:dep,pay};
  if(v2){item.exposure=Math.ceil(loss*bad[1]/attempts[1]);exposed+=item.exposure;}
  evidence.push(item);
 }
 review.sort();unknown.sort();evidence.sort((a,b)=>v2?(b.exposure-a.exposure||b.loss-a.loss||(a.scope<b.scope?-1:a.scope>b.scope?1:0)):(b.loss-a.loss||(a.scope<b.scope?-1:a.scope>b.scope?1:0)));
 if(!v2)return {review,unknown,total,decision:total>=policy.threshold?'hold':unknown.length?'investigate':'clear',evidence};
 const decision=total>=policy.threshold&&exposed>=policy.exposureLimit?'hold':(unknown.length>0||total>=policy.threshold)?'investigate':'clear';
 return {review,unknown,total,decision,evidence,exposed,owner:evidence.length?evidence[0].scope:null};
}
