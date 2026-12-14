# Verificação executada — 02-delivery

Código avaliado: commit `7992e6c5f374fffe13400e716459d43fb97acd11`. Execução sintética somente; nenhuma solicitação real a provedores.

| Execução | Resultado real |
|---|---|
| Corpos dos 65 testes de `core.test.mjs` carregados do commit e executados em harness V8 | 65 passaram, 0 falharam |
| `node --test transport.test.mjs` (Linux, Node v22.16.0) | 12 passaram, 0 falharam, 0 skipped |
| `node --test core.test.mjs` no runner Node nativo | não executado |
| `binder.test.mjs` com Zod, binder, servidor e MCP SDK | escrito, não executado |
| CI Linux do repositório | não executado nesta rodada |

O harness V8 substituiu somente import/export, carregamento do JSON, funções de assert/registro de teste e cálculo UTF-8 de Buffer.byteLength; executou os corpos de teste e a implementação carregados pelo conector GitHub. Não equivale a executar node:test nativo. 49 cenários de provedor + 1 contagem de alvos + 9 verificações FOCUS + 6 exemplos de receitas = 65. Cobertura por alvo: GitHub 11; GitLab 4; CircleCI 3; Linear 4; Jira 2; Slack 3; Teams 3; Kubernetes 5; Google 3; Azure 2; DigitalOcean 2; Railway 2; Render 2; Fly 3. Todos passaram.

Os 12 testes reais de Node usaram cópia local dos dois arquivos com git hash-object conferido contra blobs remotos:
- transport.mjs: `45e6325d9231e7f62683d0fabe7cf9530303b67b`
- transport.test.mjs: `f2f7fd6290542f195bafa504e83a55c011885413`

Testes de transporte: métodos/redirect, 401/403/404/429/503, JSON malformado, corpo excessivo, sinal abortado, orçamento de 32 chamadas, consulta GraphQL fixa, origem HTTPS. Cancelamento por sinal foi exercitado; timeout real decorrido não medido. Todos os fetches são simulados. Tempo de execução reportado pelo Node: 150,242406 ms.

Para executar na branch em checkout Linux com as dependências normais do runtime instaladas segundo AGENTS.md:

```bash
cd packages/runtime/providers/candidates/02-delivery
node --test core.test.mjs transport.test.mjs
node --import tsx --test binder.test.mjs
```

Não é um resultado de CI. O ambiente disponível não tinha dependências Zod/tsx/MCP SDK e não resolveu o host GitHub para git clone/ls-remote; acesso e escrita foram feitos pelo conector GitHub. O teste de integração existente foi escrito para verificar validação estrita, collectTask/bindTask, registry explícito isolado, tools/list, tools/call e recusa de entrada inválida e ferramenta desconhecida. Não declarar sucesso antes de executá-lo. Não foram medidos desempenho de APIs reais, cobertura de linhas ou fidelidade de credenciais/permissões. As referências oficiais foram consultadas para os formatos candidatos; não constituem prova de compatibilidade live. A leitura do briefing e regras fundamentais foi efetuada; algumas referências longas foram retornadas truncadas pelo conector, não se reivindica auditoria integral de cada anexo longo.
