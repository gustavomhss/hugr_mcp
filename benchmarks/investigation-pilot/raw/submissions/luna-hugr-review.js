(records, policy) => {
 const groups=new Map();
 for(const x of records||[]){if(!x||typeof x.scope!=='string')continue;if(!groups.has(x.scope))groups.set(x.scope,[]);groups.get(x.scope).push(x.row);}
 const review=[],unknown=[],evidence=[];let total=0;
 const finite=(v)=>typeof v==='number'&&Number.isFinite(v);
 for(const scope of groups.keys()){
  const list=groups.get(scope);if(list.length!==1||!list[0]){unknown.push(scope);continue;}
  const r=list[0], names=['dp','da','hp0','hp1','hc0','hc1','fp0','fp1','fc0','fc1','cp0','cp1'];
  if(typeof r.dscope!=='string'||r.dscope!==scope||names.some(k=>!Object.prototype.hasOwnProperty.call(r,k))){unknown.push(scope);continue;}
  const vals=names.map(k=>r[k]);if(!vals.every(finite)){unknown.push(scope);continue;}
  const deploy=r.dprovider,pay=r.fprovider,comm=r.cprovider;
  if(!['github','vercel'].includes(deploy)||!['stripe','mercadopago'].includes(pay)||comm!=='abacatepay'||typeof deploy!=='string'||typeof pay!=='string'||[r.hprovider].some(x=>typeof x!=='string'||x!=='sentry')){unknown.push(scope);continue;}
  const attempts=[r.fc0,r.fc1], p95=[r.hp0,r.hp1],posted=[r.cp0,r.cp1], deploymentsAfter=r.da;
  if(!Number.isInteger(deploymentsAfter)||deploymentsAfter<0||!attempts.every(n=>Number.isInteger(n)&&n>0)||!p95.every(Number.isInteger)||!posted.every(Number.isInteger)||r.hc0<20||r.hc1<20||!Number.isInteger(r.hc0)||!Number.isInteger(r.hc1)||r.fp0<0||r.fp0>1||r.fp1<0||r.fp1>1){unknown.push(scope);continue;}
  const bad=[Math.round(r.fp0*attempts[0]),Math.round(r.fp1*attempts[1])];if(bad[0]>attempts[0]||bad[1]>attempts[1]){unknown.push(scope);continue;}
  const delta=p95[1]-p95[0], loss=posted[0]-posted[1], frac=bad[1]/attempts[1]-bad[0]/attempts[0], jumpBp=Math.floor(frac*10000);
  if(!(deploymentsAfter>0&&delta>policy.slowMs&&frac*10000>policy.jumpBp&&loss>=policy.minLoss))continue;
  review.push(scope);total+=loss;evidence.push({scope,loss,delta,p95,attempts,bad,posted,deploymentsAfter,jumpBp,deploy,pay});
 }
 review.sort();unknown.sort();evidence.sort((a,b)=>b.loss-a.loss||(a.scope<b.scope?-1:a.scope>b.scope?1:0));
 return {review,unknown,total,decision:total>=policy.threshold?'hold':unknown.length?'investigate':'clear',evidence};
}
