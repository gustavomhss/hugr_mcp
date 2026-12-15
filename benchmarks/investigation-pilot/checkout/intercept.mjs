// Preloaded only in the two vendor subprocesses. No external connections.
import {readFileSync} from 'node:fs';
const stripe=process.argv[1].includes('@stripe');
const {default:nock}=await import(new URL(stripe?'nock13/index.js':'nock/index.js',process.env.VENDOR_MODULES));
nock.disableNetConnect();
const data=JSON.parse(readFileSync(process.env.SAMPLE,'utf8'));
if(stripe) {
  nock('https://api.stripe.com').get('/v1/payment_intents').query({limit:'100'})
    .reply(200,{object:'list',has_more:false,data:data.payments});
} else {
  const api=nock('https://sentry.invalid');
  const path='/api/0/organizations/shop/events/';
  api.persist().get(/.*/).reply(uri=>{
    const {pathname,searchParams:q}=new URL(uri,'https://sentry.invalid');
    const kind=q.get('query')?.split(':')[1];
    if(q.get('dataset')!=='logs'||!['order','served'].includes(kind)) return [400,{}];
    if(pathname===path+'validate/') return [200,{valid:true,projects:[],dataset:[],
      environment:[],field:[],orderby:[],query:{valid:true,error:null,fields:[]}}];
    const rows=data[kind];
    if(pathname!==path||q.get('per_page')!=='100'||!Object.keys(rows[0]).every(k=>q.getAll('field').includes(k)))
      return [400,{}];
    return [200,{data:rows,meta:{fields:Object.fromEntries(Object.keys(rows[0]).map(k=>[k,k==='timestamp'?'date':'string']))}}];
  });
  nock(/https:\/\/.*sentry.*$/).persist().post(/.*envelope.*/).reply(200,{});
}
