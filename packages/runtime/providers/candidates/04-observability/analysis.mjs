// Experimental host-bound analysis. No network, credentials or MCP registry.
export function requireThat(ok, code = "invalid_response") {
  if (!ok) throw Object.assign(new Error(code), { code });
}
export const finite = x => typeof x === "number" && Number.isFinite(x);
export const natural = x => Number.isSafeInteger(x) && x >= 0;
export const sum = xs => xs.reduce((a,b) => a+b,0);
export function checkWindow(o, now) {
  requireThat(natural(o.start) && natural(o.end) && natural(o.step) && o.step >= 60 &&
    o.end > o.start && (o.end-o.start)%o.step===0 && (o.end-o.start)/o.step<=64 &&
    o.end<=now, "invalid_config");
}
export function series(o, samples, {unit, aggregation, sampled=false, warnings=[]}) {
  requireThat(Array.isArray(samples) && samples.length<=64);
  const points = new Map();
  for (const [at,value] of samples) {
    requireThat(natural(at) && at>=o.start && at<o.end && (at-o.start)%o.step===0,"scope_mismatch");
    requireThat(!points.has(at),"duplicate_point");
    requireThat(value===null || finite(value) && value>=0);
    points.set(at,value);
  }
  const bins = Array.from({length:(o.end-o.start)/o.step},(_,i)=>{
    const at=o.start+i*o.step;
    return {at,value:points.get(at)??null};
  });
  let run=0,longest=0;
  for(const b of bins) {run=b.value!==null&&b.value>o.threshold?run+1:0;longest=Math.max(longest,run);}
  const missing=bins.filter(b=>b.value===null).length;
  const coverage=missing===bins.length?"absent":missing||sampled||warnings.length?"partial":"complete";
  return {scope:o.scope,window:[o.start,o.end],step:o.step,unit,aggregation,bins,coverage,
    threshold:o.threshold,longestRun:longest,
    decision:coverage==="absent"?"no_data":longest>=3?"observed_sustained":coverage!=="complete"?"inconclusive":"not_sustained",
    sampled,warnings};
}
// Scalar recipe witnesses: no interpolation, unit conversion, or automatic provider selection.
const keys=["capability","unit","grain","timeBasis","aggregation","scope","currency"];
export function compareWitness(left,right,a,b,op="compare") {
  if(!["compare","reconcile"].includes(op)||keys.some(k=>!Object.hasOwn(left,k)||!Object.hasOwn(right,k)||left[k]!==right[k]))
    return {state:"refused",reason:"incompatible_contract",delta:null};
  const valid = x=>Array.isArray(x.window)&&x.window.length===2&&x.window.every(natural)&&x.window[0]<x.window[1];
  requireThat(valid(a)&&valid(b));
  const [s,e]=a.window,[t,u]=b.window;
  if(op==="compare"?e!==t||e-s!==u-t:s!==t||e!==u)
    return {state:"refused",reason:"incompatible_window",delta:null};
  if(a.coverage!=="complete"||b.coverage!=="complete"||!finite(a.value)||!finite(b.value))
    return {state:"inconclusive",reason:"coverage",delta:null};
  return {state:"compared",reason:"matched",delta:b.value-a.value};
}
// Counter differences: never treat a reset or missed scrape as observed work.
export function counterDelta(points,step) {
  requireThat(Array.isArray(points)&&points.length<=65&&natural(step)&&step>0);
  let total=0,resets=0,gaps=0;
  for(let i=0;i<points.length;i++) {
    const [t,v]=points[i];requireThat(natural(t)&&natural(v));
    if(i===0)continue;
    const [p,w]=points[i-1];requireThat(t>p);
    if(v<w)resets++;
    if(t-p!==step)gaps++;
    if(t-p===step&&v>=w)total+=v-w;
    requireThat(natural(total));
  }
  return {observed:total,resets,gaps,coverage:points.length<2?"absent":resets||gaps?"partial":"complete"};
}
// A delta histogram identifies a quantile interval, not a precise percentile.
export function histogram(bounds,counts,q=0.95) {
  requireThat(Array.isArray(bounds)&&Array.isArray(counts)&&bounds.length<=64&&counts.length===bounds.length+1&&
    bounds.every((x,i)=>finite(x)&&x>=0&&(i===0||x>bounds[i-1]))&&counts.every(natural)&&finite(q)&&q>0&&q<=1);
  const n=sum(counts);requireThat(natural(n));
  if(!n)return {count:0,lower:null,upper:null};
  let acc=0;
  for(let i=0;i<counts.length;i++) {acc+=counts[i];if(acc>=Math.ceil(n*q))return {count:n,lower:i?bounds[i-1]:0,upper:bounds[i]??null};}
}
// Rows from separately authorized sources. Ledger is authoritative only for its
// own charge universe. Gateway and trace totals are retained, never added to it.
export function reconcileAI(o,rows) {
  requireThat(Array.isArray(rows)&&rows.length<=128&&natural(o.start)&&natural(o.end)&&o.start<o.end);
  const unique=new Map();let duplicates=0,conflicts=0;
  for(const r of rows) {
    requireThat(r.scope===o.scope&&natural(r.start)&&natural(r.end)&&r.start>=o.start&&r.end<=o.end&&r.start<r.end,"scope_mismatch");
    requireThat(["provider","gateway","trace","estimate"].includes(r.layer)&&
      ["usage","cost"].includes(r.kind)&&typeof r.id==="string"&&r.id.length<=128&&
      finite(r.value)&&["USD","token","request"].includes(r.unit));
    requireThat(r.kind==="cost"?r.unit==="USD":r.unit!=="USD"&&natural(r.value));
    requireThat(typeof r.billed==="boolean"&&(!r.billed||r.layer==="provider"&&r.kind==="cost"));
    const key=JSON.stringify([r.layer,r.kind,r.unit,r.id]);
    const old=unique.get(key);
    if(old){
      if(["start","end","value","billed"].every(k=>old[k]===r[k]))duplicates++;
      else conflicts++;
      continue;
    }
    unique.set(key,r);
  }
  const data=[...unique.values()];
  const ledger=data.filter(r=>r.billed);
  // Only the explicitly selected authoritative, complete invoice universe.
  // Do not add provider reports, gateway costs, or calculated trace prices.
  const good=ledger.length===1&&o.costComplete&&ledger[0].id===o.ledgerId&&ledger[0].start===o.start&&ledger[0].end===o.end&&!conflicts;
  const byLayer=["provider","gateway","trace","estimate"].map(layer=>({
    layer,rows:data.filter(r=>r.layer===layer).map(({id,kind,unit,start,end,value,billed})=>({id,kind,unit,start,end,value,billed}))
  }));
  // IDs in this input are host-verified correlation aliases, not model names
  // or raw trace IDs. Only exact same-unit, same-window request records join.
  // Usage is retained separately when an aggregate or missing alias cannot join.
  const gateway=data.filter(r=>r.layer==="gateway"&&r.kind==="usage"&&r.unit==="token");
  const trace=data.filter(r=>r.layer==="trace"&&r.kind==="usage"&&r.unit==="token");
  const traceById=new Map(trace.map(r=>[r.id,r]));
  let matched=0,tokenMismatch=0,windowMismatch=0;
  const joined=new Set();
  for(const g of gateway){
    const t=traceById.get(g.id);if(!t)continue;
    if(g.start!==t.start||g.end!==t.end){windowMismatch++;continue;}
    matched++;joined.add(t.id);if(g.value!==t.value)tokenMismatch++;
  }
  const usd=good?ledger[0].value:null;
  const costPerWork=usd!==null&&o.workComplete&&natural(o.work)&&o.work>0?usd/o.work:null;
  return {scope:o.scope,window:[o.start,o.end],duplicates,conflicts,byLayer,billedUSD:usd,
    costPerWork,work:o.work,matched,tokenMismatch,windowMismatch,
    unmatchedGateway:gateway.length-matched,unmatchedTrace:trace.length-joined.size,
    decision:conflicts?"conflict":costPerWork===null?"inconclusive":"matched_ledger",
    limitations:["layers_not_additive","no_customer_attribution","trace_count_not_invoice"]};
}
export function costChange(a,b) {
  if(a.scope!==b.scope||a.window[1]!==b.window[0]||a.window[1]-a.window[0]!==b.window[1]-b.window[0])
    return {decision:"refused",delta:null,volumeOnly:null};
  if(a.costPerWork===null||b.costPerWork===null)return {decision:"inconclusive",delta:null,volumeOnly:null};
  const delta=b.costPerWork-a.costPerWork;
  return {decision:delta>0?"unit_cost_increased":delta<0?"unit_cost_decreased":"unit_cost_unchanged",delta,
    volumeOnly:a.costPerWork*(b.work-a.work)};
}

// Host-selected synthetic/versioned prices in USD per million tokens.
// Input categories must be exclusive; unknown cache counts are not zero.
export function priceEstimate(usage,price) {
  requireThat(usage.model===price.model&&usage.start>=price.validFrom&&usage.end<=price.validUntil&&usage.start<usage.end&&price.currency==="USD","incompatible_contract");
  const fields=["uncached","cacheRead","cacheWrite","output"];
  requireThat(fields.every(k=>natural(usage[k])&&finite(price[k])&&price[k]>=0),"incomplete_pricing");
  const usd=sum(fields.map(k=>usage[k]*price[k]/1e6));
  requireThat(finite(usd));
  return {kind:"estimate",currency:"USD",value:usd,model:usage.model,priceVersion:price.version};
}
