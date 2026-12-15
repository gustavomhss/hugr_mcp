export function brief(id,i,fields){
  const revised=i>=2;
  const question=id==='rollback'?
    'Que regressões de build justificam revisar um rollback? Cruze pelo identificador comum da etapa do build, passo de ensaio, rótulo de arquivo e issue. Exija duração mais de 32 segundos acima da mediana de pelo menos três amostras, regressão de sucesso para falha sem mudança de parâmetros ou critério no ensaio e vínculo de erro confirmado. Considere arquivos presentes nas duas versões que '+
    (revised?'cresceram mais de 77':'encolheram mais de 49')+' bytes. Preserve o produto de arquivos e erros da etapa. Só inclua linhas se a fila global cresceu mais de 100 e houve algum deploy bem sucedido no período recente. Suspenda se os inventários de arquivos estiverem incompletos ou se o resíduo do ledger da fila não for zero. '+
    'Campos na ordem pedida: etapa, chave do arquivo, erro, variação assinada de bytes (novo menos antigo), segundos acima da mediana, provedor dos deploys'+(i===4?', mediana em segundos, bytes antigos, crescimento da fila':''):
    'Investigue reconciliação durante falhas de rede. Correlacione o instante exato em segundos do checkpoint, primeira indicação de cada par de incidentes ainda pendente (independente da ordem), aviso de prefixo atribuído que coincide com a janela e confirmação do repasse. Preserve cada combinação de par e aviso distinta nesse instante. Considere apenas repasses confirmados mais de 95 segundos além do prazo. Exija '+
    (revised?'par aguardando revisão sem votos e saldo observado mais de 41 centavos acima do explicado':'par com votos conflitantes e saldo observado mais de 23 centavos abaixo do explicado')+
    ' no próprio intervalo. Só inclua linhas quando a fração recente de pagamentos com falha terminal exceder 15%. Suspenda se a moeda do ledger não for brl, se faltar cobertura completa dos pares ou dos repasses ou se inventário de prefixos ou avisos estiverem incompletos. '+
    'Campos na ordem pedida: instante, primeiro e segundo IDs canônicos do par, ID do aviso, ID do repasse, diferença assinada em centavos (observado menos explicado), provedor da fração de falhas'+(i===4?', saldo observado em centavos, segundos além do prazo, idade do par em segundos':'');
  return question+'. Nomes exatos: '+fields.join(', ')+'. Acima de 12 combinações após filtros suspenda o relatório inteiro. Fora das causas de suspensão, nenhuma correspondência é um relatório vazio válido.';
}
export function decide(id,result){
  const first=id==='rollback';
  return 'Use todas as páginas. Retorne apenas JSON. Se suspenso, devolva {"decision":"unknown"}. Caso contrário devolva count (número de linhas), ids ('+
    (first?'etapas':'repasses')+' distintos em ordem alfabética), total (some '+
    (first?'slow uma vez por etapa':'o valor absoluto de gap uma vez por repasse')+
    ' independente das combinações) e decision ("review" se total for pelo menos '+(first?269:307)+', senão "monitor"). No vazio, ids é [] e count e total são 0.\n'+JSON.stringify(result);
}
export function typed(pageSize){
  return 'Devolva apenas a expressão TypeScript query({a:from("id").on("rows[].key").where("rows[].x","gt",0), b:from("id2").require("complete","eq",true)}, {column:"a.rows[].key"}, {pageSize:'+pageSize+'}). Use um alias por fonte, um array por alias. on recebe chaves locais na ordem, omita para contexto escalar. Encadeie where para filtrar e require para suspender se um pré-requisito escalar falhar. Use eq, gt ou lt. Para métricas com nome use .metric("nome","lt",-4) em vez de where. Para muitos-para-muitos adicione maxRows numérico nas opções junto a pageSize. Só literais, sem imports ou markdown.';
}
