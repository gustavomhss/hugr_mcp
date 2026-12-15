import {mkdirSync,writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {savedLibrary,savedWorkspace} from '../../../packages/runtime/providers/pilot/host/discovery.mjs';
import {museRequest} from '../authoring-trial.mjs';
import {conversation} from '../autonomous/run.mjs';
import {withTools} from '../autonomous/session.mjs';
import {plans,workspace} from './library.mjs';

const intro='Use apenas uma consulta salva que corresponda exatamente ao pedido. Sem correspondência, diga o que falta e não execute nenhuma. ';
const drill=(floor,bytes=70)=>intro+'No ensaio de recuperação quais etapas passaram a falhar com critérios e parâmetros idênticos, embora o build tenha ficado mais de 12 s mais rápido que a mediana comparável? Exija abertura com mais de 6 trabalhos acima do fechamento anterior, sem resíduo nas duas janelas, artefato com crescimento superior a '+bytes+' bytes e repasse confirmado mais de '+floor+' segundos além do prazo. Etapa, fila, artefato e repasse têm o mesmo ID. Exija inventário e repasses completos. Liste ensaio, saldo (fechamento menos abertura), tempo (atual menos mediana), tamanho (variação) e atraso. Audite por nome todas as filas excluídas e indeterminadas após os cruzamentos. Some o acréscimo de trabalhos e os segundos poupados nos casos comprovados. Há total geral ou prova de causa?';
const charge=floor=>intro+'Na virada de preços em USD, quais pedidos tiveram mais de 31 centavos de excesso na primeira linha regular, com preço novo correto, artefato mais de 60 bytes menor e repasse confirmado mais de '+floor+' s além do prazo? Inventário e repasses completos. Item, transação, issue, artefato e repasse têm o mesmo ID. Cruze por pedido cada contestação com autorização verificada e cada erro de replay confirmado no próprio índice. Páginas de duas linhas e teto global de nove combinações. Se exceder, suspenda a análise toda. Caso contrário liste pedido, contestação, erro, excesso, variação em bytes e atraso em segundos. Quantas contestações e erros distintos? Some o excesso e os bytes poupados uma vez por pedido.';
export const questions={drill:drill(120),claims:charge(120),shiftDrill:drill(160),shiftClaims:charge(150),absent:drill(120,72)};
// Reproduce the original model-visible directory exactly for the first pair.
// Both variants use the same selection checks, execution and paging.
function initial(f){
  const session=savedWorkspace(f,plans);
  const find=session.tools.get('find_saved');
  find.descriptor.description='Start here. Narrow the library by a distinctive output column or source from the enums, or omit both to browse. Check all filters and limits, including the sign. No reads.';
  session.tools.get('run_saved').descriptor.description='Select one listed digest and run it once. Supply inputs and check all signed metrics against the question in expect (alias.metric, lt/gt/eq, value). Use [] if none. Stop if no exact match. Returns summary and first pages. Follow remaining.rows until exhausted. Use remaining.audit for source decisions. Partial totals are unknown. Abstain on inconclusive.';
  const invoke=find.invoke;
  find.invoke=async(...args)=>{
    const reply=await invoke(...args);
    for(const q of reply.structuredContent.queries??[])delete q.expectMetrics;
    reply.content[0].text=JSON.stringify(reply.structuredContent);
    return reply;
  };
  return session;
}

export const arms=['original','workspace'];
export function session(arm,id,fn){
  const f=workspace(id.startsWith('shift'));
  return withTools(arm==='named'?savedWorkspace(f,plans):arm==='workspace'?initial(f):savedLibrary(f,plans,{review:true}),fn,{current:true});
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const dir=process.argv[2];
  mkdirSync(dir);
  let last=0;
  trials: for(const [i,id] of Object.keys(questions).entries())for(const arm of process.argv[3]==='--named'?['named']:i%2?arms.toReversed():arms){
    const {request,usage}=museRequest(true,8192);
    const save=r=>writeFileSync(dir+'/'+arm+'-'+id+'.json',JSON.stringify(r,null,2)+'\n');
    const result=await conversation(questions[id],{usage,async request(...args){
      await delay(Math.max(0,3200-(Date.now()-last)));
      last=Date.now();
      return request(...args);
    }},save,fn=>session(arm,id,fn));
    save(result);
    console.log(arm,id,result.stop,result.turns.length);
    if(result.stop?.startsWith('OpenRouter HTTP 40'))process.exitCode=1;
    if(process.exitCode)break trials;
  }
}
