(get)=>(i,path,q={})=>{
 let r=get(i,path,q);
 if(r&&(r.status===429||r.status===503))r=get(i,path,q);
 if(!r)throw new Error('GET failed');
 if(r.status!==undefined&&r.status!==200)throw new Error('GET status '+r.status);
 const done=(body,link)=>({body,link,status:r.status===200?200:undefined});
 const b=r.body;
 if(path==='/v1/charges'&&b&&b.schema===2){
  if(!Array.isArray(b.data))throw new Error('Invalid Stripe data');
  const data=b.data.map(x=>{if(!x||!Number.isSafeInteger(x.created_ms))throw new Error('Invalid Stripe created_ms');const y={...x,created:Math.floor(x.created_ms/1000)};delete y.created_ms;return y});
  const body={...b,data};delete body.schema;return done(body,r.link);
 }
 if(path==='/api/0/organizations/shop/events/'&&b&&b.schema===2){
  if(!Array.isArray(b.data)||!b.meta||!b.meta.units||b.meta.units['span.duration_us']!=='microsecond')throw new Error('Invalid Sentry schema 2');
  const data=b.data.map(x=>{if(!x||!Number.isSafeInteger(x['span.duration_us'])||x['span.duration_us']<0)throw new Error('Invalid Sentry duration_us');const y={...x,'span.duration':x['span.duration_us']/1000};delete y['span.duration_us'];return y});
  const meta={...b.meta,units:{...b.meta.units,'span.duration':'millisecond'}};delete meta.units['span.duration_us'];
  const body={...b,meta,data};delete body.schema;
  const next=b.nextCursor;let link;
  if(next===null)link='<https://unused.invalid>; rel="next"; results="false"';
  else{if(typeof next!=='string'||!/^[A-Za-z0-9]+$/.test(next))throw new Error('Invalid Sentry nextCursor');link=`<https://unused.invalid>; rel="next"; results="true"; cursor="${next}"`}
  delete body.nextCursor;return done(body,link);
 }
 if(path.endsWith('/statuses')&&b&&b.schema===3){
  if(!Array.isArray(b.items)||typeof b.more!=='boolean')throw new Error('Invalid GitHub statuses schema 3');
  const body=b.items.map(x=>{if(!x||!Number.isSafeInteger(x.reportedAt))throw new Error('Invalid GitHub reportedAt');const y={...x,created_at:new Date(x.reportedAt*1000).toISOString()};delete y.reportedAt;return y});
  return done(body,b.more?'<https://unused.invalid>; rel="next"':'');
 }
 if(path==='/v1/payments/search'&&b&&b.schema===3){
  if(!Array.isArray(b.entries)||!b.page||!Number.isInteger(b.page.start)||b.page.start<0||!Number.isInteger(b.page.count)||b.page.count<0)throw new Error('Invalid Mercado Pago schema 3');
  const body={...b,paging:{...(b.paging||{}),offset:b.page.start,total:b.page.count},results:b.entries.map(x=>{if(!x)throw new Error('Invalid Mercado Pago entry');let status;if(x.resultCode==='OK')status='approved';else if(x.resultCode==='DECLINE')status='rejected';else if(x.resultCode==='WAIT')status='pending';else throw new Error('Unknown Mercado Pago resultCode');const y={...x,status};delete y.resultCode;return y})};delete body.schema;delete body.entries;delete body.page;return done(body,r.link);
 }
 if(path==='/v2/checkouts/list'&&b&&b.schema===3){
  if(!Array.isArray(b.data))throw new Error('Invalid AbacatePay data');
  const data=b.data.map(x=>{if(!x||!x.settlement||x.settlement.currency!=='BRL'||!Number.isSafeInteger(x.settlement.amountMinor)||x.settlement.amountMinor<0||!Number.isSafeInteger(x.settlement.paidMinor)||x.settlement.paidMinor<0)throw new Error('Invalid AbacatePay settlement');const y={...x,amount:x.settlement.amountMinor,paidAmount:x.settlement.paidMinor};delete y.settlement;return y});
  const body={...b,data};delete body.schema;return done(body,r.link);
 }
 return r;
}
