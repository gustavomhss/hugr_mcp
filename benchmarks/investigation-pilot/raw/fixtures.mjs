// Synthetic vendor responses. No imports from the product or either submission.
export const stages=['create','reuse','policy','provider','audit'];
export const trials=['primary','boundary','empty','partial','conflict','volume'];
const iso=t=>new Date(t*1000).toISOString();
const pad=i=>String(i).padStart(16,'0');
const insert=(key,rows)=>({provider:key,coverage:'complete',api:rows});
export function fleet(stage,trial){
  const phase=stage===3?2:stage,variant=trials.indexOf(trial);
  const seed=(phase===2?1:phase)*79+variant*53;
  const policy={jumpBp:350+phase*25,slowMs:200+phase*50,minLoss:phase===2?12000:8000+phase*50,threshold:19000+phase*113};
  const stores=[];
  for(let i=0;i<(variant===5?10:6);i++){
    const code=1000+(seed*43+1571*i)%8000,scope='shop'+code;
    const start=1700000100+60*(i+seed),split=start+600,end=split+600;
    const swap=stage>=3,github=swap?i%2!==0:i%2===0;
    const stripe=swap?i%3===1:i%3!==1;
    const ledger={brlAttested:true,oneTimeAttested:true,noAdjustmentsAttested:true,orders:[],postings:[]};
    const sales=[];
    const loss=variant===1&&i<3?8000+(phase===2?1:phase)*50+i-1:9100+(code*3)%6700;
    const n=variant===5?151:variant===1?100:54+(code%36);
    const spans=[],payments=[],successes=trial==='empty'||i===5?0:1+i%2;
    const miss=i===4&&trial!=='empty'?'small':trial==='partial'?['pending','scan','missing','late',null,null][i]:
      trial==='conflict'?['repeat','environment','collector','paid',null,null][i]:null;
    for(let j=0;j<4;j++){
      const key='order'+j,id='bill_'+code+'_'+j,at=(j<2?start:split)+20*(j%2);
      const amount=50000+j,posted=j===0?22000:j===2?22000-loss:12000;
      ledger.orders.push({alias:key,created:at,reference:'paid',expectedMinor:amount,ids:{abacatepay:id}});
      ledger.postings.unshift({order:key,at:at+3,postedMinor:posted});
      sales.push({id,externalId:key,createdAt:iso(at),devMode:true,status:'PAID',amount,
        paidAmount:amount-(miss==='paid'&&j===2?1:0),customerFee:null});
    }
    const slow=trial==='boundary'?200+(phase===2?1:phase)*50+(i%3)-1:i===3?195:365+code%301;
    const fail0=2+i,fail1=fail0+(trial==='boundary'?4: i===2?1:7+code%8);
    for(let side=0;side<2;side++){
      const t=side?split:start;
      const size=miss==='small'&&side?19:n;
      for(let j=0;j<size;j++){
        const duration=200+(side?slow:0)+(j>=Math.ceil(size*0.95)?2000:0);
        spans.push({timestamp:iso(t+j),environment:'production',transaction:'POST /checkout',
          'span.op':'http.server','transaction.span_id':pad(500*side+j),'span.duration':duration});
      }
      for(let j=0;j<n;j++){
        const failed=j<(side?fail1:fail0),pending=miss==='pending'&&side===1&&j===1;
        payments.push(stripe?{id:'ch_'+(side*500+j),object:'charge',created:t+j,livemode:false,
          status:pending?'pending':failed?'failed':'succeeded'}:
          {id:1000+side*500+j,date_created:iso(t+j),collector_id:123,live_mode:false,
            status:pending?'pending':failed?'rejected':'approved'});
      }
    }
    if(miss==='collector'){
      if(stripe)payments.at(-1).livemode=true;
      else payments.at(-1).collector_id=999;
    }
    if(miss==='repeat')spans.at(-1)['transaction.span_id']=spans[0]['transaction.span_id'];
    if(miss==='missing')sales.pop();
    if(stripe)payments.reverse();
    spans.reverse();
    const ids=Array.from({length:successes+1},(_,j)=>github?String(82+j):'dpl_'+j);
    const deployments=ids.map((id,j)=>({id,at:j?split+j-1:start+30,
      environment:miss==='environment'&&j===1?'preview':'production'}));
    const host={version:2,profile:'checkout',asOf:'now',synthetic:false,live:false,scope,
      before:[start,split],after:[split,end],environment:'production',route:'checkout',
      sameCheckoutAttested:true,ledger,sources:{
        revenue:insert('abacatepay',{}),
        failures:stripe?insert('stripe',{dedicatedCheckoutAttested:true}):
          insert('mercadopago',{collectorId:'123',dedicatedCheckoutAttested:true}),
        latency:insert('sentry',{organization:'shop',region:'us',projectId:'123',transaction:'POST /checkout'}),
        deploy:github?insert('github',{repository:'owner/repo',public:true,deploymentIds:ids}):
          insert('vercel',{teamId:'team_test',projectId:'prj_test',deploymentIds:ids})}};
    stores.unshift({host,spans,payments,sales,deployments,miss});
  }
  return {stores,policy};
}
