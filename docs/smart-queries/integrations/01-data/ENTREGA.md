# Entrega — candidatos de dados e composição declarativa

Status: **experimental, sem promoção, sem validação em conta real**. Base da sessão
`1123b0123fd41ce4ee1798e5abaea29fbbd2ed1c`. Nenhuma alteração no catálogo,
workflow, dependências de produção, launcher ou manifests. O diretório
`packages/runtime/providers/candidates/01-data/` é o único lugar com código.

## Decisão que a ferramenta ajuda a tomar

Uma queda de conclusões pode refletir mudança no volume, mistura de coortes ou
piora dentro da mesma coorte. Para cada fonte, selecione duas janelas UTC em
segundos [start,end), consecutivas e de mesma duração, uma população explícita
(scope), coortes previstas, registros disjuntos e cobertura atestada pelo host.
Cada registro tem id único, scope, cohort, at (completed_at_utc), numerator
(contagem concluída) e denominator (unidades elegíveis, nullable). Um zero
explícito não é ausência. Um denominador desconhecido impede a análise de taxas
mas não apaga uma contagem completa; um denominador zero não vira taxa zero.
A presença de chaves repetidas, grupos ausentes ou truncamento impede afirmar
totais exatos. A fonte não prova sozinha que os registros são disjuntos, que a
extração foi completa ou que a população de duas fontes é idêntica; isso é um
contrato de seleção a ser verificado pelo host, não inferido pelo programa.

Fixture: fast 80/100 e slow 20/100 antes; fast 8/10 e slow 58/290 depois.
Volume 200 → 300; conclusões 100 → 66; taxa 50% → 22%. Mantendo a mistura
anterior e aplicando taxas recentes, a taxa modelada permanece em 50%. O delta
de -28 pontos percentuais vem da mistura, não de queda intracoorte no cenário.
Mantendo taxa anterior e alterando só o volume, seriam +50 conclusões; o restante
do delta de contagem é -84. Investigar por que o tráfego passou a outras coortes
antes de atribuir a queda a uma regressão. Não há afirmação causal. A
contraprova reduz as duas taxas recentes e passa a mostrar piora intracoorte.

Reconcile usa a mesma janela e população, com a mesma medida; uma diferença
entre fontes é uma divergência de evidência, não prova de qual está correta.
A contagem não substitui a taxa, receitas não substituem custos e contas ou
calendários distintos não são equivalentes.

## Matriz de implementação

Todos os alvos têm caminho de coleta concreto com contratos estritos e
projeção comum, não catálogo de endpoints. "Mock" abaixo significa a
superfície de driver/operação exercitada pelas fixtures; não é homologação do SDK,
serviço ou permissões em conta. Consulte os recibos de execução separadamente.

| Alvo | Leitura e modo | Fonte oficial / implementação | Permissões e limitações |
|---|---|---|---|
| PostgreSQL | Direto: pg.Client.query com texto fixo, binds $1–$4, ANY e LIMIT 129. | [node-postgres queries](https://node-postgres.com/features/queries) | SELECT na view hugr_cohort_evidence no schema isolado; role read-only e statement_timeout <= 10s; cliente pg fornecido pelo host. Mock; sem execução em servidor SQL nesta rodada. |
| MySQL | Direto: mysql2 promise execute, binds fixos e LIMIT 129. | [mysql2 prepared statements](https://sidorares.github.io/node-mysql2/docs/documentation/prepared-statements) | SELECT na view no database selecionado, read-only, MAX_EXECUTION_TIME e timeout da conexão. Mock; sem servidor SQL. |
| REST | Direto: GET registrado cohortEvidence, parâmetros fixos e cursor opaco. | [Fetch API](https://developer.mozilla.org/en-US/docs/Web/API/Fetch_API/Using_Fetch) | Endpoint HTTPS de host autorizado; token somente leitura, sem redirect. Contrato de endpoint específico, não API universal. Mock de Response e paginação. |
| GraphQL | Direto: query CohortEvidence fixa, variáveis, paginação. | [GraphQL response](https://graphql.org/learn/response/) e [pagination](https://graphql.org/learn/pagination/) | Endpoint/schema explicitamente selecionado, autorização de leitura; sem mutation ou documento livre. Int epoch até 2038; qualquer errors impede conclusão. Mock de Response. |
| CSV | Local: leitor separado, cabeçalho fixo, aspas, CRLF/LF, denominador vazio = null. | [RFC 4180](https://www.rfc-editor.org/rfc/rfc4180.html) | Arquivo/bytes preselecionados pelo host, UTF-8; subconjunto restrito, IDs não sensíveis. Fixture textual e caminho local. |
| JSON | Local: array estrito, nomes de campos repetidos rejeitados. | [RFC 8259](https://www.rfc-editor.org/rfc/rfc8259.html) | Arquivo/bytes host, sem JSONPath ou caminhos de cliente. Fixture textual e caminho local. |
| Parquet | Local: magic, schema, cursor de seis colunas e close; leitor distinto. | [Apache Parquet format](https://parquet.apache.org/docs/file-format/), [parquetjs-lite reader](https://github.com/ThiagoAnunciacao/parquetjs-lite) | Driver MIT opcional parquetjs-lite. Host deve isolar decodificador em processo com memória/CPU limitadas; bytes comprimidos não limitam alocação interna. Mock de cursor explicitamente NÃO é binário real; teste adicional gera binário com driver instalado. |
| S3 | Direto: GetObjectCommand com Bucket/Key/VersionId fixados, versão verificada, stream para CSV/JSON/Parquet. | [AWS SDK v3 GetObject](https://docs.aws.amazon.com/AWSJavaScriptSDK/v3/latest/client/s3/command/GetObjectCommand/) | s3:GetObjectVersion para objeto autorizado, KMS decrypt apenas quando necessário, sem listagem. Driver opcional @aws-sdk/client-s3. Custos explícitos e guard do host; fixture de transporte. |
| BigQuery | Direto: createQueryJob, GoogleSQL com parâmetros, maximumBytesBilled, jobTimeoutMs, getQueryResults sem auto-pagination. | [Node client](https://cloud.google.com/nodejs/docs/reference/bigquery/latest/bigquery/bigquery), [getQueryResults](https://docs.cloud.google.com/bigquery/docs/reference/rest/v2/jobs/getQueryResults) | Job user no projeto e leitura apenas na view selecionada, defaultDataset/location host; cliente @google-cloud/bigquery; próxima página torna parcial; cancel best-effort. Fixture somente. |
| Snowflake | Direto: execute com binds fixos, aliases normalizados e LIMIT 129. | [Node execute](https://docs.snowflake.com/en/developer-guide/node-js/nodejs-driver-execute), [cost controls](https://docs.snowflake.com/en/user-guide/cost-controlling-controls) | Role SELECT/USAGE limitado ao warehouse/database/schema/view, statement/queue timeout e resource monitor do host; snowflake-sdk. Cancel best-effort, custo por query não garantido pelo monitor; fixture somente. |
| ClickHouse | Direto: query com query_params, JSONEachRow, readonly, max_execution_time, max_bytes_to_read e overflow throw. | [JS client](https://clickhouse.com/docs/integrations/language-clients/js/index) | SELECT em view/database fixos, role read-only, cliente @clickhouse/client; maxScanBytes obrigatório e aprovação de custo se metered. Fixture somente. |
| MongoDB | Direto: collection.find com filtro de scope/tempo/coortes, projection, limit e maxTimeMS, cursor close. | [Node find](https://www.mongodb.com/docs/drivers/node/current/crud/query/retrieve/), [cursor](https://www.mongodb.com/docs/drivers/node/current/crud/query/cursor/) | find na coleção/view previamente selecionada, role de leitura; driver mongodb com suporte ao signal. Fixture somente. |

## Contrato e limites

`index.mjs` exporta `collectors` com 12 IDs `01-data/<provider>_cohort`,
`name`, `description`, `kind`, schemas Zod estritos de config/answer e
`collect(options,io)`. Os modos local são CSV/JSON/Parquet; os demais direct.
Nenhum é registrado globalmente. A escolha explícita de fonte, credenciais,
conexão, arquivo, operação, população e intervalo pertence ao host. O binder
existente publica argumento vazio; não recebe SQL, URLs, paths, documentos,
credenciais ou opções de conexão. Config não inclui destinos; `io.source`
é um objeto privado do host com provider, selection idêntica à config, client
ou recurso previamente selecionado. `io.now` deve fechar a janela. A execução
real requer os drivers externos opcionais e clientes com privilégios/limites
já configurados, sem instalação automática; o host controla TLS, schema,
rede, retry do SDK (desabilitar ou limitar), timeouts do servidor, quotas e
ciclo de vida das conexões. Nenhuma credencial é incluída no options, connection
do binder, resultados ou erros. O campo at deve representar segundos UTC
inteiros, não timestamp em ms; IDs de origem devem ser aliases não sensíveis.

Máximo 128 registros aceitos + 1 testemunha de truncamento; 16 coortes;
1 MiB por coleta HTTP/arquivo/objeto, 4 páginas HTTP, 10 s por coleta,
até 4 coletas concorrentes e uma por instância de fonte. Não há retries do
adapter. O slot permanece ocupado até a operação subjacente terminar. Drivers
que materializam resultados exigem limites de resposta/scan e timeouts do
servidor antes da chamada; não se afirma cancelamento forçado de drivers.
O host deve validar as flags readOnly/serverLimits/costGuard contra
configuração efetiva. Para serviços com cobrança, maxChargeMinor é uma reserva
explícita de centavos de USD, não medição de tarifa ou garantia de custo real;
BigQuery também limita bytes faturados e Snowflake depende de limite real no
warehouse. Não use se esses limites não puderem ser estabelecidos. Para
REST/GraphQL e ClickHouse pagos, marque metered. Para S3/BigQuery/Snowflake
aprovação explícita é sempre exigida. Respostas fora dos limites, escopo errado,
autorização negada, rate limit e timeout nunca viram números. Nenhum acesso,
custo, credencial, remediação ou conexão a conta real foi necessário.

O resultado tem os totais por período/coorte, gaps, estado, comparação de
volume/mistura/taxa, observações escalares e SHA-256 da projeção normalizada
e seleção. SHA identifica a evidência local; não prova autenticidade da
fonte nem substitui uma assinatura. Resultados limitados a 18.000 bytes
antes do binder, cujo envelope tem o limite canônico de 20.000 bytes.

## Composição declarativa (protótipo interno)

`composer.mjs` não coleta, não usa eval, não inicia servidor e não importa
outros candidatos. `projectCatalog(toolsList, declarations)` exige associação
explícita entre descriptor read-only de argumento vazio e metadados
declarados pelo adaptador. Ferramentas sem metadata são excluídas.
`declaration(provider, options, io)` fornece metadata e limite de custo a
partir da seleção autorizada. `compile(recipe, bindings, catalog, budget,
windows)` valida tudo antes da coleta: IDs únicos, versão, operadores
fechados, roles, eixos semânticos (capability, unit, grain, timeBasis,
aggregation, scope/universo, currency), orçamento somado, janelas previstas.
Nenhuma escolha de provider automática. Custos são contabilizados
conservadoramente por role, mesmo quando o mesmo snapshot poderia ser reusado.
`evaluate(recipe, bindings, catalog, budget, observations)` revalida o plano,
janelas efetivas e cobertura; calcula diferença assinada right-left, com
origens e digest. Observações são evidências locais confiáveis do host, não
inputs livres de clientes. Uma diferença de etapa não é uma medida bruta:
steps só podem referenciar roles de entrada, logo ciclos/step-as-scalar são
recusados. Apenas compare/reconcile; não existe execução de expressões livres.
Limites de orçamento são extensões explícitas do exemplo ilustrativo do
briefing; os demais eixos e chaves foram mantidos.

Receitas em `recipes.json`: compare_completed_units (mesma receita PG, CSV,
misto); reconcile_completed_units (mesma janela PG/CSV); compare_gross_capture
(fixtures sintéticas de API/exportação com mesma base de captura); reconcile_cloud_cost
(fixtures sintéticas de API/statement, mesma conta, UTC, USD, custo unblended).
Billing/cloud são fixtures de contratos escalares, não novos drivers de cobrança
nem integração com branches irmãs. Alterar unidade, moeda, grão, agregação,
tempo, população ou versão recusa a substituição antes da leitura.
Cobertura parcial/ausente ou evidência sem digest torna inconclusivo.

## Verificação e fronteira de integração

Com Node >=22.12, a suíte principal usa apenas stdlib:

    node --test packages/runtime/providers/candidates/01-data/adapters.test.mjs packages/runtime/providers/candidates/01-data/composer.test.mjs

Em checkout completo (dependências congeladas do runtime já instaladas):

    cd packages/runtime
    node --import tsx --test providers/candidates/01-data/binder.test.mjs

O teste de binder usa o servidor existente e InMemoryTransport oficial,
registro isolado com exatamente 12 candidatos, descoberta/invocação e
rejeição de parâmetros. Sem segundo servidor de produto. A suíte com driver
Parquet real é opcional e deve rodar em CI de qualificação com versão pinada.
SQL real e drivers externos não estão instalados neste ambiente; testes de
mock não equivalem a execução no backend. O registro de execução efetiva
deve ser lido junto a esta entrega; não promover antes de CI Linux, teste
com os drivers reais em recursos sintéticos e revisão individual de fontes,
custo, cancelamento, isolamento, permissões e schema. Nenhuma alteração
nos 108 diagnósticos ou seis investigações existentes.
