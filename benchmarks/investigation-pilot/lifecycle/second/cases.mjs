import {pool} from '../../wide/pool.mjs';

export const problems=['pipeline','settlement'];
export const ids={
  queue:'aws-lambda/event_source_triage',build:'vercel/build_cache_health',
  ticket:'sentry/incident_triage',error:'sentry/replay_evidence_harvest',
  load:'cloudflare/platform_incident_triage',deploy:'release.success_report.v1',
  ledger:'stripe/balance_fund_flow_reconciliation',price:'stripe/price_migration_verifier',
  notice:'cloudflare/bgp_anomaly_investigation',call:'pagerduty/escalation_resolver',
  failures:'payments.terminal_failure_share.v1',
};
export const list=id=>(id==='pipeline'?['queue','build','ticket','error','load','deploy']:
  ['ledger','price','notice','call','failures']).map(k=>ids[k]);
export const switches={pipeline:['github','vercel'],settlement:['mercadopago','stripe']};

export function sample(id,i,v){
  const f=pool(),{host}=f;
  host.sources=host.sources.filter(s=>list(id).includes(s.id));
  const get=k=>host.sources.find(s=>s.id===ids[k]).options;
  const role=id==='pipeline'?'deploy':'failures', provider=switches[id][Number(i>=3)];
  const c=host.measurements.checkout;
  c.sources={[role]:{provider,coverage:'complete',file:'checkout/'+role+'-'+provider+'.json'}};
  delete c.ledger;delete c.prefer;
  host.measurements={checkout:c};
  const seed=(i===3?2:i)*17+['visible','boundary','empty','gap','stress','gate'].indexOf(v)*7;
  const code=j=>'P'+(1000+(127*j+seed*41)%7001);
  if(id==='pipeline'){
    const queue=get('queue'),build=get('build'),ticket=get('ticket'),error=get('error');
    const template=queue.sources[0];
    queue.sources=[];ticket.incidents=[];ticket.rules=[];
    error.index={example:error.example,rows:[]};error.errors.rows=[];error.links.rows=[];
    for(const b of build.records)b.stages=[];
    for(let j=0;j<12;j++){
      const key=code(j),even=j%2===0;
      const jump=(even?1:-1)*(v==='boundary'?(even?7:9)+Number(j%4>=2):11+(j*7+seed)%13);
      const {before,after}=structuredClone(template);
      before.opening=60;before.closing=62;
      after.opening=62+jump;after.closing=after.opening+2+Number(j===8);
      if(j===9)after.partition='second';
      queue.sources.unshift({id:key,before,after});
      const median=55+j*2;
      const change=v==='boundary'&&j<2?(even?24:35):39+(seed+j*11)%29;
      for(const [k,b] of build.records.entries()){
        if(j===10&&k===0)continue;
        b.stages.unshift({stage:key,seconds:median+[8,-9,0,v==='empty'?0:change][k]});
      }
      const rule='R'+key;
      ticket.incidents.push({incident:key,returnedIncident:key,rule});
      ticket.rules.unshift({requested:rule,returned:j===11?rule:'Z'+key,outcome:'found'});
      if(j!==7)error.index.rows.push(key);
      for(let n=0;n<(v==='stress'&&j<7?3:j<4?2:1);n++){
        const e=key+'E'+n;
        error.errors.rows.unshift(e);
        error.links.rows.push({error:e,issue:key});
      }
    }
    const q=get('load').ledger;
    if(v==='gap')q.closing++;
    if(v==='gate'){q.closing=117;q.arrivals=184;}
  }else{
    const ledger=get('ledger'),price=get('price'),notice=get('notice'),log=get('call').log;
    ledger.currency='brl';price.currency='brl';
    ledger.checkpoints=[];ledger.entries=[];price.items=[];price.lines=[];
    notice.notices.rows=[];log.events=[];
    if(v==='gap')notice.notices.complete=false;
    if(v==='gate')price.currency='usd';
    let balance=ledger.opening.balanceMinor;
    for(let j=0;j<12;j++){
      const at=ledger.opening.at+15*(j+1)+seed%12,key=code(j),even=j%2===0;
      const d=(even?-1:1)*(v==='boundary'?(even?17:26)+Number(j%4>=2):28+(seed+11*j)%31);
      ledger.entries.unshift({entry:key,at,netMinor:55},{entry:'B'+key,at:at-1,netMinor:-7});
      balance+=48+d;
      ledger.checkpoints.push({at,balanceMinor:balance});
      const late=j>=10?80:v==='boundary'&&j<2?(even?80:115):120+(seed+j*3)%61;
      log.events.push({transfer:key,type:'ack',at},{transfer:key,type:'request',at:at-900-late});
      for(let n=0;n<(v==='stress'||j<4?2:1);n++){
        const item=key+'I'+n;
        price.items.unshift({item,quantity:17});
        for(const [k,type] of ['adjustment','regular','regular'].entries()){
          price.lines.unshift({item,line:item+'L'+k,at:at+k-1,type,price:j===8?'old':'new',
            subtotalMinor:k===1?170+(even?1:-1)*(18+n+j):170});
        }
        notice.notices.rows.unshift({id:key+'N'+n,prefix:j===9||v==='empty'?'other':'p',at});
      }
      notice.notices.rows.push({id:key+'X',prefix:'p',at:at-1});
    }
  }
  return f;
}
