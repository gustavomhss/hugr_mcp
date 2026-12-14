# PERF — Performance & Availability | propostas para seleção

**Decisão de maior valor: não declarar melhora ou recuperação quando o intervalo cego ainda permite um resultado pior.** PERF-01 transforma a falta de observação em um limite explícito da decisão e indica exatamente qual evidência adicional poderia alterar a escolha.

> Checkout: a primeira hora teve 8 minutos de interrupção. A segunda teve 3 confirmados e 10 sem observação; portanto, pode ter tido de 3 a 13 minutos. Não declare melhora. O alerta de entrega de logs cobre 24 horas, não o intervalo cego. Se um monitor independente e equivalente confirmar mais de 5 minutos saudáveis nessa lacuna, a melhora fica demonstrável; mais de 5 minutos indisponíveis demonstrariam piora. Colete esse intervalo antes de comunicar recuperação.

Exemplo sintético (75 palavras, não observação de produção). **Recomendação: selecionar quatro decisões para revisão; nenhuma está implementada.** Duas de maior prioridade são aprofundadas abaixo: PERF-01 (limites de disponibilidade) e PERF-03 (ordem de investigação robusta a baselines concorrentes). PERF-08 trata recuperação sustentada e sobrevivência de membros; PERF-02 trata fluxo e integridade de filas, com dependência local explícita. Nenhuma adiciona um provider ou repete o contrafactual de p95 por rota já existente.

- Frente PERF, branch exclusiva **codex/sq-02-performance**.
- Briefing integral: [be562b00](https://github.com/gustavomhss/hugr_mcp/blob/be562b00cb177af9d1459909c39f513d58c30e2d/docs/smart-queries/02-performance/README.md).
- Base de contratos: [fa9ce637cb6c6302f384211a6dc7214c5e24b0a9](https://github.com/gustavomhss/hugr_mcp/tree/fa9ce637cb6c6302f384211a6dc7214c5e24b0a9), referência **hugr-mcp 1.1.0**. Os caminhos relativos abaixo são relativos ao repositório; o documento não depende da existência de outra frente.
- Esta entrega é de descoberta e especificação, não de promoção, alteração de runtime, credenciais, release ou merge. Os identificadores PERF e nomes sugeridos não estão registrados no MCP.
- Casos sintéticos autocontidos: [casos.json](./casos.json). 76 casos; 17 PERF-01, 17 PERF-03, 18 PERF-08, 24 PERF-02.

## 1. Controle obrigatório, calculado à mão

Se W é a janela de 3.600 s, C é a união da cobertura medida dentro de W e I é a união das interrupções registradas dentro de C, então L = |I|. Se a lista de interrupções é completa para a cobertura, U = L + |W − C|. Caso contrário, U = |W|, porque mesmo um trecho coberto pode omitir interrupções. Todas as operações são sobre intervalos semiabertos, não contagens de pings. Não se considera uma leitura pontual uma duração. A cobertura de 100% não implica completude da lista de falhas.

| Cenário | Duração confirmada L | Cego/indeterminado | Máximo U | % de W possível | Delta recente menos anterior | Decisão |
|---|---:|---:|---:|---|---|---|
| Anterior, 60 min | 8 min | 0 min | 8 min | 13,333% | — | Referência |
| Recente, 60 min | 3 min | 10 min | 13 min | 5%–21,667% | −5 a +5 min | Indeterminada; restaurar evidência |
| Recente, alternativa | 3 min | 2 min | 5 min | 5%–8,333% | −5 a −3 min | Melhora demonstrada |
| 10 min cegos; segunda fonte equivalente confirma 6 min up | 3 min | 4 min | 7 min | 5%–11,667% | −5 a −1 min | Melhora demonstrada |
| 10 min cegos; segunda fonte confirma 6 min down | 9 min | 4 min | 13 min | 15%–21,667% | +1 a +5 min | Piora demonstrada |
| 10 min cegos; segunda fonte confirma 5 min up | 3 min | 5 min | 8 min | 5%–13,333% | −5 a 0 min | Ainda não prova melhora estrita |

A segunda hora com dez minutos cegos tem percentual sobre cobertura de 3/50 = 6%, e a primeira de 8/60 = 13,333%. Comparar esses números como se ambas fossem disponibilidade de hora completa é um erro. O percentual da cobertura não responde à pergunta. Com 2 min cegos, o ganho garantido é de 3 min (5 pontos percentuais de disponibilidade da hora); o máximo é 5 min (8,333 pontos). Não se prova recuperação integral, disponibilidade por cliente, SLA, impacto financeiro ou causa.

**O que o motor atual permite reproduzir:** o diagnóstico local **cf_observed_interruption_time** (ID **cloudflare/incident_triage**) recebe opções de host monitor, window:{start,end}, observations:{monitor,coverage:[{start,end}],interruptions:[{start,end}],interruptionsComplete}, ou buckets medidos com at, seconds, state. MCP {} após vínculo. A implementação em packages/runtime/providers/tasks/cloudflare.mjs, função monitor, calcula findings.answer.gaps, observedInterruptions, coveredMinutes, interruptedMinutes, outsideCoverageMinutes, windowBounds.{minMinutes,maxMinutes,minPercent,maxPercent}, percentOfCoverage e interruptionsComplete. Cada janela do controle cabe nesse contrato. São duas avaliações do mesmo diagnóstico em coleções separadas ou uma futura projeção sobre dados originais; não são dois registros do mesmo ID no snapshot atual. A projeção integrada interruptions em investigation-signals.mjs tem support.{window,gaps,interruptions} e métricas agregadas, mas não tem uma comparação entre janelas, identidade entre monitores, polaridade de um segundo monitor ou política de decisão. A lista original de coverage pode ser reconstruída como complemento dos gaps somente para a janela válida. Não se pode inferir up quando interruptionsComplete=false. Não usar respostas MCP precomputadas como dados de --investigate.

**Segunda fonte admissível:** outro monitor autorizado com cobertura medida e intervalos de estado para o mesmo alvo, mesmo ambiente, mesma definição de up/down, mesmo universo/vantage ou equivalência expressamente comprovada. Por exemplo, um registro independente de disponibilidade do mesmo endpoint e população, exportado como buckets de duração para o diagnóstico acima. O produto atual não coleta esses intervalos da API Cloudflare; são host evidence. Um histórico de PagerDuty pode provar impacto do serviço na própria semântica, não necessariamente disponibilidade do endpoint; só poderá preencher se a equivalência for comprovada e a própria cobertura for histórica. Um status EC2 mede a instância, não o endpoint. O probe rolling 24 h de Vercel não mede o trecho cego, não dá cobertura de serviço e não pode ser rateado. Mesmo uma falha de entrega com instante exato prova um problema de telemetria, não um intervalo down. Uma fonte com predicado diverso é contexto ou hipótese rival, não imputação.

## 2. Triagem: decisões, não contagem de ferramentas

Critérios usados em ordem: gravidade de uma decisão errada, capacidade de mudar a próxima ação, recorrência plausível, trabalho manual evitável, prova disponível no motor, custo de preparação e fronteira com outra frente. As frequências e esforços abaixo são estimativas editoriais, sem telemetria, pesquisa de clientes ou benchmark desta rodada. A = sinais já projetados suficientes; B = diagnóstico existente reutilizável com projeção/composição a acrescentar; C = depende de dado, vínculo ou histórico ainda não suportado. Não atribuir A só porque uma ferramenta é integrada.

| Ordem | ID | Decisão editorial | Motivo e destino | Dependência mínima |
|---:|---|---|---|---|
| 1 | PERF-01 | **Avançar (B)** | Comparar limites entre janelas e escolher a evidência que pode inverter a decisão; evita falso verde. | Intervalos medidos de cobertura e interrupção, duas janelas do mesmo monitor; fonte equivalente opcional. |
| 2 | PERF-03 | **Avançar (B), reformulada** | Escolher intervalo para traces pela dominância robusta do excesso de média ponderado por exposição, não pela maior latência nem p95 duplicado. | CloudWatch Average e SampleCount na mesma métrica e slots; 3–6 referências comparáveis por exposição e calendário. |
| 3 | PERF-08 | **Avançar (B), reformulada** | Continuar mitigação ou propor encerramento após saúde sustentada de dois planos, com população histórica e troca de membros explícita. | Grade EC2, inventário histórico, monitor de serviço. |
| 4 | PERF-02 | **Avançar (B), condicional** | Distinguir contribuição das admissões, conclusões e saídas não bem-sucedidas com integridade da fronteira e contrafactuais; ação diferente para partições ocultas. | Ledgers locais fechados de jobs únicos e partições disjuntas, com eventos e saldos independentes. Não há API de fila suficiente no catálogo. |
| 5 | PERF-10 (nova) | **Integrar a PERF-08 (B)** | Verde por sobrevivência: instâncias com falha saíram da população? Mesma decisão de encerramento, não outro produto. | Inventário histórico já aceito pelo coletor EC2, alias estável e timeline. |
| 6 | PERF-14 (nova) | **Integrar a PERF-01 (B)** | Qual lacuna é suficiente para mudar a declaração? Ação orientada pela margem, sem probabilidades inventadas. | Limites temporais da PERF-01 e localização das lacunas. |
| 7 | PERF-13 (nova) | **Integrar a PERF-02 (B)** | A fila melhorou por conclusão, descarte ou compensação entre partições? Não criar query separada para mesmo balanço. | Eventos com terminais distintos; manifest de partições. |
| 8 | PERF-04 | **Adiar (C)** | Queda de erros com perda de entrega é perigosa, mas probe e contagem de erros não identificam erros não observados. | Emissões e recibos finalizados da mesma população, denominador externo completo, relógio, vínculo e classificação de erro. |
| 9 | PERF-11 (nova) | **Adiar (C)** | O p95 de requisições reais pode violar limite apesar de p95 amostrado saudável? Limites de quantil exigem total real e correspondência 1:1 de amostra e população. | Recibos finais completos, vínculo span→request, janelas, unidade, resultado censurado, histograma com limites; não existem no contrato integrado. |
| 10 | PERF-12 (nova) | **Adiar (C)** | Latência dos sobreviventes: pedidos que deram timeout/abandonaram sumiram dos traces? Útil para detectar falsa recuperação. | Entradas/terminais por request e deadline no mesmo domínio, inclusive não finalizados; contadores de samples e logs 5xx não bastam. |
| 11 | PERF-06 | **Adiar (C)** | DEX permite transições por site; EC2 e monitor de serviço não fornecem mesmo universo de usuários, nem disponibilidade por localização. | Inventário de população por site e teste de serviço por site com predicado consistente, histórico da associação. |
| 12 | PERF-07 | **Integrar à frente REL (B/C)** | Se pergunta é pós-release, release_exposure já compara taxa com denominador por rota; Supabase já calcula excesso por função com cobertura. Sem release, ainda requer denominador equivalente e instrumentação. Não criar variante de provider. | Invocações e 5xx completos por versão/janela; fonte de cobertura independente. |
| 13 | PERF-09 | **Integrar a PERF-03 (B)** | Banda histórica anterior vs calendário já existe. Nova decisão é a ordem de inspeção estável sob referências compatíveis; pico excepcional isolado não merece Smart Query. | Mesmos pontos CloudWatch e calendário de PERF-03. |
| 14 | PERF-05 | **Descartar como Smart Query isolada** | cloudwatch_alarm_explanation já valida regra, versão, slots, falta e contradição. Só sinal auxiliar quando mesma métrica/escopo realmente mudar uma ação. | Uma transição e revisão da regra; não prova impacto. |

| Seleção | Frequência plausível (estimativa) | Custo de errar | Trabalho manual evitado (hipótese, não medição) | Preparo/viabilidade |
|---|---|---|---|---|
| PERF-01 | Alta durante incidentes e comunicação de recuperação | Alto: falso verde, SLO indevido, reabertura | União de janelas, reconciliação de monitores, cálculo de limites e teste de suficiência | B; local, dois conjuntos de intervalos; sem API equivalente no motor |
| PERF-03 | Alta em triagem de picos, se métricas instrumentadas | Alto: investir em pico sem exposição ou normalizar indevidamente | Até 24 × 6 pares por janela, filtro de suporte, cenários e comparação robusta | B; melhor caminho API automático; calendário e semântica da métrica no host |
| PERF-08 | Média-alta após mitigação de serviços sobre EC2 | Alto: encerra antes de estabilidade; falha desaparecida confundida com recuperada | Reconstrução de grade por membro e check, fronteiras de membership e estado de serviço | B; API EC2/CloudWatch + inventário histórico e monitor locais |
| PERF-02 | Média em pipelines assíncronos com ledgers existentes | Alto: escalar sem necessidade, descartar jobs, mascarar partição | Até 20 partições, dois ledgers, identidade e fronteira, três cenários por partição | B condicional; local, preparação mais exigente, sem prometer nova coleta |

### Fronteira do que foi rejeitado

- **Não inventar uma porcentagem de confiança** por número de fontes. Quando fontes não equivalentes convergem, temos sinais para inspeção, não prova causal. Nenhuma relação requisição→pool é inferida por sobreposição.
- **Não duplicar investigate_latency_spike**: p95 com mix de rotas de referência, histogramRanges, exact e routeScenarios (troca uma distribuição por vez) continuam sendo o instrumento para cauda e composição de rotas. PERF-03 usa média por intervalo, exposição atual e alternativas de referência. Não soma cenários de p95, não faz média de percentis e não oferece um p95 novo.
- **Não duplicar investigate_deployment_regression** e release_exposure, investigate_incident_blast_radius e impact_duration, investigate_payment_failure, investigate_revenue_drop ou investigate_cost_anomaly. Estado de incidente PagerDuty não é uma medição de disponibilidade; histórico confirmado já pertence a OPS. Planejar investigação de traces não é uma decisão de rollback.
- **Não ressuscitar nomes históricos** do catálogo de designs. Nenhum dos 129 registros de designs (incluindo a implementação ampla não qualificada) ou nomes REFACTOR é tratado como ferramenta ativa. A fonte canônica para ciclo de vida é inventory.json; os nomes de operação 1.x vêm de rc-contract.json.

## 3. Auditoria de ferramentas e dados

Conferência de catálogo: 108 IDs únicos em catalog/rc-contract.json, todos presentes em catalog/inventory.json. Os 108 nomes operacionais constam no briefing (verificação de presença exata), com seis investigações separadas. O catálogo offline tem nomes diferentes; usar o ID para reconciliação. O briefing mapeia 82 com algum modo API e 26 locais; esse número não significa 82 coletores autossuficientes. A arquitetura separa 38 analyzers com parâmetros e 70 perguntas fixas em tasks/index.mjs; as últimas calculam durante coleta e expõem {}. No snapshot de investigação atual, 13 IDs integrados, cada um selecionável uma vez, mais seletores de billing. Não há acesso automático a qualquer tool existente durante uma pergunta integrada.

### 3.1 Os 17 diagnósticos da frente principal

Todos os caminhos de resultado da tabela começam em findings.answer. Modos "API + local" podem ser alternativas ou evidência indispensável ao cálculo; abaixo explicitamos a diferença.

| Nome 1.x / ID canônico | Observação real, modo e sinal integrado | Uso ou decisão de exclusão |
|---|---|---|
| cloudwatch_alarm_explanation / aws-cloudwatch/alarm_triage | API parcial + histórico de regra/avaliação se necessário; não integrado; agreement, condition, slots, missing, conflicts | PERF-05 descartada; evidência opcional de coerência do alarme, não impacto. |
| cloudwatch_error_recurrence / aws-cloudwatch/log_error_investigation | API FilterLogEvents; integrado; groups[].before/after, beforeComplete, afterComplete; rates com traffic independente | Não prova erro por request sem instrumentação/denominador; C para PERF-04 e apoio específico a REL. |
| aws_cloudwatch_window_latency / aws-cloudwatch/get_metric_statistics | API ou export; integrado; used[].{at,samples,average,row}, missing, rejected, weightedMs | PERF-03 obrigatório; média ponderada e pontos, nunca p95. |
| aws_cloudwatch_compare_reference_bands / aws-cloudwatch/metric_anomaly_check | API + calendário local; não integrado; points[].{at,value,equivalent,calendarPosition,previousPosition}, previous | PERF-03 reutilizar coleta e adicionar SampleCount por referência. |
| ec2_check_history / aws-ec2/instance_health_triage | API; inventário histórico local opcional no diagnóstico; não integrado; selectedAt, periodSeconds, lines[].timeline/latest/lastFailure/runs/recoveries | PERF-08 obrigatório, histórica torna-se obrigatória para declaração. |
| aws_rds_category_change / aws-rds/db_event_log | DescribeEvents; API direta ou com chave local; não integrado; basis, before, after, categories, differences | Categorias são cronologia contextual, não atribuição de lentidão; não inserir por padrão. |
| aws_cloudwatch_select_recurring_errors / aws-cloudwatch/filter_log_events | API; não integrado; pages, duplicates, events[].timestampMs/status, selected/pending | Apoio a revisão de erro; seleção dedup não dá população de requests. Não necessário nas quatro. |
| cf_category_share_and_volume / cloudflare/weekly_threat_landscape | Local; não integrado; previous/current counts, changePoints, changeOccurrences | Reutilizar padrão de denominadores, não usar como fonte de tráfego; share não é volume. |
| cloudflare_device_regressions / cloudflare/device_posture_triage | API roster/regra + avaliações locais; não integrado; devices[].latest/previous/failureRun, historyCoverage | Postura não mede saúde do serviço; excluir de PERF-06 até haver vínculo verificável. |
| cloudflare_fleet_transitions / cloudflare/connectivity_investigation | API DEX, atribuição de site; não integrado; sites[].compared/enteredSample/leftSample/minutes, eventsCoverage | Pode orientar estudo por site; não generalizar o subconjunto para todos usuários; C. |
| cf_queue_balance / cloudflare/platform_incident_triage | Local; não integrado; ledger, growth, residual, signals, assessment | PERF-02: regra de conservação, verificação opcional se ledger independente, não API Queue Analytics. |
| cf_service_notice_timeline / cloudflare/bgp_anomaly_investigation | Local; não integrado; timeline[].classification, noticesComplete | Aviso coincidente não é down nem causa; não obrigatório. |
| cf_observed_interruption_time / cloudflare/incident_triage | Local; integrado; gaps, observedInterruptions, windowBounds, interruptionsComplete | PERF-01 e 08 obrigatório. |
| sentry_latency_mix / sentry/latency_spike_investigation | API Explore spans amostrados, integrado; routeScenarios, histogramRanges, routes[].baselineSamples/recentSamples | Investigação existente; não utilizar percentil no cálculo de PERF-03. PERF-11/12 exigem vínculo e total não projetados. |
| supabase_pool_pressure / supabase/connection_pool_diagnostics | API config + leituras locais; integrado; series[].highWithQueue/highUtilization/gaps | Sinal de pressão, não contagens de entrada/conclusão ou vínculo job/req. Opcional contextual em fila apenas com escopo mapeado. |
| supabase_function_error_change / supabase/incident_triage | API agregados + declaração independente de captura; não integrado; rows[].before/after executions/errors/ratePercent, issue | REL/PERF-07, não fonte de erros globais; rate change/excess suprimidos em partial. |
| vercel_log_receipts / vercel/log_drain_health_check | API drain + emissões/recebimentos locais; não integrado; probe, deadline.status, firstGapAt, events, originComplete/destinationComplete | PERF-01 opcional contexto; PERF-04 C; probe isolado não preenche intervalo. |

### 3.2 Os nove apoios detalhados

| Nome 1.x / ID | Limite verificável | Seleção |
|---|---|---|
| aws_cloudwatch_rollout_share / aws-cloudwatch/get_metric_data | periods[].a/b/shareB; reconcileTotal opcional produz total/unaccounted/globalStatus, requer população de duas versões; cronograma aprovado | REL; padrão interessante de reconciliação do denominador, não medir completude de spans com volumes de outra população. |
| aws_lambda_allocation_followup / aws-lambda/function_health_snapshot | requested, allocated, priorAllocated, state, observedAt; duas leituras não são saúde contínua | Contexto se mesma versão; não prova vazão. EFF. |
| aws_lambda_work_boundary_review / aws-lambda/event_source_triage | local; rows[].before/after, beforeResidual, afterResidual, boundaryDifference, identityCheck, duplicateTerminalCount | Obrigatório PERF-02; não descreve estado do serviço Lambda. |
| pd_dependency_paths / pagerduty/service_topology_snapshot | paths[].partialLists, graph; dependência selecionada não prova impacto | OPS, excluir por padrão. |
| pagerduty_recovery_stability / pagerduty/incident_health_snapshot | coverage, services, currentImpacts.{observedAt,serviceIds,recovery}; históricos independentes | OPS; status pontual não prova duração; não substitui monitor. |
| sentry_release_comparison / sentry/deploy_regression_report | logs instrumentados; windows[].release/previous requests/withError, unknownVersionRequests, assignedRate | REL; potencial denominador só se identidade final por request e população completa comprovadas. |
| sentry_latest_verified_event / sentry/issue_triage_and_forensics | events[].listedUs/detailUs/offsetUs/reason, selected, moreEvents; até 20 | Revisão manual de evento, não span da mesma requisição; opcional posterior. |
| supabase_replica_connection_limits / supabase/replica_scale_readiness | pools[].used/capacity/reserve/perReplica, measuredAt/checkedAt, plan; pressupostos host | EFF; não inferir aumento de vazão nem executar escala. |
| vercel_canary_comparison / vercel/canary_health_snapshot | canaryChecks e janelas de tráfego host; ajuste por duração, não por mix de rota | REL; checks não são taxa de requests. |

### 3.3 Restantes 82: filtro de elegibilidade por família

Reconciliei os nomes dos 108 entre Anexos B/C e catálogo. Para os 82 fora das duas tabelas, a classificação abaixo usa pergunta declarada e domínio do índice (não auditoria linha a linha de 82 implementações). Não confundir isso com verificação de um coletor individual. As consultas de segurança, faturamento, configurações e operações não entram só para aumentar a composição.

| Família | Regra de seleção/exclusão dos demais diagnósticos |
|---|---|
| AWS | IAM, Detective, GuardDuty, Inspector, Macie, secrets e segurança de rede: configuração/alertas administrativos, não outcome operacional. EC2 migração, constraints, regras de ingresso: configuração atual ou plano, não histórico de disponibilidade. Lambda URL/reservas: capacidade/configuração declarada, não conclusão de job. RDS storage/custo: tendência própria; útil à EFF, não demonstra latência. |
| Cloudflare | Auditoria de atores, WAF/DLP, identidades, DNS, worker targets, route references: mudanças e declarações; só entram em REL/EFF com identidade e janela, não permitem preencher buracos de disponibilidade. Campanhas/mensagens/notificações: OPS, não população de requests. |
| PagerDuty | Carga on-call, agrupamento, pares, policy, actions, deadlines, rehearsal, revisão de equipes, deploy candidates, campos de plantão: decisões de OPS/REL, nenhuma mede duração do serviço por si. |
| Sentry | Backlog, phase review, rule checks, sender receipts, replay, release manifests e recurrence: eventos/estado ou mudanças; não fornecem total de entradas, resultados finais censurados ou uma população completa de spans. Manter OPS/REL. |
| Stripe | Receita, cancelamento, saldo, charge, disputa, refund, terminal, entrega webhook, 3DS, entitlement e preço: pergunta comercial/financeira; não usar como contagem geral de tráfego. O webhook tem coortes de entrega específicas; REV. |
| Supabase | Build, migrations, JWT, IP, login, custos/storage e recovery point: configuração, reconciliação ou capacidade; não medem job flow/serviço. |
| Vercel | Retry/rollout/check/build/env/edge/flag/route/webhook, comandos, políticas, certificados e associações: REL/EFF/OPS; duração de build ou comando e estado de deployment não são latência de requisição ou cobertura. |

**Resultado da triagem:** quatro candidatas B, nenhuma A, porque o motor ainda precisa compor/projetar sinais mesmo onde os cálculos individuais existem. As demais são integradas, descartadas ou backlog C. Conectar sete providers simultaneamente não melhora essas decisões.

## 4. Contrato comum proposto (não público)

### 4.1 Escopo, coleta, versão e evidência

Proposta de schema interno **perf-decision/1**, não altera numeric version:1 do caso atual, hugr/observation/1 ou os seis nomes investigate_*. A seleção futura será revisada separadamente. O consumidor MCP receberia {} (summary) ou {"detail":"evidence"} com schema estrito; argumentos nunca contêm caminhos, contas, chaves, targets, URLs, SQL, raw response ou ações. Host fixa candidate, scope (service, environment, contas/projetos/region explicitamente autorizados e mapeamentos efetivos), janelas UTC, definição de população/predicado, política versionada, opções de coleta e fontes necessárias/optativas.

A arquitetura recomendada é:

~~~text
host seleciona caso autorizado + revisão de política
  -> validar escopo/identidades/relógio/intervalos/orçamento
  -> coletores existentes (API direta onde possível; dados locais verificados)
  -> projetores internos tipados; preservar proveniência e unidades
  -> validação independente de joins, cobertura e duplicatas
  -> motor determinístico PERF/1
  -> resultado compacto + evidências limitadas
  -> ação recomendada em texto; nenhuma execução
~~~

Proposta de resultado comum, JSON estrito; campos específicos detalhados adiante:

~~~json
{
  "version": 1,
  "kind": "perf-decision",
  "candidate": "PERF-01",
  "scope": {"service":"checkout","environment":"prod","accountAlias":"account-a"},
  "window": {"start":1699992000,"end":1699999200},
  "observedAt":1699999260,
  "policyRevision":"p1",
  "state":"indeterminate",
  "reason":"overlapping_bounds",
  "action":"restore_observation",
  "metrics":{},
  "coverage":"partial",
  "hypotheses":[],
  "limitations":[],
  "gaps":[],
  "evidence":[],
  "omittedEvidenceCount":0,
  "causality":"not_established"
}
~~~

- State e reason são discriminantes; action de estado invalid é null. Resultados indeterminados podem conservar medições parciais que não dependem da parte ausente, nunca um líder ou autorização de encerrar. Não forçar outcome das investigações antigas a receber os novos enums.
- evidence[]: {sourceId,sourceName,mode,sourceSha256,selectionRevision,observedAt,window:{start,end},scopeAlias,path,keys,coverage,unit}; a path real do diagnóstico é separada de projectedPath futura. Guardar referência da linha/slot/ID pseudônimo no próprio resultado. Digest prova integridade de projeção retida, não verdade do fornecedor. Em evidence mode retornar testemunhas limitadas e agregados completos; a auditoria integral permanece na coleta/replay privada, não no contexto do modelo. Nenhum precomputed answer entra no motor como raw input. Nunca devolver log sensível, credencial, comando ou ID nativo desnecessário.
- Identidade: chave tipada conta/region/projeto/env, identidade estável do serviço, população e predicado; aliases atuais por ordenação não são estáveis entre snapshots. IDs nativos mapeados no host, pseudônimos coerentes por seleção. Não cruzar duas fontes apenas por nome parecido, timestamps, mesmos totais ou digest de conteúdo. Duplicatas de intervalo são uniões; duplicatas de chave de registro, conflito de métrica e lista não terminal seguem contrato específico.
- Tempo: Unix segundos UTC, [start,end); limites tocando não se sobrepõem. AWS timestamp ISO com offset convertido sem inventar precisão; logs ms e Sentry micros não arredondados para joins artificiais; se usar ferramenta de intervalo inclusivo adaptar exatamente na fronteira do coletor, não somar um segundo sem semântica. Não ratear buckets de duração agregada, nem supor estado entre pings. Mudança de relógio, retenção, cutoff ou watermark fora da janela deixa fonte inválida/incompleta. Janela deve estar fechada. A política do host fixa tolerância de idade por fonte; análise histórica não se confunde com idade de coleta, mas decisão operacional de fechamento exige coleta recente.
- Denominadores, limiares e empates são definidos antes da coleta. Operações de inteiros de segundos/jobs em inteiro seguro; para médias multiplicar em representação decimal/racional verificada, comparações antes de arredondar. Renderizar segundos/minutos com unidades e %, no máximo três casas para exposição; não classificar pela apresentação. Overflow ou número não finito → invalid_response. Nenhum escore probabilístico sem calibração.
- Cobertura: distinguir complete da lista do provider, complete da população, complete do histórico de intervalos, complete da seleção. Zero observado só é zero para população e janela completas, definição válida e denominador aplicável. Empty significa população vazia se realmente comprovada; para serviço/latência vazio não é saudável.
- Limites do motor atual: 1–38 IDs por seleção, 1 MiB configuração, até 32 reads por fonte (incluindo STS), 2 MiB por resposta, 15 s por chamada, 60 s por fonte, 180 s total, três fontes em paralelo, sem retry automático, saída canônica 20.000 bytes. Manter limites ou reduzir; sem fallback para outra conta. O plano futuro precisa reutilizar uma coleta por ID, agrupando sub-janelas no adaptador e validando soma de leituras. Exceder budget → abstenção explícita; não omitir período potencialmente decisivo.
- Proposta de limite por query: no máximo três fontes principais/opcionais (PERF-03 combina dois analisadores em um plano de métricas com cache da mesma coleta), até 32 chamadas por plano incluindo STS por contexto, três simultâneas, sem retry automático; todas as fontes respeitam teto individual e global. Na fase futura, retries só depois de revisão separada (não presumir suporte atual). Saída até 20.000 bytes; se não couber, summary conserva decisão, limites e chaves de evidência, evidence usa seleção/paginação interna previamente autorizada ou retorna erro atômico se não houver representação íntegra. Não inventar modo de paginação MCP já existente. Nunca truncar denominador ou rival decisiva.

### 4.2 Falhas, contratos e segurança

| Condição | Estado/comportamento obrigatório | Próximo passo |
|---|---|---|
| Ausência de fonte obrigatória, not_configured, not_found | indeterminate, required_source_unavailable; preservar só fatos independentes; metrics decisivas nulas/omitidas; no fallback | Preparar fonte/escopo legítimo |
| 0 observado com fonte válida | 0 apenas na dimensão conhecida; denominador zero, lista vazia e unknown têm estados distintos | Não inferir melhora/saúde sem suporte |
| Escopo divergente ou identidade ambígua | invalid/scope_mismatch; se opcional não equivalente, registrar ignored e nenhuma fusão | Corrigir mapa/escopo, não ampliar autorização |
| access_denied | Indeterminado da fonte obrigatória; opcional indisponível com perda explicitada | Solicitar permissão read-only fora do MCP; nunca token no chat |
| Página/cursor incompleto, read_limit, response_too_large | Partial/unknown; não elevar lower bound a total | Reduzir janela/seleção legitimamente; não imputar |
| timeout, rate_limited, upstream_failed | Interromper dentro do teto, sem loop, sem confirmar hipótese; manter razão segura | Nova coleta explícita quando viável |
| Dados antigos, watermark anterior, selectedAt incompatível | stale/unknown, não trocar por snapshot recente de outra janela | Coletar novamente com cutoff adequado |
| Input inválido, malformação, unidade errada, overflow | invalid ou invalid_response, sem action de remediação, sem expor valores sensíveis | Corrigir configuração |
| Conflito entre evidências de mesmo predicado/chave | Indeterminado/reconcile; não desempatar por provider ou por média | Verificar registro original e relógio |
| Fonte opcional ausente | Core pode decidir apenas se invariável à sua ausência; indicar o teste perdido | Recomendação proporcional; não aumentar confiança |

A saída estrutural da análise não é autorização operacional. O ambiente permanece local, MIT, gratuito, self-hosted, sem conta HuGR, billing obrigatório, upload de logs ou execução de remediação. As APIs podem ter custo do fornecedor; AWS CLI v2 e STS verificam conta. Os códigos de erro do runtime devem continuar seguros, sem echo de entrada secreta. A primeira versão futura precisa de schemas estritos, evidência de contrato, tests de coleta simulada e CI Linux, sem ampliar registry ou quebrar compatibilidade.

## 5. PERF-01 — Melhora resistente a períodos cegos (prioridade 1)

**Nome proposto**: investigate_availability_under_missing_observations. **Viabilidade B.** Pergunta: “A melhora sobrevive à pior possibilidade dos trechos que não observamos? Qual medição vale recuperar primeiro?”

**Usuário e decisão.** SRE de plantão antes de declarar melhora ao incidente ou a stakeholders. Escolhas: reportar melhora limitada, continuar investigação de piora, ou restaurar observação; nunca confundir melhora relativa com “incidente encerrado”. O erro assimétrico grave é declarar recuperação em janela cega. O fluxo manual precisa exportar dois períodos, reconciliar downtime/coverage, fazer união de intervalos, calcular extremos e verificar o trecho que outra fonte pode completar. Uma leitura avulsa resolve só um período e um monitor. Compor janelas e contraprova muda ação mesmo com os mesmos três minutos observados.

### Fontes, entradas, saídas e custo

| Papel | Fonte exata e modo | Entradas host / campos atuais | Integração faltante |
|---|---|---|---|
| Obrigatória | cf_observed_interruption_time / cloudflare/incident_triage (local, sinal integrado) | monitor, window:{start,end}, observations:{monitor,coverage,interruptions,interruptionsComplete}; alternativamente buckets medidos. MCP {}. findings.answer.window, gaps, observedInterruptions, interruptedMinutes, coveredMinutes, windowBounds, interruptionsComplete | Duas janelas de mesmo monitor em uma coleta/projeção interna. Preservar coverage e down por janela; não duplicar ID na seleção. |
| Opcional decisiva | Mesmo diagnóstico para segundo monitor equivalente (local) | Mesma estrutura; mapeamento explícito e versionado de monitor→predicado/escopo, método de cobertura e independência da observação | Projetar intervalos de estado por fonte, identidade e proveniência; permitir múltiplos monitores sem registrar IDs duplicados. API de monitor não existe neste contrato. |
| Opcional contextual | vercel_log_receipts / vercel/log_drain_health_check (API + local; probe_only API) | teamId, projectId, drainId; probe_only, ou from/through, emissions/receipts, originCoverage/destinationCoverage; findings.answer.probe/firstGapAt/events/deadline.status | Opcional: motivo para investigar pipeline de logs. Não participa da união de disponibilidade. |

Permissões: o coletor local não utiliza token nem transporte. Leitura apenas de arquivo/registro privado autorizado pelo host, opcionalmente via evidence template. Vercel usa VERCEL_TOKEN com leitura no team/projeto e drain autorizado; GET /v1/drains/{drainId}?includeDeliveryStats=true (getDrain), ou uma listagem única se seletor explícito por nome permitido; não inventar scope nominal que a guia não define. Preferir drainId. No máximo duas leituras Vercel, zero probes emitidos, zero API para monitores. A ausência opcional de log drain perde só pista de falha de entrega. Se o segundo monitor faltar, perder capacidade de apertar limites, não a comparação original.

Limites: duas janelas fechadas de duração igual (no MVP adjacentes; controle usa duas horas consecutivas), cada janela até 24 h como limite de design, ≤64 intervalos de coverage e ≤64 de interruptions por monitor (até 64 buckets medidos não sobrepostos), até dois monitores; rejeitar excesso. Chave (scope, monitor, janela, predicado, start,end), identidade entre fontes no host. O diagnóstico local aceita opções próprias, não as saídas da outra janela. Mapas de disponibilidade precisam especificar protocolo/ponto de vista; se diferentes, não se combinam.

### Regra determinística e evidência

Input interno versionado: windows[2] com start/end, observations; policy.minimumImprovementSeconds (M ≥0, default 0 sintético); secondary opcional com mappingVerified, predicate, windows; logDrain opcional contextual. As estruturas dos fixtures são projeções internas, não configuração pública. Para cada fonte, intervalos de cobertura e interrupção são clipados e unidos. Seja D = cobertura ∩ interrupções (down confirmado), H = cobertura − D se lista de interrupção completa, senão vazio; desconhecido é complemento de D∪H. Interrupções declaradas fora da cobertura não contam, registrar foraCoverage. Uma contradição entre D de um monitor e H do outro equivalente interrompe a comparação (nem voto majoritário nem escolher pior como medição). Monitores não mapeados são ignorados e registrados.

~~~text
validate two closed windows, same duration, scope and predicate
for each window:
  collect and normalize primary into disjoint D, H, unknown
  if second monitor independently equivalent:
    normalize D2, H2
    if overlaps(D,H2) or overlaps(H,D2): return indeterminate/conflict
    D = union(D,D2); H = union(H,H2)
  unknown = W minus union(D,H)
  L = seconds(D); U = seconds(D)+seconds(unknown)
deltaLower = L_recent - U_before
deltaUpper = U_recent - L_before
if deltaUpper < -M: improved / strict_separation
else if deltaLower > M: worse / strict_separation
else if deltaLower >= -M and deltaUpper <= M:
    no_material_change / bounds_within_margin / report_no_material_change
else: indeterminate / overlapping_bounds
~~~

As decisões direcionais usam desigualdade estrita. Quando todo o intervalo de delta está dentro da banda inclusiva [−M,+M], a decisão é no_material_change; não pedir nova coleta para demonstrar uma mudança que já está limitada pela política. Inclui igualdade exata com M=0. Se apenas um extremo toca a banda e o outro permite mudança material, continua indeterminate. No MVP as janelas devem ser adjacentes, iguais, fechadas e do mesmo monitor primário; troca de monitor ou janela inválida → invalid. Um segundo monitor equivalente cujo intervalo apenas toca a lacuna não a preenche. Uma fonte opcional indisponível não altera uma decisão já demonstrada. Na apresentação: seconds inteiros, % sobre W, nunca misturar percentOfCoverage. A saída específica metrics.{beforeBoundsSeconds:[L,U],afterBoundsSeconds:[L,U],deltaBoundsSeconds:[lo,hi],ignoredSecondary?}, evidence intervalos normalizados por monitor, gaps, definição, horas, origem de cada duração e caminhos findings.answer.gaps, observedInterruptions, interruptionsComplete. Mostrar a lacuna temporal, e não só sua quantidade.

**Valor da informação:** quando a referência está pontualmente definida como B, para demonstrar melhora com margem M é preciso confirmar up em duração s tal que U_recent−s < B−M; piora se confirmar down em s tal que L_recent+s > B+M. Inteiros de segundos: s_min_up = max(0,U_recent−B+M+1), s_min_down = max(0,B+M−L_recent+1). Para referência com intervalo, substituir B por L_before na prova de melhora e por U_before na prova de piora. Em 3–13 vs 8, são 301 s (mais de 5 min) em qualquer direção. Se não há essa duração desconhecida na janela recente, testar se a referência pode ser estreitada: up recente e down anterior apertam a prova de melhora; down recente e up anterior apertam a de piora. Mostrar o déficit restante, localizar os intervalos e listar quais planos de coleta realmente podem cobri-los. Não estimar probabilidade de sucesso nem pedir fontes que não atingem a margem. Qualquer redução é cenário informacional, não previsão de recuperação.

**Hipóteses rivais:** serviço melhorou; o monitor perdeu os piores trechos; mudança de definição ou localização; falha de coletor, sem mudança de serviço. O controle de 2 minutos refuta a possibilidade de piora sob mesmo predicado mesmo assumindo down em todo gap. A contraprova equivalente down de 6 minutos refuta melhora no controle de 10 minutos. Vercel negative não refuta nenhuma disponibilidade; apenas sugere investigar telemetria. Sem segundo monitor, a incerteza é explícita; com fonte em conflito, reconcile_monitors. Se origem obrigatória não estiver disponível, abster, ainda que o opcional mostre uma parte do período. Não há estimativa defensável de usuários ou receita por minutos.

**Exemplo humano:** “A melhora é de 3 a 5 minutos mesmo se os 2 minutos cegos estiverem indisponíveis. Não declare serviço 100% recuperado; confirme a última lacuna se for encerrar. Evidência: cf_observed_interruption_time, windowBounds e gaps de ambas as janelas.”

**Teste e comparação cega:** mesmos exports e mesmas opções, manual consulta cada janela, segunda fonte quando presente e probe contextual, sem mostrar oráculo. Incluir gaps de 2/10 min, conflitos e limiar exato; medir classificação, bounds e ação, erro de falso verde, preparo, aquisição, número de ferramentas e chamadas internas, tempo e tokens. Casos PERF-01 em casos.json (17). Gate futuro: zero falso verde nos casos de referência/conflito; todos os limites exatos; produto não recebe crédito por uma resposta que confunde melhora e recuperação. Sem benchmark executado nesta sessão.

## 6. PERF-03 — Primeiro intervalo de traces sob referências concorrentes (prioridade 2)

**Nome proposto**: investigate_robust_latency_review_priority. **Viabilidade B, com caminho predominantemente API direto.** Pergunta: “Qual intervalo ainda representa a maior exposição média a atraso se eu trocar o dia de referência entre dias operacionalmente equivalentes e de volume semelhante? O pico isolado continua sendo a melhor ação?”

**Usuário e decisão.** Staff SRE em triagem de lentidão, com muitas janelas e orçamento de análise pequeno. Escolha entre examinar primeiro o intervalo com maior excesso robusto, examinar shortlist empatada/incerta, ou não usar essa métrica para priorizar. Evitar gastar a revisão em um pico alto de poucas amostras ou assumir que a média do período anterior é contrafactual válido. A pergunta original (normalizar carga) é forte demais: contagem de amostras é proxy de exposição, não carga oferecida nem composição. A solução dá **sensibilidade a referências comparáveis em volume observado**; se não houver suporte comum, não extrapola. Não estima cauda ou causalidade.

### Fontes, projeções e permissões

| Papel | Fonte exata e modo | Entradas/saídas reais | Lacuna/projeção futura |
|---|---|---|---|
| Obrigatória | aws_cloudwatch_window_latency / aws-cloudwatch/get_metric_statistics (direct ou local export, sinal integrado) | metric:{Namespace,MetricName,Dimensions:[{Name,Value}]}, start, period, periods, source:"aws"; optional limitMs; findings.answer.used[].{row,at,samples,average}, rejected[], missing[], samples, weightedMs | Manter por período Average e SampleCount (já suportados), repetir coleta nas janelas de referência no mesmo plano interno. |
| Obrigatória lógica | aws_cloudwatch_compare_reference_bands / aws-cloudwatch/metric_anomaly_check (hybrid; não integrado) | metric, start, period, periods, unit:"Milliseconds", equivalentStarts (array ordenado de 2–6 inícios ou calendário UTC). findings.answer.previous, equivalentStarts, points[].{at,value,equivalent:{start,observed,min,max},calendarPosition,previousPosition,disagree} | Reusar o plano de janelas equivalentes; acrescentar projeção tipada referencePoints[] por dia/slot com Average **e SampleCount**. Hoje averages() solicita só Average e agrega; não inferir n_ref da média, median, observed ou posição. |
| Contexto posterior, não obrigatório | sentry_latest_verified_event / sentry/issue_triage_and_forensics ou sentry_latency_mix / sentry/latency_spike_investigation | event:read para issue/event específico, org:read para Explore spans, seleção própria por projeto/env | Não buscar automaticamente fora do escopo; não assumir que um evento é trace daquela métrica; query responde qual intervalo, não lista de causas ou trace IDs. |

Fontes compartilhadas: AWS CLI v2, GetCallerIdentity com accountId e região autorizados; cloudwatch:GetMetricStatistics, Namespace/MetricName/dimensions exatamente mapeados; Average e SampleCount juntos em Milliseconds. Referência e recente podem ser adquiridos uma vez cada e projetados para as duas funções, sem repetir uma leitura por slot. O coletor atual de bandas busca 1 recente + 1 anterior + até 6 equivalentes; o diagnóstico latency busca um window. Proposta de plano: 1 STS + 1 recente + 3–6 dias + 1 anterior opcional = 6–9 reads totais; não assumir que o runtime 1.1 já compartilha leituras entre IDs. Se o ambiente exigir STS por coletor, contabilizar; reutilizar somente no mesmo contexto verificado. Custo do fornecedor pode existir, sem Cost Explorer. Sem fontes Sentry obrigatórias, perde-se apenas contexto de investigação posterior; o ranking não depende de correlação inventada.

Base: packages/runtime/providers/tasks/aws-metrics.mjs, windowFields, grid, latency, averages, anomaly; guides tasks/aws-metrics.md. O limite real das janelas CloudWatch é até 48 períodos, 60–3.600 s, UTC alinhado, dentro de 14 dias. O diagnóstico de bandas aceita 2–24 recentes e 2–6 dias, disjuntos e anteriores à janela precedente. MVP mais estrito: 2–24 slots, 3–6 dias históricos pré-selecionados, UTC e mesma posição relativa de calendário com feriados, horário local/DST, versão da instrumentação e eventos conhecidos anotados no host; não escolher dias depois de olhar o valor. Excluir dia pela política prévia, nunca pelo resultado adverso. Se não houver 3 dias elegíveis dentro da retenção, abster. Os 14 dias frequentemente não permitem 3 ocorrências de um único weekday; não relaxar calendário silenciosamente, usar classe de dia realmente comparável ou adiar até histórico adequado.

### Contrato de suporte, regra e unidades

Input interno: currentStart, periods, metric {namespace,name,dimensions,unit,periodSeconds,basis,basisVerified}; current[{at,n,meanMs}], references[{start,points:[{at,n,meanMs}]}], calendarVerified, coverageComplete. policy {minSamples,loadTolerancePpm,minReferenceDays,minExcessSampleMs}. Defaults ilustrativos: 50 amostras por slot, 100.000 ppm (±10% de n atual), pelo menos três dias, mínimo de exposição positiva 1 sample-ms; exigem configuração/revisão, não são thresholds universais nem significância estatística. Campo basis explica se uma observação por requisição, ou outro denominador consistente de exposição (nesse caso unidade permanece sample-ms). Exigir unidade, estatística, definição, cardinalidade e mudança de instrumentação verificadas em toda a população selecionada; SampleCount pode representar statistic sets, não uma contagem de requests únicos. Se basis desconhecida ou variar, abstém-se. Carga oferecida, retries, mix de operações, sampling e mudanças de infraestrutura podem variar mesmo com n parecido. Não usar este ajuste como prova causal ou equivalência de workload.

Chave única (account,region,namespace,metric,dimensions,unit,period,timestamp). Comparar slots homólogos pelo offset i×period (não por posição no array; provider retorna datapoints fora de ordem). Um ponto por slot/janela. Duplicata, dimensão ausente, unidade errada, média negativa, sample count não inteiro/zero ou fora do escopo invalidam slot; lacuna em qualquer slot capaz de vencer implica ausência de ranking global. Sem normalizar por zeros. Referências devem estar completas em todas as datas planejadas antes do filtro de suporte, e n_i ≥ minimum. Sem pareamento 1:N de dias válidos para cada slot, indeterminate; referências sem par não são imputadas. Tolerância inclusiva calculada com inteiro: 1e6×abs(n_ref−n_i) ≤ tolerancePpm×n_i. Números máximos do coletor preservados (count até 1e12), produtos em decimal/bigint seguro, limite de saída; nunca overflow silencioso.

Para cada slot i, conjunto R_i = médias dos dias com calendário e volume compatíveis. m_i é média atual, n_i número de observações. Definir:

- E_i(r) = n_i × max(0, m_i − r) (sample-ms de **parte positiva do excesso líquido de média** do intervalo, não soma de atrasos positivos individuais).
- L_i = min dos E_i(r); U_i = max dos E_i(r). Equivalentemente L_i = n_i×max(0,m_i−max R_i) e U_i = n_i×max(0,m_i−min R_i). Válido para todas as referências escolhidas e para o envelope, não intervalo de confiança, não efeito causal.
- Se existe i com L_i ≥ mínimo positivo da política e L_i > U_j para todos j≠i, i é líder robusto (suficiente, deliberadamente conservador). Se todos U_i = 0, não há excesso médio positivo frente a nenhuma referência selecionada; não declarar SLO/cauda saudáveis. Se max U_i < o mínimo positivo da política, no_material_excess (há excesso, mas nenhum cenário material). Caso contrário, shortlist i com U_i ≥ max(max_j L_j, mínimo da política), incluindo empates. Se max L_i ainda está abaixo do mínimo, materiality_unresolved. Não confundir a ausência de excesso material com ausência de excesso ou de degradação. As datas do plano precisam ser únicas, e todo dia pré-selecionado precisa ter sua grade completa antes do filtro de volume. A declaração calendarVerified=false torna a comparação inconclusiva. Ordenar pelo timestamp, independentemente da ordem dos datapoints. Como dias podem induzir dependência entre slots, shortlist é um **superset conservador** de vencedores, não probabilidade. Opcionalmente enumerar cada dia comum completo e registrar se de fato vence; nunca reduzir o conjunto sem declarar hipótese de referência compartilhada. Não somar excesso entre janelas sobrepostas.

~~~text
validate identity, finite means, sample basis, policy and preselected operational calendar
reject duplicate reference starts, duplicate slots and wrong metric unit
require complete current grid and every preselected reference grid before support filtering
for each current slot i:
  refs = same offset on every preselected date
  eligible = refs with matching basis and n within tolerance and minSamples
  if current not usable or eligible count < minReferenceDays:
      return indeterminate, preserve rejected refs and reasons
  compute scenarios E_i per eligible reference, lower/upper
if all upper == 0: no_excess
else if max upper < policy minimum: no_material_excess
else if unique strictly dominant lower >= policy minimum:
    prioritize interval
else: ambiguous, shortlist of possible material leaders
    reason = materiality_unresolved if max lower < policy minimum else overlapping_scenarios
sort outputs by start UTC; display shortlist with lower desc, upper desc, start asc
~~~

Líder, empates e não comparáveis são distintos; apresentação pode ordenar mas não desempatar epistemicamente. Campo metrics.boundsSampleMs [[at,L,U],...], possibleLeaders [at,...]; evidência por slot atual e referências incluídas/excluídas {date/start,offset,at,average,n,reason}, policy, definição do denominador, rejeições. Se for realmente uma amostra por request, sample-ms pode ser denominado request-ms de excesso líquido de média modelado (somar e dividir por 1.000 para request-seconds). Não são segundos de downtime, número de requests lentos ou espera cumulativa no pool; não converter em receita. Sem comprovação de unicidade, usar sample-ms exclusivamente. O mapa de fontes preserva findings.answer.used[].row, at, samples, average do diagnóstico existente e novos referencePoints[].*, não apresenta os segundos de coleta como timestamps de transações.

### Contraprova numérica e alternativas

| Slot (sintético) | Média atual | n atual | Referências de mesma faixa de n | [L,U] sample-ms |
|---|---:|---:|---|---:|
| A | 300 ms | 100 | 100, 110, 120 ms | [18.000,20.000] |
| B | 180 ms | 1.000 | 100, 110, 120 ms | [60.000,80.000] |

O pico A não deve ser primeiro: até a referência mais desfavorável à hipótese de excesso deixa B com 60.000 sample-ms, acima de qualquer cenário de A. Se B passa a 110 ms, B ∈ [0,10.000] e A domina. Se B=125 ms, B ∈ [5.000,25.000] e não há líder robusto. Se um dos três dias não tem exposição pareada em A, não se pode excluir A; abster. Se todos valores atuais ≤ menor média de referência, no_excess no modelo, ainda pode existir aumento de p95. Se usuários abandonaram antes de emissão, sample count pode cair e o modelo fica cego (PERF-11/12); nunca concluir população real por essa métrica.

Hipóteses rivais: ciclo operacional normal (dias equivalentes cobrem o pico); concentração de volume em intervalo menos dramático (B); mudança de amostragem ou mix (basis não verificada/sem comparabilidade); mudança de fila/capacidade. Referências por exposição sustentam a decisão de qual revisar **na métrica**, não refutam mudança de composição dentro do slot ou causa. Para confirmar a causa, examine traces/telemetria da mesma janela e serviço, não selecione Sentry por semelhança de nome. A remoção de SampleCount destrói ranking por exposição; remover calendário destrói sensibilidade de referência; remover a ferramenta de p95 não muda a decisão e por isso não compõe.

**Exemplo humano:** “Revise B antes do pico A. Sob os três dias de volume comparável, o excesso líquido de média de B fica entre 60 e 80 mil sample-ms; A entre 18 e 20 mil. A diferença é robusta à referência selecionada. Não é uma estimativa de p95 nem de causa; confirme instrumentação e traces do intervalo B.”

**Teste cego:** mesmo plano de métrica, mesmos pontos, dias, política e retenção; manual pode consultar APIs e usar planilha/código, sem oráculo e com custo de preparação computado. Medir líder/shortlist, limites, abstenção em falta de suporte, falso líder de alto impacto, custo e latência. Casos PERF-03 (17) incluem inversão, overlap, falta de amostra, duplicate, partial e zero de excesso. Futuro gate: ranking invariante a ordenação de resposta, nenhum líder com intervalo ausente ou sem suporte, cálculo exato de cenários; testar também DST/feriados, overflow, unidade e jitter no coletor. Não há medição de performance nesta entrega.

## 7. PERF-08 — Recuperação sustentada sem viés de sobrevivência (integra PERF-10)

**Nome proposto**: investigate_sustained_service_recovery. **Viabilidade B, dependência híbrida.** Pergunta: “Os membros historicamente selecionados e o monitor do serviço se mantiveram saudáveis nos últimos K minutos fechados, ou o verde é resultado de instâncias que desapareceram ou de lacunas?” Esta é uma verificação de critérios de saída de mitigação, não um novo incident blast radius.

Usuário: on-call após mitigação, escolha entre continuar, restaurar observação, verificar troca de membros, ou propor revisão de encerramento. Risco de fechar antes de estabilidade. A rotina manual consulta status checks por instância, reconstrói a população original e atual, identifica as saídas ainda falhas e verifica monitor de serviço. Um agregado atual verde ou status de PagerDuty não resolve. A retirada do monitor troca “serviço observado” por “infra observada”; a retirada do histórico de membros troca “recuperação” por seleção de sobreviventes. Ambas as fontes são necessárias para a conclusão principal.

| Papel | Fonte exata | Contrato existente | Adaptação |
|---|---|---|---|
| Obrigatória | ec2_check_history / aws-ec2/instance_health_triage | API GetMetricStatistics; options scopeAlias, group, start (minute ou latest), periods 1–12, checks ["system","guest","storage"]; seleção inventory:{accountId,region,group,start,end,selectedAt,complete:true,members:[{name,alias,intervals}]}; findings.answer.status, periodSeconds, selectedAt, lines[].{instance,check,latest,lastFailure,runs,recoveries,timeline} | Sinal novo no plano de investigação. Reter gridStart/end, membership intervals e identidade histórica do raw normalizado; answer timeline usa outside_group para fora da pertença. |
| Obrigatória | cf_observed_interruption_time / cloudflare/incident_triage | local, como PERF-01; janela e gaps, observedInterruptions, interruptionsComplete | Cobertura do monitor do serviço exatamente no grid; equivalência service→monitor validada no host (predicado diferente de EC2, não fusão). |
| Opcional | pagerduty_recovery_stability / pagerduty/incident_health_snapshot | API REST read-only, business service mapping; findings.answer.currentImpacts.observedAt, recovery, coverage/services | Se histórico comprovado, contexto do incidente; status atual não fornece estabilidade. Excluir se não alterar revisão/handoff. |

Fontes AWS: STS GetCallerIdentity, cloudwatch:GetMetricStatistics com AWS/EC2, Dimension InstanceId, Unit Count, Maximum por 60 s; StatusCheckFailed_System, _Instance, _AttachedEBS. A guia usa a grafia _AttachedEBS na métrica e marca ausência de check storage como lacuna. Cada valor 0/1 se refere a uma publicação de check da instância em execução; ausência não é healthy nem terminated. ec2:DescribeInstances somente se modo tag atual (não suficiente para esta query). Inventário histórico vem do host e não se reconstrói do tag hoje. O coletor já aceita 1–6 intervalos por membro, até 6 instâncias e 30 combinações intervalo×check; proposta limite ≤30 leituras de métricas + STS = 31, uma fonte, 12 minutos fechados, dentro de 14 dias, sem expandir para todas as instâncias da conta. Se a grade histórica excede limites, selecionar subgrupo e declarar escopo (não generalizar serviço) ou abster. Monitor local, sem API. PagerDuty se autorizado: PAGERDUTY_API_TOKEN read-only, mesma conta/serviço, região us/eu e GET do modo selecionado pela guia; consulta adicional não é condição de fechamento nem deve consumir budget sem necessidade. Ausência perde contexto de incidente, não a prova de saúde sustentada.

Contrato interno: scope, group, gridStart, periodSeconds=60, periods, checks (seleção exigida pela política), inventory:{complete,kind:"historical",selectedAt,members:[{instance,intervals}]}, health:[{instance,check,timeline}], healthCoverage, serviceMonitor:{mappingVerified,observations}, policy:{stableMinutes:K,minMembers}. Política host define K e piso ≥1 antes da coleta (exemplo K=3; não é um SLO universal). As linhas de EC2 são observações por minuto, não monitoramento contínuo subminuto. Hora de coleta e grid fechado; selectedAt entre fim e coleta. O piso indica população mínima exigida para esta revisão, não capacidade. A saúde dos membros não é probabilidade de serviço.

~~~text
validate freshness and availability of required sources
verify service monitor mapping before using any up/down witness
validate inventory complete and mapped for entire closed grid
require 1 <= K <= periods and minMembers >= 1
reject duplicate member/check or inconsistent timeline/grid/membership
tail = last K closed consecutive minutes
for each minute and member in inventory:
  outside_group != ok, exclude from eligible member-minute denominator
  required checks failed -> observed failure
  any required check unknown -> unknown, never healthy
  every required check ok -> healthy member-minute
evaluate minMembers per tail minute
identify members whose last known failure remains unresolved on leaving group
if missing mandatory source: indeterminate
if invalid service mapping: indeterminate / service_monitor_scope_unverified
if member floor missed: not_stable / verify_capacity_and_membership
if observed failure in tail: not_stable / continue_mitigation
if service monitor has down in tail: not_stable / continue_mitigation
if health coverage not complete or any required check missing:
    indeterminate / restore_observation
if interrupted history partial or any unknown in tail:
    indeterminate / restore_observation
if unresolved failed exit: stable_with_turnover / verify_exit_before_close
if no observed member failure or service interruption before tail:
    stable_without_anchor / report_stability_only
else stable / candidate_close_review
~~~

Requisito estrito para essa versão: grade inteira EC2 completa (não apenas cauda) para distinguir antecedente e saídas. A janela de monitor deve cobrir a cauda de forma integral, lista de interrupções completa ou estado up conhecido; gaps anteriores podem limitar o antecedente. Exit unresolved se último estado conhecido de um membro antes de saída é failed sem posterior slot completo ok da mesma identidade estável; se retornar e tiver slot com todos os checks OK, encerrar apenas a pendência daquele membro, preservar separadamente a testemunha histórica da saída. Uma nova identidade não fecha a pendência da antiga. Fora do membership, check OK/failed é conflito; dentro do membership, outside_group é conflito. Valide o mapeamento do monitor antes de usar inclusive evidência down, e o frescor/cutoff antes de recomendar qualquer ação. A marca complete nunca substitui uma linha de check obrigatório ausente. O teste inicial usa uma saída por membro. Uma saída deliberada pode fazer o serviço recuperar, mas o membro não se torna saudável por desaparecer. Estado stable_with_turnover indica critério de cauda dos membros presentes e serviço satisfeito; revisão do destino da falha ainda é necessária antes de encerrar. Saídas de membros saudáveis não inferem capacidade adequada; piso e monitor apenas. Um dado positivo conhecido em cauda permite recomendar manter mitigação se outras fontes estão presentes; se fonte obrigatória indisponível, indeterminate, preservando o fato negativo conhecido. Checks de métricas EC2 e monitor com predicados distintos não são contradição de dados, são critérios diferentes; mesma chave divergente é conflito. Sem monitor válido não encerrar. No cenário sem âncora de falha não usar palavra recuperação.

Chave (accountId,region,group,instance estável,check,minute), cardinalidade 1 por membro elegível por check×slot. Nunca juntar node1 entre sessões sem mapping. Registrar members, saída/entrada, minutos elegíveis, saudáveis, faltantes e failed, monitor down/gap, tail [start,end). Output metrics.tail, healthyMemberMinutes, failedExits e evidências findings.answer.lines[].timeline/latest, raw/projection membership; findings.answer.gaps, observedInterruptions, interruptionsComplete do monitor. Não multiplicar número de checks para contar membros. Empates de último evento preservam todos membros, ordenados por alias/tempo. Não inferir service-seconds de EC2.

**Contraprovas:** A tem system failed nas duas primeiras amostras, três OK seguidas com guest OK, monitor totalmente saudável na cauda de três minutos: stable, candidato à revisão. Se o último check volta a failed ou monitor cai 30 s apesar de EC2 saudável, continuar mitigação. Se A sai falho e B entra saudável, stable_with_turnover; verificar saída. Se último check some, ou monitor fica cego por 60 s, abster. Inventário vazio com piso 1 não é verde. Apenas tag atual não permite reconstrução histórica.

**Exemplo humano:** “Os três minutos finais estão saudáveis no monitor e nos checks dos membros presentes. Entretanto A saiu após falha e B passou a compor o grupo. Não conte A como recuperada; verifique a substituição antes de encerrar.”

**Teste cego:** mesmas leituras, inventário e monitor; manual precisa reconciliar snapshots e não contar outside_group como healthy. Casos PERF-08 (18): falha em cauda, monitor, membership, troca, vazio, ausência de âncora, duplicate e falta de fonte. Medir falso encerramento, acerto da causa da abstenção, contagem member-minute, tempo de preparação/inventário, leituras e tokens. Futura validação exige casos de saída/reentrada, check storage não suportado, histórico expirado, instante na fronteira, transição do último minuto. Não executado aqui.

## 8. PERF-02 — Decomposição de crescimento de fila com contrafactuais factíveis (integra PERF-13)

**Nome proposto**: investigate_queue_growth_drivers. **Viabilidade B condicional a ledgers locais que já cabem no diagnóstico de jobs; C para automação nativa de fila ou capacidade real.** Pergunta: “Qual contribuição de fluxo torna a fila pior, e restaurar isoladamente admissões ou conclusões observadas bastaria para deixar de acumular? O saldo agregado esconde descartes, perda de identidade ou partição crescendo?” Não diagnosticar causa de gargalo nem recomendar automaticamente escalar.

Usuário: SRE de processamento assíncrono diante de fila crescendo. Escolha: reconciliar ledger, investigar ingress/demanda admitida, investigar processamento, examinar ambos, investigar saídas não bem-sucedidas, ou manter observação. Erro grave é chamar descartes de recuperados ou recomendar escala devido a ledger incoerente. Manual precisa juntar partições, verificar a fronteira de saldos, procurar terminais duplicados, decompor variação com sinais e avaliar contrafactuais de estoque por partição. A equação isolada de uma janela já existe; a decisão nova é multi-janela/multi-partição e testa alternativas que mudam ação. Não supõe backlog contínuo a partir de saldos inicial/final.

### Fontes e lacunas

| Papel | Fonte exata | Contrato existente | Adaptação |
|---|---|---|---|
| Obrigatória | aws_lambda_work_boundary_review / aws-lambda/event_source_triage (local, frente EFF, não integrado) | scope, sources até 20 pares; modo loggedPair: id,partition,unit,before/after:{start,end,complete,opening,closing,events:[{job,at,kind:"admitted"/"completed"/"otherTerminal"}]} até 500 eventos por janela; modo pair tem contagens. MCP {}; findings.answer.rows[].{before,after,beforeResidual,afterResidual,boundaryDifference,identityCheck,duplicateTerminalCount,duplicateTerminalExamples,gaps} | Consumir ledger original e projeção validada; manifest completo/disjunto das partições, semântica de job único e chave estável por toda população; novo motor de cenários. MVP requer loggedPair/identityCheck checked; totals_only permanece contextual. |
| Opcional (somente se fonte independente) | cf_queue_balance / cloudflare/platform_incident_triage (local, não integrado) | queue,window,target,ledger:{queue,window,opening,arrivals,completions,discarded,closing}; ou counters em epoch com histórico; findings.answer.ledger,growth,residual,assessment,signals | Cruzar se mesma unidade/população e definição de discarded == otherTerminal comprovada; não usar se derivados do mesmo ledger. Ausência perde contraprova independente, não o cálculo sobre ledger primário. |
| Contexto excluído do core | supabase_pool_pressure / supabase/connection_pool_diagnostics; aws_lambda_allocation_followup / aws-lambda/function_health_snapshot | API config pool + leituras host, ou provisioned concurrency de versão e prior host; não têm entradas, terminais ou capacidade medida de job | Só inspeção posterior no escopo autorizado. Não usar simultaneidade como vínculo de job/queue nem escalonar automaticamente. |

Sem credenciais AWS/Cloudflare, zero API reads nas fontes obrigatórias. O nome Lambda não significa API Lambda para esses ledgers. O catálogo atual não fornece SQS/Kafka job IDs, ingress/completions, time-in-queue por job ou capacidade saturada por minuto; não inventar coletor. Se uma aplicação já mantém ledgers/exports, o host pode importar via source.evidence fields sources e ledger. Contadores independentes precisam de epoch estável, não extrapolar por reset. O caminho de aquisição automático futuro requer contrato separado; não prometer nesta seleção. Se o job volume não couber nos limites, escolher partição autorizada e declarar subescopo ou abster. Até 20 pares, até 500 eventos por janela/partição e limite global de 1 MiB; teto de resposta 20k. Não somar contagens de partições sobrepostas; manifest obrigatório para escopo completo. Opcional independente com conflito de saldo/identidade → reconcile, não fazer votação.

Contrato interno: scope, queue, manifest:{partitions,complete,disjoint,definition,globalIdentityVerified,globalDuplicateTerminalCount}, pairs[{id,before,after,identityCheck,duplicateTerminalCount}], policy.auditNonCompletionAtOrAbove ≥1, ledger opcional. Cada janela normalizada tem partition,unit,start,end,complete,opening,admitted,completed,otherTerminal,closing. Janelas adjacentes iguais, UTC, inteiros não negativos, sem lacunas/overlap. Chave job de execução única global na população, partição estável ou transferências explícitas fora do MVP. O diagnóstico existente verifica duplicatas dentro e entre janelas por par; **não garante unicidade entre partições**. Exigir validação da projeção do raw loggedPair contra todos os pares, não apenas confiar em rows.identityCheck; atestar ausência de transferências/deduplicação global. A fixture representa essa fase normalizada com manifest e identityCheck (não raw event export). O conjunto de partições no manifest deve corresponder exatamente aos pares presentes. globalIdentityVerified é obrigatório e globalDuplicateTerminalCount deve ser zero comprovado; uma duplicata global confirmada bloqueia a atribuição mesmo que cada par esteja correto. Um job pode ter sido admitido antes do intervalo; opening independente preserva esse estoque, sem inferir identidade dos jobs que compõem opening. Admissões e terminais de um mesmo job após fechamento são casos distintos; requeue/attempts precisam de definição diferente, não misturar com jobs. Não comparar workers, requests ou mensagens com jobs. Se um terminal aparece sem admissão no intervalo e pertence ao estoque anterior, só contagem compatível; não inferir causalidade ou tempo de espera.

Definir por partição e janela g = closing − opening; deve ser igual a A − C − X (admitted, completed, otherTerminal). Resíduos internos 0 e before.closing == after.opening para cada partição. Identidade checked e duplicateTerminalCount=0, manifest comprovado. Se g1 − g0 = dA + dC + dX com dA = A1−A0, dC = C0−C1, dX = X0−X1, os três termos são **contribuições contábeis assinadas**, não causalidade. Somar só partições disjuntas. Relatar por partição, inclusive sinais opostos. Para cada fator, contrafactual de manter os demais fluxos e o estoque inicial recente: g1−dA, g1−dC, g1−dX. Checar saldo final ≥0 em cada partição; se violar, cenário null. Essa é condição necessária, não suficiente (ordem intrajanela, disponibilidade de jobs, retries, dependências e dinâmica de serviço podem torná-lo inviável mesmo com saldo não negativo). Nunca converter g em tempo de drenagem ou inferir vazão máxima.

~~~text
validate manifest, exact partition set, periods, semantics, source completeness
if residual != 0 or boundary mismatch or duplicate terminal (local or global):
    reconcile / reconcile_job_ledger
if identityCheck != checked or global uniqueness cannot be certified:
    indeterminate / collect_complete_job_ledger
compute g0,g1,dA,dC,dX per partition; assert conservation
compute three one-factor scenarios per partition
if a scenario stock impossible: scenario null
if sum(after.otherTerminal) >= policy threshold:
    audit_exits / reconcile_non_completion_outcomes
else if any partition grows and another drains (even if total > 0):
    partition_divergence / inspect_growing_partitions
else if total growth <= 0:
    no_growth / monitor_without_capacity_claim
else if dX > 0:
    terminal_shift / fewer_other_terminals_contribute / review_terminal_policy_and_outcomes
else if arrivals or completions scenario null:
    indeterminate / inspect_feasible_flow_scenarios
else:
    ia = dA>0 and every partition's feasible restored-arrival growth <= 0
    ic = dC>0 and every partition's feasible restored-completion growth <= 0
    if ia and not ic: arrivals / inspect_ingress
    else if ic and not ia: completions / inspect_processing
    else if dA<=0 and dC<=0: persistent_growth / inspect_existing_imbalance
    else if dA>0 and dC<=0: arrivals / inspect_ingress_and_existing_imbalance
    else if dC>0 and dA<=0: completions / inspect_processing_and_existing_imbalance
    else: mixed / inspect_ingress_and_processing
~~~

Threshold de otherTerminal é default 1 nos casos, não regra universal. Prioridade de auditoria de saídas explicitamente escolhida por risco de confundir descartar com concluir; diferença de otherTerminal também aparece nas contribuições, mesmo quando não aciona. Se há partições simultaneamente crescendo e drenando, priorizar as que crescem mesmo com total positivo. A suficiência de cada contrafactual deve ser comprovada **em todas as partições**, jamais apenas na soma. Uma partição que drena no cenário não compensa outra que ainda acumula. As contribuições e o crescimento restaurado agregados continuam úteis como métricas contábeis, mas não determinam suficiência. A resposta de evidência deve incluir perPartition com g0, g1, contribuições e os três crescimentos restaurados, ou null por inviabilidade, e os flags de suficiência por cenário; uma ação que seleciona um fluxo não nega a contribuição de outros fluxos. Uma fila que já acumulava e não mudou seus fluxos é persistent_growth, não mixed. Se só um fluxo adverso piorou a acumulação, mas restaurá-lo não resolve o desequilíbrio anterior, atribuir a contribuição incremental separadamente e orientar revisão do desequilíbrio anterior. Se dX>0 (menos terminais não concluídos) contribui para crescimento, terminal_shift: revisar a definição e política de saída, incluindo os outros termos; jamais recomendar mais descartes para zerar o saldo. O limiar de auditoria de saídas atuais tem prioridade; preservar métricas por partição. Se crescimento total >0, devolver lista de todas partições que crescem; se ranking local diverge do agregado, sinalizar partição prioritária e não agir globalmente a partir de soma. Ordenar partições por g1 descendente, id ascendente em empates, preservar todos empatados. Contrafactuais não são prescrições: manter admissões recentes não é ação executável; “inspect_ingress” significa rever demanda admitida e backpressure, não cortar tráfego. “inspect_processing” significa investigar conclusão observada, retries, dependências, disponibilidade de trabalho e recursos, não afirmar perda de capacidade. Para provar vazão de serviço condicional a fila não vazia, seriam necessários subintervalos de ocupação e processamento completo com trabalho disponível/worker-state; C. Saldos positivos nas pontas não provam saturação contínua.

Saída metrics.{growthBefore,growthAfter,contributions:{arrivals,completions,otherTerminal},counterfactualGrowth:{restoreArrivals,restoreCompletions,restoreOtherTerminal}}; detalhamento adicional perPartition, residuals, boundaryDifference, duplicate terminal IDs pseudônimos, identityCheck, units/jobs, excluded, reason de cenário inválido. Path findings.answer.rows[].before/after/beforeResidual/afterResidual/boundaryDifference/identityCheck/duplicateTerminalCount, projeção raw de job→partition, manifest. Opcional cf_queue_balance.findings.answer.ledger/residual. Denominador jobs por janela igual; dividir por duração apenas se apresentar rate em jobs/s, não inferir taxa de serviço máxima.

| Caso | Antes (A,C,X,g) | Depois (A,C,X,g) | dA,dC,dX | g se A restaurado; g se C restaurado | Ação |
|---|---|---|---|---|---|
| Demanda admitida | 100,100,0,0 | 160,100,0,60 | +60,0,0 | 0;60 | ingress |
| Conclusões | 100,100,0,0 | 100,40,0,60 | 0,+60,0 | 60;0 | processamento |
| Misto | 100,100,0,0 | 130,70,0,60 | +30,+30,0 | 30;30 | ambos |
| Ambos bastariam | 80,120,0,−40 | 110,90,0,20 | +30,+30,0 | −10;−10 | ambos, hipótese não única |
| Descarte | 100,100,0,0 | 160,100,20,40 | +60,0,−20 | −20;40 | auditar saídas |

Contraprova de viabilidade: antes estoque 10, admitidos 100, concluídos 90, final 20; depois estoque 20, admitidos 5, concluídos 2, final 23. Restaurar 90 conclusões com apenas 25 jobs disponíveis produziria estoque −65, portanto cenário null, não “perda de vazão”. Outro contraexemplo: p1 +60, p2 −60, total 0; examinar p1. Ledger com resíduos internos 0 mas fechamento anterior 100 e abertura recente 99 é reconciliável por fonte, não evidência de perda. Terminais duplicados mesmo com balanço perfeito interrompem conclusão. Dados parciais ou totals_only não dão identidade para o MVP.

**Exemplo humano:** “A fila de orders cresceu 60 jobs. Com os mesmos completados, as admissões extras explicam a contribuição +60; restaurá-las no modelo deixaria crescimento zero. Não é prova de capacidade nem recomendação de limitar tráfego. Confirme padrão de ingress e ausência de reprocessamento.”

**Teste cego:** mesmos ledgers brutos (em implementação futura; fixtures atuais normalizadas), partições, saldos e política. Manual pode usar SQL/planilha sobre arquivos autorizados. Medir reconciliação, atribuição, contrafactuais factíveis, classificação mista e falsos diagnósticos de capacidade; 24 casos em casos.json. Futuras variantes raw: terminal duplicado entre partições, transferências, epoch reset, job admitido antes de W, relógio inválido, ausência de opening, stock feasibility e grande ledger. Sem benchmark nesta rodada.

## 9. Backlog de pesquisa — não promover C por entusiasmo

### PERF-04: erros observados e perdas de entrega

Uma queda de contagem de erros no Sentry/CloudWatch/Supabase e um log drain negativo não identificam número de erros não coletados. Para avançar: contrato de emissões finais com ID estável, tipo de outcome, timestamp/receipt, escopo de elegibilidade e captura completa independente de cada janela, denominador de requisições completas (inclusive timeout) e auditoria de relógio. vercel_log_receipts tem até 40 emissões e 80 receipts em histórico retido, inclusive window própria, sem natureza de erro universal; cloudwatch_error_recurrence cobre log group observado com erro estruturado, independentemente de entrega. Com instrumentação comprovada, modelar bound de erros no universo (K confirmados, U outcomes desconhecidos, N total: [K/N,(K+U)/N]) e comparar taxas, não dividir logs por volume de outro serviço. Sem N, abstenção. Integrar PERF-01 somente se a medida for disponibilidade temporal; não confundir com taxa de erro de eventos.

### PERF-11: p95 populacional sob amostragem adversa

Se N requests reais e m observações únicas de latência com correspondência e cobertura, quantil q=ceil(0,95N) está entre order statistic de índice q−(N−m) e q no subconjunto observado, tratando índices ≤0/ >m como sem limite medido (usar suporte físico conhecido, não valor arbitrário). Para histogramas, usar bordas inclusivas/exclusivas e massa, sem “p95 médio”. Exemplo de falsificação: 100 requests, 90 observados todos ≤100 ms, 10 não observados; p95 real pode estar nos não observados; não concluir SLO. Sentry Explore fornece span IDs, durações e amostras, e logs instrumentados têm request IDs, mas não há projeção universal de ligação span↔request/total real, cobertura do não finalizado ou relação amostragem por outcome. CloudWatch SampleCount e Sentry requests não são automaticamente a mesma população. C até prova de instrumentação e vínculo; aproveitar algoritmo de histogramas existente depois.

### PERF-12: degradação mascarada por abandonos/timeouts

Mesmo mix de rotas e volume de spans podem ser mais rápidos porque os lentos deixam de emitir evento final. Precisamos de população de entradas por request, terminais distintos (sucesso/erro/timeout/abandonado), cutoff e janela de observação após entrada, vínculo e definição de censura; um evento sem terminal no cutoff não é falha certa. Depois: coortes de entrada com maturidade comparável, limites de conclusão, hipótese rival de atraso de ingestão. Nenhuma das ferramentas atuais mede essa população completa por contrato. Não implementar survival analysis sobre dados incompletos fingindo censura independente.

### PERF-06: localização

DEX roster e minute events cobrem dispositivos selecionados, com entrada/saída de amostra e partial minutes. Para afirmar localização de degradação de serviço são necessários monitores do serviço por vantage/site, identidade de população histórica, pesos de exposição e comparação de sites cobertos (e limites onde cegos). A coincidência de uma mudança WARP e uma interrupção genérica não é prova de concentração por cliente. Sem denominador de localidade, não classificar site “principal”. Caso de contraexemplo: um site perde 50% de dispositivos de amostra, o outro tem 100% de cobertura; totais não comparáveis. C.

### PERF-07 e PERF-09: não criar variações superficiais

O motor 1.1 já tem release_exposure (predecessor rate aplicado aos requests da versão em rota/janela comparável) e Supabase function_error_change, que suprime comparação com logCoverage partial. Expandir na frente REL apenas se pergunta nova é atribuição pós-release. Uma análise de qualquer janela sem release precisaria de nova definição explícita de coorte, independente de mudança. Bandas por dia equivalente e período anterior são aws_cloudwatch_compare_reference_bands; PERF-03 amplia para decisão por impacto robusto. Nenhuma das duas justifica pergunta separada.

## 10. Qualificação futura: qualidade antes de volume

**Estado nesta rodada:** especificação B das quatro candidatas, nenhum contrato novo publicado. Não acessar contas reais, não modificar runtime, não executar produto, não declarar CI verde. Nenhum benchmark novo de modelos foi executado. Os exemplos são simulados. 73 casos têm resultados literais calculados à mão/construídos independentemente e foram comparados com um verificador separado em memória (JavaScript). Para PERF-01, a verificação enumera os segundos, não usa a união de intervalos proposta; para PERF-03 enumera os cenários por referência; para PERF-08 enumera membership por minuto e monitor por segundo; para PERF-02 recomputa balanços e factibilidade. A verificação é do design, não do software futuro; não é revisão independente por outra pessoa e não certifica APIs. A JSON foi serializada e parseada de volta com igualdade estrutural. Os valores esperados não vêm de resposta do runtime. Os oráculos exercitam as fixtures específicas, não validam todos os erros de coleta possíveis. A matriz abaixo precisa de testes de implementação adicionais.

### 10.1 Protocolo de qualificação e avaliação cega

1. **Congelar pergunta, contrato, fixtures e oráculos antes da implementação.** Revisor distinto escreve/verifica literal key sem ler as respostas dos dois braços. Estender fixtures de raw provider nos caminhos já existentes e validar projeções com os schemas reais (sem usar saídas precomputadas como inputs). Casos normalizados desta rodada não substituem raw fixtures. Exercitar limites 64/6/30/500 etc. e invariância à ordenação, fronteiras exatas, joins ambíguos e ausência de optional.
2. **Coleta simulada com SDK oficial e replay offline.** Mesmos registros/escopo/identidade/clock e falhas em ambos os braços; API fixtures, host evidence templates, paginação terminal/erro, timeout/429, access_denied, stale, malformed, missing, excesso, 1 MiB/2 MiB/20k, cancellation e scope. Usar o launcher packages/runtime/bin/local-decisions.mjs para desenvolvimento e o pacote versionado hugr-mcp após gate de distribuição. Exigir build/typecheck/testes, MCP discovery/invocation e Linux CI separados para qualquer futura seleção. Não misturar qualificação offline com conta real.
3. **A/B cego:** braço manual recebe as mesmas APIs/tools individuais e configuração possível (ou raw MCP equivalente, sem penalidade artificial de paginação), pode usar script/planilha e consultar registros necessários. Braço HuGR recebe Smart Query sob mesmo escopo e dados. Mesma tarefa, budget de chamadas, modelo/versão, temperatura/seed, tempo, acesso e condições de aquisição; alternar/randomizar ordem, sessões isoladas, nenhum oráculo visível, nenhum crédito parcial escondido. Para avaliação humana, operadores com experiência comparável e crossover contrabalanceado, sem mostrar solução. Medir cold-start e warm-cache separadamente. Relatar configuração, aquisição e preparação, tanto no primeiro uso quanto recorrência; custo de desenvolvimento manual separado e explicitado.
4. **Métricas primárias:** acerto exato de estado/action, bounds e ranking/empates, evidência auditável e razões; abstenções justificadas sobre casos cuja chave exige abstenção; falso positivo e falso negativo de alto impacto separados. Erros críticos definidos antes: declarar melhora em PERF-01 sem prova; líder robusto sem suporte em PERF-03; falso encerramento em PERF-08; atribuir perda de capacidade ou esconder descarte/partição em PERF-02. Exigir zero desses erros críticos nos controles fixados, todos os 76 casos de contrato corretos (mais casos adversariais futuros); nenhuma compensação por token saving. Reportar se modelo contradiz resultado determinístico; não confundir desempenho do engine com interpretação do agente.
5. **Métricas secundárias:** tempo e esforço humano de setup e preparo, número de reads reais inclusive STS e paginação, tool calls/invalid calls, latência end-to-end p50/p95 e falhas, bytes, tokens input+output e custo de modelo/API incluindo reconsultas. Comparar com fluxo manual realista, não um baseline deliberadamente pior. Hipótese de produto: menos decisões incorretas e menos trabalho de reconciliação, não necessariamente menos tokens em exemplos pequenos. Para 82 modos API, não contar mock como economia de coleta real. Resultados empíricos só depois de experimento.
6. **Testes de sensibilidade e adversariais:** explorar limites estreitos vs largos, empates, pequena amostra, estabilidade com falha antiga/saída recente, alteração de política antes/depois, mudança de relógio, população e instrumentação, cenários de alto volume, limitação de resposta e conflitos reais. Expandir para dados públicos/fixtures anonimizadas autorizadas, só depois pilotar contas opt-in, sem telemetria obrigatória. A promoção é uma decisão independente do resultado desta descoberta.

| Candidata | Mínimo de validação sintética nesta entrega | Risco de alto impacto a zerar no gate | Experimento posterior necessário |
|---|---|---|---|
| PERF-01 | 17 controles e contraprovas | Falso verde sob lacuna/confusão de predicado | Coleta de dois monitores equivalentes, watermark, conflitos e operação com SRE |
| PERF-03 | 17 controles e contraprovas | Líder sem suporte comum, média interpretada como p95 | Replay de Average/SampleCount em ≥3 dias equivalentes, prova de basis, revisão manual de traces |
| PERF-08 | 18 controles e contraprovas | Fechar incidente por status pontual/saída de membro | Histórico real de membership, checks e monitor de serviço |
| PERF-02 | 24 controles e contraprovas | Causa de capacidade sem dado, cenário negativo, ocultar descarte | Ledgers de jobs independentes, volumes e transferências; confirmar esforço de preparo |

Leitura dos benchmarks anteriores: benchmarks/decisions/README.md relata 13/15 corretas em ambos os braços no conjunto inicial e 18% mais tokens para HuGR; cinco follow-ups exploratórios, 5/5 vs 3/5 e 35% menos tokens. benchmarks/latency/README.md relata 8/8 em ambos, 3,7% mais tokens ao todo para HuGR, e o caso maior com economia; dataset público de 300 durações de jobs em workflows bem-sucedidos, não request latency, exclui filas antes do início. Nem um nem outro inclui a coleta real completa. Esses resultados apoiam testar decisões complexas com evidência, não afirmar vantagem universal.

### 10.2 Ordem de implementação proposta (após seleção, fora desta rodada)

1. PERF-01 primeiro: reutilizar normalização intervalar, adicionar coleção/projeção de duas janelas e monitores com teste de equivalência; atacar a maior falha epistemológica, incluindo a política de limites e próxima evidência. Nenhum provider novo. Preparação local indispensável, honestamente.
2. PERF-03 em paralelo técnico se selecionada: fatorar plano CloudWatch já existente, coletar Average+SampleCount em todas janelas, projetar per-slot references, validar calendário/basis, implementar bounds/ranking sem misturar com p95. É a oportunidade mais automatizável; avaliar tempo de preparo e chamada real separadamente.
3. PERF-08: integrar EC2 com inventário histórico e monitor, casos de turnover; não reutilizar código de PagerDuty para inferir downtime.
4. PERF-02 apenas para operador que já tenha ledger por job; primeiro validação de unicidade entre partições e fronteira. Não investir em novo coletor de fila nesta frente antes de medir valor do caso local; automação nativa fica em backlog C.
5. Revisor de produto pode selecionar subset ou nenhuma caso não vençam fluxo manual. Nenhuma obrigação de atingir 44 ou qualquer contagem.

## 11. Fontes fixadas e limites da leitura

A base de leitura dos contratos foi fa9ce637cb6c6302f384211a6dc7214c5e24b0a9; o briefing e Anexos A/B/C foram lidos no commit be562b00cb177af9d1459909c39f513d58c30e2d, cujo README tem exemplos sintéticos individuais — não população conjunta. A revisão consultou os princípios de AGENTS.md, README.md, docs/architecture.md, docs/roadmap.md e docs/tool-standard.md, além do gate/contrato público, inventário, catálogo e as seções/implementações relevantes abaixo. A conferência abrangente foi de IDs, nomes, perguntas e modos declarados; a leitura profunda de contrato/código foi concentrada nos diagnósticos candidatos. Não declaro uma revisão exaustiva de todas as 108 implementações, validação de vendor docs atuais fora do repo, aprovação de permissões em conta real ou benchmark independente.

Links para inspeção (todos na base fixada):

- [AGENTS e README](https://github.com/gustavomhss/hugr_mcp/tree/fa9ce637cb6c6302f384211a6dc7214c5e24b0a9), [arquitetura](https://github.com/gustavomhss/hugr_mcp/blob/fa9ce637cb6c6302f384211a6dc7214c5e24b0a9/docs/architecture.md), [roadmap](https://github.com/gustavomhss/hugr_mcp/blob/fa9ce637cb6c6302f384211a6dc7214c5e24b0a9/docs/roadmap.md), [tool standard](https://github.com/gustavomhss/hugr_mcp/blob/fa9ce637cb6c6302f384211a6dc7214c5e24b0a9/docs/tool-standard.md), [foundation gates](https://github.com/gustavomhss/hugr_mcp/blob/fa9ce637cb6c6302f384211a6dc7214c5e24b0a9/docs/foundation-gates.md), [public contract](https://github.com/gustavomhss/hugr_mcp/blob/fa9ce637cb6c6302f384211a6dc7214c5e24b0a9/docs/public-contract.md).
- [inventory.json](https://github.com/gustavomhss/hugr_mcp/blob/fa9ce637cb6c6302f384211a6dc7214c5e24b0a9/catalog/inventory.json), [rc-contract.json](https://github.com/gustavomhss/hugr_mcp/blob/fa9ce637cb6c6302f384211a6dc7214c5e24b0a9/catalog/rc-contract.json), [investigations.md](https://github.com/gustavomhss/hugr_mcp/blob/fa9ce637cb6c6302f384211a6dc7214c5e24b0a9/docs/investigations.md), [investigation-signals.mjs](https://github.com/gustavomhss/hugr_mcp/blob/fa9ce637cb6c6302f384211a6dc7214c5e24b0a9/packages/runtime/providers/investigation-signals.mjs), investigation-review.mjs, investigations.mjs, investigation-billing.mjs, tasks/index.mjs no mesmo diretório.
- [Guia dos providers e budgets](https://github.com/gustavomhss/hugr_mcp/blob/fa9ce637cb6c6302f384211a6dc7214c5e24b0a9/packages/runtime/providers/README.md), [official API review](https://github.com/gustavomhss/hugr_mcp/tree/fa9ce637cb6c6302f384211a6dc7214c5e24b0a9/packages/runtime/providers/contracts).
- PERF-01: [cloudflare.mjs](https://github.com/gustavomhss/hugr_mcp/blob/fa9ce637cb6c6302f384211a6dc7214c5e24b0a9/packages/runtime/providers/tasks/cloudflare.mjs#L225-L292), [guia Cloudflare tasks](https://github.com/gustavomhss/hugr_mcp/blob/fa9ce637cb6c6302f384211a6dc7214c5e24b0a9/packages/runtime/providers/tasks/cloudflare.md), [Vercel guia log drain](https://github.com/gustavomhss/hugr_mcp/blob/fa9ce637cb6c6302f384211a6dc7214c5e24b0a9/packages/runtime/providers/vercel.md).
- PERF-03: [AWS metrics tasks source](https://github.com/gustavomhss/hugr_mcp/blob/fa9ce637cb6c6302f384211a6dc7214c5e24b0a9/packages/runtime/providers/tasks/aws-metrics.mjs#L400), [guia](https://github.com/gustavomhss/hugr_mcp/blob/fa9ce637cb6c6302f384211a6dc7214c5e24b0a9/packages/runtime/providers/tasks/aws-metrics.md), [Sentry guia](https://github.com/gustavomhss/hugr_mcp/blob/fa9ce637cb6c6302f384211a6dc7214c5e24b0a9/packages/runtime/providers/sentry.md).
- PERF-08: [aws-metrics.mjs health](https://github.com/gustavomhss/hugr_mcp/blob/fa9ce637cb6c6302f384211a6dc7214c5e24b0a9/packages/runtime/providers/aws-metrics.mjs#L78-L141), [guia EC2](https://github.com/gustavomhss/hugr_mcp/blob/fa9ce637cb6c6302f384211a6dc7214c5e24b0a9/packages/runtime/providers/aws-metrics.md), [PagerDuty guia](https://github.com/gustavomhss/hugr_mcp/blob/fa9ce637cb6c6302f384211a6dc7214c5e24b0a9/packages/runtime/providers/pagerduty.md).
- PERF-02: [aws-records.mjs balances](https://github.com/gustavomhss/hugr_mcp/blob/fa9ce637cb6c6302f384211a6dc7214c5e24b0a9/packages/runtime/providers/tasks/aws-records.mjs#L30-L93), [guia jobs](https://github.com/gustavomhss/hugr_mcp/blob/fa9ce637cb6c6302f384211a6dc7214c5e24b0a9/packages/runtime/providers/tasks/aws-records.md), [cloudflare.mjs throughput](https://github.com/gustavomhss/hugr_mcp/blob/fa9ce637cb6c6302f384211a6dc7214c5e24b0a9/packages/runtime/providers/tasks/cloudflare.mjs#L294-L345), [Supabase guia](https://github.com/gustavomhss/hugr_mcp/blob/fa9ce637cb6c6302f384211a6dc7214c5e24b0a9/packages/runtime/providers/supabase.md).
- [Decisions benchmark](https://github.com/gustavomhss/hugr_mcp/blob/fa9ce637cb6c6302f384211a6dc7214c5e24b0a9/benchmarks/decisions/README.md), [latency benchmark](https://github.com/gustavomhss/hugr_mcp/blob/fa9ce637cb6c6302f384211a6dc7214c5e24b0a9/benchmarks/latency/README.md).

**Conclusão editorial:** o diferencial de produto não é uma lista de endpoints. É impedir que o operador tome a ação errada por uma medição incompleta, um pico sem exposição, uma recuperação enviesada pela população ou uma fila cujo saldo esconde a história. As quatro propostas devem competir por mérito e por disponibilidade real de dados; se uma falhar nos gates, reduzir a seleção, nunca os requisitos.


## 12. Segunda revisão adversarial — contrato refinado

Esta revisão preserva as quatro seleções e os 43 resultados originais. Foram adicionados **30 casos**, totalizando **73**, e as quatro regras foram endurecidas antes de qualquer implementação. Não é uma revisão externa nem qualificação do software.

| Decisão | Defeito de fronteira identificado | Correção e caso adversarial |
|---|---|---|
| PERF-01 | Igualdade conhecida ou todo o intervalo dentro da margem eram tratados como incerteza que exigia nova coleta. | no_material_change; igualdade exata, margem inclusiva, troca de monitor, janela não adjacente, fronteira que toca gap, falha de fonte opcional. |
| PERF-03 | Materialidade impossível ou incerta não estava separada de empate; datas duplicadas e grade histórica incompleta poderiam inflar suporte. | no_material_excess e materiality_unresolved, calendário verificado, grade planejada integral, referência única, unidade e ordem de datapoints, tolerância inclusiva. |
| PERF-08 | Down de monitor sem mapeamento poderia sustentar uma conclusão; cauda inválida ou saída/reentrada precisava de semântica explícita. | Verificar escopo/frescor antes de qualquer witness; K limitado à grade, inconsistência outside_group, check ausente, retorno saudável da mesma identidade, timeout. |
| PERF-02 | Crescimento preexistente, queda de terminais não concluídos e compensação parcial entre filas eram confundidos com novos problemas de entrada/processamento. | persistent_growth, contribuições incrementais, terminal_shift, divergência de partições mesmo com agregado positivo, identidade global e residual. |

A verificação de design comparou todos os resultados literais aos quatro verificadores em memória. Nenhum resultado veio de um runtime implementado. Os 43 casos originais mantêm suas expectativas; nos casos de fila, o contrato de entrada normalizado ganhou a declaração explícita de identidade global para não confundir verificação por partição com verificação da população completa. Uma eventual fase de implementação precisa demonstrar essa declaração nos dados brutos, e não apenas confiar no booleano. Casos com flags de coleta (timeout, stale, rate_limited etc.) são injeções de estado, não comprovação de comportamento do transporte.

**Gate de seleção:** aprovar apenas o desenho para a próxima revisão. Não registrar novos nomes no MCP, não modificar runtime, não abrir merge. Se a coleta não conseguir preencher os campos projetados no escopo e orçamento descritos, manter a candidata como não disponível em vez de enfraquecer a semântica.

## 13. Congelamento de seleção técnica — pronto para handoff

A revisão final identificou uma falha residual de agregação em PERF-02: a suficiência de uma restauração calculada no total não prova a suficiência da restauração por partição. Exemplo de dois grupos:

| Partição | Crescimento antes | Crescimento atual | Se restaurar admissões | Se restaurar conclusões |
|---|---:|---:|---:|---:|
| p1 | 0 | +60 | +60 | 0 |
| p2 | −60 | 0 | −60 | 0 |
| Total | −60 | +60 | 0 | 0 |

Os dois totais modelados são zero. Apenas a restauração de conclusões elimina a acumulação em cada partição. Os estoques finais modelados são não negativos (na p2, o estoque inicial recente é 100). O resultado correto é completions / only_completion_restore_removes_growth / inspect_processing, com o termo de admissões ainda preservado como contribuição incremental agregada. Não há diagnóstico causal de capacidade. Acrescentei três contraprovas (incluindo simetria e duas soluções agregadas falsas); a regra usa suficiência local e os 24 casos de fila foram recomputados. Os 73 resultados esperados anteriores permanecem iguais. Total congelado: 76 casos. O verificador também rejeitou uma primeira formulação do novo exemplo, pois o estoque de uma partição ficaria negativo; corrigi as entradas sintéticas antes de gravar qualquer alteração, preservando a regra de factibilidade já existente.

### Decisão de seleção e ordem de execução futura

Não confundir seleção de conceito com autorização para alterar runtime. As quatro decisões preservam o ranking editorial, mas **a primeira entrega implementável deve separar dois lotes**. A seleção é recomendação técnica, não aprovação de release ou promessa de dados reais.

| Lote | Candidata | Condição necessária antes de implementação/promoção |
|---|---|---|
| 1 | PERF-03 | Provar, em fixture raw do coletor CloudWatch e cenário representativo, a coleta da mesma métrica, Average/SampleCount e três ou mais referências comparáveis; validar a semântica de SampleCount, calendário, retenção e custo. Prioridade de engenharia porque o caminho de coleta principal já existe. |
| 1 | PERF-01 | Reutilizar intervalos e buckets do coletor local; demonstrar o mesmo predicado nas duas janelas e o plano de coleta da lacuna. Publicar explicitamente como dependente de evidência local enquanto não houver API equivalente revisada. |
| 2 (condicional) | PERF-08 | Obter exemplos autorizados/fixtures de inventário histórico e monitor de serviço mapeado, ambos dentro do orçamento; provar falha e retorno por identidade estável e política de frescor. Sem esses dados, não oferecer conclusão de encerramento. |
| 2 (condicional) | PERF-02 | Demonstrar ledgers completos por execução, saldos independentes e partições disjuntas, sem duplicação global. Provar cenários e testemunhas locais; medir preparo contra investigação manual. Não promover como coletor de fila nativo. |

O briefing original preserva a fronteira de implementação. O handoff futuro deve partir da base real da branch de integração, reconciliar os IDs atuais com catalog/rc-contract.json, congelar as fixtures deste documento e realizar uma revisão própria de código/contratos antes de alteração. Não copiar precomputed findings como entrada de produção. O modelo de produto não depende de API proprietária HuGR, nem de provider novo.

### Critério de encerramento desta frente

- Duas entregas documentais no diretório PERF; briefing original preservado, sem mudança de runtime, registry, testes de produto ou workflows.
- Os 9 pontos de partida, 5 ideias novas e todo o inventário de 108 nomes foram reconciliados; leitura aprofundada dos contratos relevantes, não auditoria exaustiva de todo código.
- 76 casos sintéticos distintos; quatro contratos com regra, decisões contrárias, ausência de fonte e limites. A revisão final executou os 24 casos da fila contra um verificador in-memory de design e preservou os 52 controles das demais candidatas conferidos na rodada anterior. Não é teste de produto nem CI.
- Arquivos são as fontes de handoff. Alterações adicionais só se uma revisão independente encontrar defeito material ou a fase de implementação produzir nova evidência. Não aumentar a quantidade de propostas ou casos por meta editorial.

**Status: DISCOVERY / SPECIFICATION COMPLETE; implementation NOT STARTED; live qualification NOT RUN.** A próxima decisão pertence à seleção e implementação separada.
