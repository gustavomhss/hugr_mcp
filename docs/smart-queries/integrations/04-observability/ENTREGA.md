# Entrega experimental — 04 · Observabilidade e consumo de IA

**Estado: entrega experimental integrada à `main` pela [PR #90](https://github.com/gustavomhss/hugr_mcp/pull/90), sem promoção ao catálogo estável.** Base de briefing: `ea8e2ebbc6f5da22eb08971774683dcb751ec37f`. Não houve chamada a contas de provedores, uso de credenciais, geração de IA, remediação ou publicação. O host é responsável por autorização, origem, identidade, parâmetros, janela e evidência local; o cliente MCP recebe somente um snapshot validado de argumentos vazios.

## Cobertura implementada (11/11 alvos, mais uma composição local)

Todas as integrações têm fixture sintética. A documentação pública de API foi consultada para cada família de endpoints. As permissões abaixo são requisitos de operação futura, não credenciais usadas. A validação de compatibilidade com serviço real ainda não foi executada.

| Alvo | Operação / fonte oficial | Decisão candidata | Escopo e limites |
|---|---|---|---|
| Datadog | GET /api/v1/query — [Query timeseries points](https://docs.datadoghq.com/api/latest/metrics/query-timeseries-points/) | Latência sustentada acima de limiar vs lacunas | API key + application key com leitura de métricas; gauge instrumentado hugr.work.latency em ms, rollup AVG; interval em ms, série única. Unidade ausente depende de contrato de instrumentação explícito. |
| Grafana | GET /api/datasources/uid/{uid} e proxy UID — [Data source HTTP API](https://grafana.com/docs/grafana/latest/developers/http_api/data_source/) | Mesmo gauge fresco do Prometheus pelo datasource selecionado | Conta de serviço com leitura/query do datasource; só tipo prometheus e UID autorizado. Não é qualquer painel ou datasource. |
| Prometheus | GET /api/v1/query_range — [HTTP API](https://prometheus.io/docs/prometheus/latest/querying/api/) | Três avaliações consecutivas acima de limiar; distinguir zero de ausência | Leitura do endpoint autorizado; gauge custom hugr_work_latency_seconds com service exato; filtra lookback antigo, recusa múltiplas séries. Não é p95 nem média ponderada por requisição. |
| New Relic | POST /graphql (somente leitura NerdGraph) — [NRQL tutorial](https://docs.newrelic.com/docs/apis/nerdgraph/examples/nerdgraph-nrql-tutorial/) | Média de Transaction sustentada com observações não vazias | API user key com leitura da conta; appName e account selecionados, SINCE/UNTIL em epoch ms, buckets em segundos; cobertura de amostragem desconhecida. |
| Grafana Loki | GET /loki/api/v1/query_range — [Loki HTTP API](https://grafana.com/docs/loki/latest/reference/loki-http-api/) | Volume de logs error observado sustentado vs entrega incerta | Tenant/endpoint de leitura selecionados; só contagem agregada, sem retornar linhas de log. Não presume ausência de erro quando não há logs; janela LogQL terminada no instante de avaliação. |
| Honeycomb | GET /1/query_results/{dataset}/{id} — [Get Query Result](https://docs.honeycomb.io/api/query-data/get-query-result) | p95 reportado sustentado em resultado existente | Configuration key com acesso de leitura a resultados/dataset; resultado completo, consulta absoluta e filtro service.name exatos, P95(duration_ms), sem breakdown. Não cria consultas nem resultados; amostragem desconhecida. |
| OpenTelemetry | Evidência local OTLP JSON — [OTLP](https://opentelemetry.io/docs/specs/otlp/) e [Metrics Data Model](https://opentelemetry.io/docs/specs/otel/metrics/data-model/) | Intervalo do p95 de histogramas delta; prova inferior do limiar | Sem rede; export sanitizado, serviço e stream selecionados. Histograma explícito em s, contagens consistentes, janelas delta contíguas esperadas; sem percentil interpolado, exemplars ou atributos de requisição. Não coleta direto de um receiver e recusa cumulative. |
| OpenAI | GET /v1/organization/usage/completions e /v1/organization/costs — [Usage](https://developers.openai.com/api/reference/resources/admin/subresources/organization/subresources/usage/methods/completions), [Costs](https://developers.openai.com/api/reference/resources/admin/subresources/organization/subresources/usage/methods/costs) | Revisar cache, volume observado e cobertura de custo reportado | Admin API key da organização autorizada; uso de completions agrupado por modelo, custos organizacionais sem agrupamento; buckets UTC diários, paginação; relatório não é fatura nem custo exclusivo de completions. |
| Anthropic | GET /v1/organizations/usage_report/messages e /v1/organizations/cost_report — [Usage and Cost API](https://platform.claude.com/docs/en/manage-claude/usage-cost-api) | Separar tokens sem cache, leitura/escrita de cache e custo legado | Admin API key da organização; custos em centavos USD convertidos para USD; relatório legado exclui Priority Tier, logo custo sempre parcial quando presente. API analítica mais nova não implementada. |
| OpenRouter | GET /api/v1/generation?id= — [Get generation](https://openrouter.ai/docs/api/api-reference/generations/get-generation) | Duplicatas de gerações selecionadas; custo gateway vs BYOK | API key autorizada para gerações existentes; IDs explícitos, tokens nativos, custo gateway reportado, sem custo upstream inferido. Não enumera todo o universo. |
| Langfuse | GET /api/public/v2/observations — [Public API](https://langfuse.com/docs/api-and-data-platform/features/public-api) | Traces/generations distintos vs duplicatas; custo estimado | Credenciais de leitura do projeto (Basic ou mecanismo suportado pelo deployment); v2, janela, cursor, projeto validado, apenas grupos core/usage/model; sem prompt, input/output ou metadata no resultado. V1/self-hosted antigo não implementado; cobertura sempre parcial quando há dados. |

A composição **ai_cost_per_work** é local: cruza fatura independente explicitamente atestada, trabalho concluído e evidência de provider/gateway/trace/estimate. Não confunde cobertura de trace com universo de cobrança; não atribui custos a clientes.

## Contratos e comportamento

- `packages/runtime/providers/candidates/04-observability/index.mjs`: export nomeado `collectors`, 12 IDs prefixados; sem efeito colateral no registro estável. Schemas Zod strict para configuração/resposta, `collect(options, io)` assíncrono; compatibilidade exercitada com `collectTask` e `bindTask` do bundle real da base, conforme recibo de replay offline.
- `metrics.mjs`: grades explícitas, ausência como null, zero observado, três observações consecutivas estritamente acima do limiar. Não confundir sinal observado com causa ou SLO. Amostragem, warnings e entrega de logs incerta impedem cobertura completa. Histogramas OTLP têm intervalos (start,end]; Loki usa avaliação final; as etiquetas dos bins não tornam esses contratos equivalentes a gauges.
- `ai.mjs`: buckets fechados (atestado pelo host), cursor terminal, hashes dos IDs, modelo e valores agregados; reportado não é faturado. Cache desconhecido é null. OpenAI não faz join de custo organizacional por modelo; Anthropic usa granularidade de descrição para custo e não soma com gateway. Não se deduz preço real de tabela.
- `analysis.mjs`: `counterDelta` exclui resets e lacunas do trabalho observado; helper local, não endpoint de contador adicional. `histogram` prova intervalo, não inventa valor exato. `compareWitness` exige igualdade de capacidade, unidade, grão, base temporal, agregação, escopo e moeda; janelas iguais para reconcile, adjacentes e de mesma duração para compare. Não converte automaticamente unidade. `priceEstimate` calcula estimativa local com tabela versionada fornecida pelo host, categorias exclusivas, USD por milhão de tokens; não chama API e não marca estimate como billed.
- `host-io.mjs`: somente rotas previstas; origens oficiais fixas ou deployment custom selecionado pelo host; HTTPS ou loopback HTTP custom. 32 chamadas serializadas, máximo 1 MiB/resposta e 4 MiB/sessão, 10 s padrão/request, 60 s máximo/sessão, sem retries, sem redirects, sem credenciais no envelope. Não é sandbox para código host malicioso. POST existe só para leitura NerdGraph. Payload final do coletor limitado a 18.500 bytes.
- `recipes.json`: duas receitas no formato do briefing, com cinco bindings e observações sintéticas verificáveis; é um witness local, não um segundo interpretador global. Catálogo dos exemplos é isolado. `fixtures.mjs`: onze respostas sintéticas. `analysis.test.mjs` e `candidates.test.mjs`: suítes Node.

### Decisões demonstradas com dados sintéticos

1. Gauge Prometheus de 0,25 s em três avaliações e Grafana/Prometheus de 0,50 s nas três avaliações seguintes: delta +0,25 s, sem conversão. Mesma janela, mesma unidade e mesma média: delta 0. A troca por Datadog em ms/rollup AVG é recusada; outra janela deslocada é recusada; ausência de amostra leva a inconclusivo. Esses resultados foram demonstrados pelos witnesses declarados, e a coleta sintética equivalente passou no replay offline de adaptadores documentado abaixo.
2. Contador 10 → 15 → reset 2 → scrape faltante → 20 → 23: somente 8 unidades observadas; 1 reset e 1 lacuna. Um p95 no bucket aberto (0,2 s, +inf) não deve ser apresentado como 0,2 s exato.
3. Fatura independente USD 20, gateway reportado USD 20, trace estimado USD 19, estimativa local USD 18: custo faturado USD 20, não USD 77. Uma cópia repetida de request gateway é deduplicada; somente alias de correlação do host, janela e unidade compatíveis unem gateway e trace. Divergência de tokens ou janela permanece explícita. O alias deve designar a mesma população e semântica de tokens, não apenas nomes iguais. Se houver faturas sobrepostas, conflito ou ausência de atestado, o resultado faturado é inconclusivo.
4. USD 20 / 10 trabalhos = USD 2 por trabalho; USD 60 / 20 trabalhos = USD 3 por trabalho. Aumento unitário USD 1; efeito isolado de volume USD 20. O restante pode exigir investigar mix de modelos, cache, tarifas e retries: não é automaticamente causal.
5. Tabela de preço sintética versionada com quatro categorias de 1 milhão de tokens (2, 0,5, 3, 4 USD/milhão) = estimativa USD 9,50. Cache ausente ou validade incompatível rejeita. Preços e valores são sintéticos, não preços comerciais.

## Verificação realmente executada

- Node v22.16.0, Linux, `node --test analysis.test.mjs`: **11 pass, 0 fail, 0 skipped**, 96,4241 ms. Arquivos reproduzidos no ambiente isolado e comparados via `git hash-object` com os blobs remotos:
  - analysis.mjs: 8bc705c9c0b1287b775db84ee8c0a503261d5395
  - analysis.test.mjs: 0f626327732fbab41a85ad443c922c026ce688e1
  - recipes.json: 7616889087a9220f0657156678373028ae316e9d
- Execução adicional do mesmo núcleo em V8 isolado: 11/11 casos, 44 asserções, após substituir exclusivamente imports, leitura JSON e harness de test/assert. Não contar como testes independentes.
- Análise sintática auxiliar V8 dos oito módulos (imports/exports removidos para parsing, import.meta substituído): 8/8. Não valida módulos importados, Zod ou runtime.
- Na rodada inicial, a suíte `candidates.test.mjs` continha 18 casos (11 alvos + 7 contratos transversais) e **não foi executada**: a rede do container não resolve github.com/registry.npmjs.org e as dependências Zod, SDK MCP e tsx não estão instaladas. O conector GitHub possibilitou leitura/escrita, não execução do checkout. Com dependências existentes em checkout autorizado, a partir da raiz:

```sh
node --test packages/runtime/providers/candidates/04-observability/analysis.test.mjs
cd packages/runtime
node --import tsx --test providers/candidates/04-observability/candidates.test.mjs
```

## Limites e gates de qualificação futura (sem promoção nesta entrega)

- Antes da promoção, executar também a suíte original com o cliente SDK oficial em checkout CI; o replay Linux com bundle e peer JSON-RPC sintético passou (ver recibo abaixo). Não confundir esse replay com execução do workflow Foundation.
- Confirmar os formatos exatos em versões/deployments e limites de cada API por revisão de contrato e fixtures adicionais; algumas respostas opcionais são recusadas deliberadamente. Não houve validação live.
- Não há catálogo estável, descoberta automática, ingestão de traces arbitrários, cálculo de fatura a partir de relatórios, normalização multi-moeda, reconciliação contábil com precisão decimal exata, atribuição de cliente, histórico de preços reais, custo de Priority Tier, nem prova de cobertura universal.
- O host deve garantir o vínculo do escopo a conta, organização, projeto, datasource, tenant ou export autorizados; o payload isolado não comprova essa identidade sozinho. Dados sensíveis não devem ser incluídos na configuração host, nem nos aliases.
- Todas as fontes do briefing foram solicitadas ao conector; a saída de leitura em lote de referências extensas foi truncada, então não se afirma leitura manual integral de todos os anexos. Foram conferidos o briefing fixado, AGENTS, padrões de arquitetura, binder, transporte, servidor e contratos relevantes, com consulta à documentação pública de API.

## Recibo adicional — qualificação offline antes do merge da PR #90

Código/fixtures/testes recuperados no commit `a56f22f2bd018dc4e6e5805dc1a5c901f34b97f7`. Foi desativada a interpolação Datadog (ver [documentação oficial](https://docs.datadoghq.com/dashboards/functions/interpolation/)); Honeycomb rejeita resultado HTTP 200 com erro e alterações na semântica da consulta. Acrescentada contraprova para ambas as condições.

### Identidade e execução

- Artefato experimental da [Foundation da base comum, run 49188211956](https://github.com/gustavomhss/hugr_mcp/actions/runs/49188211956), ID 16706569717. `sha256sum -c SHA256SUMS` aprovou arquivo tgz e recibo de build. Archive SHA-256: `af8e555cd56a2264f6801e9b5c94ef9d1b1b24089e975b43f95890b3d280c63d`; bundle `lib/local-decisions.mjs`: `6b55742d5fd4d30d4674ff4c1f0b50c8186c7a8fe4b48054ae46930c9a60bdea`. O bundle contém Zod 4.4.3 e MCP SDK 1.29.0 do projeto.
- Git hashes dos sete arquivos reconstruídos localmente coincidem exatamente com os blobs remotos:

| Arquivo | Git blob SHA |
|---|---|
| analysis.mjs | 8bc705c9c0b1287b775db84ee8c0a503261d5395 |
| metrics.mjs | 3f1c4adb82c109fae5e854a0790aa7b99c87f224 |
| ai.mjs | d569d41e9f49a8eb9f4955ae523559dc0540fd52 |
| host-io.mjs | b5dcde50c67130c2d7cced27e87b47c5a23cd009 |
| index.mjs | 99333d4cb40099a3c6aaddb57977120eb7f3a79e |
| fixtures.mjs | 76dcc4fec306d9beb18ac87ca924179ce202c6b9 |
| candidates.test.mjs | 2c0e611e370381287e73d4a3c91163aa546805db |

Em diretório temporário, substituir somente a chamada final `await runLocalDecisions();` de uma **cópia do bundle** por:

```js
init_bind(); init_server3(); init_transport(); init_external();
export { external_exports as z, collectTask, bindTask, createLocalServer, CollectionFailure, StdioServerTransport };
```

Os imports de Zod, binder, transporte e servidor foram ligados a esses exports reais. Nada foi alterado nos analisadores, fixtures, envelopes, validação de schema ou asserções. A cópia de `candidates.test.mjs` substituiu apenas os dois imports do cliente oficial e InMemoryTransport por um peer JSON-RPC sintético (cliente SDK não incluído no bundle). O peer enviou initialize, notifications/initialized, tools/list e tools/call ao servidor real, sem listener de rede. A cópia temporária não é parte da distribuição.

Comando: `node --experimental-strip-types --test candidates.bundle.test.mjs` (Linux x86_64, Node 22.16.0). **19/19 PASS, 0 fail, 0 skipped, 524.116405 ms.** TAP SHA-256 `ebd4e2fb52d7e74ae2fbc268c90bfdeae7023e315f0474f449255eb31720055c`. A primeira tentativa sem a flag de type stripping falhou na extensão .ts do wrapper; o rerun com a flag passou. Nenhum teste foi enfraquecido.

- 11/11 fixtures de provedores com coleta, schemas estritos, fingerprint, bindTask e invoke real, incluindo rejeição de campos adicionais.
- 8/8 casos transversais: troca de fonte, escopo/cobertura, ciclo de cursor, OTLP cumulativo, falhas e limites de transporte, custo unitário, JSON-RPC MCP, e interpolação/consulta alterada.

**Limite:** é execução offline em Node usando o runtime real de um artefato de base verificado, não execução de toda a suíte original com cliente oficial/tsx em checkout completo. O workflow Foundation da PR é gate de regressão independente e não descobre automaticamente estes testes aninhados. A PR #90 não alterou o workflow nem promoveu o catálogo. Todos os provedores foram simulados. A revisão individual para exposição futura permanece necessária.

## Fechamento da implementação experimental — 2026-12-14

| Evidência | Resultado |
|---|---|
| [PR #90](https://github.com/gustavomhss/hugr_mcp/pull/90) | MERGED em 2026-12-14 03:26:21 UTC |
| HEAD da entrega | `b0eed32a48da84126e7490b40fc9ab5a0e66ab05` |
| [Merge commit](https://github.com/gustavomhss/hugr_mcp/commit/0bd0e671fd16d246305721aa969e9b79125b0d7e) | `0bd0e671fd16d246305721aa969e9b79125b0d7e` |
| [Foundation da PR, run 49198146181](https://github.com/gustavomhss/hugr_mcp/actions/runs/49198146181) | 21/21 jobs success; Foundation gates success |
| [Foundation pós-merge, run 49205340326](https://github.com/gustavomhss/hugr_mcp/actions/runs/49205340326) | 21/21 jobs success; Foundation gates success |
| [Foundation da main auditada, run 49313400082](https://github.com/gustavomhss/hugr_mcp/actions/runs/49313400082) | 21/21 jobs success; Foundation gates success, HEAD `2d854364bec561794398c39ac8ab5b4ab68ae8c0` |
| Testes de candidato registrados no recibo anterior | 11 núcleo + 19 replay offline = 30 casos aprovados; não contar as 44 asserções V8 como casos adicionais |
| Escopo pós-merge | Nenhuma alteração nos arquivos da frente 04 entre o merge e a main auditada |

O merge experimental encerrou a entrega de implementação isolada, com 11 integrações candidatas e uma composição local. As exceções de drift da base aprovadas pelo usuário referiam-se à alteração do Foundation da frente Commerce e às adições independentes de Release Intelligence. Não houve merge de promoção, publicação ou inclusão no catálogo estável nesta campanha.

**Distinção obrigatória:** o Foundation verde é um gate de regressão do repositório, não uma execução comprovada das suítes da frente 04. Na main auditada, o workflow executa as suítes das frentes 01–03, mas não possui comando que selecione `providers/candidates/04-observability/*.test.mjs`. O recibo offline usa o servidor e o binder reais com peer JSON-RPC sintético; o teste original com cliente SDK oficial não está comprovado. A qualificação individual, a execução direta desse teste e qualquer verificação live autorizada pertencem ao próximo gate, não à higiene documental. Não foram modificados workflows para mascarar essa lacuna. A execução futura deve preservar o escopo, as garantias read-only e as limitações acima.

Para retomar a implementação, consulte o merge commit e os recibos acima; o [README](README.md) é o briefing histórico, não uma fila de trabalho ativa.
