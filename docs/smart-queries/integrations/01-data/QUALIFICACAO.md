# Qualificação complementar de 01-data

**Estado atual: PASS — qualificação sintética concluída e merges confirmados.** Este arquivo preserva tentativas históricas e identifica as evidências atuais separadamente. O gate é a lane dedicada, não uma inferência de sucesso a partir do Foundation.

O PR #87 já foi incorporado à main com Foundation 21/21 (49197054668).
A suíte dedicada dos drivers não é substituída pelos globs do Foundation; não confundir regressão verde com homologação integral de drivers.

## Nova execução Linux efetiva

`node --test adapters.test.mjs composer.test.mjs transport-local.test.mjs`
executado com Node 22.16.0, OpenSSL e endpoints HTTPS exclusivamente em
127.0.0.1. **61 testes: 60 passaram, zero falhas, um skip (Parquet opcional).**
Os seis casos novos exercitam a implementação real de fetch, TLS,
duas páginas REST/GraphQL, erro de certificado, redirect recusado e
403/429 sem propagar detalhes do upstream. Nenhuma credencial de provedor,
rede externa ou conta utilizada.

- Git blob do novo teste executado: `2f9098a07dc6c1e6d3da0836c816b4f29f016c5e`.
- SHA-256 do TAP: `edbf64b9877524ffc91d942123ed2079aba4c35a1905bfc6eb1434c37c4dc40f`.

## Gate de qualificação integral sintética

`drivers-local.qualify.mjs` e `qualify-local.sh` foram adicionados para
execução em Linux descartável com Docker, Node >=22.12, npm e dependências
congeladas do runtime (`pnpm install --frozen-lockfile`). O runner instala
os drivers opcionais com versões fixadas em diretório temporário, sem
alterar manifests/lockfile de produção. As dependências transitivas e tags
major dos containers ainda não são fixadas por digest; a execução deve
registrar as versões/imagens efetivas antes de uma promoção.

    bash packages/runtime/providers/candidates/01-data/qualify-local.sh

O gate executa a suíte principal, HTTPS real, binder/SDK oficial, Parquet
binário real, PostgreSQL e MySQL com views e permissões, MongoDB e ClickHouse
com instâncias descartáveis e S3 com SDK real contra HTTP de loopback.
Todos os bancos recebem apenas registros artificiais e usuários aleatórios
de teste, sem credenciais de provedores. Os containers são criados pelo
teste, publicados apenas em portas efêmeras de 127.0.0.1 e removidos por ID
ao final. Os serviços cobrados BigQuery e Snowflake permanecem
deliberadamente em fixtures, como exigido pelo briefing. Nenhum teste
acessa conta de cliente ou serviço cobrado.

**Limitação anterior à lane dedicada:** runner integral ainda não executado naquele momento, pois o sandbox não possuía
Docker, instalação do runtime ou resolução de GitHub/npm. A autorização posterior do usuário permitiu adicionar a lane Linux
isolada `.github/workflows/sq-data-qualification.yml`. Os resultados a
seguir substituem o estado inicial. Sem promoção ao catálogo estável.

### Primeira execução da lane dedicada

[Run 49200151807](https://github.com/gustavomhss/hugr_mcp/actions/runs/49200151807): 68 testes, 67 aprovados, 1 falha, zero skips. PostgreSQL, MongoDB, ClickHouse, Parquet real, S3 SDK em loopback e binder MCP oficial passaram. MySQL falhou exclusivamente na prontidão da instância descartável, antes da consulta. O teste agora usa o usuário inicializado pelo container para a base sintética, root somente pelo socket local dentro do container para grants, diagnóstico sanitizado de prontidão e identificação da imagem usada. A suíte inteira foi reexecutada nas etapas abaixo, sem relaxar os asserts de leitura e recusa de escrita.

### Diagnóstico da segunda execução

[Run 49200487784](https://github.com/gustavomhss/hugr_mcp/actions/runs/49200487784): 67/68, zero skips; a falha MySQL foi `PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED` (mysql2 3.26.6), não uma regressão na consulta. O driver mantém a proteção introduzida em 3.26.0 ([aviso oficial](https://github.com/sidorares/node-mysql2/security/advisories/GHSA-cc6q-ch5m-cffx)). O teste usa a chave pública RSA do container recém-criado, lida pelo plano de controle Docker, com `allowPublicKeyRetrieval:false`. Nenhum downgrade nem recuperação de chave pela conexão de rede. A chave privada nunca é lida. Os testes de permissão continuam obrigatórios.

### Resultado final da qualificação sintética

**PASS — 68/68 testes, 0 falhas, 0 skips, 0 cancelados.**

- Head qualificado: `d58697e080e54707e63ed062b37fa00a22403c1c`.
- Checkout da lane: `db7d89d1dd81e7f886b2832c5789710bf352b847` (merge de `af7c102e449b818efce1d5c54443db4887fd0e55` com o head).
- [Qualificação Linux 49200945785](https://github.com/gustavomhss/hugr_mcp/actions/runs/49200945785), job 151358133670: binder MCP/SDK oficial, 12 candidatos em fixtures, PostgreSQL/MySQL/MongoDB/ClickHouse reais e descartáveis, Parquet binário, S3 SDK em loopback e HTTPS nativo aprovados.
- [Foundation 49200945789](https://github.com/gustavomhss/hugr_mcp/actions/runs/49200945789): 21/21 jobs aprovados.
- Identidades locais de imagens registradas no log (image IDs SHA-256, não manifest digests):
  - postgres:16 — `sha256:ce81150802644ddfac1db4da9e63be6f2a3818aa6ee98a7a28838aeea65dc37a`.
  - mysql:8.4 — `sha256:32e5836cf9530d670b55a27114f647c7d6bca27efacb87b47f83b41e7362c378`.
  - mongo:7.0 — `sha256:3210401160ca092340cc794e2c26a428032b9b7b17cefc96a7e347d894bb1e02`.
  - clickhouse/clickhouse-server:24.8 — `sha256:1ffa82edee000a42c09313bd9f1293d94c570aee74babc1b3ca9983a35fa597b`.

A proteção de autenticação do MySQL permaneceu ativa e a leitura com usuário restrito e recusa de escrita passaram. BigQuery e Snowflake permanecem fixture-only por decisão de escopo original; nenhuma conta ou credencial real, nem acesso a serviços cobrados. A qualificação sintética não representa homologação live nem promoção ao catálogo estável.

## Fechamento do PR #92 e reconciliação com a evolução posterior

- PR [#87](https://github.com/gustavomhss/hugr_mcp/pull/87), merge `4a7e98b73e3c30f77fe0561a3134acecc9831745`.
- PR [#92](https://github.com/gustavomhss/hugr_mcp/pull/92), merge `1b8a59c58bbdf06b0caef42f76a36d3daad40bcb`, head documental `0a78f9a58c977c653684f93dfd7713c63a39a3cb`: [qualificação final do PR](https://github.com/gustavomhss/hugr_mcp/actions/runs/49205383618) e [Foundation final do PR](https://github.com/gustavomhss/hugr_mcp/actions/runs/49205364816), ambos aprovados (21/21 jobs no Foundation).
- Após os merges, o trabalho do Studio evoluiu os candidatos: extração do parser JSON estrito para `json.mjs`, leitor CSV reutilizável, recusa de resposta HTTP parcial, contabilidade opcional por fonte imutável no compositor e separação do gate descartável em `drivers-local.qualify.mjs`. O pacote Studio limita este grupo a REST, GraphQL, CSV e JSON; o checkout mantém 12 candidatos. Essas alterações pertencem a integrações posteriores, não aos dois PRs originais.
- Evidência posterior mais recente conferida: [qualificação 49339800039](https://github.com/gustavomhss/hugr_mcp/actions/runs/49339800039), job 151831576119, head `17c2c1bb15b20e3eab72b8f23a1275cc0c3538ef`, checkout `8ea05370960d1db055f26cc6e59c05b87622e8e4`: **68/68, 0 falhas, 0 skips, 0 cancelados**. [Foundation 49332492981](https://github.com/gustavomhss/hugr_mcp/actions/runs/49332492981) no mesmo head: 21/21 jobs aprovados. Os logs confirmam PostgreSQL/MySQL/MongoDB/ClickHouse, Parquet binário, S3 SDK, HTTPS e binder.
- Higiene: em `8f48202ff39de92319e6b71098a2261e073c418f` na main foram comparados 22 itens de árvore Git (diretório 01-data e seus arquivos, workflow dedicado, binder, servidor, observation-tool, manifest runtime e lockfile) com o checkout `8ea05370960d1db055f26cc6e59c05b87622e8e4`: todos os SHAs idênticos, sem itens faltantes. Não se extrapola essa igualdade para mudanças futuras nem para a árvore completa do repositório.

O escopo de aceitação da campanha está concluído. BigQuery e Snowflake são fixture-only por desenho; S3 usa SDK real contra servidor sintético, não conta AWS. Não há alegação de produção/live. As limitações de configuração do host e de pinagem transitiva/imagens continuam documentadas como fronteiras de promoção, não como falhas de implementação da rodada.
