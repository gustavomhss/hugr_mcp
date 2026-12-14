# HuGR Smart Queries · 5/5 · Custos, capacidade e governança

**Branch** `codex/sq-05-efficiency` · **Frente** `EFF` · **Base** [fa9ce637](https://github.com/gustavomhss/hugr_mcp/commit/fa9ce637cb6c6302f384211a6dc7214c5e24b0a9) · **Motor de referência** [hugr-mcp 1.1.0](https://github.com/gustavomhss/hugr_mcp/releases/tag/v1.1.0)

## Prompt para iniciar esta sessão

```text
HuGR Smart Queries | Sessão 5/5 | Custos, capacidade e governança (EFF)
Trabalhe somente nesta frente do gustavomhss/hugr_mcp, branch codex/sq-05-efficiency. Leia o briefing inteiro com seus anexos. Entregue a expansão em português, pronta para revisão técnica. Resolva o caso de controle, examine as 8 hipóteses, substitua as fracas quando houver alternativas melhores e especifique a fundo as melhores decisões com evidência, contraprovas e testes reproduzíveis. Explore ao máximo as tools atuais. Não force quantidade. Use o formato de entrega do briefing. Entregue os arquivos no chat se não houver acesso de escrita. Mantenha o runtime intacto. Sem merge ou publicação.
```

## Qual problema você resolve

Quem opera infraestrutura precisa escolher o que revisar antes de aumentar capacidade ou aceitar uma despesa. Priorize custos e limites reais, depois obrigações operacionais que bloqueiam decisões. O delta por provedor e a simulação de uma fatura constante já existem. Mantenha revisões de governança restritas a políticas e registros fornecidos.

Smart Queries é a camada de produto que queremos expandir. Uma pergunta do operador deve resultar em uma decisão verificável, com evidências, limites e um próximo passo seguro. Os diagnósticos fazem a análise. Os adaptadores coletam dados autorizados. O MCP é a interface atual. Preserve o pacote `hugr-mcp`, o CLI, os seis nomes `investigate_*` e os contratos 1.x. A marca é uma proposta de posicionamento. Nada neste briefing altera a versão disponível.

O programa explora até 44 adições às seis perguntas existentes. Os IDs abaixo são hipóteses editoriais, sem registro no MCP. Sua unidade de trabalho é uma decisão. Uma diferença de filtro, provedor, métrica ou frase pode ser apenas uma variante. Procure ideias melhores que as sementes. Se só uma merecer avançar, explique por quê.

REV — Receita e pagamentos · PERF — Performance e disponibilidade · REL — Deploys e mudanças · OPS — Incidentes e operação · EFF — Custos, capacidade e governança.

Cada diagnóstico tem uma frente principal para evitar trabalho duplicado. Reuse qualquer fonte se ela mudar a decisão. Em caso de sobreposição, a frente dona da pergunta final recebe a sugestão. Trabalhe de forma independente, sem depender dos resultados de outra sessão.

## Perguntas para testar e contestar

- **EFF-01** Que parte do aumento de custo tem atribuição verificável a recursos e que parte ainda é compartilhada?
- **EFF-02** Quais bancos merecem revisão de custo quando a utilização é baixa, mas há pressão de armazenamento?
- **EFF-03** A proposta de ampliar workers respeita ao mesmo tempo o limite de execução e o orçamento de conexões?
- **EFF-04** É possível avaliar o custo por unidade de trabalho depois de reconciliar a contagem na passagem entre filas?
- **EFF-05** Uma alta do custo diário sobrevive à correção de calendário, ajustes e dias parciais?
- **EFF-06** Uma redistribuição de armazenamento exige revisar limites mesmo com o volume total estável?
- **EFF-07** Quais exceções documentadas vencem antes da próxima revisão e ainda afetam o plano aprovado?
- **EFF-08** Qual alteração de configuração continua pendente depois de considerar a revisão de política e as aprovações?

## Controle sintético obrigatório

A fatura AWS passou de 1.000 para 1.300 USD. Dentro dela, a parcela de RDS atribuída passou de 400 para 580 USD em períodos equivalentes. O aumento total é 300, dos quais 180 são identificados e 120 ficam fora da atribuição. Agora retire a prova de que RDS está na mesma conta e período. O delta da fatura continua válido, mas a decomposição deixa de valer. Mostre qual verificação vem a seguir.

Não some filho à fatura pai. Preço atual de add-on não é gasto histórico. Uso baixo não prova desperdício. Faça explícitos calendário, base contábil e cobertura. Nenhuma alteração de permissões ou infraestrutura.

Resolva o caso à mão antes de projetar o algoritmo. Mostre o que o contrato atual permite reproduzir. Se um campo do controle não existir, identifique a lacuna. Um cenário hipotético não é evidência coletada.

## Entrega esperada

Trabalhe em `docs/smart-queries/05-efficiency/` e preserve este briefing. Devolva dois arquivos autocontidos. Se o navegador não tiver escrita no repositório, devolva os conteúdos ou anexos por aqui. Só registre os arquivos na branch indicada caso tenha autorização de escrita. Não crie branches adicionais.

1. **`propostas.md`**. Abra com a decisão mais valiosa e um exemplo de resposta de até 90 palavras que alguém usaria durante o trabalho. Inclua uma tabela com cada ID, escolha entre avançar, integrar a outra pergunta, adiar ou descartar, motivo e dependência mínima. Registre ideias novas a partir de `EFF-10`. Ordene por impacto da decisão, frequência plausível, custo de errar, trabalho manual eliminado, disponibilidade dos dados e preparação exigida. Identifique estimativas. Registre duplicatas com o destino.
2. **`casos.json`**. Escreva JSON válido contendo os casos sintéticos, com entradas mínimas, resultado esperado independente e razão para cada decisão. Mostre o cálculo do controle em propostas.md. Para cada candidata que avançar, cubra pelo menos uma conclusão sustentada, um contraexemplo que inverta a decisão e uma lacuna que a torne inconclusiva. Declare o que foi apenas projetado e o que foi efetivamente verificado.

Formato proposto de intercâmbio para os casos. O exemplo descreve o formato, sem definir um contrato público.

```json
{"version":1,"lane":"EFF","synthetic":true,"cases":[{"candidate":"EFF-01","scenario":"missing_scope","input":{"scope":null},"expected":{"state":"invalid","reason":"missing_scope","action":null}}]}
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

Há 28 diagnósticos sob responsabilidade principal desta frente e 11 apoios detalhados. O índice final lista os demais. Cada resposta é um exemplo sintético individual obtido com o pacote 1.1.0. Os exemplos não formam uma população comum. Use nomes e caminhos observados. Campo ausente em uma amostra requer verificação do contrato. Os modos descrevem opções suportadas, sem garantia de que o exemplo use a API. `arguments` contém somente os argumentos do cliente após a vinculação de escopo.

### AWS · `aws_detective_reference_changes`

Is the shared finding reference between investigations A and B new?

- ID `aws-security-ext/detective_finding_groups` · frente EFF · modos local · sinal integrado não
- Escopo — Supply two authorized exports with the same alias map and separate case and reference coverage.
- Referência — Host review exports carry aliased cases, typed references and coverage. No Detective API response is modeled.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"scope":"west","map":"mapA","beforeAt":1699999940,"afterAt":1700000000,"priorComplete":true,"currentComplete":true,"priorPartial":["B"],"currentPartial":[],"priorOnly":[],"currentOnly":[],"lost":[],"shared":[{"left":"A","right":"B","reference":{"id":"X","type":"finding"},"state":"first_seen_history_uncertain"}]}}}
```

### AWS · `aws_ec2_review_ingress_cases`

Which attached group documents a rule for this approved HTTPS case?

- ID `aws-ec2/security_group_audit` · frente EFF · modos hybrid, local · sinal integrado não
- Escopo — Select an interface and authorized IPv4 cases. A rule match cannot establish reachability.
- Referência — Checked Groups and group-id filters, scoped owners, IpPermissions protocol, ports and IpRanges. The host packet is a separate local projection.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"source":"aws","interface":"eni-11111111","unresolved":["sg-22222222"],"discarded":0,"cases":[{"id":"example","status":"documented","matches":[{"group":"sg-11111111","rules":[1]}]}]}}}
```

### AWS · `aws_guardduty_review_changes`

Which selected GuardDuty alerts crossed seven since the last review?

- ID `aws-security/guardduty_finding_details` · frente EFF · modos hybrid, direct · sinal integrado não
- Escopo — Provide stable alert IDs and the prior detector review including coverage. No search for additional alerts.
- Referência — Added required Arn, CreatedAt, Resource, SchemaVersion and Type. Matched detector and finding ARN to the selected scope before storing severity.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"previousAt":1699996400,"observedAt":1700000000,"priorComplete":true,"cutoff":7,"rows":[{"id":"A","priorPresent":true,"before":6,"after":7,"updatedAtMs":1699999970000,"updatedSinceReview":true,"state":"crossed_up"},{"id":"B","priorPresent":true,"before":8,"after":8,"updatedAtMs":1699999970000,"updatedSinceReview":true,"state":"still_above"}]}}}
```

### AWS · `aws_iam_compare_action_clauses`

Which approved action now matches an Allow clause while retaining a Deny match?

- ID `aws-iam/policy_overprivilege_scan` · frente EFF · modos hybrid, direct · sinal integrado não
- Escopo — Supply a customer-managed policy, two versions and an approved action catalog. This compares text patterns only.
- Referência — Checked PolicyArn and VersionId, decoded or encoded Document and Action patterns. Positive policy tests now contain Resource and a structured Condition.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"before":{"version":"v1","skipped":[],"ignoredContext":[]},"after":{"version":"v2","skipped":[3],"ignoredContext":[]},"concreteActions":1,"catalogRequired":false,"patternChanges":[{"effect":"Allow","added":{"count":1,"examples":["s3:Get*"]},"removed":{"count":0,"examples":[]}},{"effect":"Deny","added":{"count":0,"examples":[]},"removed":{"count":0,"examples":[]}}],"matches":[{"action":"s3:GetObject","effect":"Allow","before":[],"after":[2],"change":"added"},{"action":"s3:GetObject","effect":"Deny","before":[1],"after":[1],"change":"preserved"}]}}}
```

### AWS · `iam_role_revision_review`

Has the trust principal changed since approval?

- ID `aws-iam/role_permission_blast_radius` · frente EFF · modos API disponível · sinal integrado não
- Escopo — Supply the approved trust policy with stable statement IDs, revision ID and approval time.
- Referência — Added required Role.Path and matched the full role ARN to account, path and name. Checked RoleId, decoded trust and selected inline PolicyDocument.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"currentRevision":"current","comparison":"matched","permissions":{"state":"incomplete","changes":[]},"trust":{"state":"changed","changes":[{"policy":"trust","clause":"ref1","fields":["scope"]}]}}}}
```

### AWS · `aws_lambda_url_declaration_review`

Which selected function has only one of the two broad declarations?

- ID `aws-lambda/function_url_exposure` · frente EFF · modos hybrid, direct · sinal integrado não
- Escopo — Normalize resource policy statements for each unqualified function and attest completeness. Effective access is outside scope.
- Referência — Added required FunctionUrl, CreationTime and LastModifiedTime. Checked FunctionArn, AuthType and optional GetPolicy JSON string with both invocation conditions.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"policyAt":1699999940,"observedAt":1700000000,"maxPolicyAgeSeconds":300,"rows":[{"id":"A","auth":"NONE","complete":true,"urlAllows":["onlyUrl"],"functionAllows":[],"denies":[],"unknown":[],"restricted":[],"policyState":"url_only","configurationModifiedAtMs":1699660800000,"freshnessGaps":[],"state":"url_only"},{"id":"B","auth":"NONE","complete":true,"urlAllows":[],"functionAllows":[],"denies":[],"unknown":[],"restricted":[],"policyState":"absent","configurationModifiedAtMs":1699660800000,"freshnessGaps":[],"state":"absent"}]}}}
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

### AWS · `lambda_reservation_headroom`

Would reserving 70 slots for the target leave 100 unreserved?

- ID `aws-lambda/concurrency_capacity_planner` · frente EFF · modos API disponível · sinal integrado não
- Escopo — Select a target and authorize regional inventory reads. Choose the proposed reservation and floor.
- Referência — Checked regional AccountLimit and AccountUsage, NextMarker to Marker, function identities and optional ReservedConcurrentExecutions. Zero and unconfigured stay distinct.
- Argumentos do exemplo `{"proposed":70,"floor":100}`

```json
{"findings":{"answer":{"decision":"below_floor","reason":"reconciled","current":40,"totalReserved":380,"change":30,"projectedUnreserved":90,"margin":-10}}}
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

### AWS · `aws_macie_bucket_threshold_review`

Could the existing alert with missing attribution change either bucket's threshold result?

- ID `aws-security-ext/macie_finding_summary` · frente EFF · modos direct · sinal integrado não
- Escopo — Select existing Macie alert IDs, map aliases to buckets and declare whether this list covers the review.
- Referência — Used example-format finding IDs. Checked lower-case findingIds and findings, severity.description, resourcesAffected.s3Bucket.name and missing attribution.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"observedAt":1700000000,"minimum":"High","complete":true,"notReturned":[],"candidates":[{"id":"C","bucket":null}],"simultaneousMaximum":1,"buckets":[{"id":"A","threshold":3,"confirmed":["A","B"],"maximum":3,"state":"indeterminate","needsList":false,"review":[{"id":"C","missing":["bucket"]}]},{"id":"B","threshold":3,"confirmed":[],"maximum":1,"state":"below","needsList":false,"review":[]}]}}}
```

### AWS · `rds_attributed_cost_review`

Which configurations were flagged and how busy was each database over the day?

- ID `aws-rds/db_cost_optimizer` · frente EFF · modos API disponível · sinal integrado sim
- Escopo — Confirm each database identity and configuration stayed stable from the day start through collection.
- Referência — Checked identifier and filtered DB inventory, hourly CPU Percent, optional TagList, opt-in daily UnblendedCost and rejection of Marker or NextPageToken.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"account":"west","currency":"USD","periodMatches":true,"inventory":"complete","billing":"unavailable","sharedMinor":null,"unattributedMinor":null,"sharedIds":[],"conflictIds":[],"instances":[{"id":"store","flags":["gp2"],"directMinor":null,"meanCpuBps":2000,"cpuState":"observed","rank":null,"state":"incomplete"}]}}}
```

### AWS · `rds_storage_trend`

At this rate, could free space fall to 10% within five minutes?

- ID `aws-rds/db_instance_health` · frente EFF · modos API disponível · sinal integrado não
- Escopo — Confirm each database identity and configuration stayed stable from the first minute through collection.
- Referência — Checked DBInstanceArn and DbiResourceId, AllocatedStorage in GiB and minute FreeStorageSpace averages in Bytes with SampleCount.
- Argumentos do exemplo `{"thresholdPercent":10,"horizonSeconds":300}`

```json
{"findings":{"answer":{"account":"west","coverage":"complete","intervalSeconds":60,"volumes":[{"volume":"store","samples":3,"capacityMiB":102400,"freeMiB":11000,"declineMiBPerInterval":500,"secondsToThreshold":92,"state":"within"}]}}}
```

### AWS · `secrets_rotation_deadlines`

Which of the two secrets rotated after our common deadline?

- ID `aws-security/secrets_rotation_compliance` · frente EFF · modos API disponível · sinal integrado não
- Escopo — Supply the shared schedule and verify at most one rotation per secret since it began, for this cycle.
- Referência — Checked SecretId by full ARN or name, rotation and deletion metadata, and CLI v2 ISO dates. Absent LastRotatedDate leaves coverage partial.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"account":"west","calendar":"complete","history":"complete","unmatchedIds":[],"conflictingIds":[],"cycles":[{"item":"backup","cycle":"Q","history":"complete","dueAt":1699833600,"firstCompletionAt":1699830000,"state":"on_time"},{"item":"primary","cycle":"Q","history":"complete","dueAt":1699833600,"firstCompletionAt":1699834200,"state":"late"}]}}}
```

### Cloudflare · `cloudflare_actor_history`

Which audit events in the last ten minutes lack a recognizable actor?

- ID `cloudflare/account_security_investigation` · frente EFF · modos API disponível · sinal integrado não
- Escopo — Account and window only. Historical membership or token links require a ledger.
- Referência — Audit v2 count is a string in the schema and numeric in the example. Both must match page length exactly. Verified cursor, RFC3339 range, account and actor context.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"scopeMatches":true,"auditComplete":true,"historyComplete":false,"events":[{"event":"event1","at":1699999500,"link":null,"state":"incomplete"},{"event":"event2","at":1699999500,"link":null,"state":"unknown_actor"}]}}}
```

### Cloudflare · `cf_custom_rule_changes`

Which custom rules changed even though the enabled count stayed the same?

- ID `cloudflare/waf_incident_triage` · frente EFF · modos direct · sinal integrado não
- Escopo — Account, zone, custom ruleset and approved version IDs. Unsupported actions remain pending.
- Referência — Added rule and ruleset timestamps and versions. Checked zone, phase, kind, rule IDs, enabled and action. Omitted actions stay pending.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"ruleset":"r0d6ba19b62531ccb0deb","approvedVersion":"1","currentVersion":"2","rules":[{"rule":"rdeb0e38ced1e41de6f92","approved":{"enabled":true,"action":"log","position":1},"current":{"enabled":false,"action":"log","position":2},"enabled":"changed","action":"same","position":"changed","expressionText":"pending"},{"rule":"rca02a7bbd898b4cdf99e","approved":{"enabled":false,"action":"block","position":2},"current":{"enabled":true,"action":null,"position":1},"enabled":"changed","action":"pending","position":"changed","expressionText":"pending"}]}}}
```

### Cloudflare · `cf_profile_requirement_review`

Which DLP requirements failed or still need a Gateway reference check?

- ID `cloudflare/dlp_violation_triage` · frente EFF · modos hybrid · sinal integrado não
- Escopo — Account/profile IDs, approved version and requirements, plus independent Gateway reference records.
- Referência — Added custom profile and entry types, regex and timestamps. Embedded enabled and Luhn fields are deprecated. Gateway references require independent records.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"version":"policyA","profile":"re79acd97ac88086665d8","referenceTime":1699999980,"referencesComplete":false,"referenceMaxAgeSeconds":3600,"referenceAgeSeconds":20,"referencesExpired":false,"entries":[{"entry":"r993224b4fe85990df64d","enabled":false,"validationRequired":true,"luhnReported":true,"status":"deviation"}],"rules":[{"rule":"r008bf60b9309e6141ae7","status":"pending"}]}}}
```

### Cloudflare · `cf_missing_identity_references`

Which applications explicitly list the absent provider as their only choice?

- ID `cloudflare/identity_incident_triage` · frente EFF · modos direct · sinal integrado não
- Escopo — Account and provider IDs. The authentication outcome remains unknown.
- Referência — Added application type and domain. Verified UUIDs, paged totals and allowed_idps. Missing provider requires a complete list. Omitted application choices stay unknown.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"provider":"r11e594f481958c10e301","present":false,"applicationCount":3,"referencedBy":["r993224b4fe85990df64d","r008bf60b9309e6141ae7"],"onlyReferenceMissing":["r993224b4fe85990df64d"],"referencesUnavailable":["r3303f939347e9e00bf72"],"noListedProviderPresent":["r993224b4fe85990df64d","r008bf60b9309e6141ae7"],"registeredAlternatives":[],"authentication":"unknown"}}}
```

### Cloudflare · `cf_package_mode_changes`

Which package A group modes changed since the approved review?

- ID `cloudflare/waf_rule_investigation` · frente EFF · modos local · sinal integrado não
- Escopo — Two zone captures of legacy package groups with stable identity aliases.
- Referência — Local approved and current group modes. The legacy API documents on and off. The default_off review label is local.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"zone":"store","package":"A","approvedAt":1699999940,"currentAt":1700000000,"approvedComplete":true,"currentComplete":true,"groups":[{"group":"G","approved":"on","current":"default_off","status":"changed"}]}}}
```

### Supabase · `supabase_compare_function_jwt_policy`

Which function settings differ from policy r7 after applying current exceptions?

- ID `supabase/jwt_rotation_scope` · frente EFF · modos hybrid · sinal integrado não
- Escopo — A versioned policy keyed by function IDs, including approved expiry times. This only compares configuration.
- Referência — Added slug, name, version and timestamps to function rows. Omitted verify_jwt stays unknown for selected and project-wide policies.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"revision":"r7","checkedAt":1700000000,"outsidePolicy":0,"deviations":1,"unknown":1,"exceptions":1,"functions":[{"fn":"A","required":true,"observed":false,"status":"ACTIVE","exceptionUntil":null,"result":"deviation"},{"fn":"B","required":true,"observed":null,"status":"ACTIVE","exceptionUntil":null,"result":"missing_flag"},{"fn":"C","required":true,"observed":false,"status":"ACTIVE","exceptionUntil":1700000100,"result":"exception"}]}}}
```

### Supabase · `supabase_compare_ipv4_membership`

Does the reviewed office address leave the proposed IPv4 set?

- ID `supabase/network_threat_view` · frente EFF · modos hybrid, local · sinal integrado não
- Escopo — Authorized address aliases and a proposal or pending provider list. Membership alone cannot determine reachability.
- Referência — Checked applied status, entitlement and IPv4 dbAllowedCidrs in config and pending_config. Local lists and changes are independent proposals.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"checkedAt":1700000000,"source":"manifest","revision":"v2","beforeCount":1,"proposedCount":1,"coverage":"complete","baselineRevision":null,"baselineCoverage":"complete","addressChanges":{"entering":0,"leaving":128},"changes":[{"label":"office","before":true,"after":false,"result":"leaves"}]}}}
```

### Supabase · `supabase_reconcile_login_times`

Which identity login has an explicit event reference despite equal identity timestamps?

- ID `supabase/session_compromise_assessment` · frente EFF · modos local · sinal integrado não
- Escopo — An authorized profile and login export with consistent opaque owner and identity aliases. No session or credential fields.
- Referência — Local owner and identity aliases and independent login event records. UTC input and sliding windows do not model an Auth API response.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"identityCoverage":"complete","eventCoverage":"complete","ambiguousEvents":[],"outsideWindow":0,"identities":[{"row":0,"deltaSeconds":-5,"result":"different","identityEvents":[0],"profileEvents":[],"otherEvents":[],"beforeProfile":[0],"afterProfile":[],"maxLagSeconds":null},{"row":1,"deltaSeconds":-5,"result":"different","identityEvents":[],"profileEvents":[],"otherEvents":[],"beforeProfile":[],"afterProfile":[],"maxLagSeconds":null}]}}}
```

### Supabase · `supabase_project_cost_change`

How much did this organization's selected project incur on the current statement?

- ID `supabase/fleet_cost_audit` · frente EFF · modos API disponível · sinal integrado sim
- Escopo — One gross charge statement. Deltas need a prior period and overages need budgets.
- Referência — Completed project detail and organization inventory records. Verified organization_slug, ref and total count against offset and limit. Statements are local.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"decision":"partial","issue":"coverage","currency":"USD","duplicateLines":0,"unassignedBeforeMinor":null,"unassignedAfterMinor":0,"reconciliation":null,"projects":[{"project":"app","beforeMinor":null,"afterMinor":25,"deltaMinor":null,"budgetMinor":null,"overMinor":null}],"categories":[{"project":"app","beforeMinor":null,"afterMinor":25,"deltaMinor":null,"category":"compute"}]}}}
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

### Supabase · `supabase_reconcile_storage_partitions`

Which disjoint storage partitions differ even though total volume matches?

- ID `supabase/storage_compliance_snapshot` · frente EFF · modos local · sinal integrado não
- Escopo — Two same-instant bucket manifests using identical half-open key intervals and byte units.
- Referência — Host-defined bucket exports with explicit numeric indices, boundaries and byte counts. No Storage list response.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"bucket":"app","at":1699999940,"ordering":"index_v2","unit":"bytes","coverage":["complete","complete"],"expectedOverlaps":[],"observedOverlaps":[],"totals":{"expectedBytes":200,"observedBytes":200,"shortageBytes":10,"excessBytes":10},"pairs":[{"start":0,"end":50,"expectedRow":0,"observedRow":0,"expectedBytes":100,"observedBytes":90,"deltaBytes":-10,"result":"shortage"},{"start":50,"end":100,"expectedRow":1,"observedRow":1,"expectedBytes":100,"observedBytes":110,"deltaBytes":10,"result":"excess"}]}}}
```

### Vercel · `vercel_control_policy_history`

Which control differences persisted through a policy revision?

- ID `vercel/firewall_incident_state` · frente EFF · modos local · sinal integrado não
- Escopo — Supply two authorized captures and policies effective at both times. Control comparisons describe configuration only.
- Referência — Local observations and effective policies compare scoped control values, including saved baselines. No provider traffic or enforcement evidence.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"project":"store","from":1699999900,"through":1700000000,"rows":[{"control":"A","before":{"observed":false,"required":false,"policy":"v1"},"after":{"observed":true,"required":true,"policy":"v2"},"state":"planned_change"},{"control":"B","before":{"observed":false,"required":true,"policy":"v1"},"after":{"observed":false,"required":true,"policy":"v2"},"state":"persistent_deviation"},{"control":"C","before":{"observed":true,"required":true,"policy":"v1"},"after":{"observed":null,"required":true,"policy":"v2"},"state":"identity_mismatch"}]}}}
```

### Vercel · `vercel_exception_approval_review`

Which documented exceptions need approval review today?

- ID `vercel/firewall_bypass_audit` · frente EFF · modos local · sinal integrado não
- Escopo — Provide a scoped register and effective approval history. Reference presence says nothing about enforcement.
- Referência — Host exception register and independent approvals with explicit expiry or validity duration. No firewall configuration response.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"project":"store","at":1700000000,"complete":true,"review":["E"],"rows":[{"exception":"E","reference":"known","approvalRevision":null,"scopeMatch":null,"owner":"ops","approvedAt":1699827200,"expiresAt":1699913600,"approval":"expired"}]}}}
```

### Vercel · `vercel_group_assignment_plan`

Which project assignments changed beyond the approved group migration?

- ID `vercel/access_group_restructure_audit` · frente EFF · modos hybrid · sinal integrado não
- Escopo — Give both access-group IDs and optionally the exact planned role changes. Team roles describe membership context.
- Referência — Completed group and project metadata. Verified count, next cursor, role fields and incomplete assignment coverage against group totals.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"coverage":[{"type":"members","sourceComplete":true,"destinationComplete":true},{"type":"projects","sourceComplete":true,"destinationComplete":false}],"rows":[{"type":"projects","subject":"ref_912b9cccbd50e4fc40fd0229","from":"PROJECT_VIEWER","to":"ADMIN","state":"planned"},{"type":"projects","subject":"ref_ed1cd41604e4eaad7a052d5c","from":"PROJECT_VIEWER","to":"ADMIN","state":"unexpected"},{"type":"projects","subject":"ref_8d8cdcf34c2cc84cb20854dc","from":"PROJECT_VIEWER","to":null,"state":"unverified"}]}}}
```

### Vercel · `vercel_sso_membership_history`

Was a unique SSO event recorded for this member at the reported second?

- ID `vercel/sso_lockout_diagnosis` · frente EFF · modos API disponível · sinal integrado não
- Escopo — Select one team member and exact second. Membership requires a separate change journal.
- Referência — Removed duplicate teamId query on path-scoped roster search. Completed roster, pagination and event shapes. Checked principal, sso-login and ISO bounds.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"attempt":"recorded","attemptIds":["e_750c03351961f365da54c117"],"outcome":"unknown","membershipAtAttempt":"unknown","basis":"partial_history","effectiveAt":null,"firstLaterConfirmation":null,"timeline":[],"conflictingChanges":[]}}}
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

### AWS · `aws_ec2_deployment_constraints`

Does every planned pair use distinct subnets?

- ID `aws-ec2/network_interface_diagnosis` · frente REL · modos hybrid · sinal integrado não
- Escopo — Supply the current deployment rules and named interfaces. Absent interfaces leave pairs unresolved.
- Referência — Checked network-interface-id filters, MaxResults, NextToken, OwnerId and SubnetId, VpcId or AvailabilityZone. Missing interfaces leave pairs unresolved.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"revision":"move7","divergent":1,"inconclusive":2,"pending":[{"interface":"eni-33333333","field":"SubnetId","reason":"absent","pairs":[2,3]}],"pairs":[{"rule":"placement","field":"SubnetId","relation":"distinct","left":"eni-11111111","right":"eni-22222222","leftRows":1,"rightRows":1,"equal":true,"status":"divergent"},{"rule":"placement","field":"SubnetId","relation":"distinct","left":"eni-11111111","right":"eni-33333333","leftRows":1,"rightRows":0,"equal":null,"status":"inconclusive"},{"rule":"placement","field":"SubnetId","relation":"distinct","left":"eni-22222222","right":"eni-33333333","leftRows":1,"rightRows":0,"equal":null,"status":"inconclusive"}]}}}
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

### Cloudflare · `cf_queue_balance`

Did the queue accumulate work while missing the one-minute target?

- ID `cloudflare/platform_incident_triage` · frente PERF · modos local · sinal integrado não
- Escopo — Independent flow totals and both queue balances for the same period.
- Referência — Host queue balances, flow counts and optional cumulative checkpoints. No analytics response.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"ledger":{"queue":"orders","window":{"start":1699999940,"end":1700000000},"opening":0,"arrivals":120,"completions":60,"discarded":0,"closing":60},"target":100,"shortfall":40,"growth":60,"residual":0,"signals":{"growth":60,"discarded":0,"shortfall":40},"assessment":"accumulation"}}}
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

### Vercel · `vercel_artifact_growth_by_label`

Which artifacts grew even though total size was flat?

- ID `vercel/artifact_storage_audit` · frente REL · modos local · sinal integrado não
- Escopo — Export two same-scope build manifests with stable logical keys and labels. Physical deduplication is unknown.
- Referência — Local CI manifests or a selection of webpack asset name and size with stable names, including saved baselines.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"project":"store","before":"v1","after":"v2","complete":true,"netBytes":0,"knownGrowth":30,"knownShrinkage":30,"byLabel":[{"label":"app","knownDelta":30,"knownGrowth":30,"knownShrinkage":0},{"label":"vendor","knownDelta":-30,"knownGrowth":0,"knownShrinkage":30}],"rows":[{"key":"A","state":"changed","label":"app","beforeBytes":100,"afterBytes":130,"delta":30},{"key":"B","state":"removed","label":"vendor","beforeBytes":30,"afterBytes":null,"delta":-30}]}}}
```

### Vercel · `vercel_build_stage_regression`

Which stage slowed versus the median of comparable builds?

- ID `vercel/build_cache_health` · frente REL · modos local · sinal integrado não
- Escopo — Export stage timings, command and profile aliases for earlier builds. Cache evidence is optional via unknown.
- Referência — Local stage records or selected GitHub Actions job and step fields with completed status, success conclusion, head_sha and UTC timings.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"project":"store","revision":"rev4","build":"job4","cache":"unknown","excluded":0,"cohort":[{"build":"job1","revision":"rev1","cache":"unknown"},{"build":"job2","revision":"rev2","cache":"unknown"},{"build":"job3","revision":"rev3","cache":"unknown"}],"rows":[{"stage":"compile","seconds":90,"samples":3,"medianSeconds":40,"deltaSeconds":50},{"stage":"install","seconds":20,"samples":3,"medianSeconds":20,"deltaSeconds":0}]}}}
```

### Vercel · `vercel_edge_config_release_diff`

Which configuration keys changed while the key count stayed flat?

- ID `vercel/edge_config_investigation` · frente REL · modos local · sinal integrado não
- Escopo — Export two anonymous manifests with the same fingerprinting and key alias convention. Values remain local.
- Referência — Local key aliases and content fingerprints use one convention across direct or saved baselines. No Edge Config values are fetched.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"project":"store","before":"v1","after":"v2","complete":true,"netKeys":0,"convention":"teamV1","rows":[{"key":"A","state":"unchanged"},{"key":"B","state":"removed"},{"key":"C","state":"added"}]}}}
```

### Vercel · `vercel_release_flag_plan`

Which discovered boolean default changes fell outside our production release plan?

- ID `vercel/feature_flag_deployment_state` · frente REL · modos hybrid · sinal integrado não
- Escopo — Supply the two deployment IDs and environment-specific plan. Discovery metadata cannot verify per-user behavior.
- Referência — Completed owner and status records including createdAt. Checked projectMismatch, boolean defaults and count agreement before inferring absence.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"environment":"production","baselineComplete":true,"revisedComplete":true,"unexpected":["ref_0bd9fa64268bfcd4cf400216"],"rows":[{"flag":"ref_0bd9fa64268bfcd4cf400216","before":"absent","after":"on","state":"unexpected"},{"flag":"ref_0e6c9c8e353ccced98001c9f","before":"on","after":"off","state":"planned"}]}}}
```

## Anexo C · Outros diagnósticos disponíveis para cruzamento

| Frente | Nome operacional | Pergunta |
| --- | --- | --- |
| PERF | `cloudwatch_alarm_explanation` | Did the observed CPU samples support the latest alarm transition? |
| PERF | `cloudwatch_error_recurrence` | Which error signatures started repeating in the minute after the change? |
| REL | `aws_cloudwatch_rollout_share` | Did version B surpass its intended share by more than five percentage points? |
| REL | `aws_ec2_migration_bindings` | Which migration targets differ from current Elastic IP bindings? |
| OPS | `aws_inspector_ticket_handoff` | Which existing review tickets are overdue and which need assignment? |
| PERF | `aws_cloudwatch_select_recurring_errors` | Which deduplicated events should enter this error review? |
| OPS | `cf_campaign_issue_queue` | Which open account cases have documented links to this event? |
| PERF | `cf_category_share_and_volume` | Did category volume rise along with its percentage share? |
| REL | `cloudflare_dns_plan_diff` | Is the planned www A record configured in the selected zone? |
| PERF | `cloudflare_device_regressions` | Which current devices regressed on the same rule version within ten minutes? |
| PERF | `cloudflare_fleet_transitions` | Which site had devices switch from connected to disconnected over the last two sampled minutes? |
| OPS | `cf_message_review_queue` | Which message references need review after the 24-hour validity limit? |
| OPS | `cloudflare_notification_receipts` | Was a notification attempt recorded for this expiry trigger and destination? |
| PERF | `cf_service_notice_timeline` | Which routing notices belong in the service interruption chronology? |
| PERF | `cf_observed_interruption_time` | How many minutes of the covered hour had a recorded interruption? |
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
| OPS | `pd_dependency_paths` | Through which selected service does A depend on D? |
| OPS | `pagerduty_recovery_stability` | How many business services are reported impacted now, and can we establish sustained recovery? |
| OPS | `pd_shift_ack_deadlines` | Which shift handoff still lacks acknowledgment after fifteen minutes? |
| PERF | `sentry_latency_mix` | Did sampled p95 rise under the baseline route mix? |
| REL | `sentry_release_comparison` | Which builds logged request errors on the same route, and can we compare the rates? |
| OPS | `sentry_backlog_assignment_review` | Which open issues need an owner, cleanup review or date confirmation? |
| OPS | `sentry_incident_phase_review` | Can we rank the phases when two records disagree on mitigation time? |
| OPS | `sentry_latest_verified_event` | Which listed event has the newest trustworthy timestamp within five seconds of its detail? |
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
| PERF | `supabase_function_error_change` | What logged HTTP 5xx rates did this function show before and after release? |
| REL | `supabase_migration_integrity` | Does this project's applied history include the selected migration version? |
| OPS | `supabase_recovery_point` | How close is the latest reported recovery point at or before the incident? |
| REL | `vercel_build_env_history` | Which required build key disappeared between the two deployments? |
| REL | `vercel_canary_comparison` | Did any checks fail or remain unresolved on the active canary deployment? |
| OPS | `vercel_service_certificate_review` | Which services had a certificate due before the next shift despite a registered replacement? |
| REL | `vercel_command_timing` | Which session commands have a recorded exit and which only have a start? |
| REL | `vercel_deployment_retries` | Did a later production retry recover the failed revision in the last ten minutes? |
| PERF | `vercel_log_receipts` | Does the log drain report failing delivery health over the last 24 hours? |
| REL | `vercel_required_check_attempts` | Which latest required checks failed or ran over budget on this revision? |
| REL | `vercel_route_manifest_history` | Which approved route fields diverged since the previous report? |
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
