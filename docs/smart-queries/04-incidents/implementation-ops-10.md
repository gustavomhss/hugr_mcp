# OPS-10 — recibo de implementação experimental

**Estado:** candidata isolada, qualificação sintética focal Linux concluída. Não registrada no MCP estável, não empacotada, sem merge, release ou ação sobre incidentes.

- Especificação e 94 casos congelados: [41b101cf](https://github.com/gustavomhss/hugr_mcp/commit/41b101cf7aa1c22aa4ca520e0016e63ec1f3d37e).
- Implementação testada: [95a8310ca03a6a54e417fe9c2ab4e7bf542facab](https://github.com/gustavomhss/hugr_mcp/commit/95a8310ca03a6a54e417fe9c2ab4e7bf542facab).
- [CI OPS-10 candidate (isolated), run 49205596969](https://github.com/gustavomhss/hugr_mcp/actions/runs/49205596969), head exato 95a8310ca03a6a54e417fe9c2ab4e7bf542facab, status completed, conclusion success. Job 151373081929. Logs consultados após conclusão.
- Branch exclusiva codex/sq-04-incidents. Os seis arquivos do commit testado são restritos ao experimento e ao workflow focal. Este recibo não modifica nenhum deles.

| Suite | Testes | Aprovados | Falhas | Skips |
|---|---:|---:|---:|---:|
| Frozen handoff fixtures and invariants | 26 | 26 | 0 | 0 |
| Actual collectors with strictly simulated provider responses | 20 | 20 | 0 | 0 |
| Existing handoff, receipt and investigation regressions | 78 | 78 | 0 | 0 |
| Previous isolated OPS candidates | 80 | 80 | 0 | 0 |
| Total focal | 204 | 204 | 0 | 0 |

Os 26 testes do núcleo incluem os 19 casos congelados de OPS-10 (83 asserções de estado, razão, ação e métricas declaradas na checagem inicial). Os 20 testes de integração exercitam os coletores e transporte existentes com respostas sintéticas; não validam contas ou APIs reais. Os 78 testes de regressão focais não equivalem à Foundation completa. As candidatas OPS-01 e OPS-11 passaram novamente (80 testes).

## Semântica e limites

A candidata diferencia obrigação de transferência, publicação e recebimento no destino. ACK documental não significa aceite semântico, resolução ou recuperação. Prazo igual ao cutoff é pendente, não vencido. O ranking usa prazo, prioridade de transferência no empate e chave estável de compromisso/canal. Publicação já observada sob cobertura parcial não deve ser tratada como obrigação ainda não publicada. Dados obrigatórios ausentes impedem ranking global, sem apagar obrigações independentes verificadas.

O adaptador reutiliza os diagnósticos existentes de repasse e atualização do incidente do PagerDuty. A entrega, quando requerida pela política, usa tentativas verificadas pelo coletor existente de histórico do Cloudflare mais o ledger independente de recibos do destino. A associação exata de trigger, attempt, receipt, destino, compromisso e canal é necessária; tentativas, recibos órfãos ou fora de ordem não confirmam entrega. O piloto aceita um policy/account Cloudflare autorizado por execução. Nenhum paging, posting, reassignment, escalation ou fechamento é executado. Conta é atestada pelo host; credenciais ficam no transporte existente.

**Pré-condições materiais:** disponibilidade de agenda completa, vínculos autorizados e registros independentes de transferência/publicação; para entrega requerida, também histórico de tentativa e recibo independente. O relatório é relativo ao cutoff do ledger, não prova o estado presente. Sem esses dados a candidata deve se abster; a utilidade em produção continua não demonstrada.

Pendentes: revisão externa independente, contas reais, benchmark cego de utilidade, Foundation completa e integração estável. As 108 ferramentas e seis investigações públicas, catálogo, lockfile e launchers permanecem intactos. Restam OPS-12 e OPS-04 no escopo experimental.
