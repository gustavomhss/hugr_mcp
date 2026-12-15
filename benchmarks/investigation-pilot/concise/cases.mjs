import {pool as workspace} from '../output-trial/pool.mjs';

// Same workspace for both questions. Only data and the requested delay
// change on reuse. No question, plan or expectation sent to the host.
export function pool(shift=false){
  const f=workspace();
  const source=id=>f.host.sources.find(s=>s.id===id).options;
  const q=source('aws-lambda/event_source_triage');
  const template=q.sources.find(s=>s.id==='birch');
  const log=source('pagerduty/escalation_resolver').log;
  const cache=source('vercel/build_cache_health');
  const assets=source('vercel/artifact_storage_audit');
  q.sources=[];log.events=[];
  for(const r of cache.records)r.stages=[];
  for(const side of ['baseline','revised'])assets[side].rows=[];
  for(const [id,rise,delay,delta,late] of [
    ['nord',-7,25,-95,shift?150:125],['zen',-9,44,-300,155],['tide',-5,21,-110,shift?181:124],
    ['moss',7,33,-195,178],['soot',-4,25,-85,166],['flint',-6,20,-150,167],
    ['salt',-7,31,-80,196],['dune',-8,55,-107,230],['reed',-8,null,-114,198],
    ['haze',-9,32,-102,shift?150:210],['plum',-7,45,161,240],['larch',-9,null,-64,240],
  ]){
    const {before,after}=structuredClone(template);
    after.opening=before.closing+rise;
    after.closing=after.opening+2+(id==='dune'?1:0);
    if(id==='haze')after.start++;
    q.sources.unshift({id,before,after});
    const at=log.cutoff-2200;
    log.events.push({transfer:id,type:'request',at},{transfer:id,type:'ack',at:at+900+late});
    cache.records.forEach((r,i)=>{
      if(delay===null&&i===1)return;
      r.stages.unshift({stage:id,seconds:[42,25,19,25+(delay??117)][i]});
    });
    assets.baseline.rows.push({key:id,label:'bundle',bytes:450});
    assets.revised.rows.unshift({key:id,label:'bundle',bytes:450+delta});
  }

  const migration=source('stripe/price_migration_verifier');
  for(const line of migration.lines){
    if(line.subtotalMinor===120||line.type!=='regular')continue;
    line.subtotalMinor=120-({iris:43,lily:59,rose:shift?67:29,daisy:62,fern:74,ivy:48,sage:64})[line.item];
  }
  const edge=source('vercel/edge_config_investigation');
  const replay=source('sentry/replay_evidence_harvest');
  if(shift){
    replay.errors.rows.unshift('irisE3');
    replay.links.rows.push({error:'irisE3',issue:'iris'});
  }
  // An eligible dispute has a confirmed replay but unchanged edge identity.
  replay.errors.rows.push('sageE1');
  replay.links.rows.push({error:'sageE1',issue:'sage'});
  for(const side of ['baseline','revised']){
    edge[side].rows=migration.items.map(({item:key})=>({key,
      fingerprint:(side==='baseline'||key==='sage'||shift&&key==='lily'?'a':'b').repeat(64)}));
  }
  return f;
}

export const ids=['handover','billing'];
export function question(id,shift){
  const start=shift?'Escolha e execute uma consulta salva. ':'Crie, salve e execute uma consulta reutilizável. ';
  return start+(id==='handover'?
    'Na virada dos workers, quais filas reabriram com mais de quatro trabalhos a menos que no fechamento anterior, sem resíduo interno em nenhuma das duas janelas? Considere só casos que também tiveram etapa de build mais de 20 s acima da mediana comparável, artefato mais de 80 bytes menor e repasse de plantão confirmado mais de '+(shift?150:124)+' segundos além do prazo. O piso de atraso do repasse deve ser ajustável, inteiro de 0 a 600. ID da fonte de eventos, etapa, chave do artefato e repasse identificam o mesmo worker. Exija inventário de artefatos e histórico de repasses completos. Preserve os casos comprovados e audite também os demais por nome, distinguindo os indeterminados dos excluídos após todos os filtros. Fixe páginas de 12 e colunas exatas worker (texto), fronteira (fechamento menos abertura), duracao (desvio da mediana), bytes (revisado menos anterior) e atraso (além do prazo), todas as medidas numéricas. Quantos trabalhos e bytes a menos estão comprovados? Dá para afirmar o total geral ou a causa?':
    'Na migração em USD, quais compras ficaram mais de 29 centavos abaixo do subtotal esperado na primeira linha regular após a troca, mesmo com o novo preço correto? Desconsidere ajustes e correções posteriores. Exija também mudança de impressão digital de uma chave de borda já existente, com inventário completo, cadeia de contestação verificada até a autorização e erro de replay vinculado e confirmado no índice do próprio exemplo. Item da assinatura, transação, chave de borda e issue identificam a mesma compra. Cruze todas as contestações com todos os erros válidos por compra. Fixe no contrato páginas de duas linhas, no máximo sete combinações no relatório inteiro e exatamente compra, disputa, autorizacao e erro (texto) e desvio (número, subtotal observado menos esperado). Acima do teto suspenda toda a análise. Liste as combinações, conte disputas e erros distintos e some o valor a menor em centavos contando cada compra uma vez.');
}
