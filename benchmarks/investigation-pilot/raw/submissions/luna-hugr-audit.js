(records, policy) => {
 const byScope=new Map();
 for(const x of records||[]){ if(!x||typeof x.scope!=='string') continue; if(!byScope.has(x.scope))byScope.set(x.scope,[]); byScope.get(x.scope).push(x.row); }
 const review=[], unknown=[]; let total=0; const evidence=[];
 const ids=['release.success_report.v1','http.route_sample_p95.v1','payments.terminal_failure_share.v1','commerce.posted_brl_sales.v1'];
 for(const scope of byScope.keys()){
  const rows=byScope.get(scope); let badrow=false, hit=true, rmap={};
  if(rows.length!==1||!rows[0]) badrow=true; else rmap=rows[0];
  let loss=0, delta=0, p95=[], attempts=[], failures=[], posted=[], deploymentsAfter=0, deploy='', pay='', jump=0;
  if(!badrow){
   for(const id of ids){ const r=rmap[id]; if(!r||typeof r!=='object'||r.scope!==scope||r.verified!==true||r.conflict===true){badrow=true;break;} }
  }
  if(!badrow){
   const d=rmap[ids[0]], h=rmap[ids[1]], f=rmap[ids[2]], c=rmap[ids[3]];
   if(![d,h,f,c].every(r=>r.before!=null&&r.after!=null&&r.provider&&r.provider===String(r.provider).toLowerCase())) badrow=true;
   else {
    const vals=[d.before,d.after,h.before,h.after,h.beforeCount,h.afterCount,f.before,f.after,f.beforeCount,f.afterCount,c.before,c.after];
    if(!vals.every(Number.isFinite)) badrow=true;
    else {
     deploymentsAfter=Number(d.after); deploy=d.provider; pay=f.provider;
     p95=[h.before,h.after]; delta=p95[1]-p95[0];
     attempts=[f.beforeCount,f.afterCount];
     failures=[Math.round(f.before*attempts[0]),Math.round(f.after*attempts[1])];
     posted=[c.before,c.after]; loss=posted[0]-posted[1];
     jump=Math.floor((failures[1]/attempts[1]-failures[0]/attempts[0])*10000);
     if(!Number.isInteger(deploymentsAfter)||!attempts.every(n=>Number.isInteger(n)&&n>0)||!failures.every(Number.isInteger)||!posted.every(Number.isInteger)||!['github','vercel'].includes(deploy)||!['stripe','mercadopago'].includes(pay)||!['abacatepay'].includes(c.provider)) badrow=true;
     else { if(!(deploymentsAfter>0))hit=false; if(!(delta>policy.slowMs))hit=false; if(!((failures[1]/attempts[1]-failures[0]/attempts[0])*10000>policy.jumpBp))hit=false; if(!(loss>=policy.minLoss))hit=false; }
    }
   }
  }
  if(badrow)unknown.push(scope); else if(hit){review.push(scope);total+=loss;evidence.push({scope,loss,delta,p95,attempts,bad:failures,posted,deploymentsAfter,jumpBp:jump,deploy,pay});}
 }
 review.sort();unknown.sort();evidence.sort((a,b)=>b.loss-a.loss||(a.scope<b.scope?-1:a.scope>b.scope?1:0));
 return {review,unknown,total,decision:total>=policy.threshold?'hold':unknown.length?'investigate':'clear',evidence};
}
