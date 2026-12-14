# Verificação executada — candidatos 01-data (recibo histórico inicial)

> Este documento preserva a primeira execução local e seus hashes. Não representa pendências atuais. A qualificação posterior em Linux executou 68/68 testes, sem falhas, skips ou cancelamentos, incluindo bancos descartáveis, Parquet binário e binder MCP. Consulte [QUALIFICACAO.md](QUALIFICACAO.md) para o estado atual e as evidências do merge.

## Execução
- Ambiente: sandbox Linux, Node.js v22.16.0; sem credenciais, sem contas de provedores, sem acesso a serviços externos.
- Os arquivos de código, testes e fixtures foram reconstruídos localmente a partir dos blobs do GitHub e conferidos pelo hash Git. A revisão final acrescentou a impressão digital da população (escopo + conjunto ordenado de coortes) às declarações de capacidade. A ausência dessa impressão em um binding alternativo, quando presente no outro, também é incompatível.
- Comando executado no diretório contendo os arquivos: `node --test adapters.test.mjs composer.test.mjs`.
- Saída: código 0; 55 testes, 54 passaram, 0 falharam, 0 cancelados, 1 pulado.
- Duração reportada pelo Node: 147.986209 ms (não representa latência de provedores).
- SHA-256 do TAP local: `6a76ce072d2d8480d5064e18acc679fec335e7db42ba11a42df90427951a7036`.

## Identidade dos arquivos efetivamente executados
| Arquivo | Git blob SHA-1 |
|---|---|
| adapters.mjs | 7faa3202abdd3207b241941cee7d573ca7ba864e |
| adapters.test.mjs | 090dc9cad3e8888af6f7f0e4c97593ea2c011271 |
| cohort.mjs | 695d3e6f3a0a4a7a8beaeac85600d9db98d3bce3 |
| cohorts.csv | e4ff1bcc52f920ab2512f6a33c84356c505c000e |
| cohorts.json | e6721133d3083bbe8ce27724a22af819c5a8f907 |
| composer.mjs | 2696d5ece453971c518214f2d9b8314ecb64fe5a |
| composer.test.mjs | e6f37f106eb195cce7012674fa7d303dbdad8dde |
| fixtures.mjs | 92c9795a9214666c9db7fc09348eaf14bf27a748 |
| recipes.json | 47927d150dfbe82b8cfa0ca7edc2dbfc65ca90b8 |

## Resultados da execução inicial
- Doze caminhos positivos de adaptadores: PostgreSQL, MySQL, REST, GraphQL, CSV, JSON, Parquet, S3, BigQuery, Snowflake, ClickHouse e MongoDB; CSV/JSON também exercitam arquivos locais reais; Parquet usa cursor simulado; REST/GraphQL usam respostas sintéticas; drivers remotos são simulados.
- A mesma receita retorna delta -34 com PostgreSQL, CSV e binding misto. Reconciliação equivalente retorna 0 e divergência retorna -1. Billing sintético -500 unidades monetárias menores; reconciliação cloud sintética 0.
- Recusas e estados inconclusivos exercitados: capacidade/versão, unidade, granularidade, base temporal, agregação, moeda, população, escopo, janelas, orçamento, metadados ausentes, cobertura/evidências, duplicatas, denominador desconhecido/zero, truncamento, falhas upstream, limites, paginação, concorrência e timeout.
- Parquet round-trip com driver real pulado porque parquetjs-lite não está disponível.
- `binder.test.mjs` não executado: checkout completo e dependências do runtime (incluindo SDK, Zod, tsx) indisponíveis neste ambiente. O código de integração permanece candidato.
- Não executado: CI oficial, servidores SQL reais, SDKs oficiais conectados a serviços, testes de integração com contas. Não há alegação de homologação desses caminhos.

## Critério registrado na etapa inicial
Manter os candidatos fora do catálogo estável e executar a suíte do runtime, binder, drivers opcionais, Parquet real e bancos locais sintéticos. Esses gates de implementação foram posteriormente aprovados e o código incorporado à main (PRs #87 e #92). As condições de promoção individual e acesso a contas live são separadas e não autorizadas nesta campanha; não houve publicação de pacote por esta frente.
