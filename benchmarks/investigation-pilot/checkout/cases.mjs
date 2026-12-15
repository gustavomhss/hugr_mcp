// Synthetic checkout logs in one isolated store. Each payment intent has
// exactly one immutable observation, timed by the fixture's event_at field.
export const ids=['amber','cobalt','linen','opal','jade'];
export function generate(seed,variant='normal',copies=1) {
  const start=1797206400, end=start+600, cutoff=end+120;
  const complete={orders:true,requests:true,attempts:variant!=='gap'};
  const scope={start,end,cutoff,currency:'BRL',service:'shop',environment:'test',
    baseline:'blue',candidate:'green',complete};
  const orders=[],requests=[],attempts=[];
  let state=seed;
  const next=n=>(state=(Math.imul(state,1664525)+1013904223)>>>0)%n;
  const shuffle=a=>{
    for(let i=a.length-1;i>0;i--) {
      const j=next(i+1);
      [a[i],a[j]]=[a[j],a[i]];
    }
    return a;
  };
  for(let k=0;k<copies;k++){
    const kinds=shuffle(Array.from({length:24},(_,i)=>i));
    for(const [i,kind] of kinds.entries()) {
      const order='O'+String(24*k+i+1).padStart(5,'0');
      const amountMinor=2000+next(23000);
      const revision=kind===10||variant==='empty'&&(kind<=8||kind===22)?'blue':'green';
      const route=['card','pix','wallet'][next(3)];
      const at=kind===20?end:kind===21||kind===22?end-8:start+next(380);
      orders.push({ref:order,order,at,currency:'BRL',amountMinor});
      const t=at+3;
      const served=(offset,rev=revision)=>requests.push({ref:'R'+requests.length,order,revision:rev,route,at:t+offset});
      served(0);
      if(variant==='mixed'&&kind===1) served(1,'blue');
      const pay=(offset,status='failed',amount=amountMinor)=>attempts.push({order,ref:'pi_'+attempts.length,
        at:t+offset,state:status,amountMinor:amount,currency:'BRL',issuer:null});
      const cap=(offset,value)=>pay(offset,'captured',value);
      switch(kind) {
        case 0: pay(23); pay(64); cap(131); break;
        case 1: pay(1); served(60); pay(76); pay(96); cap(140); break;
        case 2: case 3: pay(4); pay(9); pay(19); pay(25); cap(32); break;
        case 4: pay(15); pay(30); cap(40,600); cap(188,amountMinor-600); break;
        case 5: pay(2); pay(22); pay(54); cap(105); break;
        case 6: case 7: case 8: pay(20+next(8)); pay(54); cap(108); break;
        case 9: pay(23); pay(65); cap(67); break;
        case 11: pay(3); pay(44); cap(112); break;
        case 12: pay(0); pay(10); cap(42); break;
        case 13: pay(4); pay(4); cap(5); break;
        case 14: pay(6); pay(12); cap(12); break;
        case 15: pay(6); pay(9); cap(11,amountMinor-1); break;
        case 16: pay(5); pay(9); pay(20,'pending'); break;
        case 17: pay(5); pay(12); break;
        case 18: pay(9); cap(11); break;
        case 19: cap(8); pay(10); pay(12); cap(30); break;
        case 21: pay(23); pay(64); cap(126); break;
        case 22: pay(23); pay(64); cap(125); break;
        case 23: pay(1); pay(2); cap(90); break;
        default: pay(9); pay(18); cap(38);
      }
    }
  }
  return {scope,orders:shuffle(orders),requests:shuffle(requests),attempts:shuffle(attempts)};
}
export const sample=id=>generate(...({amber:[821],cobalt:[131],linen:[233,'empty'],opal:[902,'mixed'],jade:[347,'gap']})[id]);
export function vendorData(e) {
  const logs=items=>items.map(({order,ref,at,amountMinor,currency,revision,route})=>({
    timestamp:new Date(at*1000).toISOString(),order_id:order,...(currency?
      {amount_minor:String(amountMinor),currency}:{request_id:ref,revision,route})
  })).sort((a,b)=>b.timestamp.localeCompare(a.timestamp));
  return {order:logs(e.orders),served:logs(e.requests),payments:e.attempts.map(a=>({
    id:a.ref,object:'payment_intent',currency:'brl',amount:a.amountMinor,created:a.at,
    amount_received:a.state==='captured'?a.amountMinor:0,
    status:({failed:'requires_payment_method',pending:'processing',captured:'succeeded'})[a.state],
    metadata:{order_id:a.order,event_at:String(a.at)}
  })).sort((a,b)=>b.created-a.created)};
}

// Independent tenants deliberately share order IDs. Never pool their events.
export const stores=['north','south','east','west'];
export const tenant=name=>generate(6001+stores.indexOf(name));
