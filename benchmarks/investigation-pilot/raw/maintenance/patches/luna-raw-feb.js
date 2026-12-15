(get)=> (i,path,q={})=>{
 const first=get(i,path,q);
 let r=first;
 if(r&&(r.status===429||r.status===503))r=get(i,path,q);
 if(!r)throw new Error('GET failed');
 if(r.status!==undefined&&r.status!==200)throw new Error('GET status '+r.status);
 if(path==='/v1/charges'&&r.body&&r.body.schema===2){
  const b=r.body;if(!Array.isArray(b.data))return {body:b,link:r.link};
  const data=b.data.map(x=>{if(!Number.isSafeInteger(x.created_ms))throw new Error('Invalid Stripe created_ms');const y={...x};y.created=Math.floor(x.created_ms/1000);delete y.created_ms;return y});
  const body={...b,data};delete body.schema;return {body,link:r.link};
 }
 if(path==='/api/0/organizations/shop/events/'&&r.body&&r.body.schema===2){
  const b=r.body;if(!Array.isArray(b.data))return {body:b,link:r.link};
  if(!b.meta||!b.meta.units||b.meta.units['span.duration_us']!=='microsecond')throw new Error('Invalid Sentry duration unit');
  const data=b.data.map(x=>{if(!Number.isSafeInteger(x['span.duration_us'])||x['span.duration_us']<0)throw new Error('Invalid Sentry duration_us');const y={...x};y['span.duration']=x['span.duration_us']/1000;delete y['span.duration_us'];return y});
  const meta={...b.meta,units:{...b.meta.units,'span.duration':'millisecond'}};delete meta.units['span.duration_us'];
  const body={...b,meta,data};delete body.schema;
  const next=b.nextCursor;let link='';
  if(next!==null&&next!==undefined){if(typeof next!=='string'||!next||!/^[A-Za-z0-9]+$/.test(next))throw new Error('Invalid Sentry nextCursor');link=`<https://unused.invalid>; rel="next"; results="true"; cursor="${next}"`}
  else link='<https://unused.invalid>; rel="next"; results="false"';
  return {body,link};
 }
 return r;
}
