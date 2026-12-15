// Evaluate unpaged evidence independently of the adapters, guest and planner.
export function truth({stores,policy},audit){
  const review=[],unknown=[],evidence=[];
  let total=0;
  for(const {host,spans,sales,deployments,payments,miss} of stores){
    const {scope,before,after,ledger}=host;
    const bucket=t=>t<after[0]?0:1;
    const values=[[],[]],bad=[0,0],attempts=[0,0],posted=[0,0];
    const ids=new Set();
    let missing=['late','scan'].includes(miss);
    for(const s of spans){
      const key=s['transaction.span_id'];
      if(ids.has(key))missing=true;
      ids.add(key);
      values[bucket(Date.parse(s.timestamp)/1000)].push(s['span.duration']);
    }
    for(const p of payments){
      const side=bucket(p.created??Date.parse(p.date_created)/1000);
      if((p.livemode??p.live_mode)!==false||p.collector_id!==undefined&&p.collector_id!==123)missing=true;
      if(['failed','rejected'].includes(p.status))bad[side]++;
      else if(!['approved','succeeded'].includes(p.status))missing=true;
      attempts[side]++;
    }
    for(const post of ledger.postings){
      const order=ledger.orders.find(r=>r.alias===post.order);
      const bill=sales.find(r=>r.externalId===order.alias&&r.id===order.ids.abacatepay);
      if(bill?.status!=='PAID'||bill.amount!==order.expectedMinor||bill.paidAmount!==bill.amount)missing=true;
      posted[bucket(post.at)]+=post.postedMinor;
    }
    if(deployments.some(d=>d.environment!==host.environment)||values.some(xs=>xs.length<20))missing=true;
    if(missing){unknown.push(scope);continue;}
    const deploymentsAfter=deployments.filter(d=>d.at>=after[0]&&d.at<after[1]).length;
    const p95=values.map(xs=>xs.sort((a,b)=>a-b)[Math.floor((95*xs.length-1)/100)]);
    const delta=p95[1]-p95[0],loss=posted[0]-posted[1];
    const num=10000*(bad[1]*attempts[0]-bad[0]*attempts[1]),den=attempts[0]*attempts[1];
    if(!deploymentsAfter||delta<=policy.slowMs||num<=policy.jumpBp*den||loss<policy.minLoss)continue;
    review.push(scope);
    total+=loss;
    if(audit)evidence.push({scope,loss,delta,p95,attempts,bad,posted,deploymentsAfter,
      jumpBp:Math.floor(num/den),deploy:host.sources.deploy.provider,pay:host.sources.failures.provider});
  }
  evidence.sort((a,b)=>b.loss-a.loss||(a.scope<b.scope?-1:1));
  return {review:review.sort(),unknown:unknown.sort(),total,decision:total>=policy.threshold?'hold':unknown.length?'investigate':'clear',
    ...audit?{evidence}:{}};
}
