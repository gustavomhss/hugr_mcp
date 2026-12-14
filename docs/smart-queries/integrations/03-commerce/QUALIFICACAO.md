# Commerce — recibo consolidado da qualificação experimental

**Estado em 2026-12-14:** implementado e integrado à main. Escopo de candidato experimental; nenhuma aceitação autenticada por conta real, promoção integral ao catálogo estável ou publicação dos 15 candidatos é inferida.

## Entregas e identidade

| PR | Head qualificado | Merge na main | Foundation | Suite Commerce |
| --- | --- | --- | --- | --- |
| [#89](https://github.com/gustavomhss/hugr_mcp/pull/89) | `298e3d9370413039c123eeea890b145c770b66d5` | `af7c102e449b818efce1d5c54443db4887fd0e55` | [49198368166](https://github.com/gustavomhss/hugr_mcp/actions/runs/49198368166), 21/21 | [37/37](https://github.com/gustavomhss/hugr_mcp/actions/runs/49198368166/job/151349727487) |
| [#96](https://github.com/gustavomhss/hugr_mcp/pull/96) | `2e73406bef0e9f01885ab857d382b5c7324d8d54` | `4b02d70bcdb9f0bb4ec098687427cbaf9c321871` | [49203066912](https://github.com/gustavomhss/hugr_mcp/actions/runs/49203066912), 21/21 | [48/48](https://github.com/gustavomhss/hugr_mcp/actions/runs/49203066912/job/151364891511) |
| [#97](https://github.com/gustavomhss/hugr_mcp/pull/97), regressão posterior | `651d89ed662989b620db806ab1cf0ae4e52048b2` | `bf3374ef220d43b4c695077d6c5c02a4ff908188` | [49352156779](https://github.com/gustavomhss/hugr_mcp/actions/runs/49352156779), 21/21 | [48/48](https://github.com/gustavomhss/hugr_mcp/actions/runs/49352156779/job/151876077737) |

O job Standalone production install executou em cada caso o gate obrigatório Verify isolated commerce candidates through Node and MCP. Logs da suíte final: 48 testes, 48 pass, zero fail, zero cancelled, zero skipped. A execução #96 testou o merge ref `675e93ee7b0067fb53fce08a2750fde9ee13c46c` (base `83177259e33ee6831b9105cce36c7a00ac8986f7`). O run #97 testou a base `c2cac68591df0331df4bb032ade89a3bb98cd795` com o head correspondente. As contagens são execuções da mesma suíte, não somadas como casos independentes.

O arquivo [VERIFICACAO.json](VERIFICACAO.json) mantém os 32 resultados históricos de V8 isolado; seus campos notExecuted e runtime descrevem apenas aquela execução inicial. Os recibos oficiais posteriores não dependem dos shims.

## Verificação incremental por Git

Conferidos individualmente no merge #96 e no snapshot main `bf3374ef220d43b4c695077d6c5c02a4ff908188`: os dez arquivos de implementação, fixtures e testes Commerce são byte-idênticos (Git blob SHA).

| Arquivo em packages/runtime/providers/candidates/03-commerce | Blob |
| --- | --- |
| core.mjs | 62ee118b33bb372a846f0db84d8233d24e0bd1bc |
| reads.mjs | 48d6e333a9e30630904eed323900144c306637a2 |
| exports.mjs | 3fa168d6bd177225341984d7f2fcf9b149f0ce85 |
| composition.mjs | c06e2458bb85ca7f57dde07770193f6627a1707e |
| index.mjs | a30991407e25fce336736ab5f91d45af722aedc1 |
| fixtures.mjs | 1599c3e318668712e3ec8a924d9a5f8df31dee2f |
| core.test.mjs | fcbada7c686481608d562f9e012bafd9874e0e21 |
| runtime.test.mjs | 1a3a3664df1dfff6dbed978806717ecb8c79b9c4 |
| recipes.json | 3e1318ec8aed99acf6e9236409c59b51c045c154 |
| bindings.synthetic.json | 47c80b6dd8df77fe3a0beab3db61e98e626a702e |

O compositor comum e o launcher de receitas evoluíram após #96. A comparação de blobs não substitui a regressão de dependências; a Foundation posterior #97, já com esses incrementos, executou novamente os 48 testes oficiais com sucesso. O recibo se restringe aos snapshots identificados.

## Cobertura e fronteira do produto

- 12/12 alvos com caminhos API e local, Stripe como referência adicional, 15 entradas isoladas. Intercom depende de job de metadados já preparado, Zendesk de métricas e contagens de estado, Amplitude de projeto e janela de upload autorizados; nenhuma leitura irrestrita ou autorização implícita.
- O contrato de face value em BRL, coorte de criação e pagamento integral está exercitado no compositor real. Captura parcial, checkout pendente, diferença de população, janela ou orçamento não viram falso zero ou equivalência.
- As perguntas de pagamentos do Studio reutilizam esse recorte no [PR #101](https://github.com/gustavomhss/hugr_mcp/pull/101). O [guia do Studio](../../README.md) e a [coleta por API](../../live-sources.md) são referências para o produto atual. Os demais candidatos não são automaticamente disponibilizados pelo Studio 1.3 ou pelo catálogo publicado.
- Validação live, comparação independente de utilidade e promoção dos candidatos permanecem fora do escopo experimental original. Nenhuma credencial real, operação de escrita, remediação ou publicação foi realizada nesta frente.

## Reprodução

```sh
cd packages/runtime
node --import tsx --test providers/candidates/03-commerce/core.test.mjs providers/candidates/03-commerce/runtime.test.mjs
```

A higiene atual modifica somente documentação e o recibo JSON, não runtime, fixtures de teste, contratos, catálogo ou workflows.
