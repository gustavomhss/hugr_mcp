# Verificação executada — 02-delivery

Registro histórico da qualificação final sintética do PR #94, Linux, Node v22.16.0, sem credenciais reais nem chamadas a contas de provedores. O PR #88 (implementação inicial) foi integrado e teve Foundation 21/21 antes e depois do merge. O PR #94 completou o launcher e a composição real e foi incorporado à main em 2026-12-14 03:38:37 UTC. O recibo abaixo é imutável quanto à revisão testada; não representa uma nova execução em cada HEAD posterior.

## Suíte nativa específica

**214 testes passaram; 0 falhas, 0 skipped, 0 cancelled, 0 todo.** Duração reportada pelo Node: 1691.580678 ms. SHA-256 do TAP local: `7a04e4b2637ca41a9e73ec0a48e140899fba989a94fd9dc12147e4d8a1011993`.

| Cobertura | Testes |
|---|---:|
| 60 cenários de provedores nas três camadas (core, transporte, MCP) | 180 |
| Core: contratos e FOCUS | 10 |
| Transporte: limites, erros e recusas | 12 |
| Binder: registro, FOCUS e singleton | 4 |
| Integração: stdio, seleção inválida, composição e CLI | 8 |
| Total | 214 |

Executado com `node --experimental-strip-types --disable-warning=ExperimentalWarning --test core.test.mjs transport.test.mjs binder.test.mjs integration.test.mjs` em árvore temporária. O runtime genuíno compilado foi recuperado do artefato 16706569717, Foundation 49188211956. A cópia temporária do bundle expôs os símbolos Zod, collectTask, bindTask, createLocalServer e StdioServerTransport; três shims de importação encaminharam para essas implementações reais, sem substituí-las por mocks. Não foi uma instalação completa do monorepo nesse ambiente. Os fetches de provedores eram sintéticos. O interpretador original da frente 01 foi usado (blob `2696d5ece453971c518214f2d9b8314ecb64fe5a`). A suíte iniciou subprocessos MCP stdio reais e testou schemas, preflight, serve local e compose. O exemplo AWS → Azure produz delta de 1.000.000 micro-unidades USD (+US$1,00).

Blobs Git dos arquivos finais testados:

| Arquivo | SHA-1 Git |
|---|---|
| core.mjs | 6a529e60aaa7ea989c975ca75c412967a1a11332 |
| fixtures.mjs | c73cea215b19272c38482f643f16fc68a76ff2a6 |
| integration.test.mjs | 39726136adad7e8ee34747595a0ed6daf5c36cf3 |
| index.mjs | 13845e208c82853873c943c232d8f0c1b1a57e03 |
| transport.mjs | a10cecc96ef5c67a21115810631ab8e0b38ac4e2 |
| focus.mjs | 5ec52587737034158091e8849735249af6a35205 |
| core.test.mjs | 2f9205b9cf8f1c2ef330e2074d68403f8b98500a |
| transport.test.mjs | f2f7fd6290542f195bafa504e83a55c011885413 |
| binder.test.mjs | 0b024f17f8996b6c5157681d584ec5da9443ab20 |
| composition.mjs | 79112b3a88d7833953cfa93bbaeb06627eb3c272 |
| recipes.json | 0520af18753d328eb63b8a31146fc48557421894 |
| host.mjs | 1c2b561f82654794396c9e80bfb85a773e75e299 |
| demo.mjs | a0b35169aacf44c36342b6c69174ebbcc45f34d0 |
| cli.mjs | c70cf00cf4f2e100ba1d3f0e076f389f478c566b |
| stdio-harness.mjs | 958e536bc64f415011da3ff9c3d1ff2f34170e15 |
| stdio-fixture.mjs | fb99c5437b4c0b1b063638d53b54b9b568f9717c |
| focus-recipe.demo.json | 3bcd0e05ac8ed6da6cd4323b4501ade508195f85 |
| qualify.sh | ed91f08c71f0a4136b80076a0e47f9fd18527343 |

Em checkout normal, com dependências congeladas instaladas segundo AGENTS.md:

```bash
cd packages/runtime/providers/candidates/02-delivery
bash qualify.sh
node --import tsx cli.mjs --compose focus-recipe.demo.json
```

O workflow Foundation existente não chama automaticamente esta suíte experimental; sua aprovação é um gate separado. A evidência anterior permanece no histórico do commit `7992e6c5f374fffe13400e716459d43fb97acd11`. Nenhuma alegação de compatibilidade live, fidelidade de credenciais/permissões ou promoção estável; essas atividades não fazem parte do escopo autorizado.

## Recibo de integração e higiene — 2026-12-14

| Gate ou referência | Evidência |
|---|---|
| PR inicial | [#88](https://github.com/gustavomhss/hugr_mcp/pull/88), merge `a2deab4f8451e0661cff8b2ade3af5e01640e4eb` |
| PR executável | [#94](https://github.com/gustavomhss/hugr_mcp/pull/94), merge `29e9c53970ba25c8babc40be7173de7a8d17f230` |
| Foundation da combinação final | [49205445381](https://github.com/gustavomhss/hugr_mcp/actions/runs/49205445381), 21/21 jobs aprovados |
| Foundation pós-merge | [49206747442](https://github.com/gustavomhss/hugr_mcp/actions/runs/49206747442), 21/21 jobs aprovados |
| Árvore de merge | `5b6f944f1dc74fe34102d9243587f8001c66748c` |
| Main auditada | `26700b34c70696fa4479198ac9a007eaa2442e1e`; [Foundation 49341739353](https://github.com/gustavomhss/hugr_mcp/actions/runs/49341739353), 21/21 jobs aprovados |

A comparação da main auditada contra o merge #94 encontrou somente uma mudança posterior nos arquivos de implementação/documentação da frente: `transport.mjs`, por [ca27aca9](https://github.com/gustavomhss/hugr_mcp/commit/ca27aca9a6a7c966f805fca804c88fe412f4c8e4). Ela habilita leitura pública explicitamente selecionada para GitHub no checkout, sem token. Os demais arquivos qualificados permaneceram iguais. O commit do PR #94 era ancestral da main, e não havia PR aberto da branch de entrega no momento da auditoria.

**Teste incremental de transporte (executado, Linux, Node v22.16.0): 15/15, zero falhas, zero skips.** Antes de acrescentar a regressão, o teste original passou 12/12 sobre o transporte atual. Após acrescentar três contraprovas de modo público (sem token; seleção estrita; sem fallback), executou-se `node --test transport.test.mjs`. Os blobs foram copiados da leitura do conector e conferidos com `git hash-object`; todos os fetches eram simulados, nenhuma conta de provedor acessada. Duração reportada: 178.157795 ms. SHA-256 do TAP local: `90c0a9fc51f683b6dcfc44f76422deb27492ffe4f00104181eeaa8bfe6cc68c8`.

| Blob | SHA-1 Git |
|---|---|
| transporte atual | `10256e0a7f8c80a84a89798af4ce627c2f5510a2` |
| suíte de transporte original | `f2f7fd6290542f195bafa504e83a55c011885413` |
| suíte ampliada, executada | `9e3a131ad94f5b85e380affcd86c2e9ad360fbaf` |

A suíte específica completa de 214 testes não foi reexecutada nesta higiene; os 15 testes acima são uma revalidação incremental, não uma nova contagem integral nem prova de compatibilidade live. O catálogo estável, manifestos, workflows e código de produção não fazem parte desta alteração.
