# REV — Propostas de Smart Queries · descoberta e especificação

**Decisão mais valiosa:** antes de recomendar outro reembolso ou preparar a resposta a uma disputa, descobrir se os dois fluxos já recaem sobre o mesmo principal capturado e encaminhar a cobrança para a fila certa. **REV-10**.

> **Revisar a cobrança C1 antes de recomendar qualquer nova devolução.** A captura foi de USD 100; USD 70 já foram reembolsados com sucesso no Stripe e existe uma disputa aberta de USD 60. Os dois valores excedem o principal em USD 30, se se referirem ao mesmo principal. Isso não confirma débito duplicado ou crédito bancário. Priorize reunir o comprovante do reembolso para a resposta à disputa. Não repita o reembolso automaticamente. Evidências: cobrança C1, refund R1 e disputa D1.

Exemplo sintético (75 palavras, não resultado de uma conta). Data: 13/12/2026, São Paulo. Base de leitura: briefing 92ed4784258da7f15e04cbde9569e37b95de4536; pai fa9ce637cb6c6302f384211a6dc7214c5e24b0a9; produto de referência hugr-mcp 1.1.0. Somente especificação; nenhum dos IDs REV é um nome registrado no MCP. Não alteramos runtime, catálogo, CLI, seis investigações, contratos públicos ou limites da versão estável.

## 1. Decisão editorial e tese de produto

O valor do produto não é saber consultar Stripe. É evitar que um operador tome a ação errada a partir de sinais verdadeiros, porém incompletos. Uma taxa de recusa pode piorar sem deterioração dentro da bandeira; um saldo pode fechar sem conciliação por intervalo; um refund sucedido não confirma crédito bancário; um entitlement ausente não prova bloqueio de acesso na aplicação. Nenhuma dessas distinções pode ser terceirizada ao texto persuasivo do modelo.

**Quatro candidatas avançam à revisão de especificação**, todas B (adaptação de projeções/coletores já existentes, ainda não qualificadas). Nenhuma merece A: os agregados públicos atuais não são suficientes para realizar as quatro composições completas com escopo e chaves garantidos. Não confundir fontes existentes com composição implementada. Se o trabalho de coleta ou os testes mostrarem inviabilidade, a candidata volta para C; não ampliar limites ou pedir extratos por conveniência. As outras sementes são absorvidas, adiadas ou descartadas.

### 1.1 Ranking das selecionadas

Rubrica editorial, não medição. Escalas de 1 a 5 (5 melhor para impacto da decisão, frequência plausível, custo de errar, trabalho manual removido e disponibilidade; 5 significa maior preparação no último critério). Ordem por impacto/custo de erro primeiro; depois frequência, trabalho, disponibilidade e menor preparo. A frequência depende da empresa e não foi estimada a partir de telemetria. Esforço em dias não foi inventado.

| Ordem | ID · decisão | Impacto | Frequência | Custo do erro | Trabalho removido | Dados | Preparo | Motivo |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| 1 | REV-10 · conflito refund/disputa | 5 | 4 | 5 | 5 | 4 | 1 | Evita orientar ação financeira incompatível; mesmo charge; API corrente. |
| 2 | REV-01 · deterioração residual e recuperação | 5 | 5 | 4 | 5 | 4 | 2 | Separa composição, deterioração e fila de investigação sem confundir falha com perda. |
| 3 | REV-06 · cobrança x entitlement em migração | 4 | 3 | 4 | 5 | 3 | 4 | Escolhe equipe e evidência para correção; requer expectativa independente. |
| 4 | REV-04 · foco econômico de revisão Radar | 4 | 3 | 4 | 4 | 4 | 1 | Troca priorização por volume por valor perdido observado; sem prometer prevenção. |

Todos os quatro são read-only, locais e API-first. Não são recomendação de cancelar, reembolsar, bloquear cartão, aceitar disputa ou alterar Radar. A ação sempre é uma revisão humana específica.

### 1.2 Julgamento das nove sementes e das novas ideias

| ID | Escolha | Motivo e decisão distinta | Dependência mínima |
| --- | --- | --- | --- |
| REV-01 | Avançar B, reformulada | Só o mix repete stripe_card_decline_mix. Acrescentar a fila residual de intents não recuperadas muda a ação. | Charges em duas janelas e vínculos nativos a intents; lista completa por intent. |
| REV-02 | Integrar → REV-01 / investigate_payment_failure | Uma intenção recuperada não responde sobre autenticação global. Progresso 3DS por charge é investigação focal; a UI exige telemetria independente. | stripe_payment_action_progress, apenas após seleção e recuperação; logs opcionais. |
| REV-03 | Adiar C | Saldo geral zero não esconde automaticamente refund pendente. Falta vincular movimento, refund e base de saldo, além de obrigação aprovada; não somar filas. | Histórico de checkpoints, ledger de aprovação e vínculo refund/balance transaction com datas. |
| REV-04 | Avançar B, reformulada | Comparar avisos com o valor perdido por disputa, não apenas contagens; decisão de onde auditar processo de review. | Dispute IDs comuns, valores finais, early warnings e lead time; uma coorte madura. |
| REV-05 | Descartar / integrar → stripe_destination_delivery_trend | A pergunta já é exatamente a do diagnóstico. Se a questão virar confiabilidade de entrega, PERF é dona. Se virar impacto financeiro, precisa de vínculo evento→ação comercial não existente. | Receiver logs completos, horizonte igual; não usar Eventos Stripe como recibos. |
| REV-06 | Avançar B, restringida | Diferenciar erro de primeira cobrança regular e ausência atual de entitlement Stripe no mesmo cliente/item migrado. Acesso real da aplicação fica fora do veredito. | Plano de migração autorizado; invoices/lines, preço/produto/features, subscriptions e active entitlements. |
| REV-07 | Adiar C | Cancelamento pós-migração não pode usar a hipótese de preço fixo. Membros atuais não recompõem exposição histórica. Não chamar churn de efeito causal da mudança. | Histórico completo de intervalos de preço por assinatura, população em risco, grupo comparável; usar stripe_cancellation_cohorts com priceHistory quando disponível. |
| REV-08 | Integrar → stripe_requirement_deadlines; extensão REV-11 | Compartilhamento, earliest deadline e conflito já existem. Novo valor só se decidir qual conta/capacidade revisar primeiro por exposição demonstrável. | Capability list e, para REV-11, mapa explícito de fluxos e contas. |
| REV-09 | Adiar C | Captura bruta por criação e refund atual não formam coortes com maturação igual. Diferença líquida não é receita reconhecida. | Vínculos charge→refund, status datado no mesmo horizonte, captura efetiva, cobertura de todas as cobranças. |
| REV-10 | Avançar B (nova) | Disputa aberta e devolução da mesma charge: evitar encaminhar novo refund sem revisar o principal já comprometido; quantificar sobreposição nominal condicional. | Disputes com charge/status/amount; captured charge e refunds completos. |
| REV-11 | Adiar C (nova) | Qual conta Connect deve revisar restrição iminente primeiro? Ordenar por faturamento passado sem saber fluxo ou capacidade afetada é perigoso. | Lista autorizada de contas, status/capability→método/fluxo, volume comparável por conta, identidade do tipo de cobrança Connect. |
| REV-12 | Adiar C (nova) | Dunning: revisar falha involuntária com maior valor e próxima tentativa, separada de cancelamento voluntário e retry recuperado. | Ciclo de invoice, status/pagamentos/retries, next_payment_attempt, assinatura, vínculo comercial e histórico; projeções/coletores não existem para o ciclo completo. |
| REV-13 | Adiar C (nova) | Payout não chegou: priorizar conciliação de repasse atrasado vs transação em trânsito. | Payouts, balance transactions vinculadas, datas de disponibilidade e prova opcional de crédito bancário; não há coletor payout qualificado. |
| REV-14 | Adiar C (nova) | Potencial duplicação de captura em intents distintas da mesma compra; encaminhar para conciliação sem recomendar refund automático. | Ledger independente de pedido→todas as intents e eventos de captura, não matching por valor/cliente. |
| REV-15 | Descartar (nova) | Reordenar referências faltantes de Issuing e leitores de terminal sem uma escolha nova apenas renomeia diagnósticos. | stripe_issuing_blocked_references e stripe_reader_assignments já respondem suas perguntas. |

Duplicatas adicionais rejeitadas: “por que receita caiu?” → investigate_revenue_drop (inclusive capture_mix e signed_lines); “qual pagamento não se recuperou?” → investigate_payment_failure (failure_overlap); “reembolso que ainda falta?” → stripe_refund_reconciliation com aprovação independente; “qual etapa da ação do cliente?” → stripe_payment_action_progress. Não replicar as outras quatro investigações nem as famílias PERF, REL, OPS e EFF. Não criar nova query para cada bandeira, moeda, tipo de cliente ou filtro.

## 2. Controle obrigatório, resolvido antes do algoritmo

Unidade: **decisão de rede registrada em Charge**, não pedido, captura, valor, nem tentativa que não virou Charge. Assuma mesma conta, live, moeda, duas janelas de igual duração e decisões de rede reconhecidas, cobertura completa. A/B são bandeiras sintéticas que na API devem ser mapeadas a marcas válidas.

| Janela | A: tentativas/recusas | B: tentativas/recusas | Taxa agregada | Taxa com pesos da primeira |
| --- | --- | --- | --- | --- |
| Baseline | 80/0 (0%) | 20/5 (25%) | 5/100 = 5% | 5% |
| Recente 1 | 20/0 (0%) | 80/20 (25%) | 20/100 = 20% | 0,8×0% + 0,2×25% = 5% |
| Recente 2 | 20/2 (10%) | 80/20 (25%) | 22/100 = 22% | 0,8×10% + 0,2×25% = 13% |

Recente 1: +15 pp bruto; +0 pp padronizado; todas as taxas por bandeira mantidas. Não disparar revisão de deterioração intrabandeira com estes dados. Não concluir que o checkout está saudável em geral. Recente 2: +17 pp bruto; +8 pp com pesos fixos. A piora 10 pp; B 0 pp. Nos pesos recentes, A tem 2 − (20×0%) = 2 recusas acima do cenário de taxa anterior, B tem 20 − (80×25%) = 0. A vira alvo de revisão de rede, mesmo B tendo 20 recusas. Este cenário não estima quantas compras ou dólares foram perdidos. A diferença entre delta bruto e delta padronizado depende da ordem da decomposição; não a denominar efeito causal de mix.

**O que o contrato atual reproduz:** stripe_card_decline_mix tem findings.answer.baseline/recent.attempts, declines, declineRate; groups[].brand, presence, baseline/recent; recentAtBaselineWeights; commonBrands.baselineCoverage/recentCoverage/baselineRate/recentAtBaselineWeights/deltaPercentagePoints. Seu coletor em tasks/stripe.mjs:71–128 usa Charge.created, outcome.network_status, payment_method_details.type/card.brand, currency, livemode; 500 Charges, duas janelas adjacentes, [start,end). Pode reproduzir exatamente os dois controles em mock com 200 Charges. O exemplo do briefing é diferente, mas a fórmula foi inspecionada. Recalculamos os números à mão e por aritmética independente nesta entrega; não rodamos o pacote.

**O que não existe nesse resultado:** Charge IDs, payment_intent, customer/order, valor capturado, status futuro, recuperação, momento de capture, identificação de checkout ou 3DS. O output de stripe_order_recovery de uma intenção (recovered=1, intentCount=1, commercial=null) só permite falar dessa intenção; nenhuma extrapolação para as 20 ou 22 recusas, muito menos todas as tentativas. A consulta de rede inteira tem escopo de conta; não filtra customer no contrato atual. Não fingir que duas amostras de anexos compõem uma população.

**Regra editorial:** REV-01 não é a fórmula acima com texto diferente. A primeira etapa é reaproveitamento explícito do diagnóstico; a segunda, nova decisão sobre fila residual com ligação nativa completa. Sem esta segunda etapa, manter o diagnóstico existente; o resultado de controle 2 só sustenta triagem de rede em A, não uma fila residual nem recuperação global.

## 3. Auditoria de superfícies existentes

Inventário canônico, revisão operacional e IDs: catalog/inventory.json (108 qualificados no escopo offline), catalog/rc-contract.json (108 nomes operacionais), providers/contracts/README.md (82 com algum modo API e 26 locais; API não significa independência de evidência local). O catálogo divide AWS em sete namespaces, mas são sete providers no produto: AWS 24, Cloudflare 17, Stripe 15, Vercel 18, PagerDuty 12, Sentry 11, Supabase 11 = 108. A triagem considerou todas as perguntas dos anexos B/C e os 108 IDs/names do RC; aprofundamos os 15 Stripe, cinco apoios detalhados e os caminhos de faturamento e integração. Não afirmamos revisão linha por linha de 108 implementações nem execução em contas reais. A seguir, motivos para usar ou não cada família; não é obrigatório usar sete providers em uma decisão.

| Diagnóstico Stripe (nome / ID após stripe/) | Uso e limite decisivo |
| --- | --- |
| stripe_order_recovery / payment_failure_triage | REV-01: recuperação de intent ou order explicitamente vinculada. 15 intents/64 charges; uma intent não é a população; só status corrente. |
| stripe_refund_reconciliation / ops_charge_refund_resolver | REV-10: captured charge + refunds, succeeded/pending/requires_action/failed/canceled/unknown. Aprovação e crédito bancário são independentes. |
| stripe_dispute_prior_warnings / fraud_coverage_gap_analysis | REV-04: charge-linked warnings, lead estritamente anterior, max 15 disputes e 32 warnings por charge. Não prova prevenção. |
| stripe_card_decline_mix / authorization_pattern_analysis | REV-01: padronização e grupos; precisa reter chaves internamente. |
| stripe_requirement_deadlines / account_capability_inspector | REV-08 já respondida; REV-11 backlog, plataforma e connected account explícitos. |
| stripe_balance_first_difference / balance_fund_flow_reconciliation | REV-03: trackBalances e balance_transactions API; checkpoints são disponíveis+pendente, net payments; intervalos (open,close]; sem source de refund na projeção. |
| stripe_canceled_card_holds / card_cancellation_verifier | Issuing, não merchant checkout; não inferir settlement nem valor se amount ausente. |
| stripe_cancellation_cohorts / cancellation_spike_analysis | REV-07: fixedLifetimePrice só para não migrados; priceHistory híbrido quando completo. |
| stripe_destination_delivery_trend / webhook_delivery_lag_vs_edge | REV-05 duplicata, local. Stripe Event.created não prova delivery; destinatário e falhas precisam de registros. |
| stripe_dispute_loss_share / dispute_portfolio_review | REV-04 e REV-10: current ou revisões datadas, valor decidido; open/other separados. |
| stripe_entitlement_gaps / entitlement_rollout_verifier | REV-06: entitlement atual no Stripe, elegibilidade active e feature vinculada. Não é acesso app. |
| stripe_issuing_blocked_references / transaction_dispute_evidence_chain | Issuing transaction/authorization lookup e primeira referência bloqueada; outro fluxo, não compor com chargeback merchant. |
| stripe_payment_action_progress / payment_3ds_diagnosis | REV-02 apoio por charge, current intent somente se latest_charge confere; Events últimos 30 dias, UI local. |
| stripe_first_regular_price / price_migration_verifier | REV-06: invoice lines por finalização, exclui ajuste/proration; requer expectativa de preço e quantidade. |
| stripe_reader_assignments / terminal_fleet_audit | Registros/roster, não presença física, volume ou saúde de checkout; não confundir com merchant capture. |

| Outros providers / quantidade | Triagem e hipótese que poderia realmente mudar uma ação |
| --- | --- |
| Sentry / 11 | sentry_release_comparison (sentry/deploy_regression_report) e sentry_latest_verified_event (sentry/issue_triage_and_forensics) têm integração na investigação existente. Logs finais de checkout por release e evento verificado podem orientar trace review, mas não explicam uma recusa de rede; não obrigatórios nas quatro. sentry_latency_mix, issue_recurrence, release_manifest_coverage, synthetic_replay_check e filas de incidentes/notificações: nenhuma chave comercial nativa comum demonstrada. |
| Cloudflare / 17 | cf_observed_interruption_time (cloudflare/incident_triage) é intervalo de monitor com gaps locais; cf_queue_balance, cf_category_share_and_volume, cf_custom_rule_changes, notices, Workers/DNS, identity, DLP, audit e device/fleet mostram pressão/alterações/contexto. Não estabelecem perda financeira ou entrega Stripe. Se houver overlap, usar investigação existente; identidade e cobertura obrigatórias para a hipótese de infraestrutura. |
| Vercel / 18 | vercel_log_receipts (vercel/log_drain_health_check) pode auditar drain, mas probe/contagem não confirma receipt de um evento Stripe; vercel_project_webhook_events (vercel/webhook_registration_check) compara registro de eventos Vercel, não Stripe delivery. Retries, canary, checks, route/flag/edge config, build/env/artifact, policy, SSO e certificados úteis na hipótese REL/OPS, não na atribuição financeira. |
| AWS / 24 | CloudWatch errors/latency/rollout, EC2 checks/bindings, Lambda allocation/headroom/work ledger, RDS events/cost/storage, IAM e security (Detective, GuardDuty, Inspector, Macie, secrets): ajudam localizar falha operacional ou risco, não provam vínculo charge/invoice/dispute. aws-lambda work ledger poderia testar fila de webhooks com mapeamento explícito; não inventar isso. Billing AWS mede custo, não receita. |
| PagerDuty / 12 | pagerduty_recovery_stability, pd_dependency_paths, incident deployment, ack/update, grouping/policy/team/oncall, action/rehearsal/pair queue: orientam operação; reachable não é affected e recovery de serviço não é recovery de pagamento. Sem chave comercial, retirar da composição. |
| Supabase / 11 | supabase_pool_pressure, supabase_function_error_change, migration/build/JWT, auth chronology/IPv4, recovery point, connection limit, storage/cost: podem fornecer hipótese de app (não entitlement efetivo). Não existe leitura de tabela de acesso/ledger comercial autorizado nos diagnósticos atuais; não usar Management API como substituto de dados de produto. |

Os apoios de Vercel/Sentry/Cloudflare citados são os cinco do anexo B. Não usamos todos “para parecer cross-provider”: remover uma fonte sem mudança de decisão melhora custo e privacidade. Um composto de um provider com duas semânticas independentes é mais útil que um join de sete sem chave. Onde a pergunta passa a ser performance/deploy/incidente/custo, a frente dona é PERF/REL/OPS/EFF, respectivamente.

## 4. Contrato comum proposto (não público e não implementado)

Nome de cada pergunta é editorial; candidato versionado REV-XX/v1. Usar o mesmo motor local de providers/tasks e investigações, sem SDK paralelo, sem SaaS, sem telemetria obrigatória. O host resolve credencial, modo, scope e fontes na inicialização; o cliente chama {} ou detail conforme futuro contrato selecionado. Nenhum cliente escolhe caminho, conexão, credencial, ID arbitrário ou alarga escopo. Native IDs nunca saem do host; usar pseudônimos específicos de escopo e tipo em saída, manter tabela privada de resolução e verificar colisão/duplicatas. Não juntar hashes de ferramentas diferentes sem conferir algoritmo, prefixo, conta e objeto no host (stripe.mjs usa prefixo+15 hex; tasks/stripe.mjs usa r+16). Seleção explícita; accountWide é opt-in. Chaves nativas compostas por (provider, conexão/conta, live, tipo, ID). Não juntar por valor, horário, cliente comum, label textual ou ID entre connected accounts.

Entrada de host conceitual: version=1, candidate, scope={service,environment,accountAlias,live,currency,selection, start,end,observedAt}, policy=limiares específicos, selectors=identificadores aprovados. UTC Unix segundos, [start,end) na seleção de coorte; snapshot corrente observado em observedAt. Tempo de observação não é instante de mudança de estado. Distinga caso atual de reconstituição histórica. Cada leitura tem startedAt/finishedAt e digest de projeção canônica; janela de coleta não atômica. Currency lowercase, minor inteiro seguro, não somar moedas, não converter, arredondamento somente para apresentação (half-up, 2 casas para pp; valor conforme moeda e convenções Stripe). Frações exatas no cálculo e comparação de limiar por multiplicação cruzada; soma checked integer (ou BigInt interno). Ordenação determinística; IDs como desempate, empates materiais permanecem explícitos, não inventar preferência.

Saída lógica em findings (a adaptar, sem mudar hugr/observation/1 nem os schemas atuais):

```json
{"candidate":"REV-10","version":1,"state":"observed","coverage":"complete","reason":"confirmed_principal_overlap_bound","action":"review_confirmed_overlap","scope":{"service":"checkout","environment":"test","accountAlias":"shop","live":false,"currency":"usd","selection":"accountWide","start":1700000000,"end":1700000200,"observedAt":1700000300},"metrics":{},"rows":[],"evidence":[],"gaps":[],"alternatives":[],"limits":[],"nextStep":"Revisar evidências do refund com a equipe de disputas","causality":"not_established"}
```

Estados lógicos de especificação e fixtures: observed (critério de revisão confirmado), not_observed (critério não atendido com dados completos, não ausência universal de problema), inconclusive (dados/escopo insuficientes; action=null), invalid (entrada inválida; action=null). coverage complete/partial/unavailable conforme fontes obrigatórias; razão fechada, não texto de exceção. Alternativas são hipóteses com testemunha e condição para refutar, não porcentagem de confiança. Cada evidence inclui ID/nome da fonte ou operação host, caminho de campo, alias, window/observedAt, seleção, digest e estado. Métricas sem denominador ou desconhecidas null, zero somente com cobertura adequada. Se houver conflito, mostrar o conflito e não eleger fonte por conveniência. Sempre conservar contagens de excluídos, não pareados e falhas, inclusive quando nenhuma ação é recomendada.

**Falhas e limites comuns (aplicam-se às quatro):**

| Condição | Comportamento obrigatório |
| --- | --- |
| Scope ausente, start>=end, live/env incompatíveis, janela/currency/policy inválidos | invalid; antes de coleta; nenhum fallback. |
| Conta/mode/currency incorretos em retorno, chave divergente ou ID duplicado | inconclusive, scope_mismatch/duplicate_identity; abortar ranking, não misturar. |
| Lista completa vazia | zero observado apenas no subconjunto explicitamente coberto; sem denominador: null, no_data ou no_eligible; duas janelas vazias não significam estabilidade. |
| Autorização negada, credencial ausente | inconclusive/access_denied ou not_configured; não consultar outra conta nem pedir token ao cliente. |
| has_more, cursor repetido, página vazia indevida, row/call cap | inconclusive/incomplete_pagination; prefixo auditável nunca representa total; não paginar indefinidamente. |
| Timeout, 429, 5xx | inconclusive/timeout, rate_limited ou upstream_failed. Uma tentativa por chamada nesta proposta (zero retries automáticos); nova coleta explícita com orçamento próprio. Não inventar Retry-After. |
| Observação antiga, relógio conflitante, janela de leitura >60s | inconclusive/stale_data ou clock_conflict; não substituir atual por cache; history apenas escopo idêntico e data explícita. |
| Campo obrigatório desconhecido/nulo ou conflito entre fontes | inconclusive/missing_required ou conflicting_evidence. Não usar inferência LLM para preencher. |
| Fonte opcional ausente | preservar decisão que não dependa dela; informar exatamente a hipótese não testada e o limite de escopo. Se a decisão dependia, reclassificar como obrigatória. |
| Too large | não truncar população para classificar; fail closed/read_limit ou payload_too_large; selecionar novo recorte de forma explícita. |

Limites já inspecionados: transport.mjs: byteLimit 2 MiB/resposta, 32 requests, 60s/deadline de coleta, 15s/request; docs/public-contract.md: 20.000 bytes de objeto canônico, 16.384 bytes de argumentos, default 4 chamadas ativas e 30s/call; até 38 fontes distintas por processo. Proposta conservadora: um orçamento composto de 32 GETs, 60s de coleta total e concorrência 1 (sem fanout oculto), leitura do snapshot sem recolher rede no MCP call, até 16.000 bytes de resposta lógica para margem de envelope; se não couber todas as testemunhas necessárias, abster em vez de esconder registros materiais. Escopo reduzido por configuração explícita e reexecução futura. Observação: default de freshness para estas quatro é no máximo 300s entre término de coleta e uso decisório, e relógios/fases do snapshot respeitam o mesmo cutoff; isso é uma política proposta, não garantia atual. Dois reads sequenciais não são transação atômica. Se dados mudarem no intervalo, mostrar estado conflitante e recolher de novo somente por autorização/execução normal. Evidência privada opcional via history existente (criptografada, TTL, replay sem rede); não é evidência independente de aprovação só por estar armazenada.

Permissão mínima comum: restricted Stripe key read-only para objetos listados abaixo; header Stripe-Account só para connected account explicitamente aprovado, plataforma sem header para capabilities. Não inventamos nome de scope granular do Stripe; configurar permissões reais por objeto/endpoint e validar em gate posterior. Não solicitamos token, não consultamos contas. As projeções existentes foram inspecionadas no código, não executadas nesta rodada. Os campos adicionais abaixo são propostas, a validar contra a especificação Stripe fixada em providers/contracts/README.md e mocks antes de qualquer implementação.

## 5. REV-10/v1 — revisão de devolução versus disputa sobre a mesma cobrança (B, prioridade 1)

**Pergunta:** “Em quais cobranças uma disputa aberta e refunds já existentes exigem revisão conjunta antes de orientar outra devolução ou preparar a resposta?” Usuário: analista de pagamentos/chargebacks, financeiro; momento: fila diária e antes de indicar nova devolução. Alternativas: revisar comprovante de refund sucedido; revisar compromisso de refund ainda pendente; revisar possível sobreposição; tratar disputa na fila normal; abster. Erro grave: confundir refund sucedido com crédito bancário, liquidar duas vezes, ignorar prazo da disputa ou interpretar open como perda definitiva.

### 5.1 Coleta e projeção

| Fonte | Natureza / seleção | Campos existentes e lacunas |
| --- | --- | --- |
| stripe_dispute_loss_share · stripe/dispute_portfolio_review | Obrigatória; direct no modo corrente (tasks/stripe.mjs:192–252), GET /v1/disputes; selecionar por created, live, currency. | findings.answer.decisions[].dispute, at, amountMinor, result; coverage.*, current, cutoff. Coletor já lê id, created, currency, amount, status, livemode. Resultado open colapsa needs_response/under_review. Reter status nativo e charge no host (charge já lido por stripe_dispute_prior_warnings, tasks/stripe.mjs:253–288). Adaptar seleção para [start,end), não confundir cutoff inclusivo original com end exclusivo. |
| stripe_refund_reconciliation · stripe/ops_charge_refund_resolver | Obrigatória; direct refunds_only; stripe.mjs:54–129, GET /v1/charges/{id}, GET /v1/refunds?charge=... | findings.answer.coverage, capturedMinor, currency, confirmedMinor, pendingMinor, observedConfirmedMinor/observedPendingMinor, requiresActionIds, unknownIds, rows[].id/state/amountMinor. Host valida charge id, captured, amount_captured, status succeeded, currency, livemode, created; refunds id/charge/currency/created/status/amount. Reter charge nativo e lookup result; status e data da leitura. Refund status não comprova creditado em banco. |
| stripe_balance_first_difference · stripe/balance_fund_flow_reconciliation | Excluída da decisão primária. | Não há referência charge/refund em findings.answer.intervals ou entries públicas; nem prova de payout. Para liquidação/contabilidade, encaminhar REV-03/13. |
| Aprovação de refund, extrato bancário, evidência de disputa | Opcionais e separados. | Aprovação completa por charge (requests e capturedAt do modo híbrido) pode provar obrigação interna; comprovante bancário pode provar crédito. Sem ambos, não declarar obrigação restante, recebimento ou débito duplicado. Prazo evidence_details.due_by não está na projeção atual: não priorizar por deadline inventado; abrir disputa para verificar prazo real. |

Reutilizar um único list de disputes com união de projeções existentes em vez de chamar duas vezes e tentar juntar agregados. Permissões: ler disputes, charges, refunds no mesmo merchant account (scope explícito). Não usar Issuing. Máximo 15 disputes na coorte antes do filtro de moeda (cap conservador), 8 distinct charges abertas, 32 refunds por charge, 32 GETs totais; uma página inicial de disputes, até 16 GETs mínimos para 8 charges + páginas adicionais; não prometer que sempre caberá. Nenhuma criação de refund, update, submit evidence ou ação de risco.

### 5.2 Regra e contrato específico

Entrada policy: scope corrente, currency, seleção accountWide, maxDisputes=15,maxOpenCharges=8. Dados normalizados (casos.json): disputes[{id,charge,created,amountMinor,status}], charges[{id,created,capturedMinor,status,captured,refundsComplete,refunds:[{id,charge,amountMinor,state}]}]. Campos aliases e timestamps são sintéticos. Runtime futuro deve validar raw antes de projetar; os casos não são payload MCP atual. Uma dispute→uma charge, charge→0..N refunds; para o ranking v1 exatamente uma disputa aberta por charge. Mais de uma aberta no mesmo principal: inconclusive/multiple_open_disputes (não somar valores como se fossem disjuntos). Valores de captura/disputa positivos; status conhecido; open só needs_response/under_review, won/lost fora da fila; warning_* ou other não tratados como perda/disputa aberta comprovada e impedem declaração de completude se não classificados. Dispute.created seleciona coorte, charge.created e refund.created validam identidade cronológica; não restringir refunds à janela da dispute. Snapshot atual, cutoff=observedAt, nunca histórico via status corrente. Admissão de py_ para refunds existe, mas warnings atual projeta ch_; limitar composição a ch_ até teste específico de outros tipos.

Pseudocódigo (literal, inteiro):
```text
validar scope, lista disputes completa, IDs únicos, modos, moeda, timestamps
open = disputes com status needs_response ou under_review na coorte
se qualquer condição não classificada: abster
se open vazio: not_observed/no_open_dispute, ação monitor_no_open_dispute
   (sem inferir zero refunds globais)
para cada charge referida por open:
    confirmar captura succeeded, captured=true, C>0, D>0 e D<=C
    exigir lista inteira de refunds, sem duplicata, todos ligados à charge
    S = soma succeeded/confirmed; P = soma pending; A = soma requires_action
    failed e canceled = contagens/valores separados, não compromissos
    se estado unknown, S+P+A>C ou vínculo inconsistente: abster ranking
    L = max(0, S+D-C); U = min(S,D)
    T = max(0, S+P+A+D-C)
    # L..U: apenas limite de sobreposição nominal se as parcelas são subconjuntos do mesmo principal.
    # T: excesso hipotético de compromissos se pending e requires_action forem concluídos.
    se L>0: review_confirmed_overlap
    senão se T>0: review_pending_commitment
    senão se S+P+A>0: review_possible_overlap
    senão: standard_dispute_queue
ordenar needs_response antes de under_review; dentro de cada:
    ação por severidade acima, L desc, T desc, D desc, charge alias asc
empate econômico explícito; não esconder casos under_review ou sem prazo conhecido
```

Em report com várias cobranças, state=observed se existe fila de revisão, senão not_observed; action é a ação da primeira cobrança classificada que requer revisão, não a primeira fila normal (ordenação dentro da fila de revisão). Se fonte obrigatória de qualquer cobrança falha, não produzir ranking global; preservar linhas validadas sem action. Não somar S+D como dinheiro já pago: disputa aberta é contestação, não saída líquida; mesmo S e D podem se referir a partes diferentes. L/U matemáticos só valem na hipótese declarada de subconjuntos do mesmo principal nominal; não são saldo, receita, loss, pagamento duplicado ou direito a refund. T não é previsão. Sem nova aprovação, não inferir o que ainda deveria ser devolvido.

Métricas por cobrança: captureMinor, refundSucceededMinor, refundPendingMinor, refundRequiresActionMinor, failedRefundMinor, canceledRefundMinor, disputeOpenMinor, nominalOverlapLowerMinor, nominalOverlapUpperMinor, hypotheticalCommitmentExcessMinor, rawDisputeStatus, action. Totais opcionais somente por categoria e charges distintas (nunca somar categorias em net). Evidência mínima: list receipt disputes, du→ch, charge.captured/amount_captured/status, cada refund id/charge/status/amount, horários e coverage; L/U/T recomputáveis a partir destes registros. Rival: a disputa pode cobrir parcela não reembolsada; L=0 permite essa hipótese, e mesmo L>0 não identifica efetivo pagamento duplicado. Prova de refund apropriado à disputa e registro de débito/reversão (não disponíveis aqui) podem resolver.

Exemplo: C=10.000, S=7.000, D=6.000 → L=3.000, U=6.000. P/A=0. Caso inverso C=10.000, S=P=A=0, D=6.000 → L=U=T=0; fila normal de disputa, sem sinal de colisão. Refund failed sozinho não muda isso. Gap: página de refund ausente → inconclusive, mesmo S observado já grande. Caso adicional C=10.000, S=0, P=4.000, D=7.000 → L=0, T=1.000, revisão de compromisso pendente, não perda. Só mostrar valor condicional em minor/currency.

Fluxo manual: listar disputes, copiar charge IDs, abrir cobranças, paginar refunds e separar status, reconciliar valores e escolher fila; uma planilha sem a chave pode misturar contas ou contar failed. Retirar dispute elimina a colisão; retirar refunds elimina a contraprova; retirar captura elimina limites do principal; portanto as três leituras são necessárias. Opcionais não mudam a triagem primária. Comparação cega: mesmo batch de 1–8 charges/15 disputes, manual/raw recebe todas as páginas, candidato recebe a projeção, mesma política e pergunta; chave cega de ação por charge e intervalos L/U/T. Medir erros de recomendar nova devolução, perda/débito falsos e tratar parcial como zero.

## 6. REV-01/v1 — onde revisar deterioração real após a mistura e quem ainda precisa de investigação (B, prioridade 2)

Operador: on-call de checkout ou especialista de adquirência; durante aumento de recusas, antes de abrir investigação massiva ou atribuir perda. Separar duas decisões encadeadas: (1) tela de deterioração de rede padronizada; (2) dentro das bandeiras sinalizadas, quais intents selecionadas ainda possuem falha sem recuperação corrente. A segunda usa uma coorte completa e limitada, não uma intenção exemplificativa. Pode orientar monitoramento de rede mesmo se a fila residual estiver vazia. Não prescrever reconfiguração de adquirente, retry, 3DS ou conversão.

### 6.1 Fontes e escopo

| Fonte | Natureza | Campos e limites |
| --- | --- | --- |
| stripe_card_decline_mix · stripe/authorization_pattern_analysis | Obrigatória etapa 1, direct; GET /v1/charges com created[gte]/[lt], accountWide; tasks/stripe.mjs:71–128. | findings.answer.groups, baseline/recent, recentAtBaselineWeights, commonBrands, excludedCurrency, excludedDecisionOrBrand. Raw id, brand, network_status, created, currency, livemode já selecionados. B: reter charge ID, payment_intent, status e exclusões por janela, sem publicar IDs. Até 500 charges; unknowns não entram no denominador de rede; denominador de cobertura por janela é novo. |
| stripe_order_recovery · stripe/payment_failure_triage | Obrigatória se etapa 1 sinaliza bandeira; direct; stripe.mjs:159–232. | GET /v1/payment_intents/{id}, GET /v1/charges?payment_intent=...; findings.answer.coverage, recovered, failedOnly, pendingAttempts, inconclusive, orders[].order/outcome/failed/succeeded/pending, commercial, intentCount. Raw charge.id, payment_intent, created, status e intent.id/created/mode. 15 intents/64 charges total; ch_ apenas, vínculo exato. Reusar validação e classificador; para fila desta query reter sequência e verificar sucesso estritamente após a última recusa sinalizada; não confundir com qualquer recuperação antiga. |
| stripe_payment_action_progress · stripe/payment_3ds_diagnosis | Opcional após classificação, para uma charge explicitamente selecionada (REV-02). | findings.answer.latestAttempt, currentStatus, milestones[].source/at/stage, returnEvidence, chronologyConflict; GET charge/intent/Events em janela <30d; até 64 eventos. UI opened/returned exige evidência local, latest_charge precisa corresponder. Não inferir abandono a partir de ausência de log. |
| investigate_payment_failure / Sentry / Cloudflare | Não obrigatórias, complemento já existente. | findings.review.kind=failure_overlap, unit, alsoOutside/outsideOnly/unknownOverlap; Sentry verified event, Cloudflare coverage intervals. Se a hipótese é infra, usar relação temporal com escopo de serviço confirmado; não afirmar causa de recusa. Sem estes apoios, hipótese infra não testada. |

API-only no recorte de conta explicitamente autorizado, sem extratos. Não reusar config de customer para misturar com estatística accountWide; se quiser customer-only, nova adaptação e prova de escopo, não fallback. Selecionar duas janelas adjacentes completas de Charges pela criação, igual duração, moeda/mode/conta. Follow-up: **não comparar taxas históricas de recuperação entre janelas** com status atual; fazer fila no mesmo cutoff corrente e exigir idade mínima H para cada recusa recente (por exemplo 300s, policy host). observedAt >= end+H; mesma política para todos; reportar idade, não prometer recuperação em H exatamente. Para estimar recuperação por coorte em H igual, necessitar estados datados (backlog C). Unidade comercial intent (não purchase); opcional orderLinks independente para outro produto/consulta, nunca deduzir por customer/amount. A lista de todas as intents sinalizadas deve caber em 15 e as respectivas charges em 64, orçamento composto 32 GETs (500 charges podem usar 10 páginas + 30 GETs mínimos para 15 intents, portanto 15 é teto de registros, não capacidade garantida). Se não couber, resultado da tela permanece auditável, action da fila null; não selecionar “top 15” e chamar de população.

### 6.2 Algoritmo e contrato

Policy explícita (defaults propostos, não estatística inferencial): minimumAttemptsPerBrand=20 em cada janela; minimumKnownCoverageBps=9000; thresholdBps=500; minimumRecentExcess=1; maturitySeconds=300. A taxa ajustada não prova causalidade nem significância. Guardrails recusam marca nova/ausente para veredito completo, denominador zero, grupo pequeno, coverage insuficiente. Excluídos não devem desaparecer. Caso de controle 20/80 passa min. Excesso pode ser fracionário; preservar racional.

```text
para cada janela: filtrar currency; validar account/live e IDs;
   classificar decisões de rede conhecidas em marcas reconhecidas;
   knownCoverage = conhecidos / todos os Charges da moeda (por janela)
para cada marca g comum:
   b_g=dB/nB; r_g=dR/nR
   deltaBps=10000*(r_g-b_g)
   excessRecent = dR - nR*b_g
   flagged = deltaBps>=thresholdBps E excessRecent>=minimumRecentExcess
recentAtBaselineWeights = Σ(nB_g * r_g)/ΣnB_g
se falha de comparabilidade: inconclusive
se nenhuma flagged: not_observed/no_within_brand_signal, ação monitor_mix
# se flagged:
   tela: marcas sinalizadas, excesso e taxa padronizada;
   formar conjunto de todas as recusas recentes de marcas flagged;
   cada charge deve possuir intent; resolver conjunto distinto no host
   validar todos os joins e lista de attempts por intent no mesmo cutoff
   nenhuma tentativa de rede fora da população pode ser imputada
   se intent aparece em duas marcas flagged: atribuição ambígua; abster ranking
   para cada intent:
      L = último created entre as recusas recentes flagged
      success posterior estrito a L e sem pending/estado contraditório => recovered
      nenhum success posterior, falhas coerentes e nenhuma pending => failed_only
      empate no segundo, pending, success seguido de falha contraditória => unresolved
   se unresolved: inconclusive para ranking final, mostrar contagens
   se failed_only>0: review_unrecovered (marcas por intents failed_only desc,
        excessRecent desc, marca asc; mostrar empates)
   se todas recovered: monitor_network (não apagar deterioração de rede)
```

Output específico: screen={baselineRate,recentRate,adjustedRate,commonCoverage,brands:[brand,nB,dB,nR,dR,deltaBps,excessRecent,flagged]}, queue={unit:"payment_intent",cutoff,maturitySeconds,selectedIntents,recovered,failedOnly,unresolved,byBrand,rows:[intent,brand,flaggedChargeAliases,lastDecline,successAfter,ageSeconds,outcome]}; if no queue, null e razão; screenAction=review_network_brand para marcas sinalizadas, com flaggedBrands listadas, ou monitor_mix quando nenhuma. screenAction é uma triagem condicional, não substitui action final. raw status succeeded não prova captura, e não há revenueRecoverable. Os casos usam grupos agregados apenas como projeção sintética mínima; nos casos de fila também fornecem todos os IDs de recusas flagged e o conjunto de attempts por intent. Contrato público atual não aceita essas entradas.

Contraprova: a taxa bruta aumenta com mix, mas nenhuma marca piora → monitor_mix. Outra: A piora como no controle 2, ambas as intents sinalizadas se recuperam → monitor_network em vez de fila de falhas pendentes; não se conclui que a piora foi inofensiva. Se uma única intent se recuperou e outra não foi lida, final inconclusive, screen continua “A” com escopo. Se perda de dados afetar a seleção de marcas, nem screen pode ser classificada. Se duas marcas por intent, não contar intent duas vezes. Rival infra/3DS: Sentry/Cloudflare e Events são verificações opcionais posteriores; sem app logs, abrir checkout trace, não dizer que cliente não voltou.

Exemplo humano: “A taxa foi de 5% a 22%; com o mix anterior, 13%. A piorou 10 pp, B não piorou. Das duas intents ligadas às recusas sinalizadas em A, uma se recuperou e uma segue sem sucesso registrado ao cutoff. Revise a segunda primeiro; isso não é USD perdido nem prova defeito de autenticação.” Evidências: groups[].baseline/recent, Charge.outcome/network_status+created, joins payment_intent e charge status/created, coverage. Sem fonte de recuperação, apenas primeira frase/triagem e abstenção final. Remover mix induz revisar B pelo volume; remover recuperação induz abrir casos já recuperados. Manual: exportar/consultar charges, pivot de marcas, contrafactual de pesos, juntar cada intent e paginar tentativas; especialista precisa tratar relógio/status/mode. Comparação cega deve incluir Simpson, mistura de intents/brands, limites e empate temporal, medir erro de atribuição e contagem, não só tokens.

## 7. REV-06/v1 — encaminhar divergências de migração: cobrança regular ou entitlement Stripe? (B, prioridade 3)

Usuário: billing engineer, suporte B2B, product ops, após um lote de mudança de preço. Escolha: encaminhar ao time de billing, entitlement/provisionamento Stripe, ambos, ou investigar fora de Stripe se ambos os sinais estiverem conformes. Não declarar qual explica um relato de acesso na aplicação; isso exige dado C. A expectativa de migração é independente e indispensável: não derivar expected price/qty a partir da linha que vamos validar.

### 7.1 Fontes

| Fonte | Natureza e campos | Adaptação |
| --- | --- | --- |
| stripe_first_regular_price · stripe/price_migration_verifier | Obrigatória, hybrid API + plano do host; tasks/stripe.mjs:489–590. GET /v1/invoices?subscription, /v1/invoices/{id}/lines. findings.answer.items[].item,at,candidates,expectedMinor,observedPrice,differenceMinor,result; excluded[].reason, scan.complete/through. Raw invoice.parent.subscription_details.subscription, status/status_transitions.finalized_at, line.id/invoice/currency/subtotal, parent.subscription_item_details.{subscription,subscription_item,proration}, pricing.price_details.price. | Reter referência item/sub/invoice/line no host; limite 24 invoices por subscription, 96 linhas total no composto; não usar scan incompleto. Sem proration, impostos, descontos, tier/metered ou decimal; plano fixed unitMinor*quantity. Invoices draft/void não selecionáveis. ResumeInvoices só leitura futura com cutoff congelado, não mascarar incomplete. |
| stripe_entitlement_gaps · stripe/entitlement_rollout_verifier | Obrigatória direct, stripe.mjs:425–510. GET /v1/prices/{price}; /v1/products/{product}/features; /v1/subscriptions?price&customer&status=active; /v1/entitlements/active_entitlements?customer. findings.answer.status,issues,recipients[].recipient/subscriptionIds/result/reason,eligible,comparable,confirmedAbsent,unknown. | Verificar preço→produto→feature ID exato, sub.customer, items.data[0].id, price.id, product e sub.id; preservar vínculo nativo entre invoice item e subscription ativa alvo. 14 customers, 64 single-item subscriptions, até 100 features/entitlements; reduzir piloto para 4 recipients e 4 subscriptions, 1 item cada. |
| Manifesto independente | Obrigatório host local (config, não extrato financeiro). | expected customer/sub/item, targetPrice/unitMinor/quantity/changeAt, expectedEntitlementAt (inclui rollout/billing-cycle policy), featureId. Não inferir horário/quantidade/grant do resultado observado. |
| Relato/telemetria de acesso no app | Opcional, independente. | Identidade app→customer autorizada, feature e instante. Sem ele, “Stripe conforme” não é app saudável. Sentry/Supabase atuais não projetam direito de acesso nem ledger do produto. Sem permissão, não consultar tabelas. |

Permissões: read invoices, invoice lines, subscriptions, prices, products/product features e active entitlements. Host explicitamente seleciona price/feature e os clientes do manifesto. Max 4 subscriptions/4 customers, 1 item por subscription, até 24 invoices cada, 96 linhas agregadas, 32 GETs/60s compostos. Entitlements podem ser lidos uma vez por cliente, produto/feature uma vez; não alargar para toda a base. Pode exigir lotes menores. Snapshot atual; expectedEntitlementAt <= observedAt para comparar. Nunca dizer que ausência atual existia no momento do primeiro billing; os dois relógios são diferentes. Uma assinatura fora de target ativo fica unknown/ineligible, não absent.

### 7.2 Regra

Entrada: manifest[{customer,subscription,item,changeAt,targetPrice,unitMinor,quantity,feature,expectedEntitlementAt}], rows de invoice finalizadas e line regular/adjustment, activeSub e entitlement evidence. Exigir única subscription/item ativa no preço alvo e customer/feature match; várias subscriptions no mesmo cliente não autorizam atribuir entitlement a uma assinatura diferente; v1 exige um único item alvo e um vínculo inequívoco por destinatário, demais grants explicitamente não usados para negar ausência. Usar primeiro regular por item com finalized_at >= changeAt e <= observedAt; empate temporal e unknown type antes/igual invalidam escolha. Não incluir proration, later ou before. expected=unitMinor*quantity; difference=observedSubtotal−expected (subtotal antes de taxes/discounts, não invoice total nem pago). wrong_price mesmo se difference=0. Para entitlement, só comparar depois do prazo de elegibilidade explicitado pelo manifesto e com mapping e páginas completas. A ausência Stripe é contraditada por feature present; status de pagamento ou app access não inferidos.

```text
para cada vínculo do manifesto:
  verificar scope e identidade ativa no target
  se scan incompleto ou primeira regular missing/ambiguous/unknown_price: abster
  B = primeira.price != target OU primeira.subtotal != unitMinor*qty
  se observedAt < expectedEntitlementAt ou lookup incompleto: abster
  E = feature alvo não aparece na lista completa de active entitlements
  B && E => review_billing_and_entitlement
  B && !E => review_billing
  !B && E => review_entitlement
  !B && !E => verify_outside_stripe
ranking: ambos primeiro, depois billing (abs subtotal diff desc), entitlement,
  fora Stripe; empate por alias, sem comparar diferença subtotal com perda
```

Se qualquer vínculo obrigatório inconclusivo, não produzir ranking do lote; reter linhas completas como evidência parcial. Inconclusive não apaga fato observado isoladamente. Output rows: customer,subscription,item,line,finalizedAt,expectedMinor,observedSubtotalMinor,differenceMinor,priceMatch,entitlementState,entitlementObservedAt,expectedEntitlementAt,action. Para lote, observed se alguma discrepância; not_observed se todos comparáveis e conformes (action=verify_outside_stripe). No eligible: inconclusive/no_eligible. IDs do output atual usam namespaces/prefixos diferentes; join é interno em native keys, não igualdade textual de hashes. Rival: first invoice pode conter ajuste legítimo ou preço variável, ou feature ainda em rollout. Excluir proration/late, restringir plano fixo, checar prazo independente e grant atual. Mudança de preço não prova causa da ausência. Extrato não necessário, não substitui plano.

Exemplo: “O primeiro subtotal regular foi USD 20, como previsto, mas o entitlement F não consta na lista completa do cliente elegível após o prazo de rollout. Encaminhe para provisionamento Stripe. Isso não demonstra falha de login nem que a feature estava ausente na data da fatura.” Inverso: subtotal 18 vs 20, feature presente → billing. Lacuna: timeout na lista de entitlements → não escolher entre ambos; mostrar divergência billing isolada se conhecida. Manual: comparar manifesto, abrir subscription e invoices, localizar primeira regular e excluir ajustes; verificar product feature e entitlement por customer; sem join correto, pode usar outro item. Ambas as fontes mudam a ação (teste de ablação em casos.json); app logs opcionais só ajudam hipótese fora de Stripe. Comparação cega por item, incluir mesma hora/duas linhas, proration, missing, rollout ainda dentro do prazo, customer diferente. Medir roteamento errado, falsa cobrança paga e falsa falta de acesso.

## 8. REV-04/v1 — a fila de revisão de avisos Radar deve priorizar valor perdido ou outro segmento? (B, prioridade 4)

Usuário: risk operations e financeiro, revisão semanal/mensal de processo de tratamento de early warnings em uma coorte madura de disputes. Decisão: auditar fluxo de review de avisos com lead suficiente, ou não priorizá-lo apenas porque tem volume; olhar segmento sem aviso/lead suficiente. Não recomenda reembolso preventivo, mudança de regra antifraude, contestar/aceitar disputa ou classificar fraude. Só mede perdas em disputas decididas observadas no Stripe.

### 8.1 Fontes

- Obrigatórias e direct atuais: stripe_dispute_loss_share (stripe/dispute_portfolio_review, tasks/stripe.mjs:192–252) lê GET /v1/disputes (id,currency,created,amount,status,livemode), findings.answer.decisions[].dispute/amountMinor/result/at, coverage.decided/open/noHistory/conflict/other, lostMinor/wonMinor/decidedMinor/lossShare. stripe_dispute_prior_warnings (stripe/fraud_coverage_gap_analysis, :253–288) lê a mesma disputa com charge id e GET /v1/radar/early_fraud_warnings?charge=...; findings.answer.disputes[].dispute/opened/firstPrior/leadSeconds/before/simultaneous/after, minimumReviewSeconds/withSufficientLead. warning.id,charge,created,livemode checados. B: uma lista comum de disputes na coorte [start,end) com cutoffs iguais; união de campos e retenção de native ID, sem chamar listas independentes e inferir que são as mesmas. Match exato dispute ID (1:1 outcome, 1:N warnings por charge); warning pode ligar múltiplas disputes no mesmo charge, contar cada dispute uma vez, se houver mais de uma disputa por charge, limitar inferência a valor por dispute, não principal de charge.
- Atual ou histórico: current status no snapshot comum. Para passado, stripeEvents ou revisions (até 500 eventos/revisões, Events <30d) são outras modalidades, não usar current amount para cutoff anterior; v1 deliberadamente corrente sobre coorte histórica de criação e madura. Se status mudou durante coleta, incompleto. Dated revisions fora do v1.
- Permissões de leitura: disputes e Radar early fraud warnings, mesmo escopo merchant account e modo. Máximo 15 disputes (antes de currency filter), 32 warnings por distinct charge, 32 GETs totais; com 15 charges, ao menos 16 GETs para uma página por charge. Se has_more/overflow, abster; sem fallback. Opcional: logs de review do time para verificar se aviso foi visto ou ação tomada (não existe no contrato). Sem eles, a investigação identifica oportunidade de auditoria, nunca prevenção ou perda recuperável. Refund/balance não entra: a métrica é valor de decisão da disputa, não débito líquido ou crédito.

### 8.2 Regra

Policy host: leadSeconds=600 (operacional, não limiar de prevenção); minimumDecidedPerGroup=3; concentrationGapBps=2000; minLostMinor=100 (valor sintético; escolher explicitamente por moeda e negócio antes de produção). Coorte criada em [start,end), mesma moeda/mode/conta, observedAt posterior. Para recomendação de foco, exigir todos os selecionados com resultado won/lost, valor positivo, warnings completos; abertas e other/no_history/conflict bloqueiam recomendação, mesmo que perdas decididas possam ser mostradas. Assim evita censura de desfecho por coorte não madura; não usar seleção que só contém perdas. Sem ambos grupos ou denominador, abster. Aviso estritamente anterior à abertura e lead >= threshold classifica suficiente; simultâneo e posterior não. earliest prior determina lead, retenha contagens late/none. Só o earliest de cada disputa, não multiplicar pelo número de warnings.

```text
join = uma linha por disputa com outcome atual e earliest warning da mesma charge
W = lead estritamente anterior e >= leadSeconds
N = sem lead suficiente (none, late, simultaneous, after separados)
exigir todos decided e cobertura completa; nW,nN >= min
Lw = Σ amount lost em W; Ln = Σ amount lost em N; L=Lw+Ln
Vw = Σ amount won/lost W; Vn idem N
se L=0: not_observed/no_observed_loss, ação monitor_no_loss
sCount = nW/(nW+nN); sLoss=Lw/L
gapBps = 10000*(sLoss-sCount)
se L>=minLostMinor e gapBps>=concentrationGapBps:
    review_warning_workflow
senão: review_other_segment (não priorizar warning por volume apenas;
        se L<minLostMinor, monitor_low_materiality)
```

Saída: group counts, decidedValue, lostValue, lossRateWithinValue=Lw/Vw e Ln/Vn (denominador explícito), shareOfAllDisputesWithLead, shareOfLostValueWithLead, gapBps; rows dispute,charge,opened,firstPrior,leadSeconds,warningCategory,amountMinor,result, evidence. Valores won/lost não são receita; se warning compartilhado, não declarar soma como valor de charge; não extrapolar da amostra. Contagens de currency excluded, unknown, open. Se current amount não verificável, não preencher com charge amount. Se lista de warnings vazia completa, “sem aviso observado”, não “sem fraude”. Rival: avisos podem se concentrar em disputas maiores, mercado diferente, ou terem sido revisados corretamente; estratificar por valor/razão/canal requer dados adicionais, não causalidade. Um resultado negativo não elimina a utilidade de Radar.

Exemplo sintético: 3 de 6 disputes tinham lead suficiente; USD 9 de USD 10 de valor perdido está no grupo (90% contra 50% dos casos, gap 40 pp). Revisar a rotina de avisos de maior valor; não afirmar USD 9 recuperáveis. Inverso: grupo tem USD 1 de USD 10 (10% contra 50%); revisar outro segmento. Lacuna: warning lookup negado ou disputa ainda aberta → abstenção global, sem tratar ausência como zero. Manual: cruzar lista de disputes e warnings por charge, calcular lead, selecionar apenas outcomes comparáveis, agregar valores e contar disputas, revisar concentração e contraprova. Remover warning perde alvo de processo; remover portfolio confunde volume com impacto. Comparação cega mede escolha de fila, cálculo de ambos denominadores, duplicatas, lead igual a 600, simultaneous, outcomes abertos e inferência indevida de prevenção.

## 9. Backlog C com critérios de destravamento

- REV-03: não cruzar stripe_balance_first_difference (net payments, checkpoints available+pending, intervalo (abertura,fechamento]) com refunds current por coincidência. A hipótese de boundaryHypotheses já existe e é alternativa, não correção. Precisaríamos de vínculo de cada balance_transaction.source a refund/capture, base contábil, evidência de timing e aprovação independente, distinguir refund pending de settlement. Primeiro qualificar dados e reproduzir ledger com +5/−5 que fecha. Não impor extrato: API para ledger e history; extrato opcional quando se pergunta sobre banco.
- REV-07: usar priceHistory do stripe/cancellation_spike_analysis somente com histórico completo dos intervalos e cobertura do denominador, preço efetivo da assinatura no início, distinguir expirations/canceled, scheduled não encerra membership. Eventos recentes podem ser uma futura projeção, não reconstrução de toda migração; mais de 128 rows excede limite atual. Requer comparação de coortes e controle de mudança de mix; C.
- REV-09: uma solução futuro “gross capture change vs refund change no mesmo cohort com igual maturação” exige todos os vínculos e estados datados até H; refund_succeeded atual pode ter ocorrido muito depois e não há timestamp de captura efetiva no agregado billing.stripe. Não usar amount_captured por criação como capture date nem charges sem captura como perda. Disputas/fees/payout/revenue recognition são medidas separadas; não calcular net sales em cima deste recorte.
- REV-11: capability.currently_due compartilhado e earliest deadline já aparecem em stripe_requirement_deadlines; status/requested é lido mas não basta para prever suspensão. Precisar mapear capability e fluxo Connect (direct/destination/separate charges), conta e volume em moeda/mode iguais, verificar o que uma restrição realmente afeta; faturamento anterior é escala observada, não receita em risco garantida. Não ampliar acesso plataforma automaticamente.
- REV-12: reutilizar payment_failure_triage e invoice lines quando possível, mas faltam timeline invoice status, valor vencido, tentativas ligadas e próxima tentativa autorizada, sinal de cancelamento voluntário e contrato de order/customer. Sem isso, não ranquear “MRR recuperável”. 
- REV-13: saldo disponível+pending e balance_type payments não é payout; qualificar payout list/transactions e vínculos, calendários e estado bancário opcional. 
- REV-14: orderLinks já permite agrupar recuperação, não captura duplicada. Obter todas as intents de pedido via ledger autorizado e capturas efetivas, idempotência e natureza parcial/múltipla; não parear mesmo cliente/valor. Sem isto, manter backlog C.

## 10. Experimento, casos e gates (nenhum executado no produto nesta rodada)

Arquivo casos.json é versão 1, lane REV, synthetic=true, inputs normalizados autocontidos com chaves estáveis e expected literal independente do algoritmo de produção. Contém controle e pares conclusão/contraprova/lacuna para cada candidata, além de distinções (casos de transporte e escopo). Não é fixture de tools/call atual. reason explica a expectativa; os campos expected.metrics/rows representam projeção mínima, não todos os campos obrigatórios de futuro schema. No gate de implementação, congelar inputs/expected antes de escrever o classificador; elaborar mock provider pages a partir dos registros completos, validar paginação e scopes de verdade. Para controles agregados, expandir sinteticamente n tentativas com IDs únicos (network brand A→visa, B→mastercard ou outra marca reconhecida); as duas janelas não compartilham Charge IDs. Para as filas os casos contêm as recusas flagged vinculadas, sem transformar amostra em população. 
   
Protocolo cego pré-registrado (proposto):
1. Congelar datasets pequenos e de escala dentro do orçamento, oráculo literal escrito por revisor independente, sem acesso ao resultado do candidato; ao menos 10 pares/candidata após fixtures mínimas, incluir cenários reais sintéticos com mistura de casos, ambiguidades e adversariais. Mesmos dados, mesmos selectors, mesma moeda, mesmas páginas e mesmos cutoffs para A/B.
2. Braço manual: especialista ou agente com raw MCP e referências de APIs, todos os registros autorizados; braço composto: mesmo perfil/modelo, mesmo tempo/tokens/limites de resposta, sem receber oráculo. Alternar ordem, sessões frescas, sem treino nos casos, duas versões de modelo apenas se repetidas em ambos os braços. Medir manual humano separadamente, não misturar tempo de humano e LLM. Nenhum braço recebe agregados pré-computados que só um deveria calcular, salvo o produto explícito sob teste.
3. Medir desde escolha/configuração e coleta até decisão: minutos de preparo/operador, requisições API incluindo páginas e tentativas, chamadas MCP, latência p50/p95 (coleta, setup, inferência separadas), input+output tokens totais incluindo tool output, custo se conhecido, cobertura e recusas. Accuracy de action+reason+unidade+IDs+impacto e contraprova; taxa de abstenção correta e incorreta; erros de alto impacto (perda inventada, refund duplicado, falso entitlement/app access, recomendação com escopo/coverage inválidos). Não confundir ausência de token bill com latência/custo zero.
4. Reportar cada caso e hashes, e comparar ablação: REV-10 sem captura/refunds; REV-01 sem mix/recovery; REV-06 sem cada eixo; REV-04 sem warnings/valor. Exigir que a ação seja de fato diferente em pelo menos um par. Casos com dados incompletos devem manter null/abstenção; sem melhoria material vs raw/manual, não promover. Gate proposto: 100% nos oráculos determinísticos e zero erros críticos em todos os controles adversariais, nenhuma regressão nos 108 diagnósticos/seis investigações, revisão independente, ganho de trabalho manual demonstrado, sem exigir número arbitrário de queries ou promessa de tokens. Medir resultados, intervalos e denominadores; não inventar threshold de produtividade sem medir base. 
5. Implementação futura apenas depois de seleção e revisão: schemas estritos, mocks GET/cursores/mode/identity/late state, snapshot canonical size, replay/refresh, testes de abstenção, invalid args, duplicate, pagination, rate limit, timeout, stale e conflict, CLI/official MCP SDK smoke e CI Linux; manter fingerprints RC salvo adição opt-in aprovada. Ler docs/tool-standard.md, docs/qualification-workflow.md e gate map. Não atualizar golden só para ficar verde. Live qualification é etapa distinta com sandbox autorizado; não solicitar contas nesta descoberta.

Referência metodológica: benchmarks/decisions/README.md relata 13/15 em ambos os caminhos iniciais (HuGR +18% tokens) e 5/5 vs 3/5 nos cinco follow-ups maiores (HuGR −35% tokens), exploração sintética com um modelo e aquisição excluída. Não transferir esses números para REV. A nova comparação inclui preparação e coleta porque a automação real depende disso.

### 10.1 Recibo desta rodada

Verificado: briefing fixado e anexos A/B/C lidos; nomes/IDs dos 108 conferidos entre catálogo e revisão; campos/seletores/limites e classes de fonte conferidos nos arquivos listados abaixo; controle aritmético 5%/20%/5% e 5%/22%/13% recalculado; casos escritos com JSON parseável e checagens aritméticas independentes dos cenários centrais. O que foi projetado: as quatro regras e seus contratos, união de projeções, budgets compostos, políticas de threshold/freshness e todos os testes futuros. Não verificado: execução real de runtime, mock adapters novos, testes CI, performance, utilidade, autenticação/Stripe API live, permissões reais, capacidade de atendimento em escala. Não usar este documento como certificado de prontidão.

### 10.2 Fontes rastreáveis (base fixa)

Todos os caminhos abaixo relativos ao repositório no commit [92ed4784](https://github.com/gustavomhss/hugr_mcp/tree/92ed4784258da7f15e04cbde9569e37b95de4536), cujo pai é a base do briefing. Links não apontam para main mutável. Linhas citadas correspondem a essa leitura; nomes/prefixos são dos contratos 1.1.0, não do launcher offline v0.1.

- [Briefing integral e anexos](https://github.com/gustavomhss/hugr_mcp/blob/92ed4784258da7f15e04cbde9569e37b95de4536/docs/smart-queries/01-revenue/README.md); [AGENTS](https://github.com/gustavomhss/hugr_mcp/blob/92ed4784258da7f15e04cbde9569e37b95de4536/AGENTS.md), README.md, docs/architecture.md, docs/roadmap.md, docs/tool-standard.md, docs/foundation-gates.md.
- [Catálogo operacional](https://github.com/gustavomhss/hugr_mcp/blob/92ed4784258da7f15e04cbde9569e37b95de4536/catalog/rc-contract.json); [inventário](https://github.com/gustavomhss/hugr_mcp/blob/92ed4784258da7f15e04cbde9569e37b95de4536/catalog/inventory.json); docs/public-contract.md.
- [Stripe adaptadores de 38 analisadores](https://github.com/gustavomhss/hugr_mcp/blob/92ed4784258da7f15e04cbde9569e37b95de4536/packages/runtime/providers/stripe.mjs); [tarefas Stripe](https://github.com/gustavomhss/hugr_mcp/blob/92ed4784258da7f15e04cbde9569e37b95de4536/packages/runtime/providers/tasks/stripe.mjs); providers/stripe.md, providers/tasks/stripe.md, providers/tasks/index.mjs; [contratos revisados](https://github.com/gustavomhss/hugr_mcp/blob/92ed4784258da7f15e04cbde9569e37b95de4536/packages/runtime/providers/contracts/README.md) e billing.json (inclui referências oficiais e status de revisão); referência Stripe OpenAPI pin bcfd59f49dcac84a84d63d304c62793dff6e5916 indicada no projeto, não certificação de novos campos.
- [Billing](https://github.com/gustavomhss/hugr_mcp/blob/92ed4784258da7f15e04cbde9569e37b95de4536/packages/runtime/providers/investigation-billing.mjs), [13 sinais](https://github.com/gustavomhss/hugr_mcp/blob/92ed4784258da7f15e04cbde9569e37b95de4536/packages/runtime/providers/investigation-signals.mjs), providers/investigation-review.mjs, providers/investigations.mjs, docs/investigations.md (Anexo A); providers/transport.mjs, docs/public-contract.md.
- [Estudo de decisões](https://github.com/gustavomhss/hugr_mcp/blob/92ed4784258da7f15e04cbde9569e37b95de4536/benchmarks/decisions/README.md). Os exemplos dos anexos são individuais e sintéticos. Nenhum número desta entrega vem de conta de cliente.
