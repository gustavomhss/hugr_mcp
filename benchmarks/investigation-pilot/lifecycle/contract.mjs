import * as next from './fourth/prompts.mjs';
import * as fourth from './fourth/cases.mjs';
import * as third from './third/cases.mjs';
import * as prompt from './third/prompts.mjs';
import {problems} from './second/cases.mjs';
import {brief,starter,decide} from './second/prompts.mjs';
import {describeAvailability} from '../../../packages/runtime/providers/pilot/host/availability.mjs';
import {world,sources,stages} from './world.mjs';
import {catalogEntry} from '../../../packages/runtime/providers/pilot/catalog/diagnostics.mjs';
import {describeMeasurements} from '../../../packages/runtime/providers/pilot/catalog/measurements.mjs';
import {composeGuide} from '../../../packages/runtime/providers/pilot/host/compact.mjs';

export const fields=(id,i)=>id==='rollback'?['stage','file','error','bytes','slow','origin',...i===4?['median','previous','growth']:[]]:
  id==='outage'?['at','first','second','notice','transfer','gap','origin',...i===4?['balance','late','age']:[]]:
  id==='backlog'?['queue','artifact','bytes','late','balance','origin',...i===4?['ack','previous','growth']:[]]:
  id==='appeals'?['transaction','dispute','age','authorization','origin',...i===4?['since','retries','rate']:[]]:
  id==='pipeline'?['worker','error','boundary','slow','rule','origin',...i===4?['observed','median','growth']:[]]:
  id==='settlement'?['at','invoice','notice','gap','deviation','origin',...i===4?['balance','late','transfer']:[]]:
  id==='release'?
  (i===4?['component','bytes','late','routeP95','observer','ackTime','newBytes']:['component','bytes','late','routeP95','observer']):
  (i===4?['invoice','caseId','failure','signedMinor','processor','authorization','expected','late']:['invoice','caseId','failure','signedMinor','processor']);
export const pageSize=i=>i===4?2:4;
const money='In the price verifier, wrong_subtotal means the target price is correct but the first regular line differs. differenceMinor = observed minus expected. Only verified dispute links and confirmed replay checks qualify.';
const drift='In the rehearsal comparison, regressed means a pass turned into a failure without a parameter or criterion change. In the two inventories, changed requires an existing key in both. delta = revised minus baseline bytes.';
function schema(id,i,full){
  const f=full?{...world(id,i),publishDataModes:true}:null;
  return sources(id).map(source=>{
    const {fields,measurements,allowedValues,nullableFields,fieldNotes}=describeMeasurements(catalogEntry(source));
    if(full){
      const config=f.host.sources.find(s=>s.id===source);
      const mode=config?{live:config.options.live}:{synthetic:true};
      return {source,fields,measurements,allowedValues,nullableFields,fieldNotes,...describeAvailability(f,source),mode};
    }
    return {source,fields,...measurements?{measurements}:{}};
  });
}
function rules(id,i){
  if(fourth.problems.includes(id))return next.brief(id,i,fields(id,i));
  if(third.problems.includes(id))return prompt.brief(id,i,fields(id,i));
  if(problems.includes(id))return brief(id,i,fields(id,i));
  const output=fields(id,i).join(', ');
  const info=id==='release'?
    'No checkout, quais componentes mudaram de hash entre builds independentes, tiveram mudança de impressão digital da chave de configuração já existente, regrediram no ensaio sob os mesmos parâmetros e tiveram repasse confirmado mais de '+(i>=2?135:90)+' segundos após o prazo? Cruze por identidade de arquivo, chave de configuração, etapa do ensaio, transferência e chave do inventário de artefatos. '+
    (i>=2?'Exija também que o artefato tenha encolhido mais de 65 bytes. ':'Inclua qualquer variação de tamanho. ')+
    'Só inclua linhas se o p95 da rota após a virada superar 650 ms. É contexto escalar, sem chave por componente. Exija inventários completos de configuração e de artefatos. '+
    'Projete na ordem lógica ID, variação assinada do tamanho em bytes, segundos além do prazo, p95 posterior e seu provedor'+(i===4?', instante de confirmação e tamanho revisado em bytes':'')+'.':
    'Na conciliação de assinaturas BRL, use a primeira linha regular com preço novo correto. Exija subtotal '+(i>=2?'mais de 31 centavos acima':'mais de 23 centavos abaixo')+
    ' do esperado e repasse confirmado mais de '+(i>=2?105:90)+' segundos após o prazo. Cruze por compra todas as contestações com autorização verificada e todos os erros de replay confirmados no índice do exemplo. Item, transação, issue e transferência são a mesma chave. Preserve cada par contestação × erro. Acima de oito combinações suspenda o relatório inteiro. '+
    'Só inclua linhas se o valor nominal de pedidos integralmente pagos após a virada superar 2000 centavos BRL. Este total é um contexto escalar, sem chave por compra. Exija BRL tanto na medição (BRL) quanto na migração (brl). '+
    'Projete na ordem lógica compra, contestação, erro, desvio assinado em centavos e provedor da medição de pedidos pagos'+(i===4?', autorização, subtotal esperado e segundos além do prazo':'')+'.';
  return info+' Exija histórico completo de repasses (coverage = complete, estado acknowledged). Se uma pré-condição de cobertura ou moeda falhar, suspenda tudo. Um limiar não atingido produz zero linhas. Nomes de colunas exatos: '+output+'.';
}

export function authorPrompt(arm,id,i,prior,full=false){
  const common='Gere um artefato reutilizável para dados sintéticos. Sem exemplos resolvidos. Preserve provedores intercambiáveis pelos IDs de medição. '+
    rules(id,i)+'\n'+(fourth.problems.includes(id)||third.problems.includes(id)||problems.includes(id)?'':id==='release'?drift:money)+'\nContratos de leitura. Campos com [] indicam arrays no objeto de resposta. '+JSON.stringify(schema(id,i,full))+
    (full?'\nUse somente as condições pedidas. Respeite allowedValues e unavailableFields. mode descreve os dados vinculados, inclusive em simulação. A ausência de um campo opcional não exigido não suspende o relatório.':'');
  const sqlike='Devolva só a declaração YAML ou JSON HuGR, operation compose. Use os IDs de source exatamente. output.pageSize = '+pageSize(i)+'. Não declare inputs. Valores escalares de contexto ficam sem on. where filtra, require suspende o relatório se falso. '+(full?'Formato do arquivo, direto na raiz: '+JSON.stringify(composeGuide.declaration)+'\n'+
    composeGuide.rules.join(' ')+' Paths in on, where and require are local to the source. Use the alias prefix only in select.':JSON.stringify(composeGuide));
  const js='Devolva só uma expressão função JavaScript síncrona (data) => { ... }. data[source] é o objeto de resposta normalizado de cada contrato (exemplo genérico data["id"].rows). Retorne o array de objetos, [] se vazio ou null quando suspenso. Não use bibliotecas, async, APIs do host ou markdown. A paginação de '+pageSize(i)+' linhas é externa.';
  return common+'\n'+(arm==='ts'?next.typed(pageSize(i)):arm==='yaml'?sqlike.replace('YAML ou JSON','YAML em blocos'):arm==='hugr'?sqlike+(third.problems.includes(id)?prompt.starter(id):problems.includes(id)?starter(id):''):js)+'\nEtapa '+stages[i]+(prior?'\nAtualize o artefato anterior e forneça a versão completa.\n'+prior:'');
}
export function decisionPrompt(id,i,result){
  if(fourth.problems.includes(id))return next.decide(id,result);
  if(third.problems.includes(id))return prompt.decide(id,result);
  if(problems.includes(id))return decide(id,result);
  const release=id==='release';
  return 'Use todas as páginas do relatório sintético. Devolva somente JSON. Se suspenso retorne {"decision":"unknown"}. Caso contrário, devolva decision ("review" se o total for pelo menos '+(release?977:211)+', senão "monitor"), count (linhas), ids (lista de '+(release?'component':'invoice')+' distintos em ordem alfabética) e total ('+
    (release?'soma de late em segundos':'soma do valor absoluto de signedMinor em centavos, uma vez por compra mesmo com vários pares')+'). Para zero use count e total 0 e ids [].\n'+JSON.stringify(result);
}
