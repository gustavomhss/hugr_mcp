(get) => (i,path,q={}) => {
  const original=get(i,path,q);
  const status=original && original.status;
  let response=original;
  if(status===429||status===503){response=get(i,path,q);}
  if(!response || (response.status!==undefined && response.status!==200)) throw new Error('GET failed');
  const hasStatus=Object.prototype.hasOwnProperty.call(response,'status');
  const envelope={body:response.body,link:response.link};
  if(hasStatus) envelope.status=response.status;
  const body=response.body;
  if(path==='/v1/charges' && body && body.schema===2){
    const b={...body};
    if(Array.isArray(body.data)) b.data=body.data.map(x=>{
      if(!x||!Number.isSafeInteger(x.created_ms)) throw new Error('Invalid Stripe created_ms');
      const y={...x,created:Math.floor(x.created_ms/1000)};delete y.created_ms;return y;
    });
    envelope.body=b;
  }
  if(path==='/api/0/organizations/shop/events/' && body && body.schema===2){
    const meta=body.meta;
    if(!meta||!meta.units||meta.units['span.duration_us']!=='microsecond') throw new Error('Invalid Sentry duration unit');
    const b={...body,meta:{...meta,units:{...meta.units,milliseconds:'millisecond','span.duration':'millisecond'}}};
    if(Array.isArray(body.data)) b.data=body.data.map(x=>{
      if(!x||!Number.isSafeInteger(x['span.duration_us'])||x['span.duration_us']<0) throw new Error('Invalid Sentry duration');
      const y={...x,'span.duration':x['span.duration_us']/1000};delete y['span.duration_us'];return y;
    });
    if(body.nextCursor!==undefined){
      const c=body.nextCursor;
      if(c!==null&&(typeof c!=='string'||! /^[A-Za-z0-9]+$/.test(c))) throw new Error('Invalid Sentry cursor');
      envelope.link=c===null?'<https://unused.invalid>; rel="next"; results="false"':`<https://unused.invalid>; rel="next"; results="true"; cursor="${c}"`;
    }
    envelope.body=b;
  }
  return envelope;
}
