# OPS-04 — recibo e consolidação da implementação experimental OPS

**Estado:** cinco candidatas experimentais implementadas e qualificadas no CI Linux focal. Não registradas no MCP estável, não empacotadas, sem merge, release ou ação operacional automatizada.

- Especificação e 94 casos congelados: [41b101cf](https://github.com/gustavomhss/hugr_mcp/commit/41b101cf7aa1c22aa4ca520e0016e63ec1f3d37e).
- Implementação OPS-04 e revisão conjunta testada: [076dca1a750f5a82891a684535333ab530f90187](https://github.com/gustavomhss/hugr_mcp/commit/076dca1a750f5a82891a684535333ab530f90187).
- [CI OPS-04 and all five isolated OPS candidates, run 49318505899](https://github.com/gustavomhss/hugr_mcp/actions/runs/49318505899), head exato 076dca1a750f5a82891a684535333ab530f90187, status completed, conclusion success. Job 151754957030. Logs consultados após conclusão.
- Branch exclusiva codex/sq-04-incidents. Este recibo documental não altera os seis arquivos de implementação e workflow do commit testado.

| Suite | Testes | Aprovados | Falhas | Skips |
|---|---:|---:|---:|---:|
| Frozen cadence fixtures and invariants | 27 | 27 | 0 | 0 |
| Actual collectors with strictly simulated provider responses | 23 | 23 | 0 | 0 |
| Existing provider and investigation regressions across OPS lanes | 146 | 146 | 0 | 0 |
| Previous four isolated OPS candidates | 169 | 169 | 0 | 0 |
| Total focal conjunto | 365 | 365 | 0 | 0 |

Os 27 testes do núcleo incluem os 19 casos congelados OPS-04 (78 asserções iniciais de estado, razão, ação e métricas), mais oito testes de invariantes. Os 23 testes do adaptador exercitam o transporte, coletores e analisadores existentes com respostas sintéticas. A qualificação não comprova contas reais, disponibilidade dos ledgers em produção ou a Foundation completa.

## Semântica e limitações OPS-04

A candidata compara envios consecutivos dentro da mesma janela, regra, canal, estágio e revisão efetiva; não usa um predecessor fora da janela ou de outra revisão. Preserva precisão subsegundo, deduplica identidades e não confunde envio com entrega, ACK, necessidade ou fadiga humana. Grupos mistos com envios precoces priorizam revisão de agrupamento; grupos homogêneos revisados permitem revisão de cadência conforme a política. Não executar silenciamento, alteração de regra ou qualquer ação externa.

O coletor atual do Sentry não fornece versão efetiva de regra; a versão depende de ledger independente aprovado e sem sobreposição ou lacunas no recorte. O coletor PagerDuty observado não classifica mistura por si só: o adaptador valida as aliases locais contra metadados de identidade da mesma resposta, sem nova leitura, e classifica somente alertas com revisão independente e vínculo 1:1 exato. A classificação refere-se à parentage observada na coleta, não prova agrupamento histórico na hora do envio. Contas são atestadas pelo host. Ausência de dados obrigatórios implica abstenção. O piloto suporta uma chave de regra, um serviço/projeto, até 14 dias, 48 envios, 26 grupos, 48 alertas selecionados e 64 revisões.

## Inventário consolidado e recibos

| Candidata | Commit exato testado | CI focal original | Casos congelados | Testes próprios | Total naquele CI |
|---|---|---|---:|---:|---:|
| OPS-11 | [152bb28e](https://github.com/gustavomhss/hugr_mcp/commit/152bb28ec39239e24589e4a4f6a76be56e4931ae) | [49202138809](https://github.com/gustavomhss/hugr_mcp/actions/runs/49202138809) | 15 | 31 | 82 |
| OPS-01 | [8d4f27b3](https://github.com/gustavomhss/hugr_mcp/commit/8d4f27b3e7199263296c87d2f13d0740c52f476b) | [49204360141](https://github.com/gustavomhss/hugr_mcp/actions/runs/49204360141) | 24 | 49 | 181 |
| OPS-10 | [95a8310c](https://github.com/gustavomhss/hugr_mcp/commit/95a8310ca03a6a54e417fe9c2ab4e7bf542facab) | [49205596969](https://github.com/gustavomhss/hugr_mcp/actions/runs/49205596969) | 19 | 46 | 204 |
| OPS-12 | [423afbb9](https://github.com/gustavomhss/hugr_mcp/commit/423afbb9ff24b81af7a12a29c101c211a67d8deb) | [49312178302](https://github.com/gustavomhss/hugr_mcp/actions/runs/49312178302) | 17 | 43 | 229 |
| OPS-04 | [076dca1a](https://github.com/gustavomhss/hugr_mcp/commit/076dca1a750f5a82891a684535333ab530f90187) | [49318505899](https://github.com/gustavomhss/hugr_mcp/actions/runs/49318505899) | 19 | 50 | 365 |
| Total de casos e testes próprios (sem somar regressões repetidas) | — | — | 94 | 219 | — |

Todos os cinco CIs originais tiveram status completed, conclusion success e head conferidos. O CI conjunto final executou 219 testes próprios das candidatas e 146 regressões focais existentes, total de 365, sem falha, skip ou cancelamento. Os 94 casos congelados e suas 394 asserções mínimas foram incorporados aos testes próprios; as contagens de asserções não representam testes separados adicionais. Recibos anteriores: implementation-ops-11.md, implementation-ops-01.md, implementation-ops-10.md e implementation-ops-12.md.

## Gate seguinte, fora da promoção experimental

A implementação isolada está concluída. Ainda não há registro público, distribuição, validação live, revisão externa independente, benchmark cego de utilidade ou Foundation completa. É preciso reconciliar a branch com a main atual e qualificar os contratos e o ambiente antes de qualquer integração estável. As cinco candidatas só devem avançar quando suas pré-condições de evidência existirem; ausência de um ledger obrigatório não autoriza inventar dados. Não declarar merge ou go-live com base nesta qualificação. As 108 ferramentas e seis investigações da base original, seu catálogo, lockfile e launchers não foram alterados por estes commits. Nenhum merge ou release foi realizado.
