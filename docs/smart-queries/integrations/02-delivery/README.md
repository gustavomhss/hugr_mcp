# HuGR Smart Queries · 02-delivery · Engenharia, cloud e entrega

> **Estado em 2026-12-14:** implementação experimental executável incorporada à `main` ([PR #88](https://github.com/gustavomhss/hugr_mcp/pull/88) e [PR #94](https://github.com/gustavomhss/hugr_mcp/pull/94)). Consulte [ENTREGA](ENTREGA.md), [FECHAMENTO](FECHAMENTO.md) e [VERIFICAÇÃO](VERIFICACAO.md) para o estado atual, uso e recibos. O briefing abaixo permanece como registro histórico do escopo original (incluindo a restrição de não fazer merge que o operador posteriormente revogou). A versão original permanece no [commit fixado](https://github.com/gustavomhss/hugr_mcp/blob/8bf2075dedf9c497bdeafcd628aa92469947098e/docs/smart-queries/integrations/02-delivery/README.md).

Branch exclusiva `codex/sq-integrations-02-delivery` no repositório [gustavomhss/hugr_mcp](https://github.com/gustavomhss/hugr_mcp/tree/codex/sq-integrations-02-delivery). Base comum `fa9ce637cb6c6302f384211a6dc7214c5e24b0a9`. Cada sessão trabalha em uma branch independente. O ambiente é remoto e não exige acesso a um Mac.

## Missão de implementação

Entregue código executável e revisável para os **14 alvos** desta lista. Estão no escopo **GitHub, GitLab, CircleCI, Linear, Jira, Slack, Microsoft Teams, Kubernetes, Google Cloud, Azure, DigitalOcean, Railway, Render, Fly.io**. O usuário quer resolver decisões difíceis com dados reais de APIs ou registros devidamente selecionados. Para cada alvo, implemente o adaptador, a projeção de evidência e ao menos um diagnóstico útil, que pode compartilhar o analisador com fontes equivalentes. Mostre o que muda na decisão ao usar a evidência. Um catálogo de nomes, respostas estáticas, listagens de endpoints e cálculos triviais são insuficientes.

Comece pelo GitHub. Cruze tentativas de CI, revisão esperada e exposição de deploy. Diferencie recuperação da mesma revisão de um sucesso posterior em outra. Compare GitLab e CircleCI sem inferir que dois hashes abreviados ou horários ligam um evento ao outro. Para Linear e Jira, trate compromissos pendentes ligados a mudanças por referências explícitas. Para Slack e Teams, apenas recibos ou metadados de comunicação selecionada pelo host, sem conteúdo de conversas. Não envie mensagens. Para Kubernetes e plataformas, observe rollout, geração, capacidade efetiva e estado dos workloads selecionados. Não colete inventários amplos.

Teste obrigatório de portabilidade AWS ↔ Azure para uma decisão de capacidade ou custo. Escolha uma métrica efetivamente comparável e documente as condições. Reuse código de leitura AWS existente quando compatível. Se a base de cobrança, a dimensão ou a janela divergir, demonstre rejeição antes de comparar. Uma fatura total não substitui custo por recurso. Mostre dois bindings, a mesma receita, um sucesso sintético com escopo alinhado e um caso recusado. Não finja equivalência entre observações diferentes.

## Trabalho isolado

- Leia AGENTS.md, README.md, docs/architecture.md, docs/roadmap.md e docs/tool-standard.md antes de editar. Base de referência 1.1.0 com 108 diagnósticos e seis investigações. As gates offline F1–F3 estão fechadas. Esta entrega seleciona candidatos experimentais isolados. Respeite a qualificação individual futura e a autoridade de catalog/inventory.json. Preserve integralmente as interfaces publicadas, suítes e ferramentas existentes.
- Confirme o HEAD da branch e preserve o briefing e eventuais trabalhos já presentes. Escreva **apenas** em `packages/runtime/providers/candidates/02-delivery/` e `docs/smart-queries/integrations/02-delivery/`. Nada de editar registries globais, manifests de pacotes, workflows, releases ou lockfile. Não modifique as outras branches, a main ou o catálogo de produção. Sem merge, deploy ou publicação de pacotes.
- Use JavaScript ESM .mjs, Node 22.12+, node:test e as dependências já disponíveis no runtime. Reaproveite o protocolo, o servidor e os padrões de tasks/bind.mjs. Crie `packages/runtime/providers/candidates/02-delivery/index.mjs` com export nomeado `collectors` indexado por IDs únicos prefixados por `02-delivery/` e `recipes.json` com exemplos da composição abaixo. Para cada entrada ofereça name, description, kind, config e answer estritos e collect(options, io) assíncrona. Os argumentos de conexão e escopo são ligados pelo host. Valide config e answer em testes com o binder do runtime. Isole a camada de IO por injeção para exercitar pedidos e paginação com mocks. Forneça também o caminho de coleta efetivo para uso futuro autorizado, inclusive em conectores que precisam de drivers. Documente drivers externos opcionais e limitações. Não marque um mock ou parser isolado como integração de API completa.
- Teste a fronteira MCP com registro explícito isolado e o servidor existente quando disponível. Sem outro servidor, serviço obrigatório, telemetria, conta HuGR ou dependência proprietária. Projeto MIT, gratuito e self-hosted. Nenhuma remediação automática.
- Apenas leituras de documentação pública e do repositório do projeto. Nenhum acesso a contas de provedores ou dados de clientes. Use fixtures sintéticas verificadas contra documentação oficial que você deve consultar e citar por alvo. Em execução futura, apenas recursos explicitamente autorizados pelo host. Credenciais ficam fora de artefatos, resultados e logs. Restrinja operações, intervalo, páginas, bytes, concorrência, tempo e tentativas. Não permita que o cliente MCP escolha destinos, arquivos, comandos ou consultas arbitrárias.

## Contrato comum proposto para o protótipo

Smart Queries é a camada de produto. O MCP expõe ferramentas e os adapters fornecem evidências. Uma receita JSON referencia **capacidades versionadas**. O binding do host mapeia cada papel a uma ferramenta escolhida em catálogo explícito. Trocar o binding deve preservar a pergunta. Não escolha um provedor automaticamente. O schema MCP ajuda a descobrir entradas e saídas, mas não define equivalência de negócio.

Exemplo ilustrativo de receita sem fornecedor embutido, acompanhado de um binding local fictício. Preserve as chaves para interoperabilidade e crie exemplos úteis no seu domínio. Só a frente 01 implementa o interpretador do protótipo. As demais entregam metadados e fixtures compatíveis, sem importar branches irmãs.

```json
{
  "version": 1,
  "id": "compare_completed_units",
  "inputs": {"before": "work.completed.v1", "after": "work.completed.v1"},
  "steps": [{"op": "compare", "left": "before", "right": "after", "as": "delta"}],
  "output": "delta"
}
```

```json
{
  "bindings": {"before": "example/one", "after": "example/two"},
  "catalog": [
    {"id":"example/one","capability":"work.completed.v1","unit":"count","grain":"job","timeBasis":"completed_at","aggregation":"distinct","scope":"service-a","currency":null},
    {"id":"example/two","capability":"work.completed.v1","unit":"count","grain":"job","timeBasis":"completed_at","aggregation":"distinct","scope":"service-a","currency":null}
  ],
  "observations": {
    "before":{"window":[0,60],"value":10,"coverage":"complete","evidence":["a"]},
    "after":{"window":[60,120],"value":12,"coverage":"complete","evidence":["b"]}
  }
}
```

Para compare use diferença assinada after menos before, janelas UTC em segundos [start,end) consecutivas, mesma duração e mesmo contrato. Para reconcile compare a mesma janela e o mesmo universo identificado. Os dois operadores só comparam escalares compatíveis. Conserve unidade, moeda, população, origem e limitações. Sem inferir equivalência entre métricas só pelo nome. Os dois resultados do exemplo são comparáveis e o delta é +2. Cobertura parcial ou ausente leva a inconclusivo, escopo ou semântica incompatível leva a recusa explícita. Evidência ausente nunca vira zero. Rejeite campos não suportados. Metadados de compatibilidade pertencem ao adaptador validado. Este contrato é um protótipo interno, sem mudança no envelope público hugr/observation/1.

## Aceitação e devolução

1. Cubra todos os alvos. Documente em `docs/smart-queries/integrations/02-delivery/ENTREGA.md` pergunta, fonte oficial, contrato mínimo, operação de leitura, permissões, modo direto/híbrido/local, limites, arquivos e status por alvo. Informe claramente lacunas e dependências sem inventar endpoints ou alegar validação em conta real.
2. Inclua fixtures e testes reprodutíveis em `packages/runtime/providers/candidates/02-delivery/*.test.mjs`. Cubra caso positivo, contraprova, ausência, zero, conflito, escopo incorreto, duplicidade, truncamento, dados malformados, erros de autorização, paginação, rate limit, timeout e fronteiras aplicáveis. Registre o que não se aplica. Respeite o limite de 20.000 bytes da observação. Rode testes se possível, registre comandos e resultados reais. A validação em CI Linux é necessária antes de qualquer promoção. Não enfraqueça gates e não declare verde sem execução.
3. Se o conector GitHub permitir, faça commits normais somente na sua branch, verifique o SHA remoto e liste os arquivos entregues. Caso o navegador não permita escrita, devolva ZIP ou patch completo e aplicável com caminhos relativos ao repo. Se também não for possível anexar, entregue o código no chat. Nenhum acesso local é necessário. Relate em português o que foi implementado, o que foi testado e o que ainda bloqueia integração. Não pare em planejamento.

## Código e referências fixados na base

- [AGENTS.md](https://raw.githubusercontent.com/gustavomhss/hugr_mcp/fa9ce637cb6c6302f384211a6dc7214c5e24b0a9/AGENTS.md)
- [README.md](https://raw.githubusercontent.com/gustavomhss/hugr_mcp/fa9ce637cb6c6302f384211a6dc7214c5e24b0a9/README.md)
- [docs/architecture.md](https://raw.githubusercontent.com/gustavomhss/hugr_mcp/fa9ce637cb6c6302f384211a6dc7214c5e24b0a9/docs/architecture.md)
- [docs/roadmap.md](https://raw.githubusercontent.com/gustavomhss/hugr_mcp/fa9ce637cb6c6302f384211a6dc7214c5e24b0a9/docs/roadmap.md)
- [docs/tool-standard.md](https://raw.githubusercontent.com/gustavomhss/hugr_mcp/fa9ce637cb6c6302f384211a6dc7214c5e24b0a9/docs/tool-standard.md)
- [docs/foundation-gates.md](https://raw.githubusercontent.com/gustavomhss/hugr_mcp/fa9ce637cb6c6302f384211a6dc7214c5e24b0a9/docs/foundation-gates.md)
- [docs/public-contract.md](https://raw.githubusercontent.com/gustavomhss/hugr_mcp/fa9ce637cb6c6302f384211a6dc7214c5e24b0a9/docs/public-contract.md)
- [docs/investigations.md](https://raw.githubusercontent.com/gustavomhss/hugr_mcp/fa9ce637cb6c6302f384211a6dc7214c5e24b0a9/docs/investigations.md)
- [catalog/rc-contract.json](https://raw.githubusercontent.com/gustavomhss/hugr_mcp/fa9ce637cb6c6302f384211a6dc7214c5e24b0a9/catalog/rc-contract.json)
- [catalog/inventory.json](https://raw.githubusercontent.com/gustavomhss/hugr_mcp/fa9ce637cb6c6302f384211a6dc7214c5e24b0a9/catalog/inventory.json)
- [packages/runtime/providers/tasks/index.mjs](https://raw.githubusercontent.com/gustavomhss/hugr_mcp/fa9ce637cb6c6302f384211a6dc7214c5e24b0a9/packages/runtime/providers/tasks/index.mjs)
- [packages/runtime/providers/tasks/bind.mjs](https://raw.githubusercontent.com/gustavomhss/hugr_mcp/fa9ce637cb6c6302f384211a6dc7214c5e24b0a9/packages/runtime/providers/tasks/bind.mjs)
- [packages/runtime/providers/tasks/supabase.mjs](https://raw.githubusercontent.com/gustavomhss/hugr_mcp/fa9ce637cb6c6302f384211a6dc7214c5e24b0a9/packages/runtime/providers/tasks/supabase.mjs)
- [packages/runtime/providers/transport.mjs](https://raw.githubusercontent.com/gustavomhss/hugr_mcp/fa9ce637cb6c6302f384211a6dc7214c5e24b0a9/packages/runtime/providers/transport.mjs)
- [packages/runtime/providers/investigation-signals.mjs](https://raw.githubusercontent.com/gustavomhss/hugr_mcp/fa9ce637cb6c6302f384211a6dc7214c5e24b0a9/packages/runtime/providers/investigation-signals.mjs)
- [packages/runtime/providers/investigation-billing.mjs](https://raw.githubusercontent.com/gustavomhss/hugr_mcp/fa9ce637cb6c6302f384211a6dc7214c5e24b0a9/packages/runtime/providers/investigation-billing.mjs)
- [packages/runtime/src/observation-tool.ts](https://raw.githubusercontent.com/gustavomhss/hugr_mcp/fa9ce637cb6c6302f384211a6dc7214c5e24b0a9/packages/runtime/src/observation-tool.ts)
