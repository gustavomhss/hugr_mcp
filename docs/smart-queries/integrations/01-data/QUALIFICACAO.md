# Qualificação complementar de 01-data

O PR #87 já foi incorporado à main com Foundation 21/21 (49197054668).
A suíte de candidatos não é coberta pelos globs atuais do Foundation; não
confundir regressão verde com homologação integral de drivers.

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

`drivers-local.test.mjs` e `qualify-local.sh` foram adicionados para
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

**Ainda não executado:** runner integral, pois o sandbox atual não possui
Docker, instalação do runtime ou resolução de GitHub/npm. Não há
workflow autorizado que execute essa pasta. A inclusão de uma lane Linux
isolada de qualificação exige extensão explícita do escopo original
(que proíbe alterações de workflows). Sem essa execução não se afirma
homologação integral. Sem promoção ao catálogo estável.

### Primeira execução da lane dedicada

[Run 49200151807](https://github.com/gustavomhss/hugr_mcp/actions/runs/49200151807): 68 testes, 67 aprovados, 1 falha, zero skips. PostgreSQL, MongoDB, ClickHouse, Parquet real, S3 SDK em loopback e binder MCP oficial passaram. MySQL falhou exclusivamente na prontidão da instância descartável, antes da consulta. O teste agora usa o usuário inicializado pelo container para a base sintética, root somente pelo socket local dentro do container para grants, diagnóstico sanitizado de prontidão e identificação da imagem usada. A suíte inteira deve ser reexecutada, sem relaxar os asserts de leitura e recusa de escrita.

### Diagnóstico da segunda execução

[Run 49200487784](https://github.com/gustavomhss/hugr_mcp/actions/runs/49200487784): 67/68, zero skips; a falha MySQL foi `PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED` (mysql2 3.26.6), não uma regressão na consulta. O driver mantém a proteção introduzida em 3.26.0 ([aviso oficial](https://github.com/sidorares/node-mysql2/security/advisories/GHSA-cc6q-ch5m-cffx)). O teste usa a chave pública RSA do container recém-criado, lida pelo plano de controle Docker, com `allowPublicKeyRetrieval:false`. Nenhum downgrade nem recuperação de chave pela conexão de rede. A chave privada nunca é lida. Os testes de permissão continuam obrigatórios.
