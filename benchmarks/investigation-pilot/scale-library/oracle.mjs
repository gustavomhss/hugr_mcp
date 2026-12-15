// Exhaustive enumeration independent of the script and HuGR matcher.
export function oracle({scope:s,orders,attempts,requests},{revision,middle,windows,threshold}){
  const unknown={decision:'unknown'};
  if(Object.values(s.complete).includes(false))return unknown;
  const ids=[],routes={};
  for(const o of orders){
    if(o.at<s.start||o.at>=s.end)continue;
    const own=r=>r.order===o.order&&r.at<=s.cutoff;
    const req=requests.filter(own),pay=attempts.filter(own);
    if(new Set(req.map(e=>e.revision)).size!==1||new Set(req.map(e=>e.route)).size!==1)return unknown;
    const failures=pay.filter(e=>e.state==='failed');
    const caps=pay.filter(e=>e.state==='captured');
    const amount=t=>caps.filter(e=>e.at<=t).reduce((n,e)=>n+e.amountMinor,0);
    if(amount(s.cutoff)<o.amountMinor||amount(Math.min(...failures.map(e=>e.at)))>=o.amountMinor)continue;
    const follows=(x,y,i)=>x.at<y.at&&y.at<=x.at+windows[i];
    if(!req.some(r=>r.revision===s[revision]&&failures.some(a=>follows(r,a,0)&&
      pay.some(b=>b.state===middle&&follows(a,b,1)&&caps.some(c=>follows(b,c,2))))))continue;
    ids.push(o.ref);
    routes[req[0].route]=(routes[req[0].route]??0)+o.amountMinor;
  }
  const minor=Object.values(routes).reduce((a,b)=>a+b,0);
  return {decision:minor>=threshold?'review':'monitor',count:ids.length,minor,routes,orders:ids.sort()};
}
