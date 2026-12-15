import {composeDraft} from '../../../../packages/runtime/providers/pilot/host/draft.mjs';
import {list} from './cases.mjs';

export function brief(id,i,fields){
  const first=id==='pipeline',change=i>=2;
  const task=first?
    'Quais workers merecem revisão após o lote? Quero somente o subconjunto verificável, mesmo com evidência parcial em outras linhas. O operador atribuiu o mesmo alias à fila Lambda, etapa do build, incidente e issue do replay. '+
    'Exija resíduos internos iguais a zero nos dois períodos da fila e fronteira comparável. A abertura seguinte deve ficar '+
    (change?'mais de 9 jobs ABAIXO':'mais de 7 jobs ACIMA')+' do fechamento anterior. boundaryDifference armazena fechamento anterior menos abertura seguinte. '+
    'Exija que a etapa tenha ficado mais de '+(change?35:24)+' segundos acima da mediana comparável. Para o incidente, a regra retornada precisa divergir da solicitada (rule_mismatch). '+
    'Preserve uma linha por erro de replay confirmado para essa issue. Acima de 9 linhas suspenda tudo. '+
    'Dois contextos escalares independentes sem chave. Suspenda se o resíduo global do ledger Cloudflare não for zero. Filtre para crescimento global maior que 100 e ao menos um deploy bem-sucedido no período posterior. '+
    'Projete alias da fila, ID do erro, diferença bruta de fronteira com sinal original, aumento de duração, regra solicitada, provedor de deploy'+
    (i===4?', regra retornada, mediana de duração e crescimento global':'')+'.':
    'Quais lotes de liquidação exigem revisão? A chave das quatro séries é o segundo Unix exato comum ao fechamento do intervalo, primeira linha regular após a migração por item, aviso de rede e confirmação do repasse. Não use a hora do pedido. Coincidência não prova causa. '+
    'O saldo no fechamento menos saldo anterior e líquido do intervalo deve ser '+(change?'maior que 26':'menor que -17')+' centavos. '+
    'Exija preço novo correto com subtotal incorreto (wrong_subtotal), observado estritamente '+(change?'abaixo':'acima')+' do esperado. '+
    'Somente avisos classificados como coincides e repasses acknowledged com atraso superior a '+(change?115:80)+' segundos além do prazo. '+
    'Preserve todos os pares item × aviso no mesmo segundo. Acima de 12 linhas suspenda tudo. '+
    'Suspenda se qualquer um dos dois contratos monetários não estiver em brl, se o inventário ou a lista de avisos for incompleta ou se o histórico de repasses não tiver cobertura complete. '+
    'A fração de pagamentos com falha terminal no período posterior é contexto escalar sem chave e precisa superar 0.15. '+
    'Projete segundo de fechamento, item, ID do aviso, diferença de saldo com sinal, desvio assinado do subtotal, provedor da fração de falhas'+
    (i===4?', saldo no fechamento, segundos além do prazo e ID do repasse':'')+'.';
  return task+' Descarte linhas com medidas nulas nos filtros. Limiar não atingido produz zero linhas. Use exatamente estes nomes, na ordem lógica descrita. '+fields.join(', ')+'.';
}

export function starter(id){
  return '\nRascunho do catálogo. Retorne apenas a declaração preenchida. Substitua select e pageSize, acrescente os filtros e as chaves locais dos arrays. Identidade local não implica relação entre fontes.\n'+JSON.stringify(composeDraft(list(id)));
}

export function decide(id,result){
  const first=id==='pipeline';
  return 'Use apenas as linhas verificadas em todas as páginas, sem extrapolar para casos ausentes. Retorne apenas JSON. Se suspenso, devolva {"decision":"unknown"}. Caso contrário, devolva count (número total de linhas), ids ('+
    (first?'workers distintos em ordem alfabética':'segundos de fechamento distintos em ordem numérica, como números')+'), total ('+
    (first?'some slow uma única vez por worker, mesmo com vários erros':'some o valor absoluto de gap uma única vez por segundo, mesmo com vários pares')+
    '), decision ("review" se total for pelo menos '+(first?211:177)+', senão "monitor"). Para zero linhas, ids é [] e count e total são 0.\n'+JSON.stringify(result);
}
