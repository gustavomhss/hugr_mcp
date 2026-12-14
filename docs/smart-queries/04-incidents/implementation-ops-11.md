# OPS-11 — recibo de implementação experimental

**Estado:** candidata isolada, qualificação sintética focal em Linux concluída. Sem registro público, publicação ou merge.

- Especificação congelada: [41b101cf7aa1c22aa4ca520e0016e63ec1f3d37e](https://github.com/gustavomhss/hugr_mcp/commit/41b101cf7aa1c22aa4ca520e0016e63ec1f3d37e).
- Implementação testada: [152bb28ec39239e24589e4a4f6a76be56e4931ae](https://github.com/gustavomhss/hugr_mcp/commit/152bb28ec39239e24589e4a4f6a76be56e4931ae).
- [Workflow OPS-11 candidate (isolated), run 49202138809](https://github.com/gustavomhss/hugr_mcp/actions/runs/49202138809), head exato 152bb28ec39239e24589e4a4f6a76be56e4931ae, status completed, conclusion success. [Job 151361953995](https://github.com/gustavomhss/hugr_mcp/actions/runs/49202138809/job/151361953995). Logs consultados após conclusão, não somente o badge.
- Branch exclusiva: codex/sq-04-incidents. Nenhuma alteração aos 108 diagnósticos, seis investigações, catálogo, lockfile, sessão, launcher ou builder estáveis. Esta rodada selecionou apenas OPS-11, porque não depende dos ledgers históricos ainda não demonstrados para OPS-01/10/12/04.

| Suite Linux | Testes | Aprovados | Falhas | Skips |
|---|---:|---:|---:|---:|
| Frozen decision fixtures and invariants | 20 | 20 | 0 | 0 |
| Actual collectors with strictly simulated provider responses | 11 | 11 | 0 | 0 |
| Existing investigation and provider regression | 51 | 51 | 0 | 0 |
| Total focal | 82 | 82 | 0 | 0 |

Todos os passos do job, incluindo instalação congelada e regressão, concluíram success. Os 20 testes do núcleo incluem os 15 casos de OPS-11 preservados no JSON de especificação. As 11 provas do adaptador utilizam o código real de transporte, coleta, análise e escopo do motor com respostas sintéticas de HTTP/CLI; não usam serviços reais, não acessam credenciais reais e não executam remediação. Confirmam recomendação sem coleta automática do nó sugerido, checks de origem explicitamente selecionados, STS, cobertura parcial, paginação, frescor, permissão e cancelamento. Os 51 testes de regressão são focais, não a matriz Foundation inteira.

## Fronteiras e próximos gates

O compositor é host-only e reside em packages/runtime/experiments/ops-11. Reutiliza batches individuais para contornar a restrição estável de IDs únicos por batch, com coleta sequencial e orçamento global de 180s, sem alterar o motor. O ranking é de alcance investigativo sobre o grafo selecionado, não impacto ou causalidade. A associação de conta PagerDuty é atestada pelo host; AWS usa STS no transporte existente. Sem escopo autorizado, mapeamento, estabilidade das identidades de assinatura ou emissão atestada, não promover decisão afirmativa.

**Não concluídos:** revisão externa independente, qualificação de contas reais, benchmark cego de utilidade e custo, integração estável e Foundation completa. A execução verde não certifica disponibilidade dos dados em um ambiente específico. As outras quatro candidatas permanecem especificadas, não implementadas. O recibo documental posterior não muda nenhum byte dos seis arquivos do commit testado.
