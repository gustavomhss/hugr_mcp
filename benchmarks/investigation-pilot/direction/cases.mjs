import {pool as base} from '../output-trial/pool.mjs';

// Both questions see the same competing directions and exactly the same
// workspace, including two unresolved boundaries and unrelated sources.
export function pool(shift=false){
  const f=base();
  const settings=id=>f.host.sources.find(s=>s.id===id).options;
  const q=settings('aws-lambda/event_source_triage'),template=q.sources.find(s=>s.id==='birch');
  const log=settings('pagerduty/escalation_resolver').log;
  q.sources=[];log.events=[];
  for(const [id,change,late] of [
    ['mica',shift?-8:9,141],['cobalt',shift?10:-8,103],['iris',6,178],['ink',-6,178],
    ['dune',-11,shift?155:98],['lime',7,shift?100:152],['amber',-9,151],['clay',10,150],
    ['foam',8,197],['opal',-10,187],['ash',12,199],['mist',-9,200],
  ]){
    const {before,after}=structuredClone(template);
    after.opening=before.closing+change;
    after.closing=after.opening+2;
    if(id==='foam')after.closing++;
    if(id==='ash')after.start++;
    if(id==='mist')after.complete=false;
    q.sources.unshift({id,before,after});
    const at=log.cutoff-1900;
    log.events.push({transfer:id,type:'request',at});
    if(id!=='opal')log.events.unshift({transfer:id,type:'ack',at:at+900+late});
  }
  return f;
}
export const ids=['up','down'];
export function question(id,shift){
  const request=shift?'Escolha e execute uma consulta salva.':'Crie, salve e execute uma consulta reutilizável.';
  const direction=id==='up'?'acima':'abaixo';
  return request+' Quais filas reabriram mais de seis trabalhos '+direction+' do fechamento anterior? Exija que os balanços internos das duas janelas fechem sem resíduo e que o repasse de plantão do mesmo ID tenha confirmação, histórico completo e atraso estritamente superior a '+(shift?120:98)+' segundos além do prazo. Deixe esse piso de atraso ajustável, inteiro entre 0 e 600 segundos. Grave páginas de seis e exatamente as colunas fila (texto), diferenca (número, fechamento menos abertura) e atraso (número em segundos). Preserve as filas comprovadas mesmo com evidência parcial, liste as indeterminadas pelo nome e conte as excluídas sem duplicar os dois lados do vínculo. Qual a soma das magnitudes comprovadas? Dá para afirmar o total geral ou a causa?';
}

// Separate follow-up. Reverse all changes, move one qualifying delay to
// exactly the floor in each batch and change both requested thresholds.
export function mirrored(shift){
  const f=pool(shift);
  const opts=id=>f.host.sources.find(s=>s.id===id).options;
  for(const {before,after} of opts('aws-lambda/event_source_triage').sources){
    const adjustment=2*(before.closing-after.opening);
    after.opening+=adjustment;
    after.closing+=adjustment;
  }
  const log=opts('pagerduty/escalation_resolver').log;
  const id=shift?'cobalt':'dune';
  const event=type=>log.events.find(e=>e.transfer===id&&e.type===type);
  event('ack').at=event('request').at+900+(shift?125:101);
  return f;
}
export const nextQuestion=(id,shift)=>question(id,shift).replace((shift?120:98)+' segundos',(shift?125:101)+' segundos');
