# HuGR Smart Queries · 2/5 · Performance e disponibilidade

**Branch** `codex/sq-02-performance` · **Frente** `PERF` · **Base** [fa9ce637](https://github.com/gustavomhss/hugr_mcp/commit/fa9ce637cb6c6302f384211a6dc7214c5e24b0a9) · **Motor de referência** [hugr-mcp 1.1.0](https://github.com/gustavomhss/hugr_mcp/releases/tag/v1.1.0)

## Prompt para iniciar esta sessão

```text
HuGR Smart Queries | Sessão 2/5 | Performance e disponibilidade (PERF)
Trabalhe somente nesta frente do gustavomhss/hugr_mcp, branch codex/sq-02-performance. Leia o briefing inteiro com seus anexos. Entregue a expansão em português, pronta para revisão técnica. Resolva o caso de controle, examine as 9 hipóteses, substitua as fracas quando houver alternativas melhores e especifique a fundo as melhores decisões com evidência, contraprovas e testes reproduzíveis. Explore ao máximo as tools atuais. Não force quantidade. Use o formato de entrega do briefing. Entregue os arquivos no chat se não houver acesso de escrita. Mantenha o runtime intacto. Sem merge ou publicação.
```

## Qual problema você resolve

Quem atende uma degradação precisa escolher onde olhar primeiro e quando desconfiar da própria medição. A pergunta sobre p95 ajustado e a simulação de uma rota por vez já existem. Explore decisões adicionais sobre interrupções, filas e visibilidade.

Smart Queries é a camada de produto que queremos expandir. Uma pergunta do operador deve resultar em uma decisão verificável, com evidências, limites e um próximo passo seguro. Os diagnósticos fazem a análise. Os adaptadores coletam dados autorizados. O MCP é a interface atual. Preserve o pacote `hugr-mcp`, o CLI, os seis nomes `investigate_*` e os contratos 1.x. A marca é uma proposta de posicionamento. Nada neste briefing altera a versão disponível.

O programa explora até 44 adições às seis perguntas existentes. Os IDs abaixo são hipóteses editoriais, sem registro no MCP. Sua unidade de trabalho é uma decisão. Uma diferença de filtro, provedor, métrica ou frase pode ser apenas uma variante. Procure ideias melhores que as sementes. Se só uma merecer avançar, explique por quê.

REV — Receita e pagamentos · PERF — Performance e disponibilidade · REL — Deploys e mudanças · OPS — Incidentes e operação · EFF — Custos, capacidade e governança.

Cada diagnóstico tem uma frente principal para evitar trabalho duplicado. Reuse qualquer fonte se ela mudar a decisão. Em caso de sobreposição, a frente dona da pergunta final recebe a sugestão. Trabalhe de forma independente, sem depender dos resultados de outra sessão.

## Perguntas para testar e contestar

- **PERF-01** A melhora aparente do serviço sobrevive aos períodos sem observação?
- **PERF-02** A fila cresceu por uma onda de entradas ou porque o processamento perdeu vazão?
- **PERF-03** Depois de normalizar a carga, qual intervalo merece inspeção de traces primeiro?
- **PERF-04** Uma queda de erros registrados coincide com perda de cobertura do coletor?
- **PERF-05** O alarme contraria os dados ou sua janela cobre amostras diferentes?
- **PERF-06** A deterioração ficou concentrada em uma localização ou aparece também no monitor do serviço?
- **PERF-07** O aumento de erros de uma função continua visível quando se compara o mesmo volume de execuções?
- **PERF-08** Qual sinal se normalizou primeiro e qual ainda exige observação depois que a fila baixou?
- **PERF-09** O pico é excepcional também contra dias equivalentes ou só contra a hora anterior?

## Controle sintético obrigatório

Em duas horas separadas de 60 min, a primeira tem 8 min de interrupção e cobertura completa. Na segunda, há 3 min observados de interrupção e 10 min cegos. A duração fica entre 3 e 13 min. Um alerta de entrega de logs sem intervalo compatível não preenche a lacuna. Com apenas 2 min cegos, o limite superior cai para 5. Que decisão muda e qual segunda fonte pode de fato alterar a resposta?

Não compare média ponderada com percentil como se fossem equivalentes. Conserve limites de histogramas, pesos, janelas, lacunas e suporte de cada amostra. Não infira vínculo entre uma requisição e uma fila por simultaneidade.

Resolva o caso à mão antes de projetar o algoritmo. Mostre o que o contrato atual permite reproduzir. Se um campo do controle não existir, identifique a lacuna. Um cenário hipotético não é evidência coletada.

## Entrega esperada

Trabalhe em `docs/smart-queries/02-performance/` e preserve este briefing. Devolva dois arquivos autocontidos. Se o navegador não tiver escrita no repositório, devolva os conteúdos ou anexos por aqui. Só registre os arquivos na branch indicada caso tenha autorização de escrita. Não crie branches adicionais.

1. **`propostas.md`**. Abra com a decisão mais valiosa e um exemplo de resposta de até 90 palavras que alguém usaria durante o trabalho. Inclua uma tabela com cada ID, escolha entre avançar, integrar a outra pergunta, adiar ou descartar, motivo e dependência mínima. Registre ideias novas a partir de `PERF-10`. Ordene por impacto da decisão, frequência plausível, custo de errar, trabalho manual eliminado, disponibilidade dos dados e preparação exigida. Identifique estimativas. Registre duplicatas com o destino.
2. **`casos.json`**. Escreva JSON válido contendo os casos sintéticos, com entradas mínimas, resultado esperado independente e razão para cada decisão. Mostre o cálculo do controle em propostas.md. Para cada candidata que avançar, cubra pelo menos uma conclusão sustentada, um contraexemplo que inverta a decisão e uma lacuna que a torne inconclusiva. Declare o que foi apenas projetado e o que foi efetivamente verificado.

Formato proposto de intercâmbio para os casos. O exemplo descreve o formato, sem definir um contrato público.

```json
{"version":1,"lane":"PERF","synthetic":true,"cases":[{"candidate":"PERF-01","scenario":"missing_scope","input":{"scope":null},"expected":{"state":"invalid","reason":"missing_scope","action":null}}]}
```

Para **cada seleção** detalhe em propostas.md os itens abaixo. Aprofunde as duas melhores quando houver duas defensáveis.

- Defina o usuário, a escolha entre ações, o momento da pergunta e o risco de uma resposta errada. Diga o que uma pessoa faria consultando as APIs ou as tools separadamente e por que uma composição melhora essa escolha. Se remover uma fonte não mudar a conclusão, explique seu valor ou retire-a.
- Liste nomes operacionais e IDs exatos, campos de entrada e saída com caminhos verificáveis, fontes obrigatórias e opcionais, limites das chamadas e permissões. Diferencie API direta, API com evidência local, dados locais e campos inexistentes. Separe o agregado que se observa de qualquer registro bruto que precisaria ser coletado. Prefira coleta via API já disponível. Extratos financeiros são opcionais.
- Classifique a viabilidade. **A** usa sinais já projetados e suficientes. **B** reutiliza diagnósticos existentes e especifica a projeção ou adaptação que falta. **C** requer outro dado, vínculo, histórico ou coletor. Deixe C no backlog com uma justificativa concreta. Nenhuma classificação significa que a pergunta já está pronta. Só avance se os dados sustentarem a semântica.
- Desenhe o contrato versionado, a regra determinística em pseudocódigo e a evidência mínima. Especifique chaves e cardinalidade, duplicatas, registros sem par, relógio, fuso, janela, denominador, limiar, desempate e arredondamento aplicáveis. Explique qual hipótese rival muda a resposta e qual observação a refuta. Coincidência temporal não prova causalidade.
- Modele ausência de dados, zero observado, escopo divergente, acesso negado, paginação incompleta, timeout, limitação de taxa, dados antigos, entrada inválida e conflito entre fontes. Se faltar a fonte obrigatória, interrompa a conclusão. Se faltar a opcional, declare exatamente o que se perdeu. Restrinja saída, tempo, tentativas e concorrência.
- Dê um exemplo curto de resposta humana e o caminho de cada evidência. Proponha uma comparação cega com o fluxo manual sobre os mesmos dados. Meça acerto, abstenções justificadas, erros de alto impacto, coleta, preparo, chamadas, latência e tokens totais. Não invente resultados. A simples economia de tokens ou uma soma trivial é insuficiente.

## Fronteiras técnicas

- Esta rodada entrega especificações e casos de teste. Nenhuma alteração de produto, integração externa, ação de remediação, publicação, merge ou acesso a contas. Use somente dados públicos do projeto e simulações. Mantenha o sistema local, MIT, gratuito e autônomo, sem telemetria obrigatória. Antes de mudanças no repositório leia AGENTS.md, README.md, docs/architecture.md, docs/roadmap.md e docs/tool-standard.md. A implementação futura requer seleção, revisão e CI Linux próprias.
- Uma configuração de investigação liga um serviço, ambiente e conjunto autorizado de contas a uma janela UTC `[start,end)`. Identidade precisa de mapeamento explícito. O cliente não escolhe arquivos nem credenciais. Uma chamada ao MCP pode depender de várias leituras anteriores. O motor existente usa um snapshot, com 13 IDs de sinais integrados, mais os seletores de faturamento explicitamente habilitados. Os demais diagnósticos exigem trabalho de integração. O modo comum de seleção de provedores aceita até 38 por processo.
- Os 108 diagnósticos são de sete provedores. Há 82 com algum modo de API e 26 só locais. Modo API pode exigir dados adicionais. Os 70 diagnósticos de pergunta fixa calculam durante a coleta e recebem `{}` do cliente. Nos demais, o host pode fixar parte dos argumentos. Saídas exemplificadas abaixo não servem como entradas pré-computadas de investigação. A qualificação offline e os mocks revisados não certificam execução em contas reais.
- Respeite o catálogo canônico, a seleção explícita e as restrições da versão estável. Não reative designs históricos, não proponha novos provedores como atalho e não invente permissões. O caminho de desenvolvimento para decisões é `packages/runtime/bin/local-decisions.mjs`. O executável distribuído é `hugr-mcp`.

## Anexo A · O que já existe

Trechos de docs/investigations.md na base indicada. Evite renomear uma destas decisões como uma nova pergunta.

| Question | Primary evidence | Independent checks and limits |
| --- | --- | --- |
| `investigate_revenue_drop` | Compare gross captures from Stripe or optional revenue statements for two adjacent windows in one currency | Check failed-only Stripe orders, higher Sentry release error rates and persistent Vercel deployment failures. Failed orders alone cannot establish lost money. |
| `investigate_deployment_regression` | Higher Sentry release error rates in matched route windows or more CloudWatch errors after a change | Compare persistent Vercel failures for the selected deployment target. A recovered retry is distinct from a persistent failure. No cross-system revision identity is inferred. |
| `investigate_latency_spike` | Rising Sentry p95 at baseline route mix or a rising sample-weighted CloudWatch mean | Check queued Supabase pool pressure and observed Cloudflare monitoring interruptions. Distinguish route mix changes from a slower service. |
| `investigate_incident_blast_radius` | PagerDuty service impact during the case and at the cutoff when history exists, or at the observation time for a point sample | Look for contemporaneous CloudWatch errors or a verified Sentry event. Selected PagerDuty dependency paths are possible exposure only. Never count reachable services as affected. |
| `investigate_cost_anomaly` | Read AWS and Vercel costs, current Supabase add-ons or optional historical statements | Rank increases within one currency. Compare with attributed RDS and Supabase project costs. Never add a component to its parent bill or infer a bill from build time. An increase is a review signal, not a statistical outlier test. |
| `investigate_payment_failure` | Stripe failures still unrecovered at the selected cutoff, with recoveries and unresolved attempts separate | Check a verified Sentry event and Cloudflare interruption intervals against recorded failed attempts. A cutoff after the case end makes this signal inconclusive. A cutoff equal to the end is supported. |

Time is UTC Unix seconds. A case covers `[start,end)`. Never count a touching boundary as overlap. Startup binds a bounded source set once. A report retains unavailable, incomplete and out-of-window evidence explicitly. Cross-provider overlap supports a hypothesis to check, never a causal verdict. Unsupported scopes, duplicate identities or malformed inputs are rejected. No remediation is executed.

A análise de latência também recalcula o p95 substituindo uma rota por vez pela distribuição de referência, com pesos originais. Os cenários podem se sobrepor.

HuGR 1.1 can also return a typed `findings.review` in either detail mode. Read its `kind` before interpreting the values. The overall `outcome` still describes the original question. A missing review means that the extra calculation was unavailable. Never substitute zero.

| Question | Additional decision | Limits |
| --- | --- | --- |
| Revenue from Stripe | `capture_mix` holds the earlier average fixed at the current positive capture count. Compare `volumeDeltaMinor` with `averageDeltaMinor` and check pending charges. | Round the modeled total once, half up. The residual includes rounding. A missing baseline average prevents this split. This uses gross captures by creation time. |
| Revenue from a statement | `signed_lines` separates changes in the sum of positive lines and the signed sum of negative lines. | A negative line need not be a refund. Counts of lines cannot stand in for orders. |
| Deployment | `release_exposure` applies the predecessor error rate to release traffic within each comparable route window. Compare the observed and expected totals and inspect `leadingRoutes` for the largest positive excess after summing windows per route. | Expected errors may be fractional. Pairs lacking volume or a required sample minimum are excluded. Unassigned traffic cannot be attributed. A rate increase can still appear in the original outcome while failing the minimum for this review. |
| Incident | `impact_duration` reports the union of confirmed historical intervals, summed service-seconds, peak concurrent services and seconds with at least two services affected. | Gaps and conflicting history add no confirmed time. Treat partial history as a lower bound. Point observations and overlapping error windows cannot establish impact duration. For `current_impacts_only`, use `metrics.observedAt` and `metrics.impacted` for the instant observed. The four historical measures in that row are null, including peak concurrency. Never coerce them to zero. |
| Costs | `bill_scenarios` reports the net change across selected complete parent bills and the residual if each provider separately stayed at its prior total. | Requires at least two selected comparable bills in one currency. UTC and Pacific periods are kept separate. Verify that bills are disjoint. Missing components may leave the investigation partial. |
| Payment | `failure_overlap` counts failed-only units with one or more interrupted attempts. `alsoOutside` is a subset of those units. `outsideOnly` requires complete evidence for every failure. | Use `unit` to distinguish payment intents, orders and linked commercial orders. `unknownOverlap` covers units with no confirmed hit and insufficient observation. End boundaries are exclusive. An overlap cannot establish why a payment failed. |

For example, a failure rate that rose from 1% to 2.5% over 2,000 requests represents 30 errors above the predecessor-rate estimate. A larger jump from 10% to 20% over 50 requests represents five. Start the trace review with the first route while retaining both estimates. See the [paired decision study](../benchmarks/decisions/README.md) for the underlying case.

## Faturamento opcional

| Selector | Authorization and measurement |
| --- | --- |
| `billing.stripe` | Supply `currency` (lowercase), `live`, and a `customer` ID or explicit `accountWide: true`. Optionally supply `connectedAccount`. Read [charges](https://docs.stripe.com/api/charges/list) by creation time through both windows using cursor pagination. Sum successful `amount_captured` in the selected currency, report pending and excluded counts. This is gross captured volume grouped by charge creation time. Later captures can change a historical cohort. Refunds, fees, settlement and recognized revenue are outside this measure. |
| `billing.aws` | Supply `accountId`, `region`, optional cost allocation `tag` with key and value, and `acceptCostExplorerCharges: true` because requests can incur charges. AWS CLI v2 verifies STS identity before [GetCostAndUsage](https://docs.aws.amazon.com/aws-cost-management/latest/APIReference/API_GetCostAndUsage.html). The linked account and selected region constrain daily USD UnblendedCost. Missing, repeated or estimated days prevent a total. |
| `billing.vercel` | Supply `teamId` with access to [FOCUS charges](https://vercel.com/docs/rest-api/billing/list-focus-billing-charges). Sum BilledCost for that team's SubAccountId, including signed adjustments. A team may span multiple projects. Match the requested calendar dates in America/Los_Angeles, with actual boundaries in evidence. The day may be 23 or 25 hours. Compare provider changes by calendar dates only. Do not infer simultaneous events from different accounting calendars. |
| `billing.supabase` | Supply project `ref` to [list project add-ons](https://supabase.com/docs/reference/api/v1-list-project-addons). Current variant prices and their pricing intervals are context only. Historical spend remains unknown unless supplied independently. |

Provider costs use each API's accounting basis. USD amounts round to cents once per window. An individual API can show a change on its own. Ranking requires at least two comparable amounts in the same currency. No provider totals are added together. Missing credentials, denied requests, incomplete pages or invalid data leave explicit gaps. An optional billing failure does not erase the operational results. A full Stripe read with matching charges in one window can establish zero in the other. Two empty windows or an empty Vercel period are inconclusive. Standard request, timeout and response size limits apply. Vercel accepts at most 10,000 JSONL rows within 2 MiB.

## Anexo B · Fontes disponíveis

Há 17 diagnósticos sob responsabilidade principal desta frente e 9 apoios detalhados. O índice final lista os demais. Cada resposta é um exemplo sintético individual obtido com o pacote 1.1.0. Os exemplos não formam uma população comum. Use nomes e caminhos observados. Campo ausente em uma amostra requer verificação do contrato. Os modos descrevem opções suportadas, sem garantia de que o exemplo use a API. `arguments` contém somente os argumentos do cliente após a vinculação de escopo.

### AWS · `cloudwatch_alarm_explanation`

Did the observed CPU samples support the latest alarm transition?

- ID `aws-cloudwatch/alarm_triage` · frente PERF · modos API disponível · sinal integrado não
- Escopo — Select one alarm. Incomplete evaluation history leaves the window unknown.
- Referência — MetricAlarm history uses a JSON HistoryData string. An incomplete evaluatedDatapoints subset cannot supply the window. Checked next tokens, rule dimensions and period starts.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"revision":"current","reportedState":"ALARM","condition":"met","agreement":"consistent","reason":"observations_decisive","observedBreaches":2,"observedWithin":0,"missing":0,"unresolved":0,"conflicts":0,"slots":[{"end":1699999560,"status":"breach"},{"end":1699999620,"status":"breach"}]}}}
```

### AWS · `cloudwatch_error_recurrence`

Which error signatures started repeating in the minute after the change?

- ID `aws-cloudwatch/log_error_investigation` · frente PERF · modos API disponível · sinal integrado sim
- Escopo — Supply the service log group, change time and window length. Labels stay pseudonymous.
- Referência — Checked millisecond bounds, structured ERROR filter, unmask false and empty events pages with lower-case nextToken.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"status":"complete","normalization":"operation_code_v1","secondsPerWindow":60,"beforeComplete":true,"afterComplete":true,"conflicts":[],"unresolved":[],"groups":[{"code":"code1","operation":"op1","before":0,"after":2,"examples":["event1","event2"],"distinctAfterAliases":null,"recurrence":"new"}]}}}
```

### AWS · `aws_cloudwatch_window_latency`

What mean latency was observed, weighted by sample count, and how many seconds lacked readings?

- ID `aws-cloudwatch/get_metric_statistics` · frente PERF · modos direct, local · sinal integrado sim
- Escopo — Identify a millisecond metric and window. Exported records need identity fields on every row.
- Referência — Checked Milliseconds, period, SampleCount and Average on unordered Datapoints. Local exports add source identity fields.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"source":"aws","weightedMs":19,"samples":10,"missingSeconds":60,"missing":[1699999740],"used":[{"row":1,"at":1699999680,"samples":9,"average":10},{"row":2,"at":1699999620,"samples":1,"average":100}],"rejected":[]}}}
```

### AWS · `aws_cloudwatch_compare_reference_bands`

Did the peak depart from both the preceding window and comparable service days?

- ID `aws-cloudwatch/metric_anomaly_check` · frente PERF · modos hybrid · sinal integrado não
- Escopo — Supply comparable windows in UTC, including adjustments for local holidays or clock changes. A missing reference suppresses its comparison.
- Referência — Checked half-open ISO windows for the current, previous and calendar requests, explicit Unit and Average by timestamp.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"previous":{"start":1699999500,"observed":2,"min":8,"max":12},"equivalentStarts":[1699826820,1699913220],"points":[{"at":1699999620,"value":20,"outsidePrevious":true,"outsideCalendar":false,"equivalent":{"start":1699826820,"observed":2,"min":18,"max":22},"calendarPosition":{"median":20,"below":1,"above":1},"previousPosition":{"median":10,"below":2,"above":0},"disagree":true},{"at":1699999680,"value":0,"outsidePrevious":true,"outsideCalendar":false,"equivalent":{"start":1699826880,"observed":2,"min":0,"max":1},"calendarPosition":{"median":0.5,"below":0,"above":1},"previousPosition":{"median":10,"below":0,"above":2},"disagree":true}]}}}
```

### AWS · `ec2_check_history`

Which tagged instances still showed a system failure in the last closed minute?

- ID `aws-ec2/instance_health_triage` · frente PERF · modos API disponível · sinal integrado não
- Escopo — Select a current tag, checks and period count. Missing metrics cannot show recovery.
- Referência — Checked tag filters, reservation OwnerId and NextToken, then InstanceId and one-minute Count maxima for system, instance and attached EBS checks.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"status":"complete","periodSeconds":60,"selectedAt":1699999667,"lines":[{"instance":"node2","check":"system","latest":"failed","lastFailure":1699999560,"runs":[{"first":1699999500,"last":1699999560,"samples":2}],"recoveries":[],"timeline":["failed","failed"]},{"instance":"node1","check":"system","latest":"ok","lastFailure":1699999500,"runs":[{"first":1699999500,"last":1699999500,"samples":1}],"recoveries":[1699999560],"timeline":["failed","ok"]}]}}}
```

### AWS · `aws_rds_category_change`

Which event category drove the net increase for orders over the last two hours?

- ID `aws-rds/db_event_log` · frente PERF · modos hybrid, direct · sinal integrado não
- Escopo — Use a stable DB identity. Supply a keyed occurrence export for distinct counts or omit it for provider row counts only.
- Referência — Checked DescribeEvents Marker, SourceArn, db-instance and category arrays. Added version and time to EventBridge examples using DB_INSTANCE and detail.Date.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"id":"orders","start":1699992800,"split":1699996400,"end":1700000000,"pages":2,"apiRows":24,"basis":"distinct_keys","differenceCount":0,"differences":[],"duplicates":1,"before":10,"after":14,"delta":4,"categories":[{"category":"maintenance","before":2,"after":8,"delta":6},{"category":"backup","before":8,"after":6,"delta":-2}]}}}
```

### AWS · `aws_cloudwatch_select_recurring_errors`

Which deduplicated events should enter this error review?

- ID `aws-cloudwatch/filter_log_events` · frente PERF · modos direct · sinal integrado não
- Escopo — Choose a group, time window, filter and minimum severity. Events need structured operation and code.
- Referência — Checked millisecond start and inclusive end, filterPattern, limit, nextToken and stream/eventId pairs across pages. Severity comes from application JSON.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"start":1699999620,"end":1699999920,"minimum":"error","pages":2,"duplicates":1,"selected":1,"pending":1,"events":[{"event":1,"timestampMs":1699999620000,"pages":[1,2],"severity":"error","status":"selected","group":1,"occurrences":1},{"event":2,"timestampMs":1699999620000,"pages":[2],"severity":null,"status":"missing_severity","group":null,"occurrences":null}]}}}
```

### Cloudflare · `cf_category_share_and_volume`

Did category volume rise along with its percentage share?

- ID `cloudflare/weekly_threat_landscape` · frente PERF · modos local · sinal integrado não
- Escopo — Same-series percentages for equal periods. Independent numerator and denominator counts for volume.
- Referência — Host percentages, volumes or declared disjoint partitions for two periods. No Radar response.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"previous":{"series":"requests","category":"one","window":{"start":1699992800,"end":1699996400},"percent":10,"counts":{"category":100,"total":1000}},"current":{"series":"requests","category":"one","window":{"start":1699996400,"end":1700000000},"percent":20,"counts":{"category":80,"total":400}},"previousCounts":"consistent","currentCounts":"consistent","changePoints":10,"changeOccurrences":-20}}}
```

### Cloudflare · `cloudflare_device_regressions`

Which current devices regressed on the same rule version within ten minutes?

- ID `cloudflare/device_posture_triage` · frente PERF · modos API disponível · sinal integrado não
- Escopo — Rule ID, cutoff, coverage and independently versioned evaluation results.
- Referência — Added device fields and explicit terminal cursor to roster projections. The rule and physical device verify identity only. Evaluation versions and history come from the host.
- Argumentos do exemplo `{"maxAgeSeconds":600}`

```json
{"findings":{"answer":{"decision":"regressions_observed","through":1700000000,"rosterCoverage":"complete","historyCoverage":"complete","devices":[{"device":"device1","status":"regression","latest":{"at":1699999620,"version":"one","passed":false},"previous":{"at":1699999500,"version":"one","passed":true},"conflictTimes":[],"failureRun":{"since":1699999620,"count":1,"lastPassAt":1699999500}}]}}}
```

### Cloudflare · `cloudflare_fleet_transitions`

Which site had devices switch from connected to disconnected over the last two sampled minutes?

- ID `cloudflare/connectivity_investigation` · frente PERF · modos API disponível · sinal integrado não
- Escopo — Selected device IDs or names and their site assignments.
- Referência — Checked raw deviceId and deviceName, minute slots and paged device_id events. Configuration changes now verify both nested account tags. Toggles use the top-level tag.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"decision":"one_site_observed","sites":[{"site":"branch","first":"complete","last":"complete","connectedBefore":1,"connectedAfter":0,"compared":1,"disconnected":1,"reconnected":0,"enteredSample":0,"leftSample":0,"eventIds":["change1"],"minutes":{"drops":0,"recoveries":0,"transientDrops":0,"missingMinutes":1,"partialMinutes":0,"conflictMinutes":0,"netDisconnected":1,"devices":[{"device":"device1","drops":0,"recoveries":0,"transientDrops":0,"missingMinutes":1}]}}],"eventsCoverage":"complete","conflictingEvents":[],"transientSites":0}}}
```

### Cloudflare · `cf_queue_balance`

Did the queue accumulate work while missing the one-minute target?

- ID `cloudflare/platform_incident_triage` · frente PERF · modos local · sinal integrado não
- Escopo — Independent flow totals and both queue balances for the same period.
- Referência — Host queue balances, flow counts and optional cumulative checkpoints. No analytics response.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"ledger":{"queue":"orders","window":{"start":1699999940,"end":1700000000},"opening":0,"arrivals":120,"completions":60,"discarded":0,"closing":60},"target":100,"shortfall":40,"growth":60,"residual":0,"signals":{"growth":60,"discarded":0,"shortfall":40},"assessment":"accumulation"}}}
```

### Cloudflare · `cf_service_notice_timeline`

Which routing notices belong in the service interruption chronology?

- ID `cloudflare/bgp_anomaly_investigation` · frente PERF · modos local · sinal integrado não
- Escopo — Authorized dated service assignments and recorded notice timestamps. Coincidence alone gives no cause.
- Referência — Host notices with prefix aliases and dated service assignments, including retained batches.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"service":"orders","window":{"start":1699996400,"end":1700000000},"inventoryComplete":true,"noticesComplete":true,"timeline":[{"id":"early","prefix":"p","at":1699992800,"classification":"outside_window"},{"id":"during","prefix":"p","at":1699998200,"classification":"coincides"},{"id":"later","prefix":"p","at":null,"classification":"time_unknown"}]}}}
```

### Cloudflare · `cf_observed_interruption_time`

How many minutes of the covered hour had a recorded interruption?

- ID `cloudflare/incident_triage` · frente PERF · modos local · sinal integrado sim
- Escopo — Absolute coverage and interruption intervals from one monitor.
- Referência — Host monitor coverage intervals or measured duration buckets. Unknown spans remain gaps.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"monitor":"checkout","window":{"start":1699996400,"end":1700000000},"gaps":[{"start":1699997600,"end":1699998200}],"observedInterruptions":[{"start":1699996700,"end":1699997600}],"coveredMinutes":50,"interruptedMinutes":15,"outsideCoverageMinutes":0,"windowBounds":{"minMinutes":15,"maxMinutes":25,"minPercent":25,"maxPercent":41.666666666666664},"percentOfCoverage":30,"interruptionsComplete":true}}}
```

### Sentry · `sentry_latency_mix`

Did sampled p95 rise under the baseline route mix?

- ID `sentry/latency_spike_investigation` · frente PERF · modos API disponível · sinal integrado sim
- Escopo — HTTP transaction spans for both halves of the interval. No manual buckets or route list.
- Referência — Added Explore metadata and duration units. Verified spans query, transaction.span_id, span.op and span.duration. Explicit partial scans abort.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"state":"compared","baselineP95Ms":100,"recentP95Ms":50,"reweightedP95Ms":200,"histogramRanges":{"baseline":{"aboveMs":50,"throughMs":100},"recent":{"aboveMs":null,"throughMs":50},"reweighted":{"aboveMs":100,"throughMs":200}},"exact":{"baselineP95Ms":100,"recentP95Ms":50,"reweightedP95Ms":200,"deltaMs":100,"worsenedRoutes":["rbafb0e85134b39e584feb3"]},"routes":[{"baselineRange":{"aboveMs":null,"throughMs":50},"recentRange":{"aboveMs":null,"throughMs":50},"exact":{"baselineP95Ms":50,"recentP95Ms":50},"route":"r481a619990fe25233a671b","baselineSamples":1,"recentSamples":19,"baselineP95Ms":50,"recentP95Ms":50},{"baselineRange":{"aboveMs":50,"throughMs":100},"recentRange":{"aboveMs":100,"throughMs":200},"exact":{"baselineP95Ms":100,"recentP95Ms":200},"route":"rbafb0e85134b39e584feb3","baselineSamples":19,"recentSamples":1,"baselineP95Ms":100,"recentP95Ms":200}],"routeScenarios":[{"route":"rbafb0e85134b39e584feb3","baselineSamples":19,"recentSamples":1,"modeledP95Ms":100},{"route":"r481a619990fe25233a671b","baselineSamples":1,"recentSamples":19,"modeledP95Ms":200}],"worsenedRoutes":["rbafb0e85134b39e584feb3"],"duplicates":0}}}
```

### Supabase · `supabase_pool_pressure`

Did client usage reach 90% with a queue for two consecutive minutes?

- ID `supabase/connection_pool_diagnostics` · frente PERF · modos API disponível · sinal integrado sim
- Escopo — Minute connection and queue counts plus confirmation that the current limit applied throughout.
- Referência — Completed pooler rows including inert connection fields. Match identifier and mode before selecting nullable capacity for local minute readings.
- Argumentos do exemplo `{"reviewAtPercent":90}`

```json
{"findings":{"answer":{"decision":"persistent_observed","series":[{"pool":"principal","side":"client","highUtilization":[{"start":1699999800,"minutes":2,"peakWaiting":3,"peakWaitingMinute":1699999860,"maxUtilizationPercent":95}],"highWithQueue":[{"start":1699999800,"minutes":2,"peakWaiting":3,"peakWaitingMinute":1699999860,"maxUtilizationPercent":95}],"gaps":[]}]}}}
```

### Supabase · `supabase_function_error_change`

What logged HTTP 5xx rates did this function show before and after release?

- ID `supabase/incident_triage` · frente PERF · modos API disponível · sinal integrado não
- Escopo — Function slug, release time and window. An increase verdict needs independent log coverage.
- Referência — Omitted error on success and completed slug discovery records. Checked ClickHouse source, pathname, response status, version and adjacent ISO windows. Aggregate aliases come from the query.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"decision":"unknown","issue":"incomplete","leaders":[],"rows":[{"fn":"fn_71f145479816ff1cac9fc504","before":{"versions":["7"],"executions":50,"errors":1,"ratePercent":2},"after":{"versions":["8"],"executions":50,"errors":4,"ratePercent":8},"volumeChange":0,"rateChangePoints":null,"excessErrors":null,"issue":"incomplete"}]}}}
```

### Vercel · `vercel_log_receipts`

Does the log drain report failing delivery health over the last 24 hours?

- ID `vercel/log_drain_health_check` · frente PERF · modos API disponível · sinal integrado não
- Escopo — Select a single-project drain. Event-level delivery needs independent emissions and receipts.
- Referência — Completed delivery, source and 24h statistics. Nullable teamId is accepted only with matching owner and sole project. Event receipts remain independent.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"decision":"inconclusive","deliveredCount":0,"deadline":{"status":"inconclusive","lateCount":0,"firstLateEvent":null,"maxExcessSeconds":null},"originComplete":false,"destinationComplete":false,"probe":"negative","firstGapAt":null,"conflicts":[],"events":[]}}}
```

### AWS · `aws_cloudwatch_rollout_share`

Did version B surpass its intended share by more than five percentage points?

- ID `aws-cloudwatch/get_metric_data` · frente REL · modos hybrid · sinal integrado não
- Escopo — Select two mutually exclusive versions covering the traffic population and supply the approved schedule.
- Referência — Checked two MetricStat queries with Sum and Count, TimestampAscending, NextToken, status, messages and paired Timestamps and Values.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"tolerancePoints":5,"pages":1,"deviations":1,"periods":[{"at":1699999620,"a":90,"b":10,"targetB":10,"shareB":10,"deltaPoints":0,"status":"within"},{"at":1699999680,"a":80,"b":20,"targetB":10,"shareB":20,"deltaPoints":10,"status":"outside"},{"at":1699999740,"a":0,"b":0,"targetB":10,"shareB":null,"deltaPoints":null,"status":"no_traffic"}]}}}
```

### AWS · `aws_lambda_allocation_followup`

Has the worker reached 20 provisioned executions after five minutes?

- ID `aws-lambda/function_health_snapshot` · frente EFF · modos hybrid · sinal integrado não
- Escopo — Supply the deployment completion and a prior sample for the same version and unchanged request. Two points cannot prove continuous readiness.
- Referência — Checked FunctionName and numeric version string in Qualifier, requested and allocated provisioned concurrency, and Status against a prior sample.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"id":"worker","version":"5","requested":20,"completedAt":1699999640,"deadline":1699999940,"sampledAt":1699999760,"priorAllocated":15,"observedAt":1700000000,"allocated":20,"deficit":0,"status":"READY","state":"ready"}}}
```

### AWS · `aws_lambda_work_boundary_review`

Do the two hourly job ledgers for queue A agree at handoff?

- ID `aws-lambda/event_source_triage` · frente EFF · modos local · sinal integrado não
- Escopo — Export disjoint opening, admitted, completed, other terminal and closing counts for each partition and interval.
- Referência — Application job ledgers or transitions supply opening and closing balances. No Lambda response represents these counts.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"scope":"west","rows":[{"id":"queueA","before":{"partition":"first","unit":"jobs","start":1699992800,"end":1699996400,"complete":true,"opening":10,"admitted":8,"completed":6,"otherTerminal":0,"closing":12},"after":{"partition":"first","unit":"jobs","start":1699996400,"end":1700000000,"complete":true,"opening":9,"admitted":8,"completed":6,"otherTerminal":0,"closing":11},"beforeResidual":0,"afterResidual":0,"boundaryDifference":3,"identityCheck":"totals_only","duplicateTerminalCount":null,"duplicateTerminalExamples":[],"gaps":[]}]}}}
```

### PagerDuty · `pd_dependency_paths`

Through which selected service does A depend on D?

- ID `pagerduty/service_topology_snapshot` · frente OPS · modos direct · sinal integrado sim
- Escopo — Authorize selected technical service IDs and focus IDs. Paths outside the selection are not searched.
- Referência — Aligned relationship IDs and service_dependency type. Checked direction of supporting_service and dependent_service technical and business references.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"focus":["D"],"graph":[{"service":"A","dependsOn":["B","C"],"outsideSelection":0},{"service":"B","dependsOn":["A","D"],"outsideSelection":1},{"service":"C","dependsOn":["D"],"outsideSelection":0},{"service":"D","dependsOn":[],"outsideSelection":0}],"paths":[{"service":"A","focus":"D","path":["A","B","D"],"partialLists":["B"]},{"service":"B","focus":"D","path":["B","D"],"partialLists":["B"]},{"service":"C","focus":"D","path":["C","D"],"partialLists":[]}],"noObservedPath":[]}}}
```

### PagerDuty · `pagerduty_recovery_stability`

How many business services are reported impacted now, and can we establish sustained recovery?

- ID `pagerduty/incident_health_snapshot` · frente OPS · modos API disponível · sinal integrado sim
- Escopo — No ledger for current impacts. Recovery needs independent status intervals.
- Referência — Restored CursorPagination.limit in replay examples. Require a terminal next_cursor, unique service IDs and valid page length. Exclude not_impacted from current impacts.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"coverage":"partial","services":[],"currentImpacts":{"observedAt":1700000000,"openedAt":1699996400,"serviceIds":["business1"],"count":1,"recovery":"unknown"}}}}
```

### Sentry · `sentry_release_comparison`

Which builds logged request errors on the same route, and can we compare the rates?

- ID `sentry/deploy_regression_report` · frente REL · modos API disponível · sinal integrado sim
- Escopo — Final request logs with serving version and error flag. A rate verdict needs complete capture.
- Referência — Checked project, environment, timestamp and typed custom tags. Added Explore metadata and rejected explicit ingestion gaps. Request outcomes require instrumentation.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"state":"partial","outsideWindow":0,"duplicates":0,"windows":[{"route":"rbafb0e85134b39e584feb3","start":1699999700,"end":1699999940,"release":{"requests":1,"withError":1,"ratePercent":100},"previous":{"requests":1,"withError":0,"ratePercent":0},"unknownVersionRequests":0,"otherVersionRequests":0,"deltaPercentagePoints":null,"assignedRate":"inconclusive"}]}}}
```

### Sentry · `sentry_latest_verified_event`

Which listed event has the newest trustworthy timestamp within five seconds of its detail?

- ID `sentry/issue_triage_and_forensics` · frente OPS · modos direct · sinal integrado sim
- Escopo — One authorized issue and project, interval and clock tolerance. Compares at most 20 events across environments.
- Referência — Separated detail objects from paged event lists. Checked collapse=adjacentEvents, eventID, projectID, groupID and fractional dateCreated.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"issue":"ga88a7902cb4ef697ba0b67","start":1699999700,"end":1700000000,"toleranceSeconds":5,"moreEvents":false,"latestEligible":["e3ba3f5f43b92602683c19a"],"selected":"e3ba3f5f43b92602683c19a","events":[{"event":"ebdb339768bc5e4fecbe55a","listPosition":2,"listedUs":1699999980000000,"detailUs":1699999986000000,"offsetUs":6000000,"reason":"clock_difference"},{"event":"e3ba3f5f43b92602683c19a","listPosition":1,"listedUs":1699999900000000,"detailUs":1699999905000000,"offsetUs":5000000,"reason":"eligible"}]}}}
```

### Supabase · `supabase_replica_connection_limits`

How many more workers fit, and how many connections would three extra workers exceed the budget by?

- ID `supabase/replica_scale_readiness` · frente EFF · modos hybrid · sinal integrado não
- Escopo — One recent usage reading per selected pool and side, explicit reserves and maximum additional demand per worker.
- Referência — Used complete pooler records including both nullable limits. Usage history, reserves and per-replica estimates are host data.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"requested":3,"measuredAt":1699999940,"checkedAt":1700000000,"maxAgeSeconds":120,"additional":2,"limiting":["app"],"plan":"exceeds","pools":[{"pool":"app","mode":"transaction","side":"client","capacity":100,"used":60,"reserve":10,"perReplica":15,"margin":30,"additional":2,"overBy":15,"gaps":[]}]}}}
```

### Vercel · `vercel_canary_comparison`

Did any checks fail or remain unresolved on the active canary deployment?

- ID `vercel/canary_health_snapshot` · frente REL · modos API disponível · sinal integrado não
- Escopo — Select the project and active stage. Comparing error rates still needs traffic counters.
- Referência — Completed active stage, deployment pair and native check records including queued runs. Checked run status and conclusion independently of supplied traffic.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"comparison":"inconclusive","windows":[],"adjustedDifferencePoints":null,"adjustedComparison":"inconclusive","reversal":null,"reasons":["partial_traffic"],"canary":null,"stable":null,"differencePoints":null,"alignedWindows":0,"canaryChecks":{"passed":1,"failed":1,"unresolved":1,"complete":true}}}}
```

## Anexo C · Outros diagnósticos disponíveis para cruzamento

| Frente | Nome operacional | Pergunta |
| --- | --- | --- |
| EFF | `aws_detective_reference_changes` | Is the shared finding reference between investigations A and B new? |
| REL | `aws_ec2_deployment_constraints` | Does every planned pair use distinct subnets? |
| EFF | `aws_ec2_review_ingress_cases` | Which attached group documents a rule for this approved HTTPS case? |
| REL | `aws_ec2_migration_bindings` | Which migration targets differ from current Elastic IP bindings? |
| EFF | `aws_guardduty_review_changes` | Which selected GuardDuty alerts crossed seven since the last review? |
| EFF | `aws_iam_compare_action_clauses` | Which approved action now matches an Allow clause while retaining a Deny match? |
| EFF | `iam_role_revision_review` | Has the trust principal changed since approval? |
| OPS | `aws_inspector_ticket_handoff` | Which existing review tickets are overdue and which need assignment? |
| EFF | `aws_lambda_url_declaration_review` | Which selected function has only one of the two broad declarations? |
| EFF | `lambda_reservation_headroom` | Would reserving 70 slots for the target leave 100 unreserved? |
| EFF | `aws_macie_bucket_threshold_review` | Could the existing alert with missing attribution change either bucket's threshold result? |
| EFF | `rds_attributed_cost_review` | Which configurations were flagged and how busy was each database over the day? |
| EFF | `rds_storage_trend` | At this rate, could free space fall to 10% within five minutes? |
| EFF | `secrets_rotation_deadlines` | Which of the two secrets rotated after our common deadline? |
| EFF | `cloudflare_actor_history` | Which audit events in the last ten minutes lack a recognizable actor? |
| OPS | `cf_campaign_issue_queue` | Which open account cases have documented links to this event? |
| EFF | `cf_custom_rule_changes` | Which custom rules changed even though the enabled count stayed the same? |
| REL | `cloudflare_dns_plan_diff` | Is the planned www A record configured in the selected zone? |
| EFF | `cf_profile_requirement_review` | Which DLP requirements failed or still need a Gateway reference check? |
| OPS | `cf_message_review_queue` | Which message references need review after the 24-hour validity limit? |
| EFF | `cf_missing_identity_references` | Which applications explicitly list the absent provider as their only choice? |
| OPS | `cloudflare_notification_receipts` | Was a notification attempt recorded for this expiry trigger and destination? |
| EFF | `cf_package_mode_changes` | Which package A group modes changed since the approved review? |
| REL | `cf_route_reference_changes` | Which previously unique tunnel references became ambiguous? |
| REL | `cloudflare_worker_target_review` | Do the latest Worker version's declared D1 and KV resource IDs resolve? |
| OPS | `pagerduty_group_mixing` | Which observed incident group has the most alerts in this hour? |
| OPS | `pd_incident_pair_review_queue` | Which incident pairs still need review after reconciling duplicate nominations? |
| OPS | `pagerduty_policy_history` | Do the current incident and service show the same escalation policy and teams? |
| OPS | `pd_incident_action_records` | Which versioned service action has a recorded invocation on I1? |
| OPS | `pd_incident_update_deadlines` | Which channels have overdue incident updates, and when is the next deadline? |
| OPS | `pd_team_field_backlog` | Which critical service needs its on-call custom field populated, and which needs verification? |
| OPS | `pagerduty_oncall_load` | Who exceeded twice the median scheduled time over the last 240 complete minutes? |
| OPS | `pd_rehearsal_regressions` | Which rehearsal step newly failed with the same criterion and parameters? |
| OPS | `pd_incident_deployment_candidates` | Which production deployment belongs in the incident review? |
| OPS | `pd_shift_ack_deadlines` | Which shift handoff still lacks acknowledgment after fifteen minutes? |
| OPS | `sentry_backlog_assignment_review` | Which open issues need an owner, cleanup review or date confirmation? |
| OPS | `sentry_incident_phase_review` | Can we rank the phases when two records disagree on mitigation time? |
| REL | `sentry_prevent_batch_scope` | Does the pending label belong to the repository under review? |
| REL | `sentry_issue_recurrence` | Which issues had events after deployment but lack history to establish recurrence? |
| REL | `sentry_release_manifest_coverage` | Which deployment projects exceed ten open issues, and do we have an exact baseline? |
| OPS | `sentry_repeated_notifications` | Which sender receipts repeated at the same escalation stage? |
| OPS | `sentry_synthetic_replay_check` | Does a matching issue key from a different synthetic example confirm the error link? |
| OPS | `sentry_rule_rechecks` | Which rule recheck could resolve both uncertain incident links? |
| REV | `stripe_order_recovery` | Did this PaymentIntent recover after a failed charge? |
| REV | `stripe_refund_reconciliation` | How much was successfully refunded and how much remains pending? |
| REV | `stripe_dispute_prior_warnings` | Which disputes had an earlier warning for the same charge? |
| REV | `stripe_card_decline_mix` | Did declines rise because brand mix changed? |
| REV | `stripe_requirement_deadlines` | Which requirement is shared across requested capabilities and when is its first deadline? |
| REV | `stripe_balance_first_difference` | Did an interval diverge even though closing balance reconciles? |
| REV | `stripe_canceled_card_holds` | Which pending authorizations came before or after the cancellation? |
| REV | `stripe_cancellation_cohorts` | Did the cancellation rate increase by at least 5 percentage points in the last week? |
| REV | `stripe_destination_delivery_trend` | Is the apparent delay improvement accompanied by more unresolved deliveries? |
| REV | `stripe_dispute_loss_share` | How much of decided dispute value had been lost by cutoff? |
| REV | `stripe_entitlement_gaps` | Does this active subscriber lack the feature attached to the price's product? |
| REV | `stripe_issuing_blocked_references` | Which first missing references block multiple Issuing disputes? |
| REV | `stripe_payment_action_progress` | Did the selected payment attempt open and return from customer action? |
| REV | `stripe_first_regular_price` | Was the first regular line on the new price billed as expected? |
| REV | `stripe_reader_assignments` | Are any readers assigned to the wrong store despite matching totals? |
| REL | `supabase_compare_edge_builds` | Did equal-sized builds of worker produce identical bytes? Which component changed? |
| EFF | `supabase_compare_function_jwt_policy` | Which function settings differ from policy r7 after applying current exceptions? |
| EFF | `supabase_compare_ipv4_membership` | Does the reviewed office address leave the proposed IPv4 set? |
| EFF | `supabase_reconcile_login_times` | Which identity login has an explicit event reference despite equal identity timestamps? |
| REL | `supabase_migration_integrity` | Does this project's applied history include the selected migration version? |
| EFF | `supabase_project_cost_change` | How much did this organization's selected project incur on the current statement? |
| OPS | `supabase_recovery_point` | How close is the latest reported recovery point at or before the incident? |
| EFF | `supabase_reconcile_storage_partitions` | Which disjoint storage partitions differ even though total volume matches? |
| REL | `vercel_artifact_growth_by_label` | Which artifacts grew even though total size was flat? |
| REL | `vercel_build_env_history` | Which required build key disappeared between the two deployments? |
| REL | `vercel_build_stage_regression` | Which stage slowed versus the median of comparable builds? |
| OPS | `vercel_service_certificate_review` | Which services had a certificate due before the next shift despite a registered replacement? |
| REL | `vercel_command_timing` | Which session commands have a recorded exit and which only have a start? |
| EFF | `vercel_control_policy_history` | Which control differences persisted through a policy revision? |
| REL | `vercel_deployment_retries` | Did a later production retry recover the failed revision in the last ten minutes? |
| REL | `vercel_edge_config_release_diff` | Which configuration keys changed while the key count stayed flat? |
| EFF | `vercel_exception_approval_review` | Which documented exceptions need approval review today? |
| EFF | `vercel_group_assignment_plan` | Which project assignments changed beyond the approved group migration? |
| REL | `vercel_release_flag_plan` | Which discovered boolean default changes fell outside our production release plan? |
| REL | `vercel_required_check_attempts` | Which latest required checks failed or ran over budget on this revision? |
| REL | `vercel_route_manifest_history` | Which approved route fields diverged since the previous report? |
| EFF | `vercel_sso_membership_history` | Was a unique SSO event recorded for this member at the reported second? |
| REL | `vercel_canary_stable_references` | Does either release reference disagree with the last approved stable deployment? |
| REL | `vercel_project_webhook_events` | Which expected webhook events are explicitly missing, extra or still pending? |

## Referências fixadas na base

- [README.md](https://github.com/gustavomhss/hugr_mcp/blob/fa9ce637cb6c6302f384211a6dc7214c5e24b0a9/README.md)
- [AGENTS.md](https://github.com/gustavomhss/hugr_mcp/blob/fa9ce637cb6c6302f384211a6dc7214c5e24b0a9/AGENTS.md)
- [docs/architecture.md](https://github.com/gustavomhss/hugr_mcp/blob/fa9ce637cb6c6302f384211a6dc7214c5e24b0a9/docs/architecture.md)
- [docs/roadmap.md](https://github.com/gustavomhss/hugr_mcp/blob/fa9ce637cb6c6302f384211a6dc7214c5e24b0a9/docs/roadmap.md)
- [docs/tool-standard.md](https://github.com/gustavomhss/hugr_mcp/blob/fa9ce637cb6c6302f384211a6dc7214c5e24b0a9/docs/tool-standard.md)
- [docs/foundation-gates.md](https://github.com/gustavomhss/hugr_mcp/blob/fa9ce637cb6c6302f384211a6dc7214c5e24b0a9/docs/foundation-gates.md)
- [docs/public-contract.md](https://github.com/gustavomhss/hugr_mcp/blob/fa9ce637cb6c6302f384211a6dc7214c5e24b0a9/docs/public-contract.md)
- [docs/investigations.md](https://github.com/gustavomhss/hugr_mcp/blob/fa9ce637cb6c6302f384211a6dc7214c5e24b0a9/docs/investigations.md)
- [catalog/rc-contract.json](https://github.com/gustavomhss/hugr_mcp/blob/fa9ce637cb6c6302f384211a6dc7214c5e24b0a9/catalog/rc-contract.json)
- [catalog/inventory.json](https://github.com/gustavomhss/hugr_mcp/blob/fa9ce637cb6c6302f384211a6dc7214c5e24b0a9/catalog/inventory.json)
- [packages/runtime/providers/investigation-signals.mjs](https://github.com/gustavomhss/hugr_mcp/blob/fa9ce637cb6c6302f384211a6dc7214c5e24b0a9/packages/runtime/providers/investigation-signals.mjs)
- [packages/runtime/providers/investigation-review.mjs](https://github.com/gustavomhss/hugr_mcp/blob/fa9ce637cb6c6302f384211a6dc7214c5e24b0a9/packages/runtime/providers/investigation-review.mjs)
- [packages/runtime/providers/investigations.mjs](https://github.com/gustavomhss/hugr_mcp/blob/fa9ce637cb6c6302f384211a6dc7214c5e24b0a9/packages/runtime/providers/investigations.mjs)
- [packages/runtime/providers/investigation-billing.mjs](https://github.com/gustavomhss/hugr_mcp/blob/fa9ce637cb6c6302f384211a6dc7214c5e24b0a9/packages/runtime/providers/investigation-billing.mjs)
- [packages/runtime/providers/tasks/index.mjs](https://github.com/gustavomhss/hugr_mcp/blob/fa9ce637cb6c6302f384211a6dc7214c5e24b0a9/packages/runtime/providers/tasks/index.mjs)
- [packages/runtime/providers/contracts/README.md](https://github.com/gustavomhss/hugr_mcp/blob/fa9ce637cb6c6302f384211a6dc7214c5e24b0a9/packages/runtime/providers/contracts/README.md)
- [benchmarks/decisions/README.md](https://github.com/gustavomhss/hugr_mcp/blob/fa9ce637cb6c6302f384211a6dc7214c5e24b0a9/benchmarks/decisions/README.md)
- [benchmarks/latency/README.md](https://github.com/gustavomhss/hugr_mcp/blob/fa9ce637cb6c6302f384211a6dc7214c5e24b0a9/benchmarks/latency/README.md)
