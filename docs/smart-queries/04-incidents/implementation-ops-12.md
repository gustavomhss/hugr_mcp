# OPS-12 — recibo de implementação experimental

**Estado:** candidata isolada, qualificação sintética focal Linux concluída. Não registrada no MCP estável, não empacotada, sem merge, release ou ação preventiva automatizada.

- Especificação e 94 casos congelados: [41b101cf](https://github.com/gustavomhss/hugr_mcp/commit/41b101cf7aa1c22aa4ca520e0016e63ec1f3d37e).
- Implementação testada: [423afbb9ff24b81af7a12a29c101c211a67d8deb](https://github.com/gustavomhss/hugr_mcp/commit/423afbb9ff24b81af7a12a29c101c211a67d8deb).
- [CI OPS-12 candidate (isolated), run 49312178302](https://github.com/gustavomhss/hugr_mcp/actions/runs/49312178302), head exato 423afbb9ff24b81af7a12a29c101c211a67d8deb, status completed, conclusion success. Job 151732390636. Logs consultados após conclusão.
- Branch exclusiva codex/sq-04-incidents. Os seis arquivos do commit testado são restritos ao experimento e ao workflow focal. Este recibo não modifica nenhum deles.

| Suite | Testes | Aprovados | Falhas | Skips |
|---|---:|---:|---:|---:|
| Frozen recurrence fixtures and invariants | 25 | 25 | 0 | 0 |
| Actual collectors with strictly simulated provider responses | 18 | 18 | 0 | 0 |
| Existing history, log and investigation regressions | 60 | 60 | 0 | 0 |
| Previous isolated OPS candidates | 126 | 126 | 0 | 0 |
| Total focal | 229 | 229 | 0 | 0 |

O núcleo inclui os 17 casos congelados de OPS-12 (60 asserções de estado, razão, ação e métricas declaradas na checagem inicial) e oito testes adicionais de invariantes. Os 18 testes de integração utilizam os coletores e transporte existentes com respostas sintéticas, não contas ou APIs reais. Os 60 testes de regressão focais não equivalem à Foundation completa. As três candidatas anteriores (OPS-11, OPS-01, OPS-10) passaram novamente, totalizando 126 testes.

## Semântica e limites

A candidata une intervalos de impacto sobrepostos ou adjacentes, exige separação operacional contínua comprovada e um controle imediatamente anterior ao início de cada episódio. A comparação usa pares de janelas iguais, identidade literal operation/code, normalização comparável e população de logs completa. Não confunde uma assinatura ausente em um par completo com uma fonte ausente. Ordena pelo tempo associado de episódios certificados, número de episódios, início mais recente e chave estável. Tempos associados não são somáveis entre assinaturas, estimativas causais, taxas de erro ou minutos de impacto evitáveis.

O adaptador reutiliza os diagnósticos de recuperação histórica PagerDuty e logs AWS, com fontes por episódio em batches individuais e coleta sequencial. AWS verifica conta via STS. O ponto atual do PagerDuty não vira evidência histórica. A certificação de intervalos, completude da coorte e atestação de emissão de logs continuam dependentes de evidência independente do host; não são criadas por polling. Nenhuma intervenção é executada.

**Restrição do piloto:** uma âncora de incidente autorizada e aberta no início ou antes da coorte, um business service, até seis episódios canônicos e 32 intervalos, um log group/conta/região AWS, até 40 eventos por par. A presença de membro impactado adicional fora da seleção invalida esse piloto; coortes multi-incidente independentes ainda não estão qualificadas. Sem história certificada, controle, separação ou população comparável, abstenção. Aquisição de logs posterior ao cutoff permanece explicitamente datada e não demonstra observação simultânea histórica.

Pendentes: revisão externa independente, contas reais, benchmark cego de utilidade, Foundation completa e integração estável. As 108 ferramentas e seis investigações públicas, catálogo, lockfile e launchers permanecem intactos. Resta OPS-04 no escopo experimental.
