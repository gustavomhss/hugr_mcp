# REV — Propostas de Smart Queries · descoberta e especificação

> **Registro histórico congelado (R3).** O texto e as expectativas abaixo descrevem a fase de descoberta, não o estado atual da entrega. As quatro candidatas foram implementadas e integradas no [PR #91](https://github.com/gustavomhss/hugr_mcp/pull/91). Consulte [IMPLEMENTATION.md](IMPLEMENTATION.md) para os nomes MCP, o orçamento efetivo (inclui a identificação da conta), testes e estado de qualificação. A revisão independente, medição de utilidade e validação live continuam não realizadas; isso não significa que a implementação esteja pendente.

**Decisão mais valiosa:** identificar qual disputa exige atenção primeiro pelo prazo real e quais registros de refund podem informar a resposta — sem confundir devolução, contestação, débito, recuperação ou evidência já submetida. **REV-10**, reformulada após revisão adversarial.

> **Revise D1 primeiro:** o prazo Stripe termina em 10 minutos. A cobrança C1 foi de USD 100 e há USD 70 em reembolsos reportados como concluídos pelo Stripe. A disputa é de USD 60; confira a alegação do cliente e reúna o registro do refund. Nenhuma evidência foi reportada como submetida. Não há prova de débito duplicado, crédito bancário ou defesa suficiente. Não envie resposta nem emita reembolso automaticamente.

Exemplo sintético (menos de 90 palavras, não resultado de conta). Base de leitura: briefing 92ed4784258da7f15e04cbde9569e37b95de4536; pai fa9ce637cb6c6302f384211a6dc7214c5e24b0a9; referência hugr-mcp 1.1.0. Somente especificação. Nenhum ID REV é nome registrado. Não alteramos runtime, catálogo, CLI, seis investigações, contratos públicos ou limites estáveis. Revisão R3 qualifica documentalmente a R2 (2b22304c3a02e7303b6631ed6c8cf235bee587fd), com checagem do OpenAPI fixado; avaliação independente de utilidade e implementação continuam pendentes.

## 1. Decisão editorial e tese de produto

O valor do produto não é saber consultar Stripe. É evitar que um operador tome a ação errada a partir de sinais verdadeiros, porém incompletos. Uma taxa de recusa pode piorar sem deterioração dentro da bandeira; um saldo pode fechar sem conciliação por intervalo; um refund sucedido não confirma crédito bancário; um entitlement ausente não prova bloqueio de acesso na aplicação. Nenhuma dessas distinções pode ser terceirizada ao texto persuasivo do modelo.

**Quatro candidatas avançam à revisão de especificação**, todas B (adaptação de projeções/coletores já existentes, ainda não qualificadas). Nenhuma merece A: os agregados públicos atuais não são suficientes para realizar as quatro composições completas com escopo e chaves garantidos. Não confundir fontes existentes com composição implementada. Se o trabalho de coleta ou os testes mostrarem inviabilidade, a candidata volta para C; não ampliar limites ou pedir extratos por conveniência. As outras sementes são absorvidas, adiadas ou descartadas.

### 1.1 Ranking das selecionadas

Rubrica editorial, não medição. Escalas de 1 a 5 (5 melhor para impacto da decisão, frequência plausível, custo de errar, trabalho manual removido e disponibilidade; 5 significa maior preparação no último critério). Ordem por impacto/custo de erro primeiro; depois frequência, trabalho, disponibilidade e menor preparo. A frequência depende da empresa e não foi estimada a partir de telemetria. Esforço em dias não foi inventado.

| Ordem | ID · decisão | Impacto | Frequência | Custo do erro | Trabalho removido | Dados | Preparo | Motivo |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| 1 | REV-10 · prazo e evidências de disputa/refund | 5 | 4 | 5 | 5 | 4 | 1 | Evita perder prazo e confundir o registro de refund com evidência financeira suficiente; mesma charge; API corrente. |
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
| REV-10 | Avançar B (nova) | Fila de resposta por prazo real e registros de refund da mesma charge, separando concluído, pendente, falha relacionada à disputa e evidência reportada. Não estimar sobreposição financeira a partir dos montantes. | Disputes com charge/status/amount e evidence_details; captured charge e refunds completos, failure_reason quando disponível. |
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
| stripe_first_regular_price / price_migration_verifier | REV-06: invoice lines por finalização, exclui ajuste/proration; R2 exige também período de serviço e expectativa do manifesto. |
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
{"candidate":"REV-10","version":1,"state":"observed","coverage":"complete","reason":"refund_records_available","action":"prepare_refund_record","scope":{"service":"checkout","environment":"test","accountAlias":"shop","live":false,"currency":"usd","selection":"accountWide","start":1700000000,"end":1700000200,"observedAt":1700000300},"metrics":{},"rows":[],"evidence":[],"gaps":[],"alternatives":[],"limits":[],"nextStep":"Revisar evidências do refund com a equipe de disputas","causality":"not_established"}
```

Estados lógicos de especificação e fixtures: observed (critério de revisão confirmado), not_observed (critério não atendido com dados completos, não ausência universal de problema), inconclusive (dados/escopo insuficientes; action=null), invalid (entrada inválida; action=null). coverage complete/partial/unavailable conforme fontes obrigatórias; razão fechada, não texto de exceção. Alternativas são hipóteses com testemunha e condição para refutar, não porcentagem de confiança. Cada evidence inclui ID/nome da fonte ou operação host, caminho de campo, alias, window/observedAt, seleção, digest e estado. Métricas sem denominador ou desconhecidas null, zero somente com cobertura adequada. Se houver conflito, mostrar o conflito e não eleger fonte por conveniência. Sempre conservar contagens de excluídos, não pareados e falhas, inclusive quando nenhuma ação é recomendada.

**Falhas e limites comuns (aplicam-se às quatro):**

| Condição | Comportamento obrigatório |
| --- | --- |
| Scope ausente, start>=end, live/env incompatíveis, janela/currency/policy inválidos | invalid; antes de coleta; nenhum fallback. |
| Conta/mode/currency fora da seleção aplicável, chave divergente ou ID duplicado (REV-10 conserva moedas charge/refund e dispute separadamente quando ambas são verificadas) | inconclusive, scope_mismatch/duplicate_identity; abortar ranking, não misturar. |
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

## 5. REV-10/v1 — priorização de resposta e evidências de refund da cobrança disputada (B, prioridade 1)

**Pergunta:** “Entre as disputas formais abertas no recorte autorizado, qual precisa ser revisada primeiro e que registros de devolução já existem para preparar a investigação da alegação?” Usuário: analista de chargebacks e financeiro, antes da revisão humana da defesa. Escolhas: conferir prazo/status, reunir registro de refund concluído, conciliar refund pendente/falha ligada à disputa, preparar revisão normal da alegação, monitorar caso já sob revisão, ou abster. O ranking de prazos não decide aceitar/contestar, nem indica enviar evidência.

**Correção de tese:** a documentação Stripe distingue refund e chargeback, e documenta a restrição de refund separado durante a disputa formal. Não aplicar essa descrição como regra universal de capacidade: o Dispute também expõe is_charge_refundable; não inferir possibilidade de devolver a partir de status, nem orientar operação de refund. A candidata é de revisão de evidência, não de autorização. O valor disputado pode diferir da cobrança por câmbio, agrupamento de pagamentos ou disputa parcial. Mesmo moeda e charge não provam que dois valores correspondem a subconjuntos do mesmo principal. Retiramos a alegação de sobreposição financeira confirmada, os limites L/U/T e a promessa de prevenir nova devolução Stripe. O trabalho de cruzar prazo, refund, status e evidências continua útil. Refund concluído é um registro potencialmente relevante, não prova de crédito bancário, pertinência à alegação, qualidade da defesa ou recuperação. Não ler conteúdo sensível de evidence. Regra restrita a disputes formais de cartão; débito bancário, Issuing, inquiries e Connect de múltiplas contas precisam de avaliação própria. A janela por created delimita a coorte; uma fila vazia não afirma que a conta inteira não possui disputas abertas. O GET /v1/disputes do pin não oferece filtro status nem due_by. Nunca truncar as disputas mais antigas para ordenar as recentes e vender isso como fila global. Para cobertura integral de trabalho diário, seria necessária coleta completa de todo o universo autorizado, ou índice histórico de disputes com reconciliação e escopo explícito (C); o piloto B permanece por coorte. Comparar também contra a fila e Smart Disputes do dashboard Stripe, não apenas contra consultas manuais separadas.

### 5.1 Coleta e projeção

| Fonte | Natureza e seleção | Campos existentes e lacunas |
| --- | --- | --- |
| stripe_dispute_loss_share · stripe/dispute_portfolio_review | Obrigatória; direct atual (tasks/stripe.mjs:192–252), GET /v1/disputes; created, live, currency. | findings.answer.decisions[].dispute, at, amountMinor, result; coverage.*, current, cutoff. Já lê id, created, currency, amount, status, livemode. Reter charge nativa (lida em stripe_dispute_prior_warnings, :253–288), status original e novos campos evidence_details.due_by, past_due, has_evidence, submission_count, reason. Só metadados, nunca evidence.*. Adaptar [start,end). |
| stripe_refund_reconciliation · stripe/ops_charge_refund_resolver | Obrigatória; direct refunds_only; stripe.mjs:54–129, GET /v1/charges/{id}, GET /v1/refunds?charge=... | findings.answer.coverage, capturedMinor, currency, confirmedMinor, pendingMinor, observedConfirmedMinor/observedPendingMinor, requiresActionIds, unknownIds, rows[].id/state/amountMinor. Preservar vínculo charge/refund, created, moeda, status; acrescentar payment_method_details.type da charge, refund.failure_reason (nullable). Opcionalmente estado de referência de rastreio (destination_details.card.reference_status), sem divulgar ARN/reference nem dados de cartão. |
| Evidência independente da alegação, recibo, crédito bancário, transações de saldo | Opcionais, separadas. | Ausência não significa que não houve envio/recebimento. Não usar o saldo de Stripe como prova de crédito ao consumidor, nem usar estado atual como timestamp da conclusão. Nenhum anexo exigido para a triagem primária. |

A união de projeções evita duas listas independentes de disputes. Permissões read-only de disputes, charges e refunds no merchant account explicitamente autorizado. Usar no máximo 15 disputes antes de filtros e 8 charges distintas abertas, 32 refunds por charge, 32 GETs compostos e 60s. Reutilizar a lista de refunds por charge quando várias disputes a referenciam. Não somar esses refunds por dispute para formar total financeiro. Datas, estado e prazo novos são campos documentados no Dispute; método, failure_reason e referência precisam de gate de schema/mocks no pin do projeto. Nenhuma consulta a conta ou implementação nesta rodada.

### 5.2 Regra e contrato específico

Entrada normalizada: disputes[{id,charge,created,amountMinor,currency,status,reason,dueBy,pastDue,hasEvidence,submissionCount}], charges[{id,created,capturedMinor,currency,method,status,captured,refundsComplete,refunds:[{id,charge,created,amountMinor,currency,state,failureReason}]}]. UTC inteiro. Cada dispute aponta uma charge; uma charge pode aparecer em mais de uma disputa. Validar ID, conta, modo, relação temporal e moeda de cada refund com a charge. Se dispute e charge têm moedas distintas, conservar valores separados com flag currencyBasisMismatch; não comparar montantes. Dispute.amount maior que capture não é erro automático: conservar como amountExceedsCapture (apenas quando mesma moeda); nenhuma soma, subtração ou estimativa de sobreposição de principals. Se refunds confirmados+pendentes+requires_action ultrapassarem capture da própria charge, interromper por conflito de fonte. Pode retornar testemunhas de todas as disputes, sem ranking global quando uma fonte obrigatória falha.

```text
validar escopo, receipt de listas, IDs únicos e seleção por created
status formal needs_response/under_review -> aberta;
  won/lost -> encerrada; prevented -> prevenida, contagem separada (não won/lost);
  warning_needs_response/warning_under_review/warning_closed -> inquiry, fila separada;
  outro status não mapeado -> inconclusive/unsupported_dispute_status
se não há formal aberta:
    not_observed/no_open_dispute, monitor_no_open_dispute
    (reportar inquiries e prevented separadamente; nunca dizer "sem disputas na conta")
para cada formal aberta:
    exigir captured succeeded, método card, C>0, D>0,
      lista completa de refunds e nenhum status/identidade contraditório
    somar S=confirmed, P=pending, A=requires_action em currency da charge;
      failed e canceled separados, não compromisso nem crédito
    F = refund failed com failure_reason=charge_for_pending_refund_disputed
    guardar data de criação e status atual; não deduzir quando concluiu
    se needs_response:
      exigir dueBy inteiro não negativo e metadados válidos (null/ausente -> missing_required)
      pastDue é sinal de última submissão tardia, NÃO relógio do prazo;
      se pastDue=true E submissionCount=0: inconclusive/conflicting_evidence
      se dueBy=0:
          review_no_response_allowed (sem prazo de resposta; fila separada)
      senão se dueBy<created: inconclusive/conflicting_evidence
      senão se dueBy<=observedAt:
          verify_deadline_status (urgente; não afirmar perda nem possibilidade de envio)
      senão se pastDue=true:
          verify_late_submission (prazo atual futuro; entrega da última submissão não garantida)
      else if (P+A>0 ou F) e S>0:
          review_mixed_refund_records
      else if P+A>0 ou F:
          reconcile_refund_dispute_state
      else if S>0:
          prepare_refund_record
      else:
          standard_dispute_queue
    se under_review:
      monitor_under_review (flag secondaryRefundReconciliation=P+A>0 ou F)
ordenação de needs_response com dueBy>0: dueBy asc (vencidos primeiro),
  só no empate: verify_deadline_status > verify_late_submission > mixed > reconcile > prepare > standard,
  dispute amount desc (moeda selecionada), ID asc
needs_response sem resposta permitida (dueBy=0) em fila própria, após needs_response com prazo;
under_review fica separado depois dessas filas; se só uma dessas duas filas existe, apresentar seu caso prioritário
state=observed se há prazo/submissão para verificar OU registro que muda a revisão OU resposta não permitida OU under_review;
  caso contrário not_observed (fila normal ainda válida)
```

No empate de classe: mixed > reconcile > prepare > standard. Action/reason globais correspondem à primeira needs_response ordenada, **inclusive quando ela não tem refund e outra de maior valor tem**. Se só houver under_review, action=monitor_under_review; se não há needs_response com prazo e há dueBy=0, action=review_no_response_allowed. Prioridade por prazo só se aplica às disputes que admitem resposta. Reason fechados: deadline_needs_verification, late_submission_reported, response_not_allowed, mixed_refund_records, refund_state_needs_reconciliation, refund_records_available, no_relevant_refund_record, already_under_review, no_open_dispute. Estado observed refere-se à existência de caso que muda tratamento; quando a primeira é normal mas outra requer atenção, state=observed, reason=highest_priority_standard_dispute e action=standard_dispute_queue; retain rows. Em not_observed há cobertura completa da coorte, não ausência universal. past_due informa se a última evidência foi submetida tarde; não confirma desfecho lost e não é sinônimo de dueBy<=observedAt. dueBy=0 indica que a instituição não permite resposta; não calcular deadline. null/ausente é desconhecido, não zero. No limite dueBy==observedAt para prazo positivo, não prometer tempo restante. A validade de prazo é limitada ao menor entre freshness global e o próximo dueBy ainda futuro; não emitir ranking de cache atravessando prazo. Se o instante de leitura e uso divergirem, recalcular urgência só com relógio e marcar estado provider como da leitura; se necessário, recolher evidência explicitamente. has_evidence=true informa evidência preparada (staged); não inferir submissão. submissionCount>0 é contagem, não comprova entrega, suficiência ou possibilidade de edição.

Saída por dispute: dispute, charge, disputeOpenMinor/currency, captureMinor/currency, refundSucceededMinor, refundPendingMinor, refundRequiresActionMinor, failedRefundMinor, canceledRefundMinor, refundFailedBecauseDisputedIds, dueBy, pastDue, secondsUntilDeadline (null para under_review ou dueBy=0; inteiro assinado nos demais), evidenceReported (staged), submissionCount, reasonCode, amountExceedsCapture (null se bases de moeda distintas), currencyBasisMismatch, action, gaps. Mostrar as três filas distintas e total de inquiries/prevented. Valores de refunds são por charge; não somar repetidamente. Retirar dados de dispute perde prazo e elegibilidade; retirar refund perde decisão sobre registros; retirar charge perde validação de vínculo, método e base de moeda. Rivais: um refund da cobrança não responde necessariamente à alegação; outro canal pode já ter devolvido dinheiro; inquiry não é chargeback; status sob análise não é vitória. Próximo passo é revisar detalhes no canal Stripe e conferir pertinência de registros, não remediar.

Exemplo: C=10.000 USD minor, S=7.000, D=6.000, deadline em 600s, nenhuma evidência reportada/submetida. prepare_refund_record. Uma disputa de 100 minor sem refund que vence em 60s deve vir antes; review normal da alegação. Uma dispute de 15.000 referindo a charge de 10.000 deve ser examinada sem presumir erro ou perda duplicada. Uma falha refund com failure_reason=charge_for_pending_refund_disputed muda a ação para conciliar status e alegação, não repetir devolução. Páginas ausentes, prazo indefinido de needs_response ou conflito de relógio interrompem ranking; fatos parciais continuam auditáveis.

Comparação cega: mesmas páginas, caso com refund grande mas prazo posterior, caso menor urgente, under_review, prazo ultrapassado, múltiplas disputes da mesma charge, duas bases de moeda, refund falho por disputa, evidência presente mas não submetida. Medir ordem correta, identificação do estado, falsas promessas de recuperação, recomendações automáticas indevidas e custo de preparo. Se apenas ordenar due_by, é wrapper trivial; justificar somente se a revisão de registros altera encaminhamento sem reduzir cobertura. Referências oficiais de semântica: https://docs.stripe.com/disputes/how-disputes-work, https://docs.stripe.com/disputes/responding, https://docs.stripe.com/api/disputes/object, https://docs.stripe.com/refunds e https://docs.stripe.com/api/refunds/object (leitura pública nesta revisão).

## 6. REV-01/v1 — onde revisar deterioração real após a mistura e quem ainda precisa de investigação (B, prioridade 2)

Operador: on-call de checkout ou especialista de adquirência; durante aumento de recusas, antes de abrir investigação massiva ou atribuir perda. Separar duas decisões encadeadas: (1) tela de deterioração de rede padronizada; (2) dentro das bandeiras sinalizadas, quais intents selecionadas ainda possuem falha sem recuperação corrente. A segunda usa uma coorte completa e limitada, não uma intenção exemplificativa. Pode orientar monitoramento de rede mesmo se a fila residual estiver vazia. Não prescrever reconfiguração de adquirente, retry, 3DS ou conversão.

### 6.1 Fontes e escopo

| Fonte | Natureza | Campos e limites |
| --- | --- | --- |
| stripe_card_decline_mix · stripe/authorization_pattern_analysis | Obrigatória etapa 1, direct; GET /v1/charges com created[gte]/[lt], accountWide; tasks/stripe.mjs:71–128. | findings.answer.groups, baseline/recent, recentAtBaselineWeights, commonBrands, excludedCurrency, excludedDecisionOrBrand. Raw id, brand, network_status, created, currency, livemode já selecionados. B: reter charge ID, payment_intent, status e exclusões por janela, sem publicar IDs. Até 500 charges; unknowns não entram no denominador de rede; denominador de cobertura por janela é novo. |
| stripe_order_recovery · stripe/payment_failure_triage | Obrigatória se etapa 1 sinaliza bandeira; direct; stripe.mjs:159–232. | GET /v1/payment_intents/{id}, GET /v1/charges?payment_intent=...; findings.answer.coverage, recovered, failedOnly, pendingAttempts, inconclusive, orders[].order/outcome/failed/succeeded/pending, commercial, intentCount. Raw charge.id, payment_intent, created, status e intent.id/created/mode. Projeção R2 acrescenta currency em charges/intents e PaymentIntent.status/latest_charge (não presentes no resultado de recuperação atual). 15 intents/64 charges total; ch_ apenas, vínculo exato. Reusar validação e classificador; para fila desta query reter sequência e verificar sucesso estritamente após a última recusa sinalizada; não confundir com qualquer recuperação antiga. |
| stripe_payment_action_progress · stripe/payment_3ds_diagnosis | Opcional após classificação, para uma charge explicitamente selecionada (REV-02). | findings.answer.latestAttempt, currentStatus, milestones[].source/at/stage, returnEvidence, chronologyConflict; GET charge/intent/Events em janela <30d; até 64 eventos. UI opened/returned exige evidência local, latest_charge precisa corresponder. Não inferir abandono a partir de ausência de log. |
| investigate_payment_failure / Sentry / Cloudflare | Não obrigatórias, complemento já existente. | findings.review.kind=failure_overlap, unit, alsoOutside/outsideOnly/unknownOverlap; Sentry verified event, Cloudflare coverage intervals. Se a hipótese é infra, usar relação temporal com escopo de serviço confirmado; não afirmar causa de recusa. Sem estes apoios, hipótese infra não testada. |

API-only no recorte de conta explicitamente autorizado, sem extratos. Não reusar config de customer para misturar com estatística accountWide; se quiser customer-only, nova adaptação e prova de escopo, não fallback. Selecionar duas janelas adjacentes completas de Charges pela criação, igual duração, moeda/mode/conta. Follow-up: **não comparar taxas históricas de recuperação entre janelas** com status atual; fazer fila no mesmo cutoff corrente e exigir idade mínima H para cada recusa recente (por exemplo 300s, policy host). observedAt >= end+H; mesma política para todos; reportar idade, não prometer recuperação em H exatamente. Para estimar recuperação por coorte em H igual, necessitar estados datados (backlog C). Unidade comercial intent (não purchase); opcional orderLinks independente para outro produto/consulta, nunca deduzir por customer/amount. A lista de todas as intents sinalizadas deve caber em 15 e as respectivas charges em 64, orçamento composto 32 GETs (500 charges podem usar 10 páginas + 30 GETs mínimos para 15 intents, portanto 15 é teto de registros, não capacidade garantida). Se não couber, resultado da tela permanece auditável, action da fila null; não selecionar “top 15” e chamar de população.

### 6.2 Algoritmo e contrato

Policy explícita (defaults propostos, não estatística inferencial): minimumAttemptsPerBrand=20 em cada janela; minimumKnownCoverageBps=9000; thresholdBps=500; minimumRecentExcess=1; maturitySeconds=300. A taxa ajustada não prova causalidade nem significância. Guardrails recusam marca nova/ausente para veredito completo, denominador zero, grupo pequeno, coverage insuficiente. Excluídos não devem desaparecer. Caso de controle 20/80 passa min. Excesso pode ser fracionário; preservar racional.

```text
para cada janela: filtrar currency; validar account/live e IDs;
   classificar decisões de rede conhecidas em marcas reconhecidas;
   knownCoverage = conhecidos / (Charges de cartão da moeda + método desconhecido) por janela; excluir não-cartão confirmado, contar à parte
para cada marca g comum:
   b_g=dB/nB; r_g=dR/nR
   deltaBps=10000*(r_g-b_g)
   excessRecent = dR - nR*b_g
   flagged = deltaBps>=thresholdBps E excessRecent>=minimumRecentExcess
recentAtBaselineWeights = Σ(nB_g * r_g)/ΣnB_g
se falha de comparabilidade: inconclusive
se nenhuma flagged: not_observed/no_within_brand_signal, ação monitor_no_flagged_brand
# se flagged:
   tela: marcas sinalizadas, excesso e taxa padronizada;
   formar conjunto de todas as recusas recentes de marcas flagged;
   cada charge deve possuir intent; resolver conjunto distinto no host
   validar cobertura: count de flaggedDeclines por marca = recent.declines da marca;
   validar IDs únicos de Charge globalmente, e exatamente uma lista completa por intent
   cada flagged decline precisa corresponder à Charge failed, mesmo ID/created/intent/moeda;
   todas as attempts de uma intent devem ter moeda/conta/live do recorte
   nenhuma tentativa de rede fora da população pode ser imputada
   se intent aparece em duas marcas flagged: atribuição ambígua; abster ranking
   para cada intent:
      L = último created entre as recusas recentes flagged
      latest_charge deve identificar uma attempt de timestamp máximo;
      se máximo empata com status contraditório ou latest inválido: unresolved
      se status atual succeeded, única Charge succeeded é latest e created>L,
         nenhuma pending ou conflito => recovered (observado no Stripe; não settlement)
      se status atual requires_payment_method/canceled, latest é failed,
         nenhuma succeeded ou pending => failed_only (não recomendar retry)
      requires_action/confirmation/processing/capture, pendência, sucesso anterior
         seguido de falha ou divergência status/latest => unresolved
      sucesso e última recusa no mesmo segundo => inconclusive/clock_conflict
   se unresolved: inconclusive para ranking final, mostrar contagens
   se failed_only>0: review_unrecovered (marcas por intents failed_only desc,
        excessRecent desc, marca asc; mostrar empates)
   se todas recovered: monitor_network (não apagar deterioração de rede)
```

Output específico: screen={baselineRate,recentRate,adjustedRate,commonCoverage,brands:[brand,nB,dB,nR,dR,deltaBps,excessRecent,flagged]}, queue={unit:"payment_intent",cutoff,maturitySeconds,selectedIntents,recovered,failedOnly,unresolved,byBrand,rows:[intent,brand,flaggedChargeAliases,lastDecline,successAfter,ageSeconds,outcome]}; if no queue, null e razão; screenAction=review_network_brand para marcas sinalizadas, com flaggedBrands listadas, ou monitor_no_flagged_brand quando nenhuma. screenAction é uma triagem condicional, não substitui action final. raw status succeeded não prova captura, e não há revenueRecoverable. Os casos usam grupos agregados apenas como projeção sintética mínima; nos casos de fila também fornecem todos os IDs de recusas flagged e o conjunto de attempts por intent. Contrato público atual não aceita essas entradas.

Contraprova: a taxa bruta aumenta com mix, mas nenhuma marca piora → monitor_no_flagged_brand. Outra: A piora como no controle 2, ambas as intents sinalizadas se recuperam → monitor_network em vez de fila de falhas pendentes; não se conclui que a piora foi inofensiva. Se uma única intent se recuperou e outra não foi lida, final inconclusive, screen continua “A” com escopo. Se perda de dados afetar a seleção de marcas, nem screen pode ser classificada. Se duas marcas por intent, não contar intent duas vezes. Rival infra/3DS: Sentry/Cloudflare e Events são verificações opcionais posteriores; sem app logs, abrir checkout trace, não dizer que cliente não voltou.

Exemplo humano: “A taxa foi de 5% a 22%; com o mix anterior, 13%. A piorou 10 pp, B não piorou. Das duas intents ligadas às recusas sinalizadas em A, uma se recuperou e uma segue sem sucesso registrado ao cutoff. Revise a segunda primeiro; isso não é USD perdido nem prova defeito de autenticação.” Evidências: groups[].baseline/recent, Charge.outcome/network_status+created, joins payment_intent e charge status/created, coverage. Sem fonte de recuperação, apenas primeira frase/triagem e abstenção final. Remover mix induz revisar B pelo volume; remover recuperação induz abrir casos já recuperados. Manual: exportar/consultar charges, pivot de marcas, contrafactual de pesos, juntar cada intent e paginar tentativas; especialista precisa tratar relógio/status/mode. Comparação cega deve incluir Simpson, mistura de intents/brands, limites e empate temporal, medir erro de atribuição e contagem, não só tokens.

## 7. REV-06/v1 — encaminhar divergências de migração: cobrança regular ou entitlement Stripe? (B, prioridade 3)

Usuário: billing engineer, suporte B2B, product ops, após um lote de mudança de preço. Escolha: encaminhar ao time de billing, entitlement/provisionamento Stripe, ambos, ou investigar fora de Stripe se ambos os sinais estiverem conformes. Não declarar qual explica um relato de acesso na aplicação; isso exige dado C. A expectativa de migração é independente e indispensável: não derivar expected price/qty a partir da linha que vamos validar.

### 7.1 Fontes

| Fonte | Natureza e campos | Adaptação |
| --- | --- | --- |
| stripe_first_regular_price · stripe/price_migration_verifier | Obrigatória, hybrid API + plano do host; tasks/stripe.mjs:489–590. GET /v1/invoices?subscription, /v1/invoices/{id}/lines. findings.answer.items[].item,at,candidates,expectedMinor,observedPrice,differenceMinor,result; excluded[].reason, scan.complete/through. Raw invoice.parent.subscription_details.subscription, status/status_transitions.finalized_at, line.id/invoice/currency/subtotal, parent.subscription_item_details.{subscription,subscription_item,proration}, pricing.price_details.price; R2 projeta line.period.start/end e R3 acrescenta line.quantity_decimal e pricing.unit_amount_decimal (campos do pin; ausentes do coletor atual). | Reter referência item/sub/invoice/line no host; limite 24 invoices por subscription, 96 linhas total no composto; não usar scan incompleto. Sem proration, impostos, descontos, tier/metered ou decimal; plano fixed unitMinor*quantity. Não reutilizar filtro de finalização como identificação de período: coletar linhas pertinentes inclusive se finalizadas antes de changeAt; custo adicional pode estourar limite, sem conclusão nesse caso. Invoices draft/void não selecionáveis. ResumeInvoices só leitura futura com cutoff congelado, não mascarar incomplete. |
| stripe_entitlement_gaps · stripe/entitlement_rollout_verifier | Obrigatória direct, stripe.mjs:425–510. GET /v1/prices/{price}; /v1/products/{product}/features; /v1/subscriptions?price&customer&status=active; /v1/entitlements/active_entitlements?customer. findings.answer.status,issues,recipients[].recipient/subscriptionIds/result/reason,eligible,comparable,confirmedAbsent,unknown. | Verificar preço→produto→feature ID exato e contrato de preço: Price.type, billing_scheme, currency, recurring.usage_type, unit_amount, unit_amount_decimal, transform_quantity e custom_unit_amount; sub.customer, items.data[0].id, price.id, product e sub.id; preservar vínculo nativo entre invoice item e subscription ativa alvo. 14 customers, 64 single-item subscriptions, até 100 features/entitlements; reduzir piloto para 4 recipients e 4 subscriptions, 1 item cada. |
| Manifesto independente | Obrigatório host local (config, não extrato financeiro). | expected customer/sub/item, targetPrice/unitMinor/quantity/changeAt, targetPeriodStart/targetPeriodEnd, expectedInvoiceFinalizedBy, expectedEntitlementAt (inclui rollout/billing-cycle policy), featureId. Não inferir horário/quantidade/grant do resultado observado. |
| Relato/telemetria de acesso no app | Opcional, independente. | Identidade app→customer autorizada, feature e instante. Sem ele, “Stripe conforme” não é app saudável. Sentry/Supabase atuais não projetam direito de acesso nem ledger do produto. Sem permissão, não consultar tabelas. |

Permissões: read invoices, invoice lines, subscriptions, prices, products/product features e active entitlements. Host explicitamente seleciona um único price/feature/product/currency homogêneo para o lote e os clientes do manifesto. Max 4 subscriptions/4 customers, 1 item por subscription, até 24 invoices cada, 96 linhas agregadas, 32 GETs/60s compostos. Entitlements podem ser lidos uma vez por cliente, produto/feature uma vez; não alargar para toda a base. Pode exigir lotes menores. Snapshot atual; expectedEntitlementAt <= observedAt para comparar. Nunca dizer que ausência atual existia no momento do primeiro billing; os dois relógios são diferentes. Uma assinatura fora de target ativo fica unknown/ineligible, não absent.

### 7.2 Regra

Entrada: manifest[{customer,subscription,item,changeAt,targetPrice,unitMinor,quantity,feature,expectedEntitlementAt,targetPeriodStart,targetPeriodEnd,expectedInvoiceFinalizedBy}], rows de invoice finalizadas e line regular/adjustment, activeSub e entitlement evidence. Exigir única subscription/item ativa no preço alvo e customer/feature match; várias subscriptions no mesmo cliente não autorizam atribuir entitlement a uma assinatura diferente; v1 exige um único item alvo e um vínculo inequívoco por destinatário, demais grants explicitamente não usados para negar ausência. Usar a primeira linha regular inequívoca do período-alvo explicitamente aprovado no manifesto, não a primeira fatura finalizada após changeAt. Exigir targetPeriodStart>=changeAt, targetPeriodEnd>targetPeriodStart e observedAt>=expectedInvoiceFinalizedBy. Usar igualdade dos endpoints brutos reportados de line.period, sem inferir datas a partir da finalização. No pin Stripe ambos endpoints de invoice_line_item_period são inclusivos (diferentes da janela de coleta [start,end)); um intervalo anterior é disjunto somente se end < targetPeriodStart, e um posterior se start > targetPeriodEnd. Igualdade em apenas um extremo entre intervalos diferentes conta como sobreposição de um segundo: abster nesta versão conservadora, não aplicar a regra global de janela semiaberta a esses campos. Excluir períodos disjuntos, ajustes e faturas draft/void. Período parcial/cruzado, tipo desconhecido ou período ausente em linha relevante, múltiplas regulares no mesmo período (mesmo com finalizações distintas) ou linha-alvo finalizada antes da mudança -> abstenção; não adivinhar qual é a cobrança esperada. Ausência após prazo em scan completo é no_regular_line, não subtotal zero. Não confundir período de serviço com reconhecimento de receita. expected=unitMinor*quantity; difference=observedSubtotal−expected (subtotal antes de taxes/discounts, não invoice total nem pago). wrong_price mesmo se difference=0. Gate R3: preço recorrente per_unit, licensed, currency explícita, sem transformação/custom, unit_amount inteiro não negativo e unit_amount_decimal numericamente inteiro igual a unit_amount. Valor unitário do manifesto e definição do preço são verificações independentes. Exigir quantity_decimal e pricing.unit_amount_decimal na regular selecionada, parse decimal exato (sem float), ambos inteiros para o piloto; campos ausentes/incompatíveis → inconclusive. quantity legada pode truncar frações, não substituir quantity_decimal. Verificar quantidade e valor unitário observados, mesmo se produto coincide com subtotal esperado. Preço tiered/metered/custom, quantidade/unidade fracionária, campos de outro API version ou modelo de preço fora da seleção → inconclusive/unsupported_price_model ou missing_required, sem generalizar. Se subtotal calculado da linha (qty observada×unit observado) diverge do subtotal reportado, preservar testemunha e abster por conflicting_evidence; não inventar desconto (subtotal é pré-desconto). Para entitlement, só comparar depois do prazo de elegibilidade explicitado pelo manifesto e com mapping e páginas completas. A ausência Stripe é contraditada por feature present; presence é do customer e pode advir de outro produto, não prova que o preço migrado concedeu a feature. Se a lista completa de features do produto não inclui a feature esperada pelo manifesto, classificar configuração divergente (mapping_missing), não ausência de acesso. Este caso requer adaptação do collector atual, que aborta quando o attachment não confere. Manter leitura de entitlements completa para distinguir configuração de acesso reportado. Status de pagamento ou app access não inferidos.

```text
para cada vínculo do manifesto:
  verificar scope e identidade ativa no target
  se scan incompleto ou observedAt<expectedInvoiceFinalizedBy: abster
  selecionar regular de item/sub no período exato manifestado, após changeAt;
    zero candidatas -> no_regular_line;
    múltiplas, períodos conflitantes, tipo ou price desconhecido -> abster
  validar contrato fixo da Price do target; validar decimais integrais da linha;
  se observedQty*observedUnit != subtotal: inconclusive/conflicting_evidence
  B = regular.price != target OU regular.subtotal != unitMinor*qty
      OU observedQty!=manifest.qty OU observedUnit!=manifest.unitMinor
      OU targetPrice.unit_amount!=manifest.unitMinor
  se observedAt < expectedEntitlementAt ou lookup incompleto: abster
  E = feature esperada ausente do mapping completo (mapping_missing)
      OU feature não aparece na lista completa de active entitlements
  B && E => review_billing_and_entitlement
  B && !E => review_billing
  !B && E => review_entitlement
  !B && !E => verify_outside_stripe
ranking: ambos primeiro, depois billing (abs subtotal diff desc), entitlement,
  fora Stripe; empate por alias, sem comparar diferença subtotal com perda
```

Se qualquer vínculo obrigatório inconclusivo, não produzir ranking do lote; reter linhas completas como evidência parcial. Inconclusive não apaga fato observado isoladamente. Output rows: customer,subscription,item,line,finalizedAt,targetPeriodStart,targetPeriodEnd,expectedInvoiceFinalizedBy,expectedMinor,observedSubtotalMinor,differenceMinor,priceMatch,quantityMatch,unitMatch,targetUnitMatch,productFeatureMappingState,entitlementState,entitlementObservedAt,expectedEntitlementAt,action. Para lote, observed se alguma discrepância; not_observed se todos comparáveis e conformes (action=verify_outside_stripe). No eligible: inconclusive/no_eligible. IDs do output atual usam namespaces/prefixos diferentes; join é interno em native keys, não igualdade textual de hashes. Rival: first invoice pode conter ajuste legítimo ou preço variável, ou feature ainda em rollout. Excluir proration/late, restringir plano fixo, checar prazo independente e grant atual. Mudança de preço não prova causa da ausência. Extrato não necessário, não substitui plano.

Exemplo: “O primeiro subtotal regular foi USD 20, como previsto, mas o entitlement F não consta na lista completa do cliente elegível após o prazo de rollout. Encaminhe para provisionamento Stripe. Isso não demonstra falha de login nem que a feature estava ausente na data da fatura.” Inverso: subtotal 18 vs 20, feature presente → billing. Lacuna: timeout na lista de entitlements → não escolher entre ambos; mostrar divergência billing isolada se conhecida. Manual: comparar manifesto, abrir subscription e invoices, localizar primeira regular e excluir ajustes; verificar product feature e entitlement por customer; sem join correto, pode usar outro item. Ambas as fontes mudam a ação (teste de ablação em casos.json); app logs opcionais só ajudam hipótese fora de Stripe. Comparação cega por item, incluir mesma hora/duas linhas, proration, missing, rollout ainda dentro do prazo, customer diferente. Medir roteamento errado, falsa cobrança paga e falsa falta de acesso.

## 8. REV-04/v1 — a fila de revisão de avisos Radar deve priorizar valor perdido ou outro segmento? (B, prioridade 4)

Usuário: risk operations e financeiro, revisão semanal/mensal de processo de tratamento de early warnings em uma coorte madura de disputes. Decisão: auditar fluxo de review de avisos com lead suficiente, ou não priorizá-lo apenas porque tem volume; olhar segmento sem aviso/lead suficiente. Não recomenda reembolso preventivo, mudança de regra antifraude, contestar/aceitar disputa ou classificar fraude. Só mede perdas em disputas decididas observadas no Stripe.

### 8.1 Fontes

- Obrigatórias e direct atuais: stripe_dispute_loss_share (stripe/dispute_portfolio_review, tasks/stripe.mjs:192–252) lê GET /v1/disputes (id,currency,created,amount,status,livemode), findings.answer.decisions[].dispute/amountMinor/result/at, coverage.decided/open/noHistory/conflict/other, lostMinor/wonMinor/decidedMinor/lossShare. stripe_dispute_prior_warnings (stripe/fraud_coverage_gap_analysis, :253–288) lê a mesma disputa com charge id e GET /v1/radar/early_fraud_warnings?charge=...; findings.answer.disputes[].dispute/opened/firstPrior/leadSeconds/before/simultaneous/after, minimumReviewSeconds/withSufficientLead. warning.id,charge,created,livemode checados. B: uma lista comum de disputes na coorte [start,end) com cutoffs iguais; união de campos e retenção de native ID, sem chamar listas independentes e inferir que são as mesmas. Match exato dispute ID (1:1 outcome, 1:N warnings por charge); warning pode ligar múltiplas disputes no mesmo charge, contar cada dispute uma vez, se houver mais de uma disputa por charge, limitar inferência a valor por dispute, não principal de charge.
- Atual ou histórico: current status no snapshot comum. Para passado, stripeEvents ou revisions (até 500 eventos/revisões, Events <30d) são outras modalidades, não usar current amount para cutoff anterior; v1 deliberadamente corrente sobre coorte histórica de criação e madura. Se status mudou durante coleta, incompleto. Dated revisions fora do v1.
- Permissões de leitura: disputes e Radar early fraud warnings, mesmo escopo merchant account e modo. Máximo 15 disputes (antes de currency filter), 32 warnings por distinct charge, 32 GETs totais; com 15 charges, ao menos 16 GETs para uma página por charge. Se has_more/overflow, abster; sem fallback. Opcional: logs de review do time para verificar se aviso foi visto ou ação tomada (não existe no contrato). Sem eles, a investigação identifica oportunidade de auditoria, nunca prevenção ou perda recuperável. Refund/balance não entra: a métrica é valor de decisão da disputa, não débito líquido ou crédito.

### 8.2 Regra

Policy host: leadSeconds=600 (operacional, não limiar de prevenção); minimumDecidedPerGroup=3; concentrationGapBps=2000; minLostMinor=100 (valor sintético; escolher explicitamente por moeda e negócio antes de produção). Não é inferência estatística: os limiares e grupos não estabelecem representatividade ou um efeito de alerta. Coorte criada em [start,end), mesma moeda/mode/conta, observedAt posterior. Para recomendação de foco, exigir todos os disputes formais selecionados com resultado atual won/lost, valor positivo, warnings completos; abertas e other/no_history/conflict bloqueiam recomendação, mesmo que perdas decididas possam ser mostradas. Excluir explicitamente status warning_* (inquiries) e prevented do denominador formal, conservar suas contagens; nenhum desses estados equivale a won/lost. Snapshot de resultado pode mudar por late win/withdrawal ou appeal; não alegar perda irreversível. Se nenhum dispute formal, inconclusive/no_data. Assim evita censura de desfecho por coorte não madura; não usar seleção que só contém perdas. Sem ambos grupos ou denominador, abster. Aviso estritamente anterior à abertura e lead >= threshold classifica suficiente; simultâneo e posterior não. earliest prior determina lead, retenha contagens late/none. Só o earliest de cada disputa, não multiplicar pelo número de warnings. Duplicatas dentro de uma lista invalidam a projeção; o mesmo warning pode aparecer em mais de uma dispute da mesma charge apenas com ID, charge e created idênticos. Classificação exclusiva por precedência sufficient > insufficient_lead > simultaneous > after > none.

```text
join = uma linha por disputa com outcome atual e earliest warning da mesma charge
W = lead estritamente anterior e >= leadSeconds
N = sem lead suficiente (none, late, simultaneous, after separados)
excluir warning_* e prevented explicitamente; exigir lista formal não vazia, todos decided e cobertura completa
Lw = Σ amount lost em W; Ln = Σ amount lost em N; L=Lw+Ln
Vw = Σ amount won/lost W; Vn idem N
se L=0: not_observed/no_observed_loss, ação monitor_no_loss (zero perdido observado; não comparar grupos nem dividir por zero)
se nW<min OU nN<min: inconclusive/insufficient_group_population
sCount = nW/(nW+nN); sLoss=Lw/L
gapBps = 10000*(sLoss-sCount)
se L<minLostMinor: not_observed/low_materiality, monitor_low_materiality
overrepresented = gapBps>=concentrationGapBps E Lw>=minLostMinor
absoluteLeader = warning se Lw>Ln, other se Ln>Lw, tie caso contrário
se overrepresented E absoluteLeader=warning:
    observed/warning_lost_value_concentrated, review_warning_workflow
se overrepresented E absoluteLeader!=warning:
    observed/warning_overrepresented_other_or_equal_value, review_both_segments
se !overrepresented:
    not_observed/warning_lost_value_not_concentrated:
      other -> review_other_segment
      warning -> review_warning_value (maior valor, sem sobre-representação)
      tie -> review_both_segments
# Não escolher o outro segmento só porque a proporção não cruza o limiar.
```

Saída: group counts, decidedValue, lostValue, lossRateWithinValue=Lw/Vw e Ln/Vn (denominador explícito), shareOfAllDisputesWithLead, shareOfLostValueWithLead, gapBps, absoluteLeader, overrepresented; rows dispute,charge,opened,firstPrior,leadSeconds,warningCategory,amountMinor,result, evidence. Valores won/lost não são receita; se warning compartilhado, não declarar soma como valor de charge; não extrapolar da amostra. Contagens de currency excluded, unknown, open. Se current amount não verificável, não preencher com charge amount. Se lista de warnings vazia completa, “sem aviso observado”, não “sem fraude”. Rival: avisos podem se concentrar em disputas maiores, mercado diferente, ou terem sido revisados corretamente; estratificar por valor/razão/canal requer dados adicionais, não causalidade. Um resultado negativo não elimina a utilidade de Radar.

A classificação mede somente a coorte de disputes, não a população de pagamentos ou todos os avisos; não estima conversão de aviso em disputa nem eficácia causal. As coberturas variam por rede/método; segmentação e representatividade ficam para estudo futuro.

Exemplo sintético: 3 de 6 disputes tinham lead suficiente; USD 9 de USD 10 de valor perdido está no grupo (90% contra 50% dos casos, gap 40 pp). Revisar a rotina de avisos de maior valor; não afirmar USD 9 recuperáveis. Inverso: grupo tem USD 1 de USD 10 (10% contra 50%); revisar outro segmento. Terceira situação: 9/12 disputas têm lead e 70% da perda está nesse grupo. Apesar de gap=-5 pp, é o maior valor absoluto; não priorizar automaticamente o outro grupo. Se warning for 3/12 e 45% da perda (gap 20 pp), reportar sobre-representação junto ao maior valor absoluto do outro grupo; revisar ambos. Lacuna: warning lookup negado ou disputa ainda aberta → abstenção global, sem tratar ausência como zero. Manual: cruzar lista de disputes e warnings por charge, calcular lead, selecionar apenas outcomes comparáveis, agregar valores e contar disputas, revisar concentração e contraprova. Remover warning perde alvo de processo; remover portfolio confunde volume com impacto. Comparação cega mede escolha de fila, cálculo de ambos denominadores, duplicatas, lead igual a 600, simultaneous, outcomes abertos e inferência indevida de prevenção.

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
4. Reportar cada caso e hashes, e comparar ablação: REV-10 sem prazo/refunds; REV-01 sem mix/recovery; REV-06 sem cada eixo; REV-04 sem warnings/valor. Exigir que a ação seja de fato diferente em pelo menos um par. Casos com dados incompletos devem manter null/abstenção; sem melhoria material vs raw/manual, não promover. Gate proposto: 100% nos oráculos determinísticos e zero erros críticos em todos os controles adversariais, nenhuma regressão nos 108 diagnósticos/seis investigações, revisão independente, ganho de trabalho manual demonstrado, sem exigir número arbitrário de queries ou promessa de tokens. Medir resultados, intervalos e denominadores; não inventar threshold de produtividade sem medir base. 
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


## Revisão adversarial R2 (documentação, não implementação)

Base e05d2f53554159fed081b6f98481d9bdcf33c39d. Revisão técnica pelo próprio autor da especificação; não alegamos revisão independente humana ou execução do runtime. Confrontamos semântica com código do projeto e referências públicas Stripe, reformulamos REV-10 para ordenar por prazo real e classificar registros de refund (removidos limites de sobreposição que não podiam ser demonstrados), exigimos status/latest_charge e cobertura exata em REV-01, período de serviço e manifesto explícito em REV-06, distinguimos concentração relativa e valor absoluto em REV-04. Os novos campos não são suportados automaticamente pelos diagnósticos atuais. Documentação pública conferida: https://docs.stripe.com/api/payment_intents/object, https://docs.stripe.com/api/invoice-line-item/object e as fontes de REV-10. A classificação B continua condicional à integração de projeções, schemas oficiais fixados, gates de cobertura, orçamento de leitura e avaliação cega; não se presume retorno em produção. A revisão rejeita qualquer ampliação de escopo, execução de pagamento, disputa, refund ou acesso.

### Recibo da checagem de coerência R2

- 113 cenários sintéticos (34 adicionados à base de 79): REV-10 35, REV-01 28, REV-06 28, REV-04 22.
- Checagem local efêmera em JavaScript das expectativas parciais declaradas: 112/113 coincidiram na primeira passagem; o caso multiple_open_same_charge divergiu em state/reason. O texto da regra já dava prioridade a needs_response e registrava under_review separadamente. Corrigimos a expectativa, não a regra, e recalculamos individualmente esse caso: coincide. Não houve segunda execução integral. O verificador não integra o runtime ou o repositório.
- Este é um teste de coerência de especificação escrito pelo mesmo autor, não um oráculo independente, teste de integração, execução de ferramentas, medição de produtividade ou CI. Antes de implementar, congelar e revisar os resultados esperados de forma independente e reproduzir com mocks fiéis ao contrato oficial pinado. Não tratar esses 113 casos como evidência de comportamento do produto.

## Qualificação documental R3 — contrato de fornecedor e limite de produto

Base R2: 2b22304c3a02e7303b6631ed6c8cf235bee587fd. OpenAPI integral obtido do repositório stripe/openapi no commit [bcfd59f4](https://github.com/stripe/openapi/blob/bcfd59f49dcac84a84d63d304c62793dff6e5916/openapi/spec3.json), blob f1cedf38e0178538a3c72e750da80226df41e28c, info.version 2026-09-30.endive. Consultados também os guias públicos de Dispute, Refund, PaymentIntent e Invoice Line Item da Stripe. Validação por leitura estrutural JSON, não mera busca textual. Não recalculado o SHA-256 do arquivo. O transport.mjs atual não envia Stripe-Version: a compatibilidade do pin com a versão efetiva da conta é **gate obrigatório**, nunca trocar silenciosamente a versão para passar o piloto.

| Candidata | Campos/rotas do pin conferidos | Limite de produto / condição de promoção |
| --- | --- | --- |
| REV-10 | dispute.evidence_details → dispute_evidence_details: due_by opcional/nullable e zero sem resposta; has_evidence, past_due, submission_count; dispute.status inclui prevented, reason, charge, is_charge_refundable; refund.failure_reason opcional, status nullable, charge/currency; charge.payment_method_details.type. GET disputes aceita created, charge, payment_intent, cursor; não status/due_by. | Escopo por coorte, prazo não pode omitir casos antigos sem avisar. Demonstrar vantagem sobre Stripe Dashboard/Smart Disputes no cruzamento de refunds e evidências; se for mera reprodução da fila, arquivar. |
| REV-01 | charge.payment_intent, currency, outcome.network_status e payment_method_details.type; payment_intent.status, latest_charge nullable e currency; list charges admite created/payment_intent/cursor. | Rede conhecida exclui not_sent_to_network e reversed_after_approval sem chamá-los de recusa bancária. Nenhuma claim de melhoria de receita. Piloto de baixa escala; 500 charges/15 intents não são simultaneamente garantidos. |
| REV-06 | line_item.period→invoice_line_item_period (start/end inclusivos); subtotal, quantity_decimal nullable, pricing.unit_amount_decimal nullable; Price.currency/billing_scheme/type/recurring.usage_type/unit_amount(_decimal)/transform_quantity/custom_unit_amount; GET invoices aceita subscription e cursor; GET invoice lines cursor; GET entitlements por customer; GET features por product. | Homogeneidade e modelo fixo inteiro; negar seleção sem campos. Exige manifesto independente e não provar acesso real. Provar valor contra operação atual de billing e entitlements; evitar varredura sem limite. |
| REV-04 | radar.early_fraud_warning.charge, created, livemode; GET warnings admite charge/created/payment_intent/cursor; actionable atual não demonstra se alguém poderia ter evitado uma disputa no passado; dispute.status/amount/currency/created. | Coorte formal decidida e recorte pequeno. Ganho de valor de auditoria, não eficácia de fraude ou valor líquido perdido. Sem ambas as populações ou histórico confiável não classificar desempenho do Radar. |

### Orçamento de coleta: checagem de limites, não benchmark

Com as projeções unificadas e páginas completas, estes são **limites inferiores condicionais** de GETs, não estimativas de latência nem garantia de que os resultados cabem. Teto composto 32 requests/60 s, sem retry automático. Se API entregar páginas menores, contabilizar cada página; não deduzir completude de contagem. Se o próximo GET exceder o teto, parar e conservar inconclusive/read_limit (em REV-01 apenas a tela de rede já concluída permanece auditável). 

| Candidata | Contagem condicional | Exemplo dentro / fora |
| --- | --- | --- |
| REV-10 | pDisputes + #charges únicas + Σ pRefunds | 1 + 8 + 8 = 17 (uma página por lista); 1 + 8 + 24 = 33 excede. Não ler refunds duas vezes para a mesma charge. |
| REV-01 | pCharges + #intents + Σ pAttempts | Se 500 charges em 10 páginas de 50, 11 intents com uma página cada consomem 32; 12 consomem 34. Com 15, seriam 40. A lista não pode ser cortada para declarar recuperação. |
| REV-06 | 1 preço + pFeatures + Σ pInvoices + Σ pInvoiceLines + Σ pSubs + Σ pEntitlements | Um preço, quatro clientes/subs, cada lista simples e 18 páginas de linhas: 1+1+4+18+4+4=32. 19 páginas de linhas → 33. Sem examinar linhas, não declarar ausência do período-alvo. |
| REV-04 | pDisputes + Σ pWarnings das charges distintas formais | 1 + 15 = 16; se 32 páginas de warnings, total 33. Não encerrar com prefixo de grupo. |

### Freeze e critério de saída desta fase

- R3 contém 129 casos sintéticos (16 novos); distribuição: REV-10 39; REV-01 28; REV-06 37; REV-04 25. Os cenários antigos preservam distinções originais e recebem campos/projeções necessários às novas regras; o caso de período antigo agora termina em targetPeriodStart−1, e o cenário de late submission com prazo futuro é separado de past_due sem submissão.
- Todos os quatro permanecem B **condicional**, elegíveis somente a uma revisão independente e a protótipo com mock autorizado por rodada futura. Não há evidência de utilidade superior, live compatibility, CI, runtime, permission grant ou implantação. A cobertura operacional pequena e o baseline nativo Stripe são riscos centrais; não ampliar automaticamente escopo ou limites para resolvê-los.
- Revisão cega futura: enviar somente perguntas, escopo, inputs normalizados e contrato documentado a um revisor que não produziu os oráculos; esconder expected. Congelar resultados antes de comparar state/reason/action, todos os campos esperados e testemunhas. Separar falha de spec, fixture, coleta e decisão; zero erros críticos. Executar avaliação de utilidade contra os diagnósticos atuais e, quando equivalente, o dashboard nativo, medindo preparo e chamadas. Não alterar resultados esperados para passar sem registrar divergência e justificativa independente.
- Encerrar descoberta aqui, sem ciclos artificiais de documentação: a próxima decisão é aceitar/rejeitar a especificação por revisão independente ou abrir rodada de implementação explicitamente autorizada. O autor não pode certificar independência do próprio trabalho.

### Recibo de coerência R3

Segunda passagem integral em verificador JavaScript efêmero, separado da implementação e elaborado pelo próprio autor: **129/129** expectativas parciais coincidiram, sem divergências (REV-10: 39/39; REV-01: 28/28; REV-06: 37/37; REV-04: 25/25). Comparação de state/reason/action e dos campos parciais esperados, incluindo arrays e witnesses selecionados; tolerância numérica 1e-8 nas saídas representadas como float. Quantidade e preço integral validados com aritmética inteira BigInt; comparações de limiar por multiplicação cruzada nos controles de marca e concentração. Quatro pares aritméticos de orçamento dentro/fora confirmados (17/33, 32/34, 32/33, 16/33 GETs). O verificador não foi adicionado ao projeto, não é uma suíte reproduzível de implementação nem um oráculo independente. Os fixtures são normalizados; os limites de paginação, tempo, retenção, versão efetiva, identidade, projeções e parsers de respostas do fornecedor ainda precisam de mocks e CI de implementação. Não houve chamadas Stripe autenticadas, CI do produto, runtime, merge ou release. O gate de revisão independente permanece aberto e é explicitamente distinto desta checagem de coerência.
