import {composeDraft} from '../../../../packages/runtime/providers/pilot/host/draft.mjs';
import {list} from './cases.mjs';

export function brief(id,i,fields){
  const changed=i>=2;
  const task=id==='backlog'?
    'Que filas devem entrar na revisão do lote? Use os totais agregados nos dois períodos da Lambda. Exija resíduo anterior zero e abertura nova igual ao fechamento anterior. '+
    (changed?'No segundo período, o fechamento deve exceder em mais de 8 jobs o saldo explicado. ':'No segundo período, o fechamento deve ficar mais de 5 jobs abaixo do saldo explicado. ')+
    'Saldo explicado é abertura mais admitidos menos concluídos e demais saídas. '+
    'A chave da fila é também chave de configuração, rótulo dos artefatos e identificador de repasse. Exija mudança de impressão da chave já existente, repasse confirmado com mais de '+
    (changed?110:90)+' segundos além do prazo e artefatos existentes nas duas versões que cresceram mais de 64 bytes. Preserve cada artefato distinto. Acima de dez combinações suspenda tudo. '+
    'Suspenda se algum dos dois inventários estiver incompleto, se a cobertura dos repasses não for complete ou se o ledger global da Cloudflare tiver resíduo diferente de zero. '+
    'Filtre para crescimento global acima de 100 e pelo menos um deploy com sucesso no período posterior. Esses dois contextos são escalares. '+
    'Projete identificador de fila, chave do arquivo, aumento em bytes, atraso além do prazo, resíduo bruto assinado do segundo período e provedor de deploy'+
    (i===4?', instante de confirmação, tamanho anterior do arquivo e crescimento global':'')+'.':
    'Quais contestações da fila de revisão têm autorização verificada e replay confirmado no mesmo par? Os aliases locais foram reconciliados. Exija correspondência simultânea de transação (lado a do par canônico, issue do replay) e contestação (lado b, erro do replay). '+
    'Entre os pares pendentes, use apenas '+
    (changed?'os ainda aguardando análise, sem votos, há mais de 650 segundos. ':'os que têm votos conflitantes há mais de 450 segundos de idade do par. ')+
    'Conte a idade desde a primeira indicação, inclusive se os lados vieram invertidos. Não inclua pares já revisados. '+
    'Suspenda se o histórico de pares não tiver cobertura complete ou se o log de entregas estiver incompleto. '+
    'Dois filtros de contexto escalar. No período recente, mais de duas entregas atrasadas por novas tentativas, e no período posterior, fração de pagamentos com falha terminal superior a 0.15. '+
    'Projete transação, contestação, idade do par em segundos, autorização e provedor da fração de falhas'+
    (i===4?', primeira indicação em segundos Unix, quantidade de atrasos por novas tentativas e fração de falhas posterior':'')+'.';
  return task+' Um filtro sem correspondências produz zero linhas. Use estes nomes na ordem lógica descrita. '+fields.join(', ')+'.';
}

export function starter(id){
  return '\nRascunho do catálogo. Retorne apenas a declaração preenchida. Substitua select e pageSize, acrescente os filtros e as chaves locais dos arrays. Identidade local não implica relação entre fontes.\n'+JSON.stringify(composeDraft(list(id)));
}

export function decide(id,result){
  const first=id==='backlog';
  return 'Use todas as páginas. Retorne apenas JSON. Se suspenso, devolva {"decision":"unknown"}. Caso contrário, devolva count (total de linhas), ids ('+
    (first?'filas':'contestações')+' distintas em ordem alfabética), total ('+
    (first?'some late uma única vez por fila, mesmo com vários artefatos':'some age uma única vez por contestação')+
    '), decision ("review" se total for pelo menos '+(first?608:4888)+', senão "monitor"). Para zero linhas, ids é [] e count e total são 0.\n'+JSON.stringify(result);
}
