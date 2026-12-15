// Engineering baseline for the given data contract. A forward pass keeps
// every reachable endpoint. Latest strictly earlier predecessor suffices.
export function reference({scope,orders,attempts,requests}) {
  const unknown={decision:'unknown',count:null,minor:null,routes:null,orders:null};
  if(!Object.values(scope.complete).every(Boolean)) return unknown;
  const index=new Map(orders.filter(o=>o.at>=scope.start&&o.at<scope.end)
    .map(o=>[o.order,{o,events:[]}]));
  for(const row of [requests,attempts]) for(const event of row)
    if(event.at<=scope.cutoff) index.get(event.order)?.events.push(event);
  const refs=[],routes={};
  let minor=0;
  for(const {o,events} of index.values()) {
    let revision,route,first=Infinity,full=Infinity,paid=0,hit=false;
    const seen=[-Infinity,-Infinity,-Infinity];
    // Apply a whole timestamp at once to prevent same-second chaining.
    events.sort((a,b)=>a.at-b.at);
    for(let i=0;i<events.length;) {
      const t=events[i].at,previous=seen.slice();
      while(i<events.length&&events[i].at===t) {
        const e=events[i++];
        if(e.revision) {
          revision??=e.revision;
          route??=e.route;
          if(revision!==e.revision||route!==e.route) return unknown;
          if(revision===scope.candidate) seen[0]=t;
        } else if(e.state==='failed') {
          first=Math.min(first,t);
          if(t-previous[0]<=23) seen[1]=t;
          if(t-previous[1]<=41) seen[2]=t;
        } else if(e.state==='captured') {
          paid+=e.amountMinor;
          if(paid>=o.amountMinor) full=Math.min(full,t);
          if(t-previous[2]<=67) hit=true;
        }
      }
    }
    if(hit&&full<Infinity&&first<full) {
      refs.push(o.ref);
      minor+=o.amountMinor;
      routes[route]=(routes[route]??0)+o.amountMinor;
    }
  }
  return {decision:minor>=110000?'review':'monitor',count:refs.length,minor,routes,orders:refs.sort()};
}
