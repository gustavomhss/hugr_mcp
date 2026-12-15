// Full enumeration per order for the small test oracle. No pilot imports.
export const withheld={decision:'unknown',count:null,minor:null,routes:null,orders:null};
export function decide(rows) {
  if(rows===null) return withheld;
  const routes={};
  for(const {route,amountMinor} of rows) routes[route]=(routes[route]??0)+amountMinor;
  const minor=Object.values(routes).reduce((a,b)=>a+b,0);
  return {decision:minor>=110000?'review':'monitor',count:rows.length,minor,routes,orders:rows.map(r=>r.ref).sort()};
}
export function oracle({scope:s,orders,attempts,requests}) {
  if(Object.values(s.complete).includes(false)) return withheld;
  const selected=[];
  for(const o of orders) {
    if(o.at<s.start||o.at>=s.end) continue;
    const belongs=e=>e.order===o.order&&e.at<=s.cutoff;
    const req=requests.filter(belongs),pay=attempts.filter(belongs);
    if(new Set(req.map(r=>r.revision)).size!==1||new Set(req.map(r=>r.route)).size!==1) return withheld;
    if(req[0].revision!==s.candidate) continue;
    const fails=pay.filter(a=>a.state==='failed'),caps=pay.filter(a=>a.state==='captured');
    const before=Math.min(...fails.map(f=>f.at));
    const sum=items=>items.reduce((n,c)=>n+c.amountMinor,0);
    if(sum(caps)<o.amountMinor || sum(caps.filter(c=>c.at<=before))>=o.amountMinor) continue;
    const follows=(x,y,n)=>y.at>x.at&&y.at-x.at<=n;
    if(req.some(r=>fails.some(a=>follows(r,a,23)&&fails.some(b=>follows(a,b,41)&&
        caps.some(c=>follows(b,c,67)))))) selected.push({...o,route:req[0].route});
  }
  return decide(selected);
}
