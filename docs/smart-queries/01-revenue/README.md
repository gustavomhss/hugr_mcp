# HuGR Smart Queries · 1/5 · Receita e pagamentos

**Branch** `codex/sq-01-revenue` · **Frente** `REV` · **Base** [fa9ce637](https://github.com/gustavomhss/hugr_mcp/commit/fa9ce637cb6c6302f384211a6dc7214c5e24b0a9) · **Motor de referência** [hugr-mcp 1.1.0](https://github.com/gustavomhss/hugr_mcp/releases/tag/v1.1.0)

## Estado da entrega — concluída

As quatro Smart Queries selecionadas na frente REV foram implementadas, qualificadas offline e integradas à `main` no [PR #91](https://github.com/gustavomhss/hugr_mcp/pull/91), [merge e5314020](https://github.com/gustavomhss/hugr_mcp/commit/e53140207e67db3e6f96f8cf425519d80702f4b0). A [entrega e recibo de qualificação](IMPLEMENTATION.md) são a referência atual para execução e estado. Consulte a [especificação R3 histórica](propostas.md) e os [129 casos congelados](casos.json) para rastreabilidade. Candidatas opt-in no checkout e no pacote experimental construído na CI; não houve publicação de release, promoção de catálogo, validação live ou revisão independente.

**A partir daqui: briefing original preservado como histórico.** As restrições de somente descoberta e sem merge pertenciam à primeira fase, posteriormente sucedida pela implementação autorizada. Não execute o prompt abaixo como novo trabalho pendente.

## Prompt para iniciar esta sessão

```text
HuGR Smart Queries | Sessão 1/5 | Receita e pagamentos (REV)
Trabalhe somente nesta frente do gustavomhss/hugr_mcp, branch codex/sq-01-revenue. Leia o briefing inteiro com seus anexos. Entregue a expansão em português, pronta para revisão técnica. Resolva o caso de controle, examine as 9 hipóteses, substitua as fracas quando houver alternativas melhores e especifique a fundo as melhores decisões com evidência, contraprovas e testes reproduzíveis. Explore ao máximo as tools atuais. Não force quantidade. Use o formato de entrega do briefing. Entregue os arquivos no chat se não houver acesso de escrita. Mantenha o runtime intacto. Sem merge ou publicação.
```

## Qual problema você resolve

Quem cuida do checkout precisa distinguir uma queda de vendas de uma falha de cobrança, separar demora de perda e escolher qual grupo revisar primeiro. Use billing.stripe apenas com escopo explícito. A extração de um PaymentIntent não representa a população inteira.

Smart Queries é a camada de produto que queremos expandir. Uma pergunta do operador deve resultar em uma decisão verificável, com evidências, limites e um próximo passo seguro. Os diagnósticos fazem a análise. Os adaptadores coletam dados autorizados. O MCP é a interface atual. Preserve o pacote `hugr-mcp`, o CLI, os seis nomes `investigate_*` e os contratos 1.x. A marca é uma proposta de posicionamento. Nada neste briefing altera a versão disponível.

O programa explora até 44 adições às seis perguntas existentes. Os IDs abaixo são hipóteses editoriais, sem registro no MCP. Sua unidade de trabalho é uma decisão. Uma diferença de filtro, provedor, métrica ou frase pode ser apenas uma variante. Procure ideias melhores que as sementes. Se só uma merecer avançar, explique por quê.

REV — Receita e pagamentos · PERF — Performance e disponibilidade · REL — Deploys e mudanças · OPS — Incidentes e operação · EFF — Custos, capacidade e governança.

Cada diagnóstico tem uma frente principal para evitar trabalho duplicado. Reuse qualquer fonte se ela mudar a decisão. Em caso de sobreposição, a frente dona da pergunta final recebe a sugestão. Trabalhe de forma independente, sem depender dos resultados de outra sessão.

## Perguntas para testar e contestar

- **REV-01** O mix de cartões mudou. Ainda há alguma bandeira com piora que justifique revisar o checkout?
- **REV-02** Quais casos precisam de revisão da jornada de autenticação depois de excluir as tentativas que se recuperaram?
- **REV-03** O que deve entrar primeiro na fila de conciliação quando o saldo fecha e ainda há reembolsos em aberto?
- **REV-04** Os avisos antecipados concentram o valor perdido em disputas ou só o volume de casos?
- **REV-05** A entrega de eventos parece mais rápida porque as tentativas lentas ainda não terminaram?
- **REV-06** Um problema de cobrança ou uma divergência de acesso explica melhor os casos reportados após a mudança de preço?
- **REV-07** A coorte de cancelamento mudou o bastante para justificar revisar a migração de preços?
- **REV-08** O prazo de uma exigência compartilhada ameaça mais de uma capacidade de cobrança da conta?
- **REV-09** Há evidência suficiente para separar redução de capturas de aumento de devoluções na mesma coorte?

## Controle sintético obrigatório

Em duas janelas de 100 tentativas, A/B passam de 80/20 para 20/80. As taxas por bandeira permanecem em 0% e 25%. O total sobe de 5 para 20 recusas, mas a taxa da segunda janela nos pesos da primeira continua em 5%. Uma única intenção recuperada não mede recuperação global. Troque a segunda janela por 20/80 com 2 e 20 recusas e mostre qual revisão muda. Rejeite uma proposta que apenas repita stripe_card_decline_mix.

Moeda, modo de teste, conta, criação versus captura, horizonte de seguimento e unidade comercial precisam bater. Nenhuma estimativa de receita recuperável a partir de recusas isoladas.

Resolva o caso à mão antes de projetar o algoritmo. Mostre o que o contrato atual permite reproduzir. Se um campo do controle não existir, identifique a lacuna. Um cenário hipotético não é evidência coletada.

## Entrega esperada

Trabalhe em `docs/smart-queries/01-revenue/` e preserve este briefing. Devolva dois arquivos autocontidos. Se o navegador não tiver escrita no repositório, devolva os conteúdos ou anexos por aqui. Só registre os arquivos na branch indicada caso tenha autorização de escrita. Não crie branches adicionais.

1. **`propostas.md`**. Abra com a decisão mais valiosa e um exemplo de resposta de até 90 palavras que alguém usaria durante o trabalho. Inclua uma tabela com cada ID, escolha entre avançar, integrar a outra pergunta, adiar ou descartar, motivo e dependência mínima. Registre ideias novas a partir de `REV-10`. Ordene por impacto da decisão, frequência plausível, custo de errar, trabalho manual eliminado, disponibilidade dos dados e preparação exigida. Identifique estimativas. Registre duplicatas com o destino.
2. **`casos.json`**. Escreva JSON válido contendo os casos sintéticos, com entradas mínimas, resultado esperado independente e razão para cada decisão. Mostre o cálculo do controle em propostas.md. Para cada candidata que avançar, cubra pelo menos uma conclusão sustentada, um contraexemplo que inverta a decisão e uma lacuna que a torne inconclusiva. Declare o que foi apenas projetado e o que foi efetivamente verificado.

Formato proposto de intercâmbio para os casos. O exemplo descreve o formato, sem definir um contrato público.

```json
{"version":1,"lane":"REV","synthetic":true,"cases":[{"candidate":"REV-01","scenario":"missing_scope","input":{"scope":null},"expected":{"state":"invalid","reason":"missing_scope","action":null}}]}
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

Há 15 diagnósticos sob responsabilidade principal desta frente e 5 apoios detalhados. O índice final lista os demais. Cada resposta é um exemplo sintético individual obtido com o pacote 1.1.0. Os exemplos não formam uma população comum. Use nomes e caminhos observados. Campo ausente em uma amostra requer verificação do contrato. Os modos descrevem opções suportadas, sem garantia de que o exemplo use a API. `arguments` contém somente os argumentos do cliente após a vinculação de escopo.

### Stripe · `stripe_order_recovery`

Did this PaymentIntent recover after a failed charge?

- ID `stripe/payment_failure_triage` · frente REV · modos API disponível · sinal integrado sim
- Escopo — One PaymentIntent ID. Charge attempts do not establish settlement.
- Referência — Checked customer and created time filters, single intent retrieval, payment_intent on each charge, status, mode and starting_after.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"coverage":"complete","duplicateEvents":0,"unlinkedAttempts":0,"conflictingAttempts":0,"failedAttempts":1,"resolvedAttempts":2,"pendingAttempts":0,"recovered":1,"failedOnly":0,"succeededWithoutPriorFailure":0,"inconclusive":0,"orders":[{"order":"of38785f0924a051","outcome":"recovered","failed":1,"succeeded":1,"pending":0}],"intentCount":1,"commercial":null}}}
```

### Stripe · `stripe_refund_reconciliation`

How much was successfully refunded and how much remains pending?

- ID `stripe/ops_charge_refund_resolver` · frente REV · modos API disponível · sinal integrado não
- Escopo — Select a captured charge and account mode. Internal approval and bank credit are separate.
- Referência — Matched nullable refund status in both modes. Checked captured charge, payment_intent selection, charge-filtered refund pages, amounts, currency and timestamps.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"mode":"refunds_only","currency":"usd","capturedMinor":1000,"coverage":"complete","interruption":null,"confirmedMinor":350,"pendingMinor":200,"observedConfirmedMinor":350,"observedPendingMinor":200,"requiresActionIds":[],"unknownIds":[],"rows":[{"id":"r29763f3478dc77f","amountMinor":200,"state":"pending"},{"id":"r954b4d0e5ede7f5","amountMinor":450,"state":"failed"},{"id":"r9f2bcb88c5f406e","amountMinor":350,"state":"confirmed"}]}}}
```

### Stripe · `stripe_dispute_prior_warnings`

Which disputes had an earlier warning for the same charge?

- ID `stripe/fraud_coverage_gap_analysis` · frente REV · modos direct · sinal integrado não
- Escopo — Choose currency and dispute creation start. Earlier warnings do not prove prevention.
- Referência — Checked charge-scoped Radar warnings, issfr_ IDs, created timestamps and separate list cursors. Dispute currency determines selection.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"live":false,"currency":"usd","since":1699913600,"excludedCurrency":0,"withPrior":1,"observedShare":1,"withSufficientLead":null,"sufficientShare":null,"disputes":[{"dispute":"r117ac94564041e66","opened":1699996400,"firstPrior":1699985600,"leadSeconds":10800,"before":2,"simultaneous":0,"after":1}]}}}
```

### Stripe · `stripe_card_decline_mix`

Did declines rise because brand mix changed?

- ID `stripe/authorization_pattern_analysis` · frente REV · modos direct · sinal integrado não
- Escopo — Choose currency and adjacent windows. Only known card network decisions are compared.
- Referência — Aligned payment_method_details.card.brand with documented Link support. Checked network_status, created bounds, livemode and charge cursors.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"live":false,"currency":"usd","baselineStart":1699999800,"duration":100,"baseline":{"attempts":10,"declines":1,"declineRate":0.1},"recent":{"attempts":10,"declines":4,"declineRate":0.4},"recentAtBaselineWeights":0.1,"commonBrands":{"baselineCoverage":1,"recentCoverage":1,"baselineRate":0.1,"recentAtBaselineWeights":0.1,"deltaPercentagePoints":0},"excludedCurrency":0,"excludedDecisionOrBrand":0,"groups":[{"brand":"mastercard","presence":"both","baseline":{"attempts":8,"declines":0,"declineRate":0},"recent":{"attempts":2,"declines":0,"declineRate":0}},{"brand":"visa","presence":"both","baseline":{"attempts":2,"declines":1,"declineRate":0.5},"recent":{"attempts":8,"declines":4,"declineRate":0.5}}]}}}
```

### Stripe · `stripe_requirement_deadlines`

Which requirement is shared across requested capabilities and when is its first deadline?

- ID `stripe/account_capability_inspector` · frente REV · modos API disponível · sinal integrado não
- Escopo — Connected account ID and platform read access. Changes need a separate earlier observation.
- Referência — Added requested and status to capability projections. Checked account, currently_due, nullable current_deadline and complete non-cursor listing.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"mode":"current_due","status":"complete","baselineAt":null,"currentAt":1700000000,"conflicts":[],"requirements":[{"requirement":"qfec36c0d0898d82","earliestObservedDeadline":1700000100,"links":[{"capability":"c5fda1233c5b0ca4","previousDeadline":null,"currentDeadline":1700000200,"change":"unconfirmed"},{"capability":"ccfa8b077a8f9387","previousDeadline":null,"currentDeadline":1700000100,"change":"unconfirmed"}]}]}}}
```

### Stripe · `stripe_balance_first_difference`

Did an interval diverge even though closing balance reconciles?

- ID `stripe/balance_fund_flow_reconciliation` · frente REV · modos local, hybrid, direct · sinal integrado não
- Escopo — Provide one ledger with net movements and observed balances for a single currency.
- Referência — Verified available and pending amounts by currency, mode on balance, payments balance_type and signed net by created time. Manual ledger entries are local.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"live":false,"currency":"usd","opening":{"at":1699999700,"balanceMinor":100},"firstDifferenceAt":1699999800,"overallDifferenceMinor":0,"boundaryHypotheses":[],"additionalHypotheses":0,"intervals":[{"at":1699999800,"balanceMinor":115,"entries":1,"netMinor":20,"differenceMinor":-5},{"at":1700000000,"balanceMinor":150,"entries":1,"netMinor":30,"differenceMinor":5}]}}}
```

### Stripe · `stripe_canceled_card_holds`

Which pending authorizations came before or after the cancellation?

- ID `stripe/card_cancellation_verifier` · frente REV · modos hybrid, direct · sinal integrado não
- Escopo — Supply dated card state changes. Creation times cannot establish when settlement occurred.
- Referência — Replaced bare or absent card references in positive samples with embedded issuing.card and verified mode and ID. Checked issuing_card.updated previous status.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"live":false,"currency":"usd","since":1699913600,"canceledAt":1699992800,"excludedCurrency":0,"notPending":0,"pendingAmounts":{"before":{"knownMinor":0,"missingAmounts":1},"after":{"knownMinor":0,"missingAmounts":2},"unknown_time":{"knownMinor":0,"missingAmounts":0},"unlinked":{"knownMinor":0,"missingAmounts":0}},"pending":[{"authorization":"r315a36abb7c629c3","amountMinor":null,"at":1700000000,"relation":"after"},{"authorization":"r0769861cc7eab884","amountMinor":null,"at":1699996400,"relation":"after"},{"authorization":"r5810378806e674d9","amountMinor":null,"at":1699989200,"relation":"before"}]}}}
```

### Stripe · `stripe_cancellation_cohorts`

Did the cancellation rate increase by at least 5 percentage points in the last week?

- ID `stripe/cancellation_spike_analysis` · frente REV · modos API disponível · sinal integrado não
- Escopo — Price ID, fixed lifetime price assumption, window length, minimum population and threshold.
- Referência — Added nested item URL and identity, checking subscription and price mode. Verified recurring lookup_keys[], status=all, start_date and ended_at.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"decision":"threshold_met","issues":[],"baseline":{"members":["s1269f8c3e517dd8","s8dfa913b5c4273f"],"cancelled":[],"excludedEntrants":[],"population":2,"cancellations":0,"percent":0},"recent":{"members":["s1269f8c3e517dd8","s8dfa913b5c4273f"],"cancelled":["s1269f8c3e517dd8"],"excludedEntrants":[],"population":2,"cancellations":1,"percent":50},"deltaBps":5000}}}
```

### Stripe · `stripe_destination_delivery_trend`

Is the apparent delay improvement accompanied by more unresolved deliveries?

- ID `stripe/webhook_delivery_lag_vs_edge` · frente REV · modos local · sinal integrado não
- Escopo — Provide destination delivery attempts including failed ones and an equal follow-up horizon.
- Referência — Host receiver logs use local destination, HTTP status and receipt timestamps. Event ID, created and livemode correspond to Stripe Event fields.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"live":false,"destination":"checkout","baselineStart":1699999700,"duration":100,"followUp":100,"delayThreshold":10,"complete":true,"baseline":{"deliveries":100,"attempts":100,"completed":100,"delayed":10,"delayedShare":0.1,"pending":0,"unresolved":0,"initialDelays":10,"retryDelays":0,"unattributedDelays":0,"firstAttempts":[{"delivery":"B0","firstAt":1699999715,"firstDelaySeconds":15,"firstHttpClasses":[],"firstSuccessAt":1699999715,"recoverySeconds":null},{"delivery":"B1","firstAt":1699999715,"firstDelaySeconds":15,"firstHttpClasses":[],"firstSuccessAt":1699999715,"recoverySeconds":null},{"delivery":"B2","firstAt":1699999715,"firstDelaySeconds":15,"firstHttpClasses":[],"firstSuccessAt":1699999715,"recoverySeconds":null},{"delivery":"B3","firstAt":1699999715,"firstDelaySeconds":15,"firstHttpClasses":[],"firstSuccessAt":1699999715,"recoverySeconds":null},{"delivery":"B4","firstAt":1699999715,"firstDelaySeconds":15,"firstHttpClasses":[],"firstSuccessAt":1699999715,"recoverySeconds":null},{"delivery":"B5","firstAt":1699999715,"firstDelaySeconds":15,"firstHttpClasses":[],"firstSuccessAt":1699999715,"recoverySeconds":null},{"delivery":"B6","firstAt":1699999715,"firstDelaySeconds":15,"firstHttpClasses":[],"firstSuccessAt":1699999715,"recoverySeconds":null},{"delivery":"B7","firstAt":1699999715,"firstDelaySeconds":15,"firstHttpClasses":[],"firstSuccessAt":1699999715,"recoverySeconds":null},{"delivery":"B8","firstAt":1699999715,"firstDelaySeconds":15,"firstHttpClasses":[],"firstSuccessAt":1699999715,"recoverySeconds":null},{"delivery":"B9","firstAt":1699999715,"firstDelaySeconds":15,"firstHttpClasses":[],"firstSuccessAt":1699999715,"recoverySeconds":null},{"delivery":"B10","firstAt":1699999705,"firstDelaySeconds":5,"firstHttpClasses":[],"firstSuccessAt":1699999705,"recoverySeconds":null},{"delivery":"B11","firstAt":1699999705,"firstDelaySeconds":5,"firstHttpClasses":[],"firstSuccessAt":1699999705,"recoverySeconds":null},{"delivery":"B12","firstAt":1699999705,"firstDelaySeconds":5,"firstHttpClasses":[],"firstSuccessAt":1699999705,"recoverySeconds":null},{"delivery":"B13","firstAt":1699999705,"firstDelaySeconds":5,"firstHttpClasses":[],"firstSuccessAt":1699999705,"recoverySeconds":null},{"delivery":"B14","firstAt":1699999705,"firstDelaySeconds":5,"firstHttpClasses":[],"firstSuccessAt":1699999705,"recoverySeconds":null},{"delivery":"B15","firstAt":1699999705,"firstDelaySeconds":5,"firstHttpClasses":[],"firstSuccessAt":1699999705,"recoverySeconds":null},{"delivery":"B16","firstAt":1699999705,"firstDelaySeconds":5,"firstHttpClasses":[],"firstSuccessAt":1699999705,"recoverySeconds":null},{"delivery":"B17","firstAt":1699999705,"firstDelaySeconds":5,"firstHttpClasses":[],"firstSuccessAt":1699999705,"recoverySeconds":null},{"delivery":"B18","firstAt":1699999705,"firstDelaySeconds":5,"firstHttpClasses":[],"firstSuccessAt":1699999705,"recoverySeconds":null},{"delivery":"B19","firstAt":1699999705,"firstDelaySeconds":5,"firstHttpClasses":[],"firstSuccessAt":1699999705,"recoverySeconds":null},{"delivery":"B20","firstAt":1699999705,"firstDelaySeconds":5,"firstHttpClasses":[],"firstSuccessAt":1699999705,"recoverySeconds":null},{"delivery":"B21","firstAt":1699999705,"firstDelaySeconds":5,"firstHttpClasses":[],"firstSuccessAt":1699999705,"recoverySeconds":null},{"delivery":"B22","firstAt":1699999705,"firstDelaySeconds":5,"firstHttpClasses":[],"firstSuccessAt":1699999705,"recoverySeconds":null},{"delivery":"B23","firstAt":1699999705,"firstDelaySeconds":5,"firstHttpClasses":[],"firstSuccessAt":1699999705,"recoverySeconds":null}],"additionalFirstAttempts":76},"recent":{"deliveries":100,"attempts":100,"completed":50,"delayed":4,"delayedShare":0.08,"pending":50,"unresolved":50,"initialDelays":4,"retryDelays":0,"unattributedDelays":0,"firstAttempts":[{"delivery":"R0","firstAt":1699999815,"firstDelaySeconds":15,"firstHttpClasses":[],"firstSuccessAt":1699999815,"recoverySeconds":null},{"delivery":"R1","firstAt":1699999815,"firstDelaySeconds":15,"firstHttpClasses":[],"firstSuccessAt":1699999815,"recoverySeconds":null},{"delivery":"R2","firstAt":1699999815,"firstDelaySeconds":15,"firstHttpClasses":[],"firstSuccessAt":1699999815,"recoverySeconds":null},{"delivery":"R3","firstAt":1699999815,"firstDelaySeconds":15,"firstHttpClasses":[],"firstSuccessAt":1699999815,"recoverySeconds":null},{"delivery":"R4","firstAt":1699999805,"firstDelaySeconds":5,"firstHttpClasses":[],"firstSuccessAt":1699999805,"recoverySeconds":null},{"delivery":"R5","firstAt":1699999805,"firstDelaySeconds":5,"firstHttpClasses":[],"firstSuccessAt":1699999805,"recoverySeconds":null},{"delivery":"R6","firstAt":1699999805,"firstDelaySeconds":5,"firstHttpClasses":[],"firstSuccessAt":1699999805,"recoverySeconds":null},{"delivery":"R7","firstAt":1699999805,"firstDelaySeconds":5,"firstHttpClasses":[],"firstSuccessAt":1699999805,"recoverySeconds":null},{"delivery":"R8","firstAt":1699999805,"firstDelaySeconds":5,"firstHttpClasses":[],"firstSuccessAt":1699999805,"recoverySeconds":null},{"delivery":"R9","firstAt":1699999805,"firstDelaySeconds":5,"firstHttpClasses":[],"firstSuccessAt":1699999805,"recoverySeconds":null},{"delivery":"R10","firstAt":1699999805,"firstDelaySeconds":5,"firstHttpClasses":[],"firstSuccessAt":1699999805,"recoverySeconds":null},{"delivery":"R11","firstAt":1699999805,"firstDelaySeconds":5,"firstHttpClasses":[],"firstSuccessAt":1699999805,"recoverySeconds":null},{"delivery":"R12","firstAt":1699999805,"firstDelaySeconds":5,"firstHttpClasses":[],"firstSuccessAt":1699999805,"recoverySeconds":null},{"delivery":"R13","firstAt":1699999805,"firstDelaySeconds":5,"firstHttpClasses":[],"firstSuccessAt":1699999805,"recoverySeconds":null},{"delivery":"R14","firstAt":1699999805,"firstDelaySeconds":5,"firstHttpClasses":[],"firstSuccessAt":1699999805,"recoverySeconds":null},{"delivery":"R15","firstAt":1699999805,"firstDelaySeconds":5,"firstHttpClasses":[],"firstSuccessAt":1699999805,"recoverySeconds":null},{"delivery":"R16","firstAt":1699999805,"firstDelaySeconds":5,"firstHttpClasses":[],"firstSuccessAt":1699999805,"recoverySeconds":null},{"delivery":"R17","firstAt":1699999805,"firstDelaySeconds":5,"firstHttpClasses":[],"firstSuccessAt":1699999805,"recoverySeconds":null},{"delivery":"R18","firstAt":1699999805,"firstDelaySeconds":5,"firstHttpClasses":[],"firstSuccessAt":1699999805,"recoverySeconds":null},{"delivery":"R19","firstAt":1699999805,"firstDelaySeconds":5,"firstHttpClasses":[],"firstSuccessAt":1699999805,"recoverySeconds":null},{"delivery":"R20","firstAt":1699999805,"firstDelaySeconds":5,"firstHttpClasses":[],"firstSuccessAt":1699999805,"recoverySeconds":null},{"delivery":"R21","firstAt":1699999805,"firstDelaySeconds":5,"firstHttpClasses":[],"firstSuccessAt":1699999805,"recoverySeconds":null},{"delivery":"R22","firstAt":1699999805,"firstDelaySeconds":5,"firstHttpClasses":[],"firstSuccessAt":1699999805,"recoverySeconds":null},{"delivery":"R23","firstAt":1699999805,"firstDelaySeconds":5,"firstHttpClasses":[],"firstSuccessAt":1699999805,"recoverySeconds":null}],"additionalFirstAttempts":76},"excludedOtherDestination":0,"excludedOutside":0,"excludedAfterFollowUp":0}}}
```

### Stripe · `stripe_dispute_loss_share`

How much of decided dispute value had been lost by cutoff?

- ID `stripe/dispute_portfolio_review` · frente REV · modos hybrid, direct · sinal integrado não
- Escopo — Select creation dates and currency. Provide dated revisions for any historical cutoff.
- Referência — Checked dispute IDs, minor amounts, currency, creation bounds and five charge.dispute event types. Historical decisions require dated revisions.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"live":false,"currency":"usd","since":1699913600,"cutoff":1699999900,"current":false,"excludedCurrency":0,"ignoredLater":0,"unmatchedRevisions":0,"wonMinor":40,"lostMinor":60,"openMinor":0,"decidedMinor":100,"lossShare":0.6,"coverage":{"selected":2,"decided":2,"decidedShare":1,"open":0,"noHistory":0,"conflict":0,"other":0},"decisions":[{"dispute":"r117ac94564041e66","at":1699999700,"amountMinor":60,"result":"lost"},{"dispute":"rcb40b962049a2a9c","at":1699999500,"amountMinor":40,"result":"won"}]}}}
```

### Stripe · `stripe_entitlement_gaps`

Does this active subscriber lack the feature attached to the price's product?

- ID `stripe/entitlement_rollout_verifier` · frente REV · modos API disponível · sinal integrado não
- Escopo — Customer, price and feature IDs. Application access needs a separate check.
- Referência — Aligned item, price and entitlement projections, including lookup_key. Checked entitlement_feature object, active customer filter and complete feature pages.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"status":"complete","issues":[],"recipients":[{"recipient":"c99491d32c7bcfab","subscriptionIds":["s1269f8c3e517dd8"],"result":"confirmed_absent","reason":"observed"}],"eligible":1,"comparable":1,"confirmedAbsent":["c99491d32c7bcfab"],"unknown":[],"absentPercentOfComparable":100}}}
```

### Stripe · `stripe_issuing_blocked_references`

Which first missing references block multiple Issuing disputes?

- ID `stripe/transaction_dispute_evidence_chain` · frente REV · modos local, direct · sinal integrado não
- Escopo — Supply lookup requests and returned references with stable local aliases.
- Referência — Checked idp_, ipi_ and iauth_ references, nullable transaction authorization, mode and creation date filters. A missing lookup remains inconclusive.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"live":false,"verified":[],"pending":[{"kind":"transaction","reference":"T1","returned":null,"reason":"inconclusive","disputes":["D1","D2"]}],"unusedTransactions":0,"unusedAuthorizations":0}}}
```

### Stripe · `stripe_payment_action_progress`

Did the selected payment attempt open and return from customer action?

- ID `stripe/payment_3ds_diagnosis` · frente REV · modos hybrid, direct · sinal integrado não
- Escopo — Provide a charge ID and charge-linked app events. Return telemetry may be incomplete.
- Referência — Corrected newest-first order of event snapshots. Checked payment_intent, latest_charge, next_action and three PaymentIntent event types. UI returns are local.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"live":false,"currency":"usd","latestAttempt":true,"currentStatus":"requires_action","milestones":[{"source":"application","at":1699999900,"stage":"required","statusConflict":null},{"source":"application","at":1699999910,"stage":"opened","statusConflict":null}],"statusComparison":null,"currentActionPresent":true,"excludedAttempts":1,"lastAt":1699999910,"lastStages":["opened"],"openedAt":1699999910,"returnedAt":null,"returnEvidence":"unknown","chronologyConflict":false}}}
```

### Stripe · `stripe_first_regular_price`

Was the first regular line on the new price billed as expected?

- ID `stripe/price_migration_verifier` · frente REV · modos local, hybrid · sinal integrado não
- Escopo — Supply target unit price, quantities and invoice lines with adjustments identified.
- Referência — Added product to price_details. Checked subscription parent, finalized_at, line subscription_item_details, proration and subtotal. Missing subtotal fails closed.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"live":false,"currency":"usd","changeAt":1699999700,"price":"new","items":[{"item":"A","at":1699999801,"candidates":["L1"],"expectedMinor":20,"observedPrice":"new","differenceMinor":-1,"result":"wrong_subtotal"}],"excluded":[{"line":"L0","reason":"adjustment"},{"line":"L2","reason":"later"}]}}}
```

### Stripe · `stripe_reader_assignments`

Are any readers assigned to the wrong store despite matching totals?

- ID `stripe/terminal_fleet_audit` · frente REV · modos hybrid, direct · sinal integrado não
- Escopo — Provide dated expected reader and location IDs. Registration does not establish physical presence.
- Referência — Checked terminal.reader IDs, nullable location, mode and has_more. An incomplete list cannot confirm missing readers or replace saved inventory.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"live":false,"expectedAt":1699999900,"observedAt":1700000000,"partial":false,"missing":0,"readers":[{"reader":"r9a8199c18e356c88","expectedStores":["r3d595a12cbe4e87d"],"observedStore":"re0d9d5cb5d978e11","result":"moved"},{"reader":"r3057ecbd53417397","expectedStores":["re0d9d5cb5d978e11"],"observedStore":"r3d595a12cbe4e87d","result":"moved"}]}}}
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

### Cloudflare · `cf_observed_interruption_time`

How many minutes of the covered hour had a recorded interruption?

- ID `cloudflare/incident_triage` · frente PERF · modos local · sinal integrado sim
- Escopo — Absolute coverage and interruption intervals from one monitor.
- Referência — Host monitor coverage intervals or measured duration buckets. Unknown spans remain gaps.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"monitor":"checkout","window":{"start":1699996400,"end":1700000000},"gaps":[{"start":1699997600,"end":1699998200}],"observedInterruptions":[{"start":1699996700,"end":1699997600}],"coveredMinutes":50,"interruptedMinutes":15,"outsideCoverageMinutes":0,"windowBounds":{"minMinutes":15,"maxMinutes":25,"minPercent":25,"maxPercent":41.666666666666664},"percentOfCoverage":30,"interruptionsComplete":true}}}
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

### Vercel · `vercel_project_webhook_events`

Which expected webhook events are explicitly missing, extra or still pending?

- ID `vercel/webhook_registration_check` · frente REL · modos hybrid, local · sinal integrado não
- Escopo — Select project webhook IDs and event expectations. Confirm absence separately for omissions. Delivery is untested.
- Referência — Added URL and timestamps to the webhook array. Verified team, projectIds and deployment event names. Only independent evidence confirms omissions.
- Argumentos do exemplo `{}`

```json
{"findings":{"answer":{"at":1700000000,"unselected":0,"rows":[{"destination":"chat","observed":true,"shared":["deployment.ready"],"missing":["deployment.error"],"extra":["deployment.created"],"pending":[]}]}}}
```

## Anexo C · Outros diagnósticos disponíveis para cruzamento

| Frente | Nome operacional | Pergunta |
| --- | --- | --- |
| PERF | `cloudwatch_alarm_explanation` | Did the observed CPU samples support the latest alarm transition? |
| PERF | `cloudwatch_error_recurrence` | Which error signatures started repeating in the minute after the change? |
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
| REL | `cloudflare_dns_plan_diff` | Is the planned www A record configured in the selected zone? |
| EFF | `cf_profile_requirement_review` | Which DLP requirements failed or still need a Gateway reference check? |
| PERF | `cloudflare_device_regressions` | Which current devices regressed on the same rule version within ten minutes? |
| PERF | `cloudflare_fleet_transitions` | Which site had devices switch from connected to disconnected over the last two sampled minutes? |
| OPS | `cf_message_review_queue` | Which message references need review after the 24-hour validity limit? |
| EFF | `cf_missing_identity_references` | Which applications explicitly list the absent provider as their only choice? |
| OPS | `cloudflare_notification_receipts` | Was a notification attempt recorded for this expiry trigger and destination? |
| EFF | `cf_package_mode_changes` | Which package A group modes changed since the approved review? |
| PERF | `cf_queue_balance` | Did the queue accumulate work while missing the one-minute target? |
| PERF | `cf_service_notice_timeline` | Which routing notices belong in the service interruption chronology? |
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
| OPS | `sentry_backlog_assignment_review` | Which open issues need an owner, cleanup review or date confirmation? |
| OPS | `sentry_incident_phase_review` | Can we rank the phases when two records disagree on mitigation time? |
| REL | `sentry_prevent_batch_scope` | Does the pending label belong to the repository under review? |
| REL | `sentry_issue_recurrence` | Which issues had events after deployment but lack history to establish recurrence? |
| REL | `sentry_release_manifest_coverage` | Which deployment projects exceed ten open issues, and do we have an exact baseline? |
| OPS | `sentry_repeated_notifications` | Which sender receipts repeated at the same escalation stage? |
| OPS | `sentry_synthetic_replay_check` | Does a matching issue key from a different synthetic example confirm the error link? |
| OPS | `sentry_rule_rechecks` | Which rule recheck could resolve both uncertain incident links? |
| PERF | `supabase_pool_pressure` | Did client usage reach 90% with a queue for two consecutive minutes? |
| REL | `supabase_compare_edge_builds` | Did equal-sized builds of worker produce identical bytes? Which component changed? |
| EFF | `supabase_compare_function_jwt_policy` | Which function settings differ from policy r7 after applying current exceptions? |
| PERF | `supabase_function_error_change` | What logged HTTP 5xx rates did this function show before and after release? |
| EFF | `supabase_compare_ipv4_membership` | Does the reviewed office address leave the proposed IPv4 set? |
| EFF | `supabase_reconcile_login_times` | Which identity login has an explicit event reference despite equal identity timestamps? |
| REL | `supabase_migration_integrity` | Does this project's applied history include the selected migration version? |
| EFF | `supabase_project_cost_change` | How much did this organization's selected project incur on the current statement? |
| OPS | `supabase_recovery_point` | How close is the latest reported recovery point at or before the incident? |
| EFF | `supabase_replica_connection_limits` | How many more workers fit, and how many connections would three extra workers exceed the budget by? |
| EFF | `supabase_reconcile_storage_partitions` | Which disjoint storage partitions differ even though total volume matches? |
| REL | `vercel_artifact_growth_by_label` | Which artifacts grew even though total size was flat? |
| REL | `vercel_build_env_history` | Which required build key disappeared between the two deployments? |
| REL | `vercel_build_stage_regression` | Which stage slowed versus the median of comparable builds? |
| REL | `vercel_canary_comparison` | Did any checks fail or remain unresolved on the active canary deployment? |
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
