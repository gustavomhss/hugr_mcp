# 03-commerce — entrega experimental
Base fixada: e8e884f7e2c6eb9217bbda4c76d90425a819c84e. Branch exclusiva: codex/sq-integrations-03-commerce.
Nenhum catálogo estável, registry, release ou branch alheia alterado. Nenhuma conta de provedor acessada. Dados exclusivamente sintéticos.
 
## Cobertura e decisões
Todos os 12 alvos têm contrato estrito, normalização, diagnóstico e fixture. Oito têm coleta API implementada com seleção explícita do host; quatro são exclusivamente importações locais selecionadas nesta rodada. A Stripe é uma referência adicional (coleta e contrato estreito), totalizando 15 candidatos no mapa experimental, não 15 integrações certificadas.

| Alvo | Modo | Fonte oficial / autorização e limites |
| --- | --- | --- |
| PostHog | API + local | [Query API](https://posthog.com/docs/api/queries): projeto numérico autorizado, personal API key com acesso de leitura/query; HogQL fixo, IDs selecionados, limite sentinela 1001, somente eventos instrumentados. |
| Mixpanel | Local | [Raw Event Export](https://developer.mixpanel.com/reference/raw-event-export): exportação autorizada pelo host, IDs de inserção, segundos; timezone e atraso da exportação devem ser verificados. Driver JSONL e coleta remota não implementados. |
| Amplitude | Local | [Export API](https://amplitude.com/docs/apis/analytics/export): exportação autorizada pelo host; UUID e event_time; janela de upload não equivale à janela de evento. Driver ZIP e coleta remota não implementados. |
| Google Analytics | API + local | [Data API runReport](https://developers.google.com/analytics/devguides/reporting/data/v1/rest/v1beta/properties/runReport): analytics.readonly, propriedade autorizada, dias UTC atestados; date/eventName/eventCount, paginação por offset e rowCount, dados amostrados/suprimidos não completos. |
| HubSpot | API + local | [Deals](https://developers.hubspot.com/docs/api-reference/legacy/crm/objects/deals/guide): crm.objects.deals.read, IDs selecionados, dealstage; mapeamento explícito de estágios pelo host. |
| Intercom | Local | [Conversations](https://developers.intercom.com/docs/references/rest-api/api.intercom.io/conversations): metadados de conversas selecionadas e autorizadas pelo host, estado apenas; sem corpo de mensagens ou leitura remota. |
| Salesforce | API + local | [REST API](https://developer.salesforce.com/docs/platform/api-rest/guide/resources-query.html): OAuth API e acesso somente leitura a Opportunity/IsClosed/IsWon; GET de objeto por ID, campos restritos. |
| Zendesk | Local | [Tickets API](https://developer.zendesk.com/api-reference/ticketing/tickets/tickets/): metadados autorizados, tickets:read quando aplicável, status apenas; não coleta texto nem resolve visibilidade de tickets arquivados. |
| Paddle | API + local | [Transactions](https://developer.paddle.com/api-reference/transactions/list-transactions/): transaction.read, GET por ID, host sandbox/live coerente; pagamentos aninhados, status de tentativa não equivale ao status da transação. |
| Mercado Pago | API + local | [Payments](https://www.mercadopago.com.br/developers/en/reference/online-payments/checkout-api-payments/search-payments/get): credencial autorizada pelo host, GET de pagamento selecionado; live_mode, status, date_created/date_approved distintos. |
| Shopify | API + local | [Admin GraphQL Orders](https://shopify.dev/docs/api/admin-graphql/latest/queries/orders): read_orders, acesso histórico adicional se necessário; query fixa order(id) e displayFinancialStatus. Estado do pedido não equivale à liquidação. |
| AbacatePay | API + local | [List checkouts](https://docs.abacatepay.com/pages/payment/list) e [Create checkout — sem executar criação](https://docs.abacatepay.com/pages/payment/create): CHECKOUT:READ, consulta ID exato, devMode e paginação explícita; amount/paidAmount em centavos no recorte BRL atestado. |
| Stripe (referência) | API + local | [Charge object](https://docs.stripe.com/api/charges/object): acesso autorizado de leitura a charges, GET por ID; amount_captured, amount, amount_refunded, disputed, currency, created. |

A documentação oficial fundamenta a seleção de operações/campos, mas não substitui validação de respostas ao vivo. As quatro importações locais recebem registros já decodificados e explicitamente selecionados; não simulam conectividade remota. Não há driver de exportação nem autorização implícita.

## Diagnósticos cruzados
- **Conversão por coorte:** manifestação independente de pedidos pagos e IDs de checkout versus eventos instrumentados. Decomposição da variação de proporção paga em mudança dentro do segmento e composição, com ponderação pela coorte inicial. Duplicatas, ausência de início/conclusão, eventos contraditórios e cronologia não são ignorados. A janela é de criação; observação até cutoff comum, não ajuste de maturidade, causalidade nem funil universal.
- **GA:** volumes de eventos versus contagem independente de pagos; eventos repetidos não são pedidos únicos. Ausência de cobertura gera null, não zero.
- **CRM/suporte:** oportunidades ganhas sem pagamento e relacionamento aberto com pagamento confirmado são divergências para revisão, não prova de erro de vendedor, inadimplência ou causa. Sem classificação individual.
- **Pagamentos:** separar pago, falha terminal, pendente, estados mistos, expiração e desconhecido. Recuperação temporal exige evidência independente e timestamps ordenados para IDs vinculados; apenas observar uma falha e um sucesso não prova recuperação. Expiração de checkout não prova falha de pagamento. Não inferir churn, chargeback, caixa ou receita reconhecida.

## Portabilidade Stripe ↔ AbacatePay
Capacidade experimental: commerce.order.fully_paid_face_value.v1; unidade centavos BRL; grão pedido comercial; soma; base temporal created_at; escopo e cutoff atestados, universo de pedidos vinculados um a um.
Requer pedido avulso, valor esperado positivo e independente, referência de pagamento positiva, associação externa explícita, timestamp de criação correspondente e ausência atestada de ajustes. Stripe: currency=brl, succeeded, paid/captured verdadeiros, amount=amount_captured=valor esperado, amount_refunded=0, disputed=false. AbacatePay: PAID, amount=paidAmount=valor esperado, customerFee=null e BRL atestado. Não se infere BRL de paidAmount sozinho. Não se infere data de captura de createdAt. 
A métrica é o valor nominal dos pedidos integralmente pagos no recorte selecionado, **não** receita, captura bruta genérica, receita líquida, data de pagamento ou saldo liquidado. O contrato recusa captura parcial, cobrança/checkout não vinculado, pagamento pendente, moeda divergente, ajustes, universo vazio sem prova, ausência e cobertura incompleta. Uma igualdade numérica não basta.

Fixture: order-A 1200 e order-B 2300, ambos integralmente pagos. Os dois adaptadores retornam 3500 centavos. A troca de bindings mantém o contrato e diferença 0. Captura Stripe de 600 para order-A recusa a projeção; checkout pendente com paidAmount=null também. A capacidade com paid_at é incompatível mesmo que o escalar seja igual. Arquivos recipes.json e bindings.synthetic.json são exemplos declarativos para o futuro executor comum (frente 01), não um novo executor. 
A implementação existente de investigation-billing.mjs continua intacta; teste adicional compara sua métrica de captura parcial com a recusa do contrato estreito.

## Limites
A configuração pertence ao host. Escopo, seleção de IDs, cutoff, cobertura e origem são explícitos; não são autenticação criptográfica da completude. Nenhuma URL, credencial, consulta arbitrária ou arquivo é recebido do cliente MCP. Janela máximo 31 dias, cutoff até 31 dias depois, até 64 pedidos/128 IDs no contrato; API de leitura por ID até 32; coleta de eventos até 1000 registros, GA até oito páginas, HTTP 32 chamadas, 2 MiB acumulados, 15s por chamada e 60s total, sem redirects/retries, uma chamada simultânea. Respostas do candidato até 18 kB para margem do envelope. Falhas e truncamento não se convertem em zeros; lacunas históricas e origem de referência permanecem responsabilidade explícita do host.
O modo API possui implementação e mocks limitados; não foi validado em contas reais. APIs de versões, formatos e autorização ainda exigem revisão de integração. O recorte não é certificação de conformidade do provedor nem prova de que toda exportação está íntegra.

## Arquivos e verificação
Em packages/runtime/providers/candidates/03-commerce/: core.mjs, reads.mjs, index.mjs, fixtures.mjs, core.test.mjs, runtime.test.mjs, recipes.json, bindings.synthetic.json.
VERIFICACAO.json registra a execução de **20/20 casos sintéticos** obtidos novamente do GitHub em V8 isolado. O harness substituiu import/export, assert/test e medição UTF-8; não equivale a node:test, validação Zod, SDK MCP ou CI.
A suíte adicional runtime.test.mjs (5 testes) foi gravada, não executada: contratos e binder para 15 candidatos, servidor MCP real em memória, falhas HTTP/abort, contraste com billing existente, metadados declarativos. O ambiente não disponibilizou checkout com dependências do runtime. Executar no checkout com dependências instaladas, conforme scripts vigentes:
```sh
cd packages/runtime
node --import tsx --test providers/candidates/03-commerce/core.test.mjs providers/candidates/03-commerce/runtime.test.mjs
```
Pendências antes de promoção: executar a suíte Node completa, corrigir divergências se existirem, validar integração com executor declarativo da frente 01, ampliar mocks reais de transporte por provedor e implementar drivers remotos faltantes. Nenhuma aprovação de CI ou validação real é alegada. O briefing fixado e AGENTS foram lidos; referências longas consultadas tiveram truncamento de saída, portanto a auditoria integral de todos os documentos associados não está certificada.
