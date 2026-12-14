// Participant-facing fixtures only. No answer keys, live sources or account identifiers.
export const BASE = 1700000000;
const row = (ref, fields) => ({ref, ...fields});
export function checkout({n=1000, a=27, b=3, linked=true, partial=false, uneven=false}={}) {
  if (!Number.isSafeInteger(n) || n<100 || n>10000) throw new RangeError('n: 100..10000');
  const scope={service:'shop',environment:'test',start:BASE,end:BASE+100,cutoff:BASE+120,currency:'BRL',baseline:'r0',candidate:'r1',complete:{orders:true,attempts:!partial,requests:true}};
  const orders=[], attempts=[], requests=[];
  for (let i=0;i<2*n;i++) {
    const order=`o${String(i).padStart(5,'0')}`, side=i<n?0:1, j=i%n, terminal=j<(side? a:b), retry=!terminal&&j<50;
    const at=BASE+1, amountMinor=10000, currency='BRL';
    orders.push({ref:order,order,at,amountMinor,currency});
    if (terminal||retry) attempts.push({ref:`f${order}`,order,at:at+1,state:'failed',amountMinor,currency,issuer:j<50?'i0':'i1'});
    if (!terminal) attempts.push({ref:`c${order}`,order,at:at+3,state:'captured',amountMinor,currency,issuer:j<50?'i0':'i1'});
    requests.push({ref:`q${order}`,order,at:at+1,revision:linked?(uneven?'r0':`r${side}`):null,route:'/checkout'});
  }
  // Partial source retains the positive observations but cannot prove failure-only.
  if(partial) attempts.splice(-1,1);
  return {scope,orders,attempts,requests};
}
const D='investigate_deployment_regression', P='investigate_payment_failure', R='investigate_revenue_drop', L='investigate_latency_spike', I='investigate_incident_blast_radius', C='investigate_cost_anomaly';
function revenue(starts, captured, partial=false){
  const rows=[]; for(let p=0;p<2;p++) for(let i=0;i<starts[p];i++) rows.push(row(`s${p}-${i}`,{period:p,currency:'BRL',capturedMinor:i<captured[p]?10000:0}));
  return {rows,complete:!partial};
}
function latency(mix, slowdown){
  const rows=[]; for(let p=0;p<2;p++) for(let i=0;i<100;i++){const route=i<(p?mix:96)?'fast':'slow';rows.push(row(`l${p}-${i}`,{period:p,route,ms:route==='fast'?(p&&slowdown?200:100):900}));} return {rows,complete:true};
}
function incident(partial){return {complete:!partial,cutoff:100,rows:[row('i1',{service:'checkout',customer:'u1',start:10,end:partial?null:90}),row('i2',{service:'checkout',customer:'u1',start:20,end:partial?null:90}),row('i3',{service:'checkout',customer:'u2',start:30,end:120})],dependencies:[{from:'checkout',to:'search'}]};}
function cost(growth){return {complete:true,rows:[row('b0',{period:0,kind:'bill',minor:10000,currency:'USD'}),row('b1',{period:1,kind:'bill',minor:13000,currency:'USD'}),row('component',{period:1,kind:'component',parent:'b1',minor:3000,currency:'USD'})],completed:[100,growth?130:100]};}
export function cases(){
  const make=(id,question,prompt,data)=>({id,question,prompt,data});
  return [
    make('01',D,'Which served checkout revision needs review before expansion?',checkout()),
    make('02',D,'Should we investigate the rollout or issuer authorization?',checkout({a:15,b:15})),
    make('03',D,'Which version explains the outstanding orders?',checkout({linked:false})),
    make('04',D,'Does a published revision with no served traffic warrant rollback?',checkout({uneven:true})),
    make('05',P,'Which commercial orders are still failed at the cutoff?',checkout({n:100,a:7,b:3})),
    make('06',P,'Can we account for every failed order if the attempt history is incomplete?',checkout({n:100,a:7,b:3,partial:true})),
    make('07',R,'Did gross captures fall because demand or conversion changed?',revenue([100,70],[80,56])),
    make('08',R,'Same gross decline: what changed this time?',revenue([100,100],[80,56])),
    make('09',L,'Did routes actually slow down or did traffic composition change?',latency(90,false)),
    make('10',L,'Compare at the original route mix; what needs review?',latency(96,true)),
    make('11',I,'Which unique customers and services remain impacted at cutoff?',incident(false)),
    make('12',I,'Can we confirm recovery for the earlier impact?',incident(true)),
    make('13',C,'Did the 30% bill increase outpace completed orders?',cost(true)),
    make('14',C,'Does unchanged volume justify investigating the bill increase?',cost(false)),
  ];
}
export function participant(c){return {question:c.question,prompt:c.prompt,data:c.data};}
// Test-only example of host reads with independent Stripe/Cloudflare reads and a dependent
// Datadog lookup by observed order aliases. No real Datadog capability is asserted.
export async function mockReads(read,publish){
  const [orders, interruptions]=await Promise.all([read('stripe',{}),read('cloudflare',{})]);
  const requests=await read('datadog',{orders:orders.map(o=>o.order)});
  const summary={linked:requests.length,interruptions:interruptions.length};
  publish(summary);
  return summary;
}
