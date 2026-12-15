import {pool} from '../../wide/pool.mjs';
export const problems=['rollback','outage'];
export const arms=['ts','yaml','js'];
export const switches={rollback:['vercel','github'],outage:['stripe','mercadopago']};
export const ids={
  build:'vercel/build_cache_health',drill:'pagerduty/workflow_finder',size:'vercel/artifact_storage_audit',
  link:'sentry/replay_evidence_harvest',load:'cloudflare/platform_incident_triage',deploy:'release.success_report.v1',
  pair:'pagerduty/related_incident_audit',notice:'cloudflare/bgp_anomaly_investigation',
  call:'pagerduty/escalation_resolver',ledger:'stripe/balance_fund_flow_reconciliation',
  failures:'payments.terminal_failure_share.v1',
};
export const list=id=>(id==='rollback'?['build','drill','size','link','load','deploy']:
  ['pair','notice','call','ledger','failures']).map(k=>ids[k]);

export function sample(id,i,v){
  const f=pool(),{host}=f;
  host.sources=host.sources.filter(s=>list(id).includes(s.id));
  const get=k=>host.sources.find(s=>s.id===ids[k]).options;
  const role=id==='rollback'?'deploy':'failures',provider=switches[id][Number(i>=3)];
  const c=host.measurements.checkout;
  c.sources={[role]:{provider,coverage:'complete',file:'checkout/'+role+'-'+provider+'.json'}};
  delete c.ledger;delete c.prefer;
  host.measurements={checkout:c};
  const seed=(i===3?2:i)*23+['visible','boundary','empty','gap','stress','gate'].indexOf(v)*17;
  const code=j=>'K'+(1000+(1129*j+seed*59)%7879);
  const boundary=v==='boundary',stress=v==='stress';
  if(id==='rollback'){
    const b=get('build'),w=get('drill'),assets=get('size'),r=get('link');
    const step=w.before.steps[0];
    for(const row of b.records)row.stages=[];
    w.before.steps=[];w.after.steps=[];
    assets.baseline.rows=[];assets.revised.rows=[];
    r.index={example:r.example,rows:[]};r.links.rows=[];r.errors.rows=[];
    if(v==='gap')assets.baseline.complete=false;
    if(v==='gate')Object.assign(get('load').ledger,{arrivals:184,closing:117});
    for(let j=0;j<12;j++){
      const key=code(j),median=100+(seed+7*j)%47;
      const delta=boundary?32+j%4:41+(seed+j*9)%54;
      for(const [k,record] of b.records.entries()){
        if(j!==11||k!==1)record.stages.unshift({stage:key,seconds:median+[12,-7,0,delta][k]});
      }
      w.before.steps.push({...step,step:key});
      w.after.steps.unshift({...step,step:key,result:j===8?'pass':'fail',criterion:step.criterion,parameters:j===9?[{key:'seconds',value:30}]:step.parameters});
      if(j!==10)r.index.rows.push(key);
      for(let n=0;n<(stress?2:j<4?2:1);n++){
        const error='E'+key+n;
        r.errors.rows.push(error);
        r.links.rows.unshift({issue:key,error});
      }
      for(let n=0;n<(stress?3:j<2?2:1);n++){
        const file={key:'F'+key+n,label:key,bytes:300};
        const change=(j%2===0?-1:1)*(boundary?(j%2===0?49:77)+n:85+(seed+j*13+n)%73);
        assets.baseline.rows.unshift(file);
        assets.revised.rows.push({...file,bytes:file.bytes+(v==='empty'?0:change)});
      }
    }
  }else{
    const q=get('pair').queue,notices=get('notice').notices,log=get('call').log,l=get('ledger');
    l.currency='brl';l.checkpoints=[];l.entries=[];
    log.events=[];notices.rows=[];q.nominations=[];q.decisions=[];
    if(v==='gap')q.coverage='partial';
    let balance=l.opening.balanceMinor;
    for(let j=0;j<12;j++){
      const at=l.opening.at+14*(j+1)+seed%11,key=code(j),conflict=j%2===0;
      const diff=(conflict?-1:1)*(boundary?(conflict?23:41)+Number(j>=2):47+(seed+j*17)%63);
      l.entries.unshift({entry:key,at,netMinor:64},{entry:'B'+key,at:at-2,netMinor:-8});
      balance+=56+diff;
      l.checkpoints.push({at,balanceMinor:balance});
      const late=boundary&&j<4?95:j>=10?80:101+(seed*7+j*31)%172;
      log.events.push({transfer:key,type:'ack',at},{transfer:key,type:'request',at:at-900-late});
      const count=stress||j<4?2:1;
      for(let n=0;n<count;n++){
        const a='A'+key,b='Z'+key+n;
        if(n===0)q.nominations.push({a,b,at:at+4,group:'secondary'});        q.nominations.push({a:b,b:a,at,group:'initial'});
        if(conflict||j===8)q.decisions.push({a,b,at:at+6,decision:'confirmed'});
        if(conflict&&j!==8)q.decisions.push({a:b,b:a,at:at+8,decision:'dismissed'});
        notices.rows.unshift({id:'N'+key+n,prefix:j===9||v==='empty'?'other':'p',at});
      }
      notices.rows.push({id:'X'+key,prefix:'p',at:at-1});
    }
    if(v==='gate')l.currency='usd';
  }
  return f;
}
