// One reusable JavaScript program for this family. No planner dependencies.
// Advance every reachable prefix once per timestamp, preserving strict order.
export function script({scope:s,orders,attempts,requests},{revision,middle,windows}){
  const stop={withheld:true};
  if(!Object.values(s.complete).every(Boolean))return stop;
  const ordersById=new Map(orders.filter(r=>r.at>=s.start&&r.at<s.end).map(o=>[o.order,{o,events:[]}]));
  for(const list of [attempts,requests])for(const r of list)if(r.at<=s.cutoff)ordersById.get(r.order)?.events.push(r);
  const rows=[];
  for(const {o,events} of ordersById.values()){
    const served=events.filter(e=>e.revision);
    if(!served.length||served.some(e=>e.route!==served[0].route||e.revision!==served[0].revision))return stop;
    if(served[0].revision!==s[revision])continue;
    let paid=0,first=Infinity,full=Infinity,hit=false;
    const last=[-Infinity,-Infinity,-Infinity];
    events.sort((a,b)=>a.at-b.at);
    for(let i=0;i<events.length;){
      const t=events[i].at,prior=last.slice();
      while(i<events.length&&events[i].at===t){
        const e=events[i++];
        if(e.revision)last[0]=t;
        if(e.state==='failed'){
          first=Math.min(first,t);
          if(t-prior[0]<=windows[0])last[1]=t;
        }
        if(e.state===middle&&t-prior[1]<=windows[1])last[2]=t;
        if(e.state==='captured'){
          paid+=e.amountMinor;
          if(paid>=o.amountMinor)full=Math.min(full,t);
          if(t-prior[2]<=windows[2])hit=true;
        }
      }
    }
    if(hit&&Number.isFinite(full)&&first<full)rows.push({ref:o.ref,route:served[0].route,amountMinor:o.amountMinor});
  }
  const routes={};
  for(const r of rows)routes[r.route]=(routes[r.route]??0)+r.amountMinor;
  return {rows,routes,minor:rows.reduce((n,r)=>n+r.amountMinor,0),count:rows.length};
}
