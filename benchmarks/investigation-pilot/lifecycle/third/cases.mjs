import {pool} from '../../wide/pool.mjs';
export const problems=['backlog','appeals'];
export const switches={backlog:['vercel','github'],appeals:['stripe','mercadopago']};
export const ids={
  queue:'aws-lambda/event_source_triage',config:'vercel/edge_config_investigation',
  size:'vercel/artifact_storage_audit',call:'pagerduty/escalation_resolver',
  load:'cloudflare/platform_incident_triage',deploy:'release.success_report.v1',
  pair:'pagerduty/related_incident_audit',link:'sentry/replay_evidence_harvest',
  chain:'stripe/transaction_dispute_evidence_chain',lag:'stripe/webhook_delivery_lag_vs_edge',
  failures:'payments.terminal_failure_share.v1',
};
export const list=id=>(id==='backlog'?['queue','config','size','call','load','deploy']:
  ['pair','link','chain','lag','failures']).map(k=>ids[k]);

export function sample(id,i,v){
  const f=pool(),{host}=f;
  host.sources=host.sources.filter(s=>list(id).includes(s.id));
  const get=k=>host.sources.find(s=>s.id===ids[k]).options;
  const role=id==='backlog'?'deploy':'failures',provider=switches[id][Number(i>=3)];
  const c=host.measurements.checkout;
  c.sources={[role]:{provider,coverage:'complete',file:'checkout/'+role+'-'+provider+'.json'}};
  delete c.ledger;delete c.prefer;
  host.measurements={checkout:c};
  const seed=(i===3?2:i)*19+['visible','boundary','empty','gap','stress','gate'].indexOf(v)*13;
  const code=j=>'A'+(1000+(171*j+seed*31)%7001);
  if(id==='backlog'){
    const queue=get('queue'),edge=get('config'),files=get('size'),log=get('call').log;
    const template=queue.sources[0];
    queue.sources=[];log.events=[];
    for(const table of [edge,files])for(const side of ['baseline','revised'])table[side].rows=[];
    if(v==='gap')edge.revised.complete=false;
    if(v==='gate')get('load').ledger.completions=100;
    for(let j=0;j<14;j++){
      const key=code(j),even=j%2===0;
      const {before,after}=structuredClone(template);
      const discrepancy=(even?1:-1)*(v==='boundary'?(even?5:8)+Number(j%4>=2):10+(seed+j*7)%13);
      before.opening=43;before.closing=45;
      after.opening=45+Number(j===11);after.closing=after.opening+2-discrepancy;
      if(j===10)before.closing++;
      queue.sources.unshift({id:key,before,after});
      const late=j>=12?50:118+(seed+j*5)%81;
      const at=log.cutoff-2200;
      log.events.unshift({transfer:key,type:'request',at});
      log.events.push({transfer:key,type:'ack',at:at+900+late});
      for(const side of ['baseline','revised']){
        const changed=side==='revised'&&j!==8&&j!==9;
        edge[side].rows.push({key,fingerprint:(changed?'e':'a').repeat(64)});
        for(let n=0;n<(v==='stress'?3:j<6?2:1);n++){
          const delta=v==='empty'?0:n===1&&j>=4?64:70+((seed+j*7+n)%89);
          files[side].rows.unshift({label:key,key:'F'+key+n,bytes:300+(side==='baseline'?0:delta)});
        }
      }
    }
  }else{
    const q=get('pair').queue,d=get('chain'),r=get('link'),lag=get('lag');
    q.nominations=[];q.decisions=[];d.disputes=[];d.transactions=[];d.authorizations=[];
    r.index={example:r.example,rows:[]};r.links.rows=[];r.errors.rows=[];
    if(v==='gap')q.coverage='partial';
    for(let j=0;j<9;j++){
      const a=code(j);
      d.transactions.unshift({requested:a,returned:a,authorization:'R'+a});
      d.authorizations.push({requested:'R'+a,returned:j===7?'stale':'R'+a});
      if(j!==8)r.index.rows.push(a);
      for(let n=0;n<3;n++){
        const b='Z'+a+n;
        const conflict=(j+n)%2===0;
        const age=v==='boundary'?(conflict?450:650)+Number(n>0):670+(seed*5+j*113+n*7)%540;
        const at=q.cutoff-age;
        if(n===0)q.nominations.push({a,b,at:at+20,group:'other'});
        q.nominations.unshift({a:b,b:a,group:'first',at});
        if(conflict||j===6)q.decisions.push({a,b,at:at+1,decision:'confirmed'});
        if(conflict&&j!==6)q.decisions.unshift({a:b,b:a,at:at+2,decision:'dismissed'});
        if(n!==2||v==='stress')d.disputes.push({transaction:a,dispute:b});
        const issue=v==='empty'||(n===1&&j>=4&&v!=='stress')?code((j+1)%9):a;
        r.errors.rows.push(b);r.links.rows.unshift({issue,error:b});
      }
    }
    lag.attempts=[];
    for(let j=0;j<8;j++){
      const started=lag.baselineStart+lag.duration+2*j;
      const delivery='D'+j,destination=lag.destination;
      lag.attempts.unshift({delivery,destination,started,at:started+(j<(v==='gate'?2:4)?24:8),success:true},
        {delivery,destination,started,at:started+3,success:false});
    }
  }
  return f;
}
