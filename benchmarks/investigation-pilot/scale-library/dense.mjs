import {batch as original} from './batch.mjs';

// Four disjoint exports from the same logical checkout. Opaque, globally
// unique references. Vary amounts, routes, revisions and event boundaries.
export const batches=['export1','export2','export3','export4'];
export function batch(id){
  const k=batches.indexOf(id);
  if(k<0)throw RangeError('unknown_partition');
  const raw=original('coast');
  for(const [i,o] of raw.orders.entries()){
    const key=18*k+i;
    const order='X'+String(1000+(key*569+137)%8743);
    const seed=(key*3433+149)%11981;
    const route=['pix','wallet','card'][(i+Math.floor(i/3)+k)%3];
    const revision=(key*19+3)%7===0?'blue':'green';
    let topup=seed;
    for(const r of raw.requests.filter(r=>r.order===o.order)){
      Object.assign(r,{order,route,revision,ref:id+'_'+r.ref});
    }
    for(const r of raw.attempts.filter(r=>r.order===o.order)){
      r.order=order;
      r.ref='pi_'+id+'_'+r.ref.slice(3);
      if(r.state==='captured'){
        r.amountMinor+=topup;
        topup=0;
        if((key+1)%4===0)r.at++;
      }else{
        r.amountMinor+=seed;
        if(key%5===0)r.at+=2;
      }
    }
    o.order=o.ref=order;
    o.amountMinor+=seed;
  }
  return raw;
}

export function combine(parts){
  return {scope:parts[0].scope,...Object.fromEntries(['orders','attempts','requests'].map(k=>[k,parts.flatMap(p=>p[k])]))};
}
