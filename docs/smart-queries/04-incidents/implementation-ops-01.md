# OPS-01 — recibo de implementação experimental

**Estado:** candidata isolada, qualificação sintética focal Linux concluída. Não registrada no MCP estável, não empacotada, sem merge, release ou ação sobre incidentes.

- Especificação e 94 casos congelados: [41b101cf](https://github.com/gustavomhss/hugr_mcp/commit/41b101cf7aa1c22aa4ca520e0016e63ec1f3d37e).
- Implementação testada: [8d4f27b3e7199263296c87d2f13d0740c52f476b](https://github.com/gustavomhss/hugr_mcp/commit/8d4f27b3e7199263296c87d2f13d0740c52f476b).
- [CI OPS-01 candidate (isolated), run 49204360141](https://github.com/gustavomhss/hugr_mcp/actions/runs/49204360141), head exato 8d4f27b3e7199263296c87d2f13d0740c52f476b, status completed, conclusion success. Job 151369041156. Logs consultados após conclusão.
- Branch exclusiva codex/sq-04-incidents. Os seis arquivos do commit testado são restritos ao experimento e ao workflow focal. Este recibo não modifica nenhum deles.

| Suite | Testes | Aprovados | Falhas | Skips |
|---|---:|---:|---:|---:|
| Frozen recovery fixtures and invariants | 31 | 31 | 0 | 0 |
| Actual collectors with strictly simulated provider responses | 18 | 18 | 0 | 0 |
| Existing recovery, monitor and investigation regressions | 101 | 101 | 0 | 0 |
| Previous OPS-11 candidate regression | 31 | 31 | 0 | 0 |
| Total focal | 181 | 181 | 0 | 0 |

Os 31 testes do núcleo incluem os 24 casos congelados de OPS-01 (116 asserções de estado, razão, ação e métricas declaradas, verificadas também na checagem inicial). Os 18 testes de integração utilizam o transporte e os coletores existentes com respostas sintéticas, não APIs/contas reais. Os 101 testes de regressão focais não equivalem à Foundation completa; os 31 testes da candidata OPS-11 também passaram novamente.

## Semântica e limites

A candidata calcula a interseção da estabilidade pelo menor sufixo contínuo certificado entre gates requeridos. Não soma duração de serviços, não interpreta gaps ou conflitos como estado operacional e exige estado individual explícito e membership completo. A política distingue cauda operacional de transição com impacto anterior certificado por membro. ACK de handoff permanece documental, não gate de recuperação. O monitor existente e handoff são diagnósticos locais, não novas integrações live. Nenhuma ação executa fechamento.

O adaptador reaproveita o collector PagerDuty histórico e a análise/validação já existente. Os aliases de business service são associados somente após verificar a cardinalidade da união e o domínio mapeado; membro impactado novo não é identificado por suposição. O token PagerDuty e a associação de conta são selecionados/atestados pelo host. O dado histórico tem origem independente e não é reconstruído de polling. Uma falha obrigatória bloqueia a decisão composta; um positivo alinhado e autorizado ainda pode aparecer como bloqueador observado.

**Restrição operacional material:** a coleta não é atômica; a candidata exige início e fim da leitura pontual alinhados ao cutoff certificado, na resolução de segundos, e verifica frescor ao avaliar. Chamadas que cruzem esse instante retornam inconclusivo. Não retrodatar nem relaxar o gate para ampliar cobertura sem nova especificação e qualificação. A utilidade em ambiente real depende da disponibilidade de um ledger alinhado e deve ser medida antes de promoção. O tempo de revisão condicional não é ETA de recuperação.

Ainda pendentes: revisão externa independente, contas reais, avaliação cega de utilidade, Foundation completa e integração estável. As 108 ferramentas, seis investigações públicas, catálogo, lockfile e launchers permanecem intactos. Próximas candidatas no escopo: OPS-10, OPS-12 e OPS-04.
