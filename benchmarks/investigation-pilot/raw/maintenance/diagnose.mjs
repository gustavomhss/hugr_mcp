import {revision} from './score.mjs';
import {batch,variants,expected} from './months.mjs';
import {connect} from './boundary.mjs';
import {collect} from '../product.mjs';
import {runGuest} from '../guest.mjs';
import {isDeepStrictEqual as same} from 'node:util';
let pin;
for(let m=1;m<=6;m++){
  let exact=0,correct=0,coverage=0;
  const src=revision('luna-hugr',m);
  const script=src.script.replace("['dp','da'","['da'").replace('dep=r.dprovider','dep=r.dp');
  for(const v of variants){
    const input=batch(m,v),target=expected(input);
    const channel=await connect(input.stores,src.adapter);
    try{
      const data=await collect(input.stores,src.query,pin,s=>channel.channels[input.stores.indexOf(s)]);
      pin=data.pin;
      const {report}=await runGuest(script,data.records,input.policy);
      exact+=same(target,report);
      correct+=target.decision===report.decision;
      coverage+=same(target.unknown,report.unknown);
    }finally{channel.dispose();}
  }
  console.log({m,exact,correct,coverage});
}
