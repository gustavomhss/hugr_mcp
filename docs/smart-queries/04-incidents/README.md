# HuGR Smart Queries · 4/5 · Incidentes e operação

**Entrega concluída:** cinco candidatas implementadas, qualificadas sinteticamente e integradas à `main` na [PR #106](https://github.com/gustavomhss/hugr_mcp/pull/106). Consulte o [guia de integração](INTEGRATION.md) e o [recibo final](QUALIFICATION.md). O briefing original abaixo é preservado como histórico de descoberta; não é uma instrução para reiniciar a campanha.

**Branch** `codex/sq-04-incidents` · **Frente** `OPS` · **Base** [fa9ce637](https://github.com/gustavomhss/hugr_mcp/commit/fa9ce637cb6c6302f384211a6dc7214c5e24b0a9) · **Motor de referência** [hugr-mcp 1.1.0](https://github.com/gustavomhss/hugr_mcp/releases/tag/v1.1.0)

## Prompt para iniciar esta sessão

```text
HuGR Smart Queries | Sessão 4/5 | Incidentes e operação (OPS)
Trabalhe somente nesta frente do gustavomhss/hugr_mcp, branch codex/sq-04-incidents. Leia o briefing inteiro com seus anexos. Entregue a expansão em português, pronta para revisão técnica. Resolva o caso de controle, examine as 9 hipóteses, substitua as fracas quando houver alternativas melhores e especifique a fundo as melhores decisões com evidência, contraprovas e testes reproduzíveis. Explore ao máximo as tools atuais. Não force quantidade. Use o formato de entrega do briefing. Entregue os arquivos no chat se não houver acesso de escrita. Mantenha o runtime intacto. Sem merge ou publicação.
```

## Qual problema você resolve

Quem assume o plantão precisa decidir o que continua aberto, qual comunicação está vencida e que evidência falta antes de encerrar o incidente. O raio de impacto e a duração da sobreposição de serviços já são medidos.

Smart Queries é a camada de produto que queremos expandir. Uma pergunta do operador deve resultar em uma decisão verificável, com evidências, limites e um próximo passo seguro. Os diagnósticos fazem a análise. Os adaptadores coletam dados autorizados. O MCP é a interface atual. Preserve o pacote `hugr-mcp`, o CLI, os seis nomes `investigate_*` e os contratos 1.x. A marca é uma proposta de posicionamento. Nada neste briefing altera a versão disponível.

O programa explora até 44 adições às seis perguntas existentes. Os IDs abaixo são hipóteses editoriais, sem registro no MCP. Sua unidade de trabalho é uma decisão. Uma diferença de filtro, provedor, métrica ou frase pode ser apenas uma variante. Procure ideias melhores que as sementes. Se só uma merecer avançar, explique por quê.

REV — Receita e pagamentos · PERF — Performance e disponibilidade · REL — Deploys e mudanças · OPS — Incidentes e operação · EFF — Custos, capacidade e governança.

Cada diagnóstico tem uma frente principal para evitar trabalho duplicado. Reuse qualquer fonte se ela mudar a decisão. Em caso de sobreposição, a frente dona da pergunta final recebe a sugestão. Trabalhe de forma independente, sem depender dos resultados de outra sessão.

## Perguntas para testar e contestar

- **OPS-01** É cedo para encerrar o incidente mesmo com o último indicador normal?
- **OPS-02** Qual comunicação precisa de atenção antes da próxima troca de turno?
- **OPS-03** Quais casos permanecem distintos após reconciliar agrupamentos e indicações de duplicidade?
- **OPS-04** Quais páginas repetidas precisam de revisão de regra em vez de nova triagem do incidente?
- **OPS-05** Onde há um responsável ausente e onde só falta confirmar a atribuição?
- **OPS-06** Quais deploys ainda são candidatos temporais após remover os fora de escopo?
- **OPS-07** Qual etapa da resposta vale revisar quando os horários de mitigação entram em conflito?
- **OPS-08** O ponto de recuperação disponível atende ao objetivo documentado para o serviço afetado?
- **OPS-09** Que pendência precisa atravessar o plantão se uma substituição de certificado já foi registrada?

## Controle sintético obrigatório

Às 12h00 UTC não há impacto no snapshot. Exigem-se 15 min contínuos de recuperação. A série começa às 11h40 e tem uma lacuna entre 11h49 e 11h52. Só os 8 min finais são confirmados. Há um repasse sem confirmação desde 11h40 com limite de 15 min. A comunicação está atrasada, mas isso não prova impacto atual. Compare com histórico contínuo e repasse confirmado.

Trate recebimento, reconhecimento, resposta e resolução como fatos distintos. Caminhos de dependência indicam exposição possível. Evite duplicar intervalos ou classificar pessoas por produtividade.

Resolva o caso à mão antes de projetar o algoritmo. Mostre o que o contrato atual permite reproduzir. Se um campo do controle não existir, identifique a lacuna. Um cenário hipotético não é evidência coletada.

## Entrega esperada

Trabalhe em `docs/smart-queries/04-incidents/` e preserve este briefing. Devolva dois arquivos autocontidos. Se o navegador não tiver escrita no repositório, devolva os conteúdos ou anexos por aqui. Só registre os arquivos na branch indicada caso tenha autorização de escrita. Não crie branches adicionais.

1. **`propostas.md`**. Abra com a decisão mais valiosa e um exemplo de resposta de até 90 palavras que alguém usaria durante o trabalho. Inclua uma tabela com cada ID, escolha entre avançar, integrar a outra pergunta, adiar ou descartar, motivo e dependência mínima. Registre ideias novas a partir de `OPS-10`. Ordene por impacto da decisão, frequência plausível, custo de errar, trabalho manual eliminado, disponibilidade dos dados e preparação exigida. Identifique estimativas. Registre duplicatas com o destino.
2. **`casos.json`**. Escreva JSON válido contendo os casos sintéticos, com entradas mínimas, resultado esperado independente e razão para cada decisão. Mostre o cálculo do controle em propostas.md. Para cada candidata que avançar, cubra pelo menos uma conclusão sustentada, um contraexemplo que inverta a decisão e uma lacuna que a torne inconclusiva. Declare o que foi apenas projetado e o que foi efetivamente verificado.

Formato proposto de intercâmbio para os casos. O exemplo descreve o formato, sem definir um contrato público.

```json
{"version":1,"lane":"OPS","synthetic":true,"cases":[{"candidate":"OPS-01","scenario":"missing_scope","input":{"scope":null},"expected":{"state":"invalid","reason":"missing_scope","action":null}}]}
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

Há 24 diagnósticos sob responsabilidade principal desta frente e 7 apoios detalhados. O índice final lista os demais. Cada resposta é um exemplo sintético individual obtido com o pacote 1.1.0. Os exemplos não formam uma população comum. Use nomes e caminhos observados. Campo ausente em uma amostra requer verificação do contrato. Os modos descrevem opções suportadas, sem garantia de que o exemplo use a API. `arguments` contém somente os argumentos do cliente após a vinculação de escopo.

### AWS · `aws_inspector_ticket_handoff`

Which existing review tickets are overdue and which need assignment?

- ID `aws-security/vulnerability_triage` · frente OPS · modos local · sinal integrado não
- Escopo — Import existing normalized alert and assignment exports with stable aliases, explicit filters, due dates and coverage.
- Referência — Normalized local tickets use Inspector status, severity, exploitAvailable and fixAvailable values. Owner and due date come from an independent roster.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"scope":"west","alertsAt":1699999940,"rosterAt":1699999940,"asOf":1700000000,"alertsComplete":true,"rosterComplete":true,"filters":{"status":["ACTIVE"],"severity":["HIGH"],"exploitAvailable":["NO"],"fixAvailable":["YES"]},"unmatchedRoster":[],"rows":[{"id":"A","status":"ACTIVE","severity":"HIGH","exploitAvailable":"NO","fixAvailable":"YES","mismatch":[],"missing":[],"owner":"teamA","dueAt":1699913600,"state":"overdue"},{"id":"B","status":"ACTIVE","severity":"HIGH","exploitAvailable":"NO","fixAvailable":"YES","mismatch":[],"missing":[],"owner":null,"dueAt":null,"state":"unassigned"}]}}}
```

### Cloudflare · `cf_campaign_issue_queue`

Which open account cases have documented links to this event?

- ID `cloudflare/campaign_ioc_investigation` · frente OPS · modos local · sinal integrado não
- Escopo — Typed aliases in the event ledger and existing account case references with their recorded state.
- Referência — Application event ledger, typed aliases and explicit case links. No provider enrichment.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"dataset":"spring","event":"eventX","issuesComplete":true,"indicatorsComplete":true,"open":[{"issue":"caseA","indicators":["iA","iB"]}],"resolved":[{"issue":"caseB","indicators":["iA"]}],"unknown":[],"noObservedIssue":[],"followUp":[{"indicator":"iA","status":"open"},{"indicator":"iB","status":"open"}],"withoutOpenIssue":[]}}}
```

### Cloudflare · `cf_message_review_queue`

Which message references need review after the 24-hour validity limit?

- ID `cloudflare/threat_triage` · frente OPS · modos local · sinal integrado não
- Escopo — Existing account verdicts and message findings linked by opaque address aliases.
- Referência — Host message aliases and recorded verdicts, including retained batches. No URL lookup.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"message":"mailA","asOf":1700000000,"ttlSeconds":86400,"findingsComplete":true,"historyComplete":true,"pending":1,"references":[{"address":"link","findings":["first","second","third"],"latest":["prior"],"ageSeconds":108000,"verdict":"clean","status":"expired"}]}}}
```

### Cloudflare · `cloudflare_notification_receipts`

Was a notification attempt recorded for this expiry trigger and destination?

- ID `cloudflare/sre_alert_investigation` · frente OPS · modos API disponível · sinal integrado não
- Escopo — Policy, destinations and trigger ledger with exact send IDs. Receipt confirmation needs destination records.
- Referência — Used compact 32-character history and policy IDs from the schema. Tested hyphenated examples too. Checked sent, mechanism_type, mechanism and paged totals.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"decision":"inconclusive","through":1699999620,"confirmedDestinations":0,"traces":[{"trigger":"expiry","destination":"ops","stage":"attempted","firstSendSeconds":5,"firstReceiptSeconds":null,"attempts":["attempt1"],"confirmations":[]}],"issues":["partial_receipts"]}}}
```

### PagerDuty · `pagerduty_group_mixing`

Which observed incident group has the most alerts in this hour?

- ID `pagerduty/alert_grouping_diagnosis` · frente OPS · modos API disponível · sinal integrado não
- Escopo — No reviews for group sizes. Mixing needs independent reviews and grouping revisions.
- Referência — Checked service_ids[], since/until, offset/limit/more and alert incident and service references. Grouping versions and reviews are local.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"status":"partial","before":null,"after":null,"observed":{"incidentsSince":1699996400,"alertCount":3,"groupCount":2,"mixing":"unknown","groups":[{"group":"group1","alertCount":2,"firstAt":1699996400,"lastAt":1699996405},{"group":"group2","alertCount":1,"firstAt":1699997000,"lastAt":1699997000}]}}}}
```

### PagerDuty · `pd_incident_pair_review_queue`

Which incident pairs still need review after reconciling duplicate nominations?

- ID `pagerduty/related_incident_audit` · frente OPS · modos local · sinal integrado não
- Escopo — Supply a review queue, its coverage and dated decisions. No incident similarity is inferred.
- Referência — Nominations, judgments and review queue deltas are independent host records.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"cutoff":1700000000,"coverage":"complete","unmatchedDecisions":0,"resolutions":[],"pending":[{"a":"A","b":"B","groups":["g1","g2"],"since":1699996400,"ageSeconds":3600,"reason":"conflict","decisions":["confirmed","dismissed"]},{"a":"C","b":"D","groups":["g1"],"since":1699999700,"ageSeconds":300,"reason":"awaiting_review","decisions":[]}],"reviewed":[]}}}
```

### PagerDuty · `pagerduty_policy_history`

Do the current incident and service show the same escalation policy and teams?

- ID `pagerduty/incident_context` · frente OPS · modos API disponível · sinal integrado não
- Escopo — No history for current alignment. Opening alignment needs independently dated records.
- Referência — Checked incident.service, escalation_policy and teams references. Absent incident teams stay unknown. Historical policy intervals are independent.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"coverage":"partial","summary":{"policy":{"differentSeconds":0,"unknownSeconds":3600,"atCapture":"different"},"teams":{"differentSeconds":0,"unknownSeconds":3600,"atCapture":"match"}},"opening":null,"subsequent":[],"current":{"capturedAt":1700000000,"openedAt":1699996400,"incident":{"policy":"policy1","teams":["team1"]},"service":{"policy":"policy2","teams":["team1"]},"policyVsIncident":"different","teamsVsIncident":"match"}}}}
```

### PagerDuty · `pd_incident_action_records`

Which versioned service action has a recorded invocation on I1?

- ID `pagerduty/incident_automation_triage` · frente OPS · modos hybrid · sinal integrado não
- Escopo — Supply service action versions and known invocation IDs. A recorded invocation state alone cannot establish an effect.
- Referência — Aligned incident_id invocation sample with action snapshot, runner, metadata and timing. Checked 25-record cap and both schema timestamp and example creation_timestamp.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"incident":"I1","service":"A","openedAt":1699996400,"catalogCoverage":"complete","atLimit":false,"otherIncidentCount":0,"actions":[{"action":"A","version":"v1","records":[],"evidence":"association_only"},{"action":"B","version":"v3","records":[{"invocation":"RUN1","action":"B","state":"completed","createdAt":1699996500,"timingStatus":"missing","queueSeconds":null,"executionSeconds":null}],"evidence":"recorded"}],"unbound":[]}}}
```

### PagerDuty · `pd_incident_update_deadlines`

Which channels have overdue incident updates, and when is the next deadline?

- ID `pagerduty/status_post_ready` · frente OPS · modos hybrid · sinal integrado não
- Escopo — Provide the incident schedule, coverage by channel and publication receipts. A publication cannot establish delivery.
- Referência — Checked incident ID, service.id and created_at. Relative deadlines, channels, receipts and publication coverage come from the host.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"incident":"I1","service":"A","openedAt":1699996400,"cutoff":1700000000,"nextDue":1700000840,"uncovered":["B"],"unusedRecords":0,"updates":[{"commitment":"first","channel":"A","due":1699999940,"firstPublished":1699999940,"state":"on_time"},{"commitment":"first","channel":"B","due":1699999940,"firstPublished":null,"state":"unknown"},{"commitment":"first","channel":"C","due":1699999940,"firstPublished":null,"state":"overdue"},{"commitment":"second","channel":"A","due":1700000840,"firstPublished":null,"state":"upcoming"}],"nextDueChannels":["A"],"nextVerificationDue":null,"nextVerificationChannels":[]}}}
```

### PagerDuty · `pd_team_field_backlog`

Which critical service needs its on-call custom field populated, and which needs verification?

- ID `pagerduty/required_field_audit` · frente OPS · modos hybrid · sinal integrado não
- Escopo — Select services and classes and provide the policy version with custom field IDs. Completeness of field values is outside scope.
- Referência — Checked teams and field_value IDs. Handle direct values in official examples and wrapped values in the schema. Preserve omitted versus null, false and zero.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"version":"v2","classificationCoverage":"complete","needsClassification":[],"notApplicable":["B"],"presentCount":0,"backlog":[{"rule":"r1","class":"critical","field":"ONCALL","service":"A","teams":["OPS"],"state":"missing"},{"rule":"r1","class":"critical","field":"ONCALL","service":"C","teams":["OPS"],"state":"unknown"}],"byTeam":[{"team":"OPS","items":[0,1]}]}}}
```

### PagerDuty · `pagerduty_oncall_load`

Who exceeded twice the median scheduled time over the last 240 complete minutes?

- ID `pagerduty/oncall_program_health_audit` · frente OPS · modos API disponível · sinal integrado não
- Escopo — Authorize all visible team schedules. No roster or shift export is needed.
- Referência — Checked members[].user, team_ids[], schedule teams, offset pages and final_schedule.rendered_schedule_entries for since/until with overflow=false.
- Argumentos do exemplo `{"multiplier":2}`

```json
{"findings":{"answer":{"status":"compared","medianMinutes":30,"members":[{"member":"member1","uniqueMinutes":30,"overlapMinutes":0,"above":false,"sharePercent":12.5},{"member":"member2","uniqueMinutes":30,"overlapMinutes":0,"above":false,"sharePercent":12.5},{"member":"member3","uniqueMinutes":30,"overlapMinutes":0,"above":false,"sharePercent":12.5},{"member":"member4","uniqueMinutes":30,"overlapMinutes":0,"above":false,"sharePercent":12.5},{"member":"member5","uniqueMinutes":120,"overlapMinutes":0,"above":true,"sharePercent":50}]}}}
```

### PagerDuty · `pd_rehearsal_regressions`

Which rehearsal step newly failed with the same criterion and parameters?

- ID `pagerduty/workflow_finder` · frente OPS · modos local · sinal integrado não
- Escopo — Supply two time-ordered rehearsal reports with stable step identities and complete parameter sets.
- Referência — Workflow rehearsal steps, criteria and saved comparisons are supplied locally.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"workflow":"failover","beforeAt":1699996400,"afterAt":1700000000,"regressions":["A"],"series":[{"step":"A","results":["pass","fail"],"alternations":1,"failures":1,"known":2},{"step":"B","results":["fail"],"alternations":0,"failures":1,"known":1}],"comparison":[{"step":"A","before":"pass","after":"fail","changedParameters":[],"criterionChanged":false,"state":"regressed"},{"step":"B","before":"pass","after":"fail","changedParameters":["seconds"],"criterionChanged":false,"state":"criterion_changed"}]}}}
```

### PagerDuty · `pd_incident_deployment_candidates`

Which production deployment belongs in the incident review?

- ID `pagerduty/deployment_rca` · frente OPS · modos hybrid · sinal integrado não
- Escopo — Provide environment-tagged deployment records. Current direct dependencies may differ from the graph at opening.
- Referência — Matched change_events with integration and service references and offset metadata. Checked UTC bounds and integration_ids[]. Deployment identity is host-attested.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"incident":"I1","service":"A","openedAt":1699996400,"environment":"production","since":1699994600,"dependencyBasis":"current_only","deploymentCoverage":"complete","excludedBusiness":0,"candidates":[{"change":"deploy2","service":"B","environment":"production","at":1699995800,"beforeSeconds":600,"link":"direct_dependency"}],"excluded":[{"change":"deploy1","service":"A","environment":"test","at":1699996340,"reason":"environment"}]}}}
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

### PagerDuty · `pd_shift_ack_deadlines`

Which shift handoff still lacks acknowledgment after fifteen minutes?

- ID `pagerduty/escalation_resolver` · frente OPS · modos local · sinal integrado não
- Escopo — Supply the shift interval, agreed deadline and acknowledgment log through cutoff. This only measures documentation.
- Referência — Shift requests, acknowledgments and incremental log checkpoints are host records.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"shift":"morning","cutoff":1700000000,"deadlineMinutes":15,"coverage":"complete","openRequests":["handoff1","handoff2"],"transfers":[{"transfer":"handoff1","requestedAt":1699998800,"acknowledgedAt":null,"ageSeconds":1200,"responseSeconds":null,"lateSeconds":null,"state":"overdue"},{"transfer":"handoff2","requestedAt":1699999700,"acknowledgedAt":null,"ageSeconds":300,"responseSeconds":null,"lateSeconds":null,"state":"pending"}]}}}
```

### Sentry · `sentry_backlog_assignment_review`

Which open issues need an owner, cleanup review or date confirmation?

- ID `sentry/error_backlog_overview` · frente OPS · modos direct · sinal integrado não
- Escopo — An authorized project and lookback. Up to 12 recently seen issues across environments, with bounded event and assignment history.
- Referência — Updated list Link headers and activity object. Checked limit, per_page, nullable lastSeen, assignedTo, error filtering and the 100-activity cap.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"start":1697408000,"end":1700000000,"moreIssues":false,"issues":[{"issue":"ga88a7902cb4ef697ba0b67","lastSeen":1699913600,"owner":"unassigned","recentEvents":50,"moreEvents":false,"eventsSinceRemoval":0,"removalCountBasis":"exact","latestChange":"unassigned","changedAt":1699999000,"history":"first_seen_present","action":"triage"},{"issue":"g349c41201b62db85119266","lastSeen":1697321600,"owner":"unassigned","recentEvents":0,"moreEvents":false,"eventsSinceRemoval":0,"removalCountBasis":"exact","latestChange":"unassigned","changedAt":1699999000,"history":"first_seen_present","action":"cleanup_review"},{"issue":"g98a3ab7c340e8a033e7b37","lastSeen":null,"owner":"unassigned","recentEvents":0,"moreEvents":false,"eventsSinceRemoval":null,"removalCountBasis":"unknown","latestChange":"unassigned","changedAt":1699999000,"history":"first_seen_present","action":"confirm"}]}}}
```

### Sentry · `sentry_incident_phase_review`

Can we rank the phases when two records disagree on mitigation time?

- ID `sentry/postmortem_builder` · frente OPS · modos local · sinal integrado não
- Escopo — Explicit incident milestones from comparable timestamped records. No inference from status or logs.
- Referência — Host incident transitions or timestamped summaries with independent provenance and potential conflicts.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"incident":"I1","excludedRecords":[],"totalSeconds":3600,"milestones":[{"milestone":"detected","at":1699996400,"state":"known","records":[{"record":"t1","source":"timeline","incident":"I1","milestone":"detected","at":1699996400}]},{"milestone":"acknowledged","at":1699996700,"state":"known","records":[{"record":"t2","source":"timeline","incident":"I1","milestone":"acknowledged","at":1699996700}]},{"milestone":"mitigated","at":null,"state":"conflict","records":[{"record":"t3","source":"timeline","incident":"I1","milestone":"mitigated","at":1699997600},{"record":"t4","source":"review","incident":"I1","milestone":"mitigated","at":1699998800}]},{"milestone":"resolved","at":1700000000,"state":"known","records":[{"record":"t5","source":"timeline","incident":"I1","milestone":"resolved","at":1700000000}]}],"outOfOrder":false,"validTimelines":2,"dominant":null,"ranges":[{"phase":"detection_to_ack","minSeconds":300,"maxSeconds":300},{"phase":"ack_to_mitigation","minSeconds":900,"maxSeconds":2100},{"phase":"mitigation_to_resolution","minSeconds":1200,"maxSeconds":2400}],"durations":[{"phase":"detection_to_ack","seconds":300},{"phase":"ack_to_mitigation","seconds":null},{"phase":"mitigation_to_resolution","seconds":null}],"longest":[]}}}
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

### Sentry · `sentry_repeated_notifications`

Which sender receipts repeated at the same escalation stage?

- ID `sentry/alert_noise_audit` · frente OPS · modos API disponível · sinal integrado não
- Escopo — Send logs with incident, opening time, rule, channel and stage. Delivery remains unknown.
- Referência — Added Explore data and meta envelopes and Link pagination. Sender receipt tags are application-defined strings. Explicit partial scans abort.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"state":"partial","duplicateSends":0,"unmatchedSendIds":[],"rules":[{"rule":"a16dc368a89b428b2485484","linkedSends":3,"candidateRepeats":1}],"repetitions":[{"rule":"a16dc368a89b428b2485484","incident":"ia6483e8dcd52bc4d7f2ae2","channel":"c290a0b92873bdf4e47986d","stage":1,"intervalSeconds":[1],"firstSend":"s22656b918da6e8138c40cc","laterSends":["sd7362a64154d615933000e"]}]}}}
```

### Sentry · `sentry_synthetic_replay_check`

Does a matching issue key from a different synthetic example confirm the error link?

- ID `sentry/replay_evidence_harvest` · frente OPS · modos local · sinal integrado não
- Escopo — Three synthetic fixture lists with independent origin labels. No real session information.
- Referência — Synthetic lists or toy CI records only. No real replay or provider response.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"example":"A","origins":{"errors":"A","links":"A","index":"B"},"sourceGaps":["index"],"collisions":["I7"],"confirmed":[],"unusedLinks":[],"checks":[{"error":"E1","issue":"I7","outcome":"linked","presence":"present","status":null,"result":"source_gap"}]}}}
```

### Sentry · `sentry_rule_rechecks`

Which rule recheck could resolve both uncertain incident links?

- ID `sentry/incident_triage` · frente OPS · modos local, hybrid · sinal integrado não
- Escopo — One report of incident references and requested versus returned rule IDs. Only explicit negative lookups support absence.
- Referência — Verified optional workflow lookups against string organizationId, alert type and ID. HTTP 404 remains unknown. Other report inputs are local.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"report":"reportA","confirmedAbsent":0,"unusedRules":[],"incidents":[{"incident":"I1","returnedIncident":"I1","rule":"R7","returnedRule":"R8","reason":"rule_mismatch"},{"incident":"I2","returnedIncident":"I2","rule":"R7","returnedRule":"R8","reason":"rule_mismatch"}],"recheck":[{"rule":"R7","affected":2,"incidents":["I1","I2"]}],"scopeReview":[]}}}
```

### Supabase · `supabase_recovery_point`

How close is the latest reported recovery point at or before the incident?

- ID `supabase/pitr_restore_readiness` · frente OPS · modos API disponível · sinal integrado não
- Escopo — Project ref, incident time and tolerance. Restore success needs separate testing.
- Referência — Checked PITR enabled flag, physical Unix bounds and missing bounds separately from daily backups.
- Argumentos do exemplo `{"incidentAt":1699999800,"toleranceSeconds":60}`

```json
{"findings":{"answer":{"decision":"within","candidateAt":1699999780,"distanceSeconds":20,"merged":[{"start":1699996200,"end":1699999780}],"issues":[]}}}
```

### Vercel · `vercel_service_certificate_review`

Which services had a certificate due before the next shift despite a registered replacement?

- ID `vercel/ssl_cert_health` · frente OPS · modos hybrid · sinal integrado não
- Escopo — Supply the service binding at observation time and certificate validity starts. The API supplies expiration only.
- Referência — Added autoRenew, cns and createdAt. Checked certificate ID and expiresAt against local bindings and validity starts for both inventory modes.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"at":1700000000,"by":1700086400,"review":["checkout"],"rows":[{"service":"checkout","bound":"ref_909774849540c3735dabbd6c","registeredOnly":["ref_a1aa524ddd0d124d8b1e56ac"],"alternatives":[{"gapMs":0,"overlap":true,"expiresAfterShift":true,"coversThroughShift":true}],"expiresAtMs":1700000000000,"validFrom":1699990000,"state":"expired"}]}}}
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

### AWS · `aws_cloudwatch_select_recurring_errors`

Which deduplicated events should enter this error review?

- ID `aws-cloudwatch/filter_log_events` · frente PERF · modos direct · sinal integrado não
- Escopo — Choose a group, time window, filter and minimum severity. Events need structured operation and code.
- Referência — Checked millisecond start and inclusive end, filterPattern, limit, nextToken and stream/eventId pairs across pages. Severity comes from application JSON.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"start":1699999620,"end":1699999920,"minimum":"error","pages":2,"duplicates":1,"selected":1,"pending":1,"events":[{"event":1,"timestampMs":1699999620000,"pages":[1,2],"severity":"error","status":"selected","group":1,"occurrences":1},{"event":2,"timestampMs":1699999620000,"pages":[2],"severity":null,"status":"missing_severity","group":null,"occurrences":null}]}}}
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

### Sentry · `sentry_issue_recurrence`

Which issues had events after deployment but lack history to establish recurrence?

- ID `sentry/release_regression_analysis` · frente REL · modos API disponível · sinal integrado não
- Escopo — Deployment time. Classifying recurrence also needs prior issue state and transition history.
- Referência — Corrected list links for discovery and per-issue events. Verified empty query, shortIdLookup, environment tags and project identity. Transitions and baseline are local.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"state":"partial","newIssues":[],"resolvedInWindow":[],"transient":[],"recurring":[],"reopened":[],"continuing":[],"insufficientHistory":["ga88a7902cb4ef697ba0b67"],"conflictingIssues":[],"netNewMinusResolved":null}}}
```

### Vercel · `vercel_deployment_retries`

Did a later production retry recover the failed revision in the last ten minutes?

- ID `vercel/deployment_failure_triage` · frente REL · modos API disponível · sinal integrado sim
- Escopo — Select a single-repository project and lookback. Deleted history cannot be checked.
- Referência — Completed project, list and owner detail shapes. Checked until pagination and outcome times. A deleted deployment or absent Git SHA now yields partial history.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"history":"complete","observedFailures":1,"conflictingIds":[],"persistentProduction":[],"groups":[{"revision":"r_e33cdf9c7f7120b98e8c7840","target":"production","failedAttempts":["d_5b41f49a21c6e635f987ff21"],"latestAttempts":["d_090a490044cd72a37e6fcc66"],"latestAt":1699999600,"status":"recovered"}],"successfulPreviewRevisions":[]}}}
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

## Anexo C · Outros diagnósticos disponíveis para cruzamento

| Frente | Nome operacional | Pergunta |
| --- | --- | --- |
| PERF | `cloudwatch_alarm_explanation` | Did the observed CPU samples support the latest alarm transition? |
| PERF | `aws_cloudwatch_window_latency` | What mean latency was observed, weighted by sample count, and how many seconds lacked readings? |
| PERF | `aws_cloudwatch_compare_reference_bands` | Did the peak depart from both the preceding window and comparable service days? |
| REL | `aws_cloudwatch_rollout_share` | Did version B surpass its intended share by more than five percentage points? |
| EFF | `aws_detective_reference_changes` | Is the shared finding reference between investigations A and B new? |
| PERF | `ec2_check_history` | Which tagged instances still showed a system failure in the last closed minute? |
| REL | `aws_ec2_deployment_constraints` | Does every planned pair use distinct subnets? |
| EFF | `aws_ec2_review_ingress_cases` | Which attached group documents a rule for this approved HTTPS case? |
| REL | `aws_ec2_migration_bindings` | Which migration targets differ from current Elastic IP bindings? |
| EFF | `aws_guardduty_review_changes` | Which selected GuardDuty alerts crossed seven since the last review? |
| EFF | `aws_iam_compare_action_clauses` | Which approved action now matches an Allow clause while retaining a Deny match? |
| EFF | `iam_role_revision_review` | Has the trust principal changed since approval? |
| EFF | `aws_lambda_url_declaration_review` | Which selected function has only one of the two broad declarations? |
| EFF | `aws_lambda_allocation_followup` | Has the worker reached 20 provisioned executions after five minutes? |
| EFF | `lambda_reservation_headroom` | Would reserving 70 slots for the target leave 100 unreserved? |
| EFF | `aws_lambda_work_boundary_review` | Do the two hourly job ledgers for queue A agree at handoff? |
| EFF | `aws_macie_bucket_threshold_review` | Could the existing alert with missing attribution change either bucket's threshold result? |
| EFF | `rds_attributed_cost_review` | Which configurations were flagged and how busy was each database over the day? |
| PERF | `aws_rds_category_change` | Which event category drove the net increase for orders over the last two hours? |
| EFF | `rds_storage_trend` | At this rate, could free space fall to 10% within five minutes? |
| EFF | `secrets_rotation_deadlines` | Which of the two secrets rotated after our common deadline? |
| EFF | `cloudflare_actor_history` | Which audit events in the last ten minutes lack a recognizable actor? |
| PERF | `cf_category_share_and_volume` | Did category volume rise along with its percentage share? |
| EFF | `cf_custom_rule_changes` | Which custom rules changed even though the enabled count stayed the same? |
| REL | `cloudflare_dns_plan_diff` | Is the planned www A record configured in the selected zone? |
| EFF | `cf_profile_requirement_review` | Which DLP requirements failed or still need a Gateway reference check? |
| PERF | `cloudflare_device_regressions` | Which current devices regressed on the same rule version within ten minutes? |
| PERF | `cloudflare_fleet_transitions` | Which site had devices switch from connected to disconnected over the last two sampled minutes? |
| EFF | `cf_missing_identity_references` | Which applications explicitly list the absent provider as their only choice? |
| EFF | `cf_package_mode_changes` | Which package A group modes changed since the approved review? |
| PERF | `cf_queue_balance` | Did the queue accumulate work while missing the one-minute target? |
| REL | `cf_route_reference_changes` | Which previously unique tunnel references became ambiguous? |
| REL | `cloudflare_worker_target_review` | Do the latest Worker version's declared D1 and KV resource IDs resolve? |
| PERF | `sentry_latency_mix` | Did sampled p95 rise under the baseline route mix? |
| REL | `sentry_release_comparison` | Which builds logged request errors on the same route, and can we compare the rates? |
| REL | `sentry_prevent_batch_scope` | Does the pending label belong to the repository under review? |
| REL | `sentry_release_manifest_coverage` | Which deployment projects exceed ten open issues, and do we have an exact baseline? |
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
| PERF | `supabase_pool_pressure` | Did client usage reach 90% with a queue for two consecutive minutes? |
| REL | `supabase_compare_edge_builds` | Did equal-sized builds of worker produce identical bytes? Which component changed? |
| EFF | `supabase_compare_function_jwt_policy` | Which function settings differ from policy r7 after applying current exceptions? |
| PERF | `supabase_function_error_change` | What logged HTTP 5xx rates did this function show before and after release? |
| EFF | `supabase_compare_ipv4_membership` | Does the reviewed office address leave the proposed IPv4 set? |
| EFF | `supabase_reconcile_login_times` | Which identity login has an explicit event reference despite equal identity timestamps? |
| REL | `supabase_migration_integrity` | Does this project's applied history include the selected migration version? |
| EFF | `supabase_project_cost_change` | How much did this organization's selected project incur on the current statement? |
| EFF | `supabase_replica_connection_limits` | How many more workers fit, and how many connections would three extra workers exceed the budget by? |
| EFF | `supabase_reconcile_storage_partitions` | Which disjoint storage partitions differ even though total volume matches? |
| REL | `vercel_artifact_growth_by_label` | Which artifacts grew even though total size was flat? |
| REL | `vercel_build_env_history` | Which required build key disappeared between the two deployments? |
| REL | `vercel_build_stage_regression` | Which stage slowed versus the median of comparable builds? |
| REL | `vercel_canary_comparison` | Did any checks fail or remain unresolved on the active canary deployment? |
| REL | `vercel_command_timing` | Which session commands have a recorded exit and which only have a start? |
| EFF | `vercel_control_policy_history` | Which control differences persisted through a policy revision? |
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
