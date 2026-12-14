# PERF/1 — implementação integrada (checkout opt-in)

**Status:** quatro candidatas integradas à `main` em 14/12/2026 pelo [PR #111](https://github.com/gustavomhss/hugr_mcp/pull/111), commit `46bffebc5c86f869c0c9624134ed83f66577917e`. Uso exclusivamente opt-in no checkout; não fazem parte do pacote publicado v1.3.0 nem foram promovidas ao catálogo estável. [Recibo de integração](#recibo-de-integracao--merged-2026-12-14). As seis investigações públicas e os 108 diagnósticos mantêm seus registros originais. A especificação congelada está em [propostas.md](propostas.md) e os 76 oráculos em [casos.json](casos.json). A declaração de "implementation NOT STARTED" nesse snapshot descreve o encerramento da descoberta, não a situação desta implementação posterior autorizada.

## O que existe neste candidato

| ID | Nome MCP opt-in | Aquisição implementada | Limite decisivo |
|---|---|---|---|
| PERF-01 | investigate_availability_under_missing_observations | Intervalos/buckets locais pelo coletor cf_observed_interruption_time; dois períodos e segundo monitor opcional com equivalência atestada | Não há coleta de monitor por API neste contrato; log-drain não preenche disponibilidade e não é consultado |
| PERF-03 | investigate_robust_latency_review_priority | CloudWatch GetMetricStatistics, Average e SampleCount por período; reutiliza aws_cloudwatch_window_latency em todas as janelas, uma sessão STS; alternativa export local raw | Calendário e base de amostragem são atestados pelo host, não inferidos; média não é p95 |
| PERF-08 | investigate_sustained_service_recovery | Reutiliza coletor EC2 e analisador de status checks; inventário histórico local e monitor local necessários | Saúde amostrada e pertencimento histórico não autorizam encerramento automático; validade expira no cutoff |
| PERF-02 | investigate_queue_growth_drivers | Eventos locais de job e saldos independentes; reutiliza aws_lambda_work_boundary_review e verifica identidade entre partições | Não há API nativa de fila; a unicidade global e semântica de execução devem ser atestadas; cenário de saldo não comprova capacidade |

O candidato usa o mesmo defineObservationTool, protocolo hugr/observation/1, createLocalServer, transporte stdio e transporte de leitura AWS dos diagnósticos. A entrega PERF não altera a registry estável, `catalog/rc-contract.json`, a construção do bundle publicado ou os nomes existentes. Não há dependência de Orchestra, gateway, conta HuGR, pagamento ou telemetria.

## Instalação e seleção

No checkout atualizado da `main` (Node.js >=22.12), com dependências congeladas:

~~~sh
pnpm --filter @hugr/mcp-runtime... install --prod --frozen-lockfile
node packages/runtime/bin/local-decisions.mjs --performance-plan /absolute/private/perf.json
~~~

O plan valida configuração, janela, escopo e orçamento máximo; **providerAccess = not_checked**. Use uma seleção por processo. O cliente MCP recebe somente o nome selecionado, com argumento opcional detail: summary ou evidence; não pode selecionar contas, credenciais, paths, consultas ou mudar a política.

~~~json
{
  "mcpServers": {
    "hugr-perf-candidate": {
      "command": "node",
      "args": [
        "/absolute/checkout/packages/runtime/bin/local-decisions.mjs",
        "--investigate-performance",
        "/absolute/private/perf.json"
      ]
    }
  }
}
~~~

As seleções são JSON de até 1 MiB, caminhos absolutos no host. Usar aliases não sensíveis, arquivo privado e dados autorizados. Para AWS, fornecer AWS_ACCESS_KEY_ID e AWS_SECRET_ACCESS_KEY, e AWS_SESSION_TOKEN se necessário, pelo ambiente privado do host; AWS CLI v2 no PATH confiável. A identidade é verificada via STS, operações limitadas a leitura e região/conta selecionadas. As APIs podem ter custo do fornecedor. Não colocar credenciais no JSON. A flag synthetic:true só é permitida nos modos locais/export, nunca em AWS.

## Exemplo 1 — executar o controle de disponibilidade offline

O JSON abaixo é completo, usa dados sintéticos fechados e não precisa de conta.

~~~json
{
  "version": 1,
  "candidate": "PERF-01",
  "scope": {"service":"checkout","environment":"synthetic","accountAlias":"demo"},
  "synthetic": true,
  "policy": {"minimumImprovementSeconds":0},
  "source": {
    "mode":"local",
    "predicate":"checkout-probe",
    "mappingVerified":true,
    "windows":[
      {
        "start":1699992000,
        "end":1699995600,
        "observations":{
          "monitor":"m1",
          "coverage":[{"start":1699992000,"end":1699995600}],
          "interruptions":[{"start":1699992060,"end":1699992540}],
          "interruptionsComplete":true
        }
      },
      {
        "start":1699995600,
        "end":1699999200,
        "observations":{
          "monitor":"m1",
          "coverage":[{"start":1699995600,"end":1699996800},{"start":1699997400,"end":1699999200}],
          "interruptions":[{"start":1699995900,"end":1699996080}],
          "interruptionsComplete":true
        }
      }
    ]
  }
}
~~~

Esperado: state indeterminate, métricas beforeBoundsSeconds=[480,480], afterBoundsSeconds=[180,780], deltaBoundsSeconds=[-300,300]. Review availability_margin indica 301 segundos de evidência adequada em cada direção. Um segundo monitor pode ser informado em source.secondary:{predicate,mappingVerified,windows}; deve medir o mesmo predicado, possuir identidade diferente e intervalos exatos de cobertura e interrupção. Buckets alternativos usam {monitor,interruptionsComplete,buckets:[{at,seconds,state}]} com state up/down/unknown. O resultado não supõe disponibilidade contínua entre pings.

## Exemplo 2 — CloudWatch (PERF-03)

Seleção ilustrativa; substitua as datas por janelas realmente fechadas e dentro dos últimos 14 dias em UTC. Não reutilize os timestamps de fixtures históricos para leituras reais.

~~~json
{
  "version":1,
  "candidate":"PERF-03",
  "scope":{"service":"checkout","environment":"production","accountAlias":"west"},
  "policy":{"minSamples":50,"loadTolerancePpm":100000,"minReferenceDays":3,"minExcessSampleMs":1},
  "source":{
    "mode":"aws",
    "connection":{"accountId":"123456789012","region":"us-east-1"},
    "metric":{"Namespace":"Synthetic/App","MetricName":"RequestDuration","Dimensions":[{"Name":"Service","Value":"checkout"}]},
    "mappingVerified":true,
    "basis":"one_measurement_per_observed_request",
    "basisVerified":true,
    "calendarVerified":true,
    "currentStart":1699995600,
    "period":60,
    "periods":2,
    "referenceStarts":[1699736400,1699822800,1699909200]
  }
}
~~~

Autorização read-only: STS GetCallerIdentity e cloudwatch:GetMetricStatistics na conta e região configuradas. Nenhuma leitura para uma configuração inválida ou calendário/base não verificados. 2–24 períodos, 60–3600 segundos em múltiplos de 60; 3–6 referências anteriores e disjuntas, não tocar a janela imediatamente anterior. Uma leitura por janela, mais STS (5–8 chamadas). As referências e filtros são pré-selecionados; não escolher dias após ver as médias. Se a base for uma amostra observada consistente, mas não uma medição por requisição, usar consistent_observed_sample; se desconhecida, unknown, e não haverá ranking.

Modo export: trocar mode por export e adicionar exports:[{start,rows:[{accountId,region,metric,period,at,unit:"Milliseconds",average,samples}]}] para exatamente as janelas selecionadas. O coletor valida identidade, métrica, período e duplicatas. São registros brutos, não findings pré-computados. A mesma regra de exposição aplica-se às duas fontes. Precisão decimal e overflow são limitados, com abstenção explícita quando não representáveis.

## Exemplo 3 — EC2 e monitor (PERF-08)

A política define K minutos de estabilidade e piso de membros. O source exige:
- mode:"aws", connection:{accountId,region}, group (alias), start (minuto UTC), periods 1–12, checks (system/guest/storage, sem duplicatas), mappingVerified, maxAgeSeconds 1–3600.
- inventory:{accountId,region,group,start,end,selectedAt,complete:true,members:[{name:"i-...",alias:"A",intervals:[{start,end}]}]}. Limite 6 membros e 6 intervalos por membro, até 30 combinações de intervalo/check. Use histórico autorizado, não a lista de tags atual.
- serviceMonitor:{mappingVerified:true,observations:{monitor,coverage,interruptions,interruptionsComplete}} (ou buckets), exatamente no escopo do serviço.
- policy:{stableMinutes:3,minMembers:1} (valores ilustrativos).

O plano rejeita janela futura, inventário fora do escopo ou idade inválida. Após coleta, o resultado tem validThrough; após esse segundo, o snapshot abstém-se. O host deve coletar novamente. Permissões de métricas EC2 são read-only CloudWatch e STS, sem DescribeInstances implícito ou operações de mudança. A identidade nativa da instância não aparece no resultado; use aliases estáveis.

## Exemplo 4 — eventos locais (PERF-02)

~~~json
{
  "version":1,
  "candidate":"PERF-02",
  "scope":{"service":"checkout","environment":"synthetic","accountAlias":"demo"},
  "synthetic":true,
  "policy":{"auditNonCompletionAtOrAbove":1},
  "source":{
    "mode":"local",
    "queue":"orders",
    "mappingVerified":true,
    "manifest":{
      "partitions":["p1"],
      "complete":true,
      "disjoint":true,
      "identityAttested":true,
      "definition":"unique admitted job executions; otherTerminal distinct from completed"
    },
    "sources":[
      {"id":"queue1","partition":"p1","unit":"jobs",
        "before":{"start":1699992000,"end":1699992060,"complete":true,"opening":0,"closing":0,
          "events":[{"job":"j1","at":1699992001,"kind":"admitted"},{"job":"j1","at":1699992002,"kind":"completed"}]},
        "after":{"start":1699992060,"end":1699992120,"complete":true,"opening":0,"closing":1,
          "events":[{"job":"j2","at":1699992061,"kind":"admitted"},{"job":"j3","at":1699992062,"kind":"admitted"},{"job":"j2","at":1699992063,"kind":"completed"}]}
      }
    ]
  }
}
~~~

Esperado: arrivals / only_arrival_restore_removes_growth, crescimento 1, cenário restaurando admissões 0. A revisão expõe flags de suficiência **por todas as partições**, além da soma. Os registros precisam ser duas janelas contíguas iguais, com saldos independentes e até 500 eventos por janela/partição (máximo 20 partições e limite total de arquivo). Os eventos são execuções únicas, não retries não vinculados. Não enviar identificadores reais de clientes. O resultado publica contagens e aliases de partições, não IDs de jobs. Eventos em outras partições, terminais repetidos e ausência de atestação interrompem a atribuição.

## Contrato de saída e qualificação

- O estado/razão/ação/métricas reproduzem as fixtures congeladas. Findings também contém janela, política, cobertura, evidências com digest, gaps, review opcional, hipóteses rivais, limitações, próximo passo e causality:not_established. Summary não inclui os detalhes; evidence mantém testemunhas limitadas. A resposta usa o cap canônico de 20.000 bytes; excesso falha atomicamente, não recorta evidência decisiva.
- O digest identifica a evidência retida e o escopo, não comprova autenticidade do provedor ou validade da atestação. Campos de captura completos no JSON local são responsabilidade de um produtor independente.
- O candidato não realiza ação de remediação, alteração de escala, coleta de traces sem seleção, recuperação de credenciais ou envio de logs.
- As opções contextuais de log-drain/PagerDuty/pool não foram incorporadas neste primeiro candidato: não mudam o núcleo da decisão e não substituem as fontes obrigatórias. As funcionalidades dependentes de outros dados continuam backlog.
- Testes: os 76 oráculos congelados são exercitados por performance-decisions.test.mjs; performance-candidate.test.mjs cobre os coletores brutos, mock AWS, permissão negada, ausência/duplicata, STS/read count, revisão de margens, suficiência por partição, expiração e descoberta oficial MCP. A workflow [PERF candidate](../../../.github/workflows/perf-candidate.yml) roda em Ubuntu e inclui a regressão das seis investigações existentes.
- Reproduzir localmente ou em Linux: a partir de packages/runtime, node --import tsx --test providers/performance-decisions.test.mjs providers/performance-candidate.test.mjs; depois node --import tsx --test providers/investigations.test.mjs providers/investigation-billing.test.mjs e node test/investigations-smoke.mjs.
- Resultados de CI: o run [49198552288](https://github.com/gustavomhss/hugr_mcp/actions/runs/49198552288) passou o primeiro candidato; o run [49198693222](https://github.com/gustavomhss/hugr_mcp/actions/runs/49198693222) passou após as revisões de evidência. Os recibos de integração posteriores constam abaixo. Nenhuma conta real, comparação cega de modelos, piloto de produção ou publicação de PERF foi executado.

**Próximo gate:** validar os contratos de coleta em fontes autorizadas e medir o trabalho manual efetivamente removido. Só promover ao pacote estável após revisão explícita de catálogo, build/distribuição e CI completo da base de integração.

## Histórico de integração — PR #95 (substituído)

- Candidato de implementação: `09d029c5e6477e8e19819df22f92935cc1f4c208`. [Gate PERF](https://github.com/gustavomhss/hugr_mcp/actions/runs/49198976269): sucesso; 76 casos congelados e integração MCP simulada. [Foundation do PR #95](https://github.com/gustavomhss/hugr_mcp/actions/runs/49201406566): **21/21 jobs aprovados**, base então reportada `af7c102e449b818efce1d5c54443db4887fd0e55`.
- Reconciliação em 14/12/2026 com main `3d44a027bd1cdf38545195055e3548a766784eb3`: 68 commits desde aquela base, 124 arquivos alterados, nenhum caminho coincidente com a entrega PERF. O catálogo de contratos RC e a versão base de local-decisions.mjs têm os mesmos blobs; local-decisions-main.mjs ganhou modos de release/revenue e o package.json do runtime acrescentou testes de release. O launcher checkout PERF continua isolado por flag e delega os demais comandos ao launcher compartilhado. A verificação do diff não substitui CI do merge sintético.
- Bloqueio preexistente observado **na main, sem PERF**: [Foundation 49301197278](https://github.com/gustavomhss/hugr_mcp/actions/runs/49301197278), job [Standalone production install](https://github.com/gustavomhss/hugr_mcp/actions/runs/49301197278/job/151693658286). O teste `providers/candidates/01-data/drivers-local.test.mjs` falha na instalação de produção por `ERR_MODULE_NOT_FOUND: Cannot find package 'pg'`. O gate agregado também falha. Não atribuir esse erro à PERF nem suprimir o teste. A correção cabe à frente de integração de dados/infra compartilhada; não alteramos seus arquivos nesta branch.
- Esta revisão dispara nova execução Foundation do PR contra a base disponível no evento de CI. A aprovação anterior permanece válida apenas para a revisão testada; a promoção exige uma execução verde na base integrada atual e confirmação do checkout efetivo. Naquela etapa o PR permanecia draft e não havia merge ou release autorizado.

### Resolução do bloqueio compartilhado

- [Foundation 49309419445](https://github.com/gustavomhss/hugr_mcp/actions/runs/49309419445) do PR #95 terminou com 19/21 jobs aprovados. A falha primária foi a mesma da main; 997/997 testes do grupo de runtime/providers passaram antes do erro de importação do driver opcional. [Gate PERF 49309406433](https://github.com/gustavomhss/hugr_mcp/actions/runs/49309406433) permaneceu verde.
- A main `2d854364bec561794398c39ac8ab5b4ab68ae8c0` corrige a seleção de testes: `drivers-local.test.mjs` foi renomeado para `drivers-local.qualify.mjs` sem alteração do blob (`b03273dc7cdc8e677d095e61298b82a5d97b00a7`); o script de qualificação isolada foi atualizado para executar o novo caminho. O glob de produção deixou de alcançar o teste de Docker; o gate dedicado não foi removido. [Foundation da main 49313400082](https://github.com/gustavomhss/hugr_mcp/actions/runs/49313400082): **21/21**. A qualificação Docker anterior permanece um recibo histórico; não houve novo teste de drivers nesta frente.
- Os novos comandos declarativos de `bin/smart-queries.mjs` e os modos de checkout live são um caminho separado. PERF conserva quatro decisões tipadas e o launcher opt-in que delega os demais comandos ao runtime compartilhado. Não se converte um predicado de coincidência, p95 ou contagem em uma das decisões PERF apenas para aumentar o catálogo. O diff da branch contra a base atual continua limitado aos dez arquivos da frente. Requalificação Foundation solicitada contra a base corrigida; sem promoção de pacote, merge ou release nesta revisão.

## Reconciliação com a main após v1.2.0

O PR #95 foi preparado sobre a main anterior à integração do Studio. Esta branch de sincronização parte de `26700b34c70696fa4479198ac9a007eaa2442e1e` e conserva os módulos, testes, casos congelados e briefing do head `3061287d37e7278fab2d03cf03f5357cc1fed0eb`. A única conciliação funcional é no launcher de desenvolvimento: as flags PERF continuam opt-in e o caminho padrão conserva integralmente o carregamento do Studio da main. O gate PERF foi estendido à branch de sincronização; a Foundation completa também era necessária no novo head. Os recibos anteriores permanecem históricos, não substituem esta requalificação. Sem alteração do catálogo estável, publicação ou acesso real a contas de provedores.

## Recibo de integracao — merged 2026-12-14

- **MERGED:** PR [#111](https://github.com/gustavomhss/hugr_mcp/pull/111), head `527bde13fb04c6e49b39bf5edbdd8fa98ff2529d`, base `26700b34c70696fa4479198ac9a007eaa2442e1e`, merge `46bffebc5c86f869c0c9624134ed83f66577917e`. O PR [#95](https://github.com/gustavomhss/hugr_mcp/pull/95) foi fechado como substituído, sem merge duplicado. Issue [#100](https://github.com/gustavomhss/hugr_mcp/issues/100) encerrada.
- **Gate PERF:** [49345218605](https://github.com/gustavomhss/hugr_mcp/actions/runs/49345218605), 1/1 job aprovado, incluindo 76 casos congelados, composição de fontes, MCP e regressão das investigações originais. **Foundation:** [49345295390](https://github.com/gustavomhss/hugr_mcp/actions/runs/49345295390), 21/21 jobs aprovados no PR #111. Foundation da `main` pós-merge: [49346592708](https://github.com/gustavomhss/hugr_mcp/actions/runs/49346592708), conclusão success; merge confirmado na base integrada.
- Conferência de integridade: os sete blobs de `performance-candidate.mjs`, `performance-decisions.mjs`, seus dois testes, `README.md` do briefing PERF, `casos.json` e `propostas.md` são idênticos entre o head original `3061287d37e7278fab2d03cf03f5357cc1fed0eb` e o merge. O launcher conciliado conserva o caminho padrão do Studio e as duas flags PERF.
- **Fronteira final:** código candidato entregue, testes sintéticos qualificados e merge concluído; não houve release PERF, validação de contas reais, benchmark cego de modelos, inclusão na Exchange ou promoção à distribuição estável. Os 108 IDs diagnósticos e seis investigações originais permanecem intactos. Os links do README principal e do índice de Smart Queries direcionam a este guia sem prometer disponibilidade no pacote publicado.
