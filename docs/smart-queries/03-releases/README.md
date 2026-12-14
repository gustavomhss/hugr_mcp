# HuGR Smart Queries · 3/5 · Deploys e mudanças

**Branch** `codex/sq-03-releases` · **Frente** `REL` · **Base** [fa9ce637](https://github.com/gustavomhss/hugr_mcp/commit/fa9ce637cb6c6302f384211a6dc7214c5e24b0a9) · **Motor de referência** [hugr-mcp 1.1.0](https://github.com/gustavomhss/hugr_mcp/releases/tag/v1.1.0)

## Prompt para iniciar esta sessão

```text
HuGR Smart Queries | Sessão 3/5 | Deploys e mudanças (REL)
Trabalhe somente nesta frente do gustavomhss/hugr_mcp, branch codex/sq-03-releases. Leia o briefing inteiro com seus anexos. Entregue a expansão em português, pronta para revisão técnica. Resolva o caso de controle, examine as 9 hipóteses, substitua as fracas quando houver alternativas melhores e especifique a fundo as melhores decisões com evidência, contraprovas e testes reproduzíveis. Explore ao máximo as tools atuais. Não force quantidade. Use o formato de entrega do briefing. Entregue os arquivos no chat se não houver acesso de escrita. Mantenha o runtime intacto. Sem merge ou publicação.
```

## Qual problema você resolve

Quem conduz uma release precisa localizar a primeira divergência verificável entre o plano, o artefato e a exposição observada. A comparação de erros pós-deploy e o ranking de excesso por rota já existem. Separe prontidão, execução e resultado.

Smart Queries é a camada de produto que queremos expandir. Uma pergunta do operador deve resultar em uma decisão verificável, com evidências, limites e um próximo passo seguro. Os diagnósticos fazem a análise. Os adaptadores coletam dados autorizados. O MCP é a interface atual. Preserve o pacote `hugr-mcp`, o CLI, os seis nomes `investigate_*` e os contratos 1.x. A marca é uma proposta de posicionamento. Nada neste briefing altera a versão disponível.

O programa explora até 44 adições às seis perguntas existentes. Os IDs abaixo são hipóteses editoriais, sem registro no MCP. Sua unidade de trabalho é uma decisão. Uma diferença de filtro, provedor, métrica ou frase pode ser apenas uma variante. Procure ideias melhores que as sementes. Se só uma merecer avançar, explique por quê.

REV — Receita e pagamentos · PERF — Performance e disponibilidade · REL — Deploys e mudanças · OPS — Incidentes e operação · EFF — Custos, capacidade e governança.

Cada diagnóstico tem uma frente principal para evitar trabalho duplicado. Reuse qualquer fonte se ela mudar a decisão. Em caso de sobreposição, a frente dona da pergunta final recebe a sugestão. Trabalhe de forma independente, sem depender dos resultados de outra sessão.

## Perguntas para testar e contestar

- **REL-01** Há base para interpretar o canário quando as referências de stable e alias divergem?
- **REL-02** Um retry bem-sucedido cobriu as verificações que haviam falhado na mesma revisão?
- **REL-03** Quais mudanças fora do plano atingem a rota que está em avaliação?
- **REL-04** O build ficou lento em uma etapa específica ou mudou a composição dos builds comparáveis?
- **REL-05** Mesmo com tamanho total estável, qual componente de artefato precisa de revisão de integridade?
- **REL-06** O rollout observado respeita o plano ou faltam amostras atribuídas à versão?
- **REL-07** A migração prevista para a release consta no histórico do projeto correto?
- **REL-08** O sinal de recorrência resiste à cobertura incompleta do manifesto e do histórico de issues?
- **REL-09** O que está faltando para distinguir evento de deploy ausente de falha de entrega do webhook?

## Controle sintético obrigatório

O canário passou em 12 verificações. O alias aponta para C, mas a referência aprovada de stable é B. Não há prova de que C e B sejam a mesma revisão. Uma repetição bem-sucedida em D não resolve a divergência. Inverta o caso alinhando as referências, mas deixe uma verificação obrigatória sem resultado. Diferencie contradição observada de verificação pendente.

Sem elo explícito, não una commits, hashes de artefato, releases ou ambientes por nome curto ou horário. Não aprove mudanças nem execute rollback. O resultado é evidência para revisão humana.

Resolva o caso à mão antes de projetar o algoritmo. Mostre o que o contrato atual permite reproduzir. Se um campo do controle não existir, identifique a lacuna. Um cenário hipotético não é evidência coletada.

## Entrega esperada

Trabalhe em `docs/smart-queries/03-releases/` e preserve este briefing. Devolva dois arquivos autocontidos. Se o navegador não tiver escrita no repositório, devolva os conteúdos ou anexos por aqui. Só registre os arquivos na branch indicada caso tenha autorização de escrita. Não crie branches adicionais.

1. **`propostas.md`**. Abra com a decisão mais valiosa e um exemplo de resposta de até 90 palavras que alguém usaria durante o trabalho. Inclua uma tabela com cada ID, escolha entre avançar, integrar a outra pergunta, adiar ou descartar, motivo e dependência mínima. Registre ideias novas a partir de `REL-10`. Ordene por impacto da decisão, frequência plausível, custo de errar, trabalho manual eliminado, disponibilidade dos dados e preparação exigida. Identifique estimativas. Registre duplicatas com o destino.
2. **`casos.json`**. Escreva JSON válido contendo os casos sintéticos, com entradas mínimas, resultado esperado independente e razão para cada decisão. Mostre o cálculo do controle em propostas.md. Para cada candidata que avançar, cubra pelo menos uma conclusão sustentada, um contraexemplo que inverta a decisão e uma lacuna que a torne inconclusiva. Declare o que foi apenas projetado e o que foi efetivamente verificado.

Formato proposto de intercâmbio para os casos. O exemplo descreve o formato, sem definir um contrato público.

```json
{"version":1,"lane":"REL","synthetic":true,"cases":[{"candidate":"REL-01","scenario":"missing_scope","input":{"scope":null},"expected":{"state":"invalid","reason":"missing_scope","action":null}}]}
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

Há 24 diagnósticos sob responsabilidade principal desta frente e 6 apoios detalhados. O índice final lista os demais. Cada resposta é um exemplo sintético individual obtido com o pacote 1.1.0. Os exemplos não formam uma população comum. Use nomes e caminhos observados. Campo ausente em uma amostra requer verificação do contrato. Os modos descrevem opções suportadas, sem garantia de que o exemplo use a API. `arguments` contém somente os argumentos do cliente após a vinculação de escopo.

### AWS · `aws_cloudwatch_rollout_share`

Did version B surpass its intended share by more than five percentage points?

- ID `aws-cloudwatch/get_metric_data` · frente REL · modos hybrid · sinal integrado não
- Escopo — Select two mutually exclusive versions covering the traffic population and supply the approved schedule.
- Referência — Checked two MetricStat queries with Sum and Count, TimestampAscending, NextToken, status, messages and paired Timestamps and Values.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"tolerancePoints":5,"pages":1,"deviations":1,"periods":[{"at":1699999620,"a":90,"b":10,"targetB":10,"shareB":10,"deltaPoints":0,"status":"within"},{"at":1699999680,"a":80,"b":20,"targetB":10,"shareB":20,"deltaPoints":10,"status":"outside"},{"at":1699999740,"a":0,"b":0,"targetB":10,"shareB":null,"deltaPoints":null,"status":"no_traffic"}]}}}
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

### AWS · `aws_ec2_migration_bindings`

Which migration targets differ from current Elastic IP bindings?

- ID `aws-ec2/elastic_ip_inventory` · frente REL · modos hybrid · sinal integrado não
- Escopo — Supply the active revision and approved allocation-to-interface mappings. Duplicates cannot verify a destination.
- Referência — The allocation-id example now returns one Address per allocation and omits NetworkInterfaceId for an unconfirmed binding. Contradictory duplicates remain a separate test.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"revision":"move7","observedAt":1700000000,"bindings":[{"allocation":"eipalloc-aaaaaaaa","expected":"eni-11111111","actual":"eni-33333333","rows":1,"status":"different"},{"allocation":"eipalloc-bbbbbbbb","expected":"eni-22222222","actual":null,"rows":1,"status":"unconfirmed"}]}}}
```

### Cloudflare · `cloudflare_dns_plan_diff`

Is the planned www A record configured in the selected zone?

- ID `cloudflare/dns_incident_triage` · frente REL · modos API disponível · sinal integrado não
- Escopo — Zone name and intended records for each selected owner and type.
- Referência — Added zone and DNS record attributes. Verified account.id and name discovery, zone ownership, name.exact plus type filtering, content and offset totals. Desired records are local.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"decision":"difference","coverage":"complete","sets":[{"owner":"owner1","type":"A","matched":[],"missing":["target1"],"extra":["_extra2"],"uncertain":[],"unresolvedRecords":[]}]}}}
```

### Cloudflare · `cf_route_reference_changes`

Which previously unique tunnel references became ambiguous?

- ID `cloudflare/emergency_network_triage` · frente REL · modos hybrid, direct · sinal integrado não
- Escopo — An earlier authorized route and tunnel inventory. Current Magic configuration cannot establish traffic.
- Referência — Completed Magic route and tunnel projections. Checked nexthop, GRE and IPsec endpoint fields and optional customer_endpoint. Prior state is supplied or retained.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"before":1699999970,"after":1700000000,"routesComplete":true,"tunnelsComplete":true,"routes":[{"route":"r8a83665f3798727f14f9","before":{"state":"unique","candidates":[{"tunnel":"r0d6ba19b62531ccb0deb","side":"cloudflare"}],"exhaustive":true},"after":{"state":"ambiguous","candidates":[{"tunnel":"r0d6ba19b62531ccb0deb","side":"cloudflare"},{"tunnel":"rdeb0e38ced1e41de6f92","side":"cloudflare"}],"exhaustive":true},"change":"new_ambiguity"}]}}}
```

### Cloudflare · `cloudflare_worker_target_review`

Do the latest Worker version's declared D1 and KV resource IDs resolve?

- ID `cloudflare/worker_dependency_diagnosis` · frente REL · modos API disponível · sinal integrado não
- Escopo — Account and script scope only. Environment approval needs a separate binding list.
- Referência — Added KV title. Verified newest items[0], resources.bindings, D1 database_id and deprecated id, KV namespace_id and separate uuid or id lookups. Approvals are local.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"decision":"inconclusive","complete":false,"bindings":[{"name":"binding1","expected":null,"declared":{"kind":"d1","id":"target1"},"observed":{"kind":"d1","id":"target1"},"mapping":"unknown","identity":"verified"},{"name":"binding2","expected":null,"declared":{"kind":"kv","id":"target2"},"observed":{"kind":"kv","id":"target2"},"mapping":"unknown","identity":"verified"}]}}}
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

### Sentry · `sentry_prevent_batch_scope`

Does the pending label belong to the repository under review?

- ID `sentry/prevent_security_context` · frente REL · modos local · sinal integrado não
- Escopo — Authorized offline batches with source repository aliases and existing labels only. No scan or inference about exposure.
- Referência — Host repository aliases and existing labels in batches or flattened rows. No scan or API response.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"repository":"A","inScope":{"observed":2,"pending":[],"resolved":2,"unknown":0,"pendingCritical":0,"critical":[],"needsSeverity":[]},"review":["two"],"batches":[{"batch":"one","repository":"A","scope":"matched","summary":{"observed":2,"pending":[],"resolved":2,"unknown":0,"pendingCritical":0}},{"batch":"two","repository":"B","scope":"external","summary":{"observed":1,"pending":["F3"],"resolved":0,"unknown":0,"pendingCritical":1}}]}}}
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

### Sentry · `sentry_release_manifest_coverage`

Which deployment projects exceed ten open issues, and do we have an exact baseline?

- ID `sentry/pre_deploy_baseline_snapshot` · frente REL · modos hybrid, direct · sinal integrado não
- Escopo — The release manifest, environment and project IDs available before rollout. Release labels the baseline, without filtering out older issues.
- Referência — Used integer project IDs from release detail and string IDs from issue rows. Verified release version, then scoped issue queries. Modelled Link cursors with the documented numeric components. Extra pages bound counts.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"release":"v2","environment":"prod","observedAt":1700000000,"limit":10,"minimumTotal":21,"exactTotal":null,"excludedProjects":null,"releaseExactTotal":null,"missing":["C"],"aboveLimit":["B"],"projects":[{"project":"A","count":10,"basis":"exact","comparison":"within"},{"project":"B","count":11,"basis":"at_least","comparison":"above"},{"project":"C","count":null,"basis":"unmapped","comparison":"unknown"}]}}}
```

### Supabase · `supabase_compare_edge_builds`

Did equal-sized builds of worker produce identical bytes? Which component changed?

- ID `supabase/edge_deploy_readiness` · frente REL · modos local · sinal integrado não
- Escopo — Two independent CI manifests with common file aliases, source revision, dependency, parameter and output hashes.
- Referência — Independent CI manifests and local hashes, including rolling comparisons. No function deployment request.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"fn":"worker","runs":["one","two"],"bytes":[1000,1000],"coverage":["complete","complete"],"differingInputs":[],"unknownInputs":[],"artifactHash":"different","extractedContent":"unknown","differenceOrigin":"undetermined","repeatability":"different","files":[{"file":"A","result":"changed"},{"file":"B","result":"same"}]}}}
```

### Supabase · `supabase_migration_integrity`

Does this project's applied history include the selected migration version?

- ID `supabase/schema_deploy_gate` · frente REL · modos API disponível · sinal integrado não
- Escopo — Revision and target version. Content verification needs independent file hashes.
- Referência — Checked the version string array entries. Applied hashes and compact version plans are host evidence.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"result":"inconclusive","coverage":"partial","applied":1,"matching":0,"appliedPrefix":null,"verifiedPrefix":null,"firstObservedMismatch":null,"extras":[],"unresolvedExtras":["20260102000000"],"conflicts":[],"plan":[{"id":"20260101000000","application":"applied","content":"missing_both_hashes","afterGap":false,"afterUnknown":false}]}}}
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

### Vercel · `vercel_build_env_history`

Which required build key disappeared between the two deployments?

- ID `vercel/broken_env_recovery_check` · frente REL · modos API disponível · sinal integrado não
- Escopo — Select two builds and list the names required at both. Key aliases follow list order.
- Referência — Completed owner deployment records for ID and hostname selection. Checked buildingAt, buildSkipped and build.env keys separately from runtime env.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"decision":"build_deviations","target":"production","rows":[{"key":"key1","required":true,"baseline":"present","revised":"absent","later":"unknown","transition":"new"}],"issues":[]}}}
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

### Vercel · `vercel_canary_comparison`

Did any checks fail or remain unresolved on the active canary deployment?

- ID `vercel/canary_health_snapshot` · frente REL · modos API disponível · sinal integrado não
- Escopo — Select the project and active stage. Comparing error rates still needs traffic counters.
- Referência — Completed active stage, deployment pair and native check records including queued runs. Checked run status and conclusion independently of supplied traffic.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"comparison":"inconclusive","windows":[],"adjustedDifferencePoints":null,"adjustedComparison":"inconclusive","reversal":null,"reasons":["partial_traffic"],"canary":null,"stable":null,"differencePoints":null,"alignedWindows":0,"canaryChecks":{"passed":1,"failed":1,"unresolved":1,"complete":true}}}}
```

### Vercel · `vercel_command_timing`

Which session commands have a recorded exit and which only have a start?

- ID `vercel/sandbox_incident_inspector` · frente REL · modos API disponível · sinal integrado não
- Escopo — Select one session. Queue time and current running state need supervisor records.
- Referência — Added name, args and cwd to command and commands responses. Checked session ID, millisecond starts and nullable exitCode without waiting.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"selection":"partial","capturedAt":1700000000,"aboveLimit":[],"unmatchedStarts":[],"attempts":[{"attempt":"a_01abf20716e4cef8f21cf2b2","command":null,"createdAt":null,"startedAt":1699999780,"queueSeconds":null,"executionSeconds":null,"status":"unknown_state"},{"attempt":"a_3c767fdd388c2df33062b9ec","command":null,"createdAt":null,"startedAt":1699999720,"queueSeconds":null,"executionSeconds":null,"status":"finished"}]}}}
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

### Vercel · `vercel_required_check_attempts`

Which latest required checks failed or ran over budget on this revision?

- ID `vercel/check_gated_promotion` · frente REL · modos hybrid · sinal integrado não
- Escopo — Bind the deployment and Git revision to a policy mapping native check IDs to aliases and budgets.
- Referência — Completed Git source and native check fields. Verified checkId, creation ordering and start and completion in milliseconds for pinned and project-wide policies.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"unresolved":["B"],"late":["A"],"rows":[{"check":"A","attempts":1,"latest":"ref_90a466e2f8698a3cb750f215","result":"succeeded","budgetSeconds":60,"elapsedMs":80000,"overBudget":true},{"check":"B","attempts":1,"latest":"ref_fe818a896a501e514a915f10","result":"failed","budgetSeconds":60,"elapsedMs":5000,"overBudget":false}]}}}
```

### Vercel · `vercel_route_manifest_history`

Which approved route fields diverged since the previous report?

- ID `vercel/route_exposure_audit` · frente REL · modos local · sinal integrado não
- Escopo — Supply two reports against one manifest. Missing destinations remain unknown. No traffic or reachability testing.
- Referência — Independent route reports and an approved manifest use local aliases, methods and destinations, including saved baselines.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"project":"store","manifest":"policyA","from":1699999940,"through":1700000000,"baselineComplete":false,"revisedComplete":false,"outsideManifest":[],"rows":[{"route":"orders","methods":"new","destination":"unknown","type":"aligned","missing":["POST"],"extra":[]}]}}}
```

### Vercel · `vercel_canary_stable_references`

Does either release reference disagree with the last approved stable deployment?

- ID `vercel/canary_rollback_context` · frente REL · modos hybrid · sinal integrado não
- Escopo — Select the active canary and alias ID. Provide the approved stable record, including its revision and environment.
- Referência — Completed active rollout, alias and owner detail responses. Checked nullable alias deploymentId, stage percentage and optional Git SHA against independent approval.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"stage":0,"configuredPercent":0,"conflicts":["alias"],"stability":"stable","changed":[],"agreement":false,"initialCanary":"ref_7fedbb5a830df67c9236b232","final":{"stage":0,"configuredPercent":0,"canary":"ref_7fedbb5a830df67c9236b232","stable":"ref_c680f08d106c8cd6d485e797","alias":"ref_6362ef161c247966f11044e5"},"rows":[{"target":"stage","deployment":"ref_c680f08d106c8cd6d485e797","sameDeployment":true,"sameRevision":true,"sameEnvironment":true,"state":"matches"},{"target":"alias","deployment":"ref_6362ef161c247966f11044e5","sameDeployment":false,"sameRevision":true,"sameEnvironment":true,"state":"conflict"}]}}}
```

### Vercel · `vercel_project_webhook_events`

Which expected webhook events are explicitly missing, extra or still pending?

- ID `vercel/webhook_registration_check` · frente REL · modos hybrid, local · sinal integrado não
- Escopo — Select project webhook IDs and event expectations. Confirm absence separately for omissions. Delivery is untested.
- Referência — Added URL and timestamps to the webhook array. Verified team, projectIds and deployment event names. Only independent evidence confirms omissions.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"at":1700000000,"unselected":0,"rows":[{"destination":"chat","observed":true,"shared":["deployment.ready"],"missing":["deployment.error"],"extra":["deployment.created"],"pending":[]}]}}}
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

### PagerDuty · `pd_incident_deployment_candidates`

Which production deployment belongs in the incident review?

- ID `pagerduty/deployment_rca` · frente OPS · modos hybrid · sinal integrado não
- Escopo — Provide environment-tagged deployment records. Current direct dependencies may differ from the graph at opening.
- Referência — Matched change_events with integration and service references and offset metadata. Checked UTC bounds and integration_ids[]. Deployment identity is host-attested.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"incident":"I1","service":"A","openedAt":1699996400,"environment":"production","since":1699994600,"dependencyBasis":"current_only","deploymentCoverage":"complete","excludedBusiness":0,"candidates":[{"change":"deploy2","service":"B","environment":"production","at":1699995800,"beforeSeconds":600,"link":"direct_dependency"}],"excluded":[{"change":"deploy1","service":"A","environment":"test","at":1699996340,"reason":"environment"}]}}}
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

### Supabase · `supabase_function_error_change`

What logged HTTP 5xx rates did this function show before and after release?

- ID `supabase/incident_triage` · frente PERF · modos API disponível · sinal integrado não
- Escopo — Function slug, release time and window. An increase verdict needs independent log coverage.
- Referência — Omitted error on success and completed slug discovery records. Checked ClickHouse source, pathname, response status, version and adjacent ISO windows. Aggregate aliases come from the query.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"decision":"unknown","issue":"incomplete","leaders":[],"rows":[{"fn":"fn_71f145479816ff1cac9fc504","before":{"versions":["7"],"executions":50,"errors":1,"ratePercent":2},"after":{"versions":["8"],"executions":50,"errors":4,"ratePercent":8},"volumeChange":0,"rateChangePoints":null,"excessErrors":null,"issue":"incomplete"}]}}}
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
| EFF | `aws_detective_reference_changes` | Is the shared finding reference between investigations A and B new? |
| PERF | `ec2_check_history` | Which tagged instances still showed a system failure in the last closed minute? |
| EFF | `aws_ec2_review_ingress_cases` | Which attached group documents a rule for this approved HTTPS case? |
| EFF | `aws_guardduty_review_changes` | Which selected GuardDuty alerts crossed seven since the last review? |
| EFF | `aws_iam_compare_action_clauses` | Which approved action now matches an Allow clause while retaining a Deny match? |
| EFF | `iam_role_revision_review` | Has the trust principal changed since approval? |
| OPS | `aws_inspector_ticket_handoff` | Which existing review tickets are overdue and which need assignment? |
| EFF | `aws_lambda_url_declaration_review` | Which selected function has only one of the two broad declarations? |
| EFF | `aws_lambda_allocation_followup` | Has the worker reached 20 provisioned executions after five minutes? |
| EFF | `lambda_reservation_headroom` | Would reserving 70 slots for the target leave 100 unreserved? |
| EFF | `aws_lambda_work_boundary_review` | Do the two hourly job ledgers for queue A agree at handoff? |
| EFF | `aws_macie_bucket_threshold_review` | Could the existing alert with missing attribution change either bucket's threshold result? |
| EFF | `rds_attributed_cost_review` | Which configurations were flagged and how busy was each database over the day? |
| PERF | `aws_rds_category_change` | Which event category drove the net increase for orders over the last two hours? |
| EFF | `rds_storage_trend` | At this rate, could free space fall to 10% within five minutes? |
| PERF | `aws_cloudwatch_select_recurring_errors` | Which deduplicated events should enter this error review? |
| EFF | `secrets_rotation_deadlines` | Which of the two secrets rotated after our common deadline? |
| EFF | `cloudflare_actor_history` | Which audit events in the last ten minutes lack a recognizable actor? |
| OPS | `cf_campaign_issue_queue` | Which open account cases have documented links to this event? |
| PERF | `cf_category_share_and_volume` | Did category volume rise along with its percentage share? |
| EFF | `cf_custom_rule_changes` | Which custom rules changed even though the enabled count stayed the same? |
| EFF | `cf_profile_requirement_review` | Which DLP requirements failed or still need a Gateway reference check? |
| PERF | `cloudflare_device_regressions` | Which current devices regressed on the same rule version within ten minutes? |
| PERF | `cloudflare_fleet_transitions` | Which site had devices switch from connected to disconnected over the last two sampled minutes? |
| OPS | `cf_message_review_queue` | Which message references need review after the 24-hour validity limit? |
| EFF | `cf_missing_identity_references` | Which applications explicitly list the absent provider as their only choice? |
| OPS | `cloudflare_notification_receipts` | Was a notification attempt recorded for this expiry trigger and destination? |
| EFF | `cf_package_mode_changes` | Which package A group modes changed since the approved review? |
| PERF | `cf_queue_balance` | Did the queue accumulate work while missing the one-minute target? |
| PERF | `cf_service_notice_timeline` | Which routing notices belong in the service interruption chronology? |
| PERF | `cf_observed_interruption_time` | How many minutes of the covered hour had a recorded interruption? |
| OPS | `pagerduty_group_mixing` | Which observed incident group has the most alerts in this hour? |
| OPS | `pd_incident_pair_review_queue` | Which incident pairs still need review after reconciling duplicate nominations? |
| OPS | `pagerduty_policy_history` | Do the current incident and service show the same escalation policy and teams? |
| OPS | `pd_incident_action_records` | Which versioned service action has a recorded invocation on I1? |
| OPS | `pd_incident_update_deadlines` | Which channels have overdue incident updates, and when is the next deadline? |
| OPS | `pd_team_field_backlog` | Which critical service needs its on-call custom field populated, and which needs verification? |
| OPS | `pagerduty_oncall_load` | Who exceeded twice the median scheduled time over the last 240 complete minutes? |
| OPS | `pd_rehearsal_regressions` | Which rehearsal step newly failed with the same criterion and parameters? |
| OPS | `pd_dependency_paths` | Through which selected service does A depend on D? |
| OPS | `pagerduty_recovery_stability` | How many business services are reported impacted now, and can we establish sustained recovery? |
| OPS | `pd_shift_ack_deadlines` | Which shift handoff still lacks acknowledgment after fifteen minutes? |
| PERF | `sentry_latency_mix` | Did sampled p95 rise under the baseline route mix? |
| OPS | `sentry_backlog_assignment_review` | Which open issues need an owner, cleanup review or date confirmation? |
| OPS | `sentry_incident_phase_review` | Can we rank the phases when two records disagree on mitigation time? |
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
| PERF | `supabase_pool_pressure` | Did client usage reach 90% with a queue for two consecutive minutes? |
| EFF | `supabase_compare_function_jwt_policy` | Which function settings differ from policy r7 after applying current exceptions? |
| EFF | `supabase_compare_ipv4_membership` | Does the reviewed office address leave the proposed IPv4 set? |
| EFF | `supabase_reconcile_login_times` | Which identity login has an explicit event reference despite equal identity timestamps? |
| EFF | `supabase_project_cost_change` | How much did this organization's selected project incur on the current statement? |
| OPS | `supabase_recovery_point` | How close is the latest reported recovery point at or before the incident? |
| EFF | `supabase_replica_connection_limits` | How many more workers fit, and how many connections would three extra workers exceed the budget by? |
| EFF | `supabase_reconcile_storage_partitions` | Which disjoint storage partitions differ even though total volume matches? |
| OPS | `vercel_service_certificate_review` | Which services had a certificate due before the next shift despite a registered replacement? |
| EFF | `vercel_exception_approval_review` | Which documented exceptions need approval review today? |
| EFF | `vercel_group_assignment_plan` | Which project assignments changed beyond the approved group migration? |
| EFF | `vercel_sso_membership_history` | Was a unique SSO event recorded for this member at the reported second? |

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
