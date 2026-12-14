# Entrega — 02-delivery (candidatos isolados)

Status: implementação experimental; **não promovida nem qualificada para produção**. Base da frente: `8bf2075dedf9c497bdeafcd628aa92469947098e`. Código e testes: `7992e6c5f374fffe13400e716459d43fb97acd11`. Somente os dois diretórios autorizados foram alterados. Nenhuma conta de provedor, credencial real, mutação, publicação ou merge.

## Perguntas, contratos e fontes

Todos os IDs têm prefixo `02-delivery/`. Os 14 coletores são híbridos: estado observado via API mais seleção/expectativa autorizada pelo host. Permissões são requisitos de leitura para a implantação futura; não foram verificadas em conta real. APIs e formatos de referência consultados em 2026-12-13. Os tokens jamais integram a configuração pública do coletor nem a resposta.

| ID | Decisão útil / contrato mínimo | Operação e referência oficial | Acesso e limite específico |
|---|---|---|---|
| github | Mesma revisão recuperou? CI verde pertence à revisão implantada? Repo, workflow/run/attempt IDs, SHA integral, deployment ID, ambiente e status | [GET workflow run attempt](https://docs.github.com/en/rest/actions/workflow-runs?apiVersion=2022-11-28#get-a-workflow-run-attempt), [GET deployment statuses](https://docs.github.com/en/rest/deployments/statuses?apiVersion=2022-11-28) | Actions: read, Deployments: read; máximo 8 seleções, 2 páginas de 20 status; sem inferir recuperação por outro SHA |
| gitlab | Pipeline esperado recuperou ou só outra revisão ficou verde? Project, pipeline IDs, ref/source, SHA, status e tempos | [GET project pipeline](https://docs.gitlab.com/api/pipelines/) | read_api e acesso ao projeto; GitLab.com; seleção de até 8; sem equiparar configuração de jobs |
| circleci | Recuperação na mesma revisão e workflow esperado? Pipeline, workflow, project_slug, vcs.revision | [GET pipeline/workflow](https://circleci.com/docs/api/v2/) | token de API com acesso ao projeto; até 8; sem comparação por hash abreviado |
| linear | Pendência de entrega vinculada a mudança ou item alheio? Issue, equipe, estado e vínculo explícito do host | [GraphQL API](https://linear.app/developers/graphql) | OAuth read / acesso à equipe; consulta fixa issue; até 8 |
| jira | Pendência ligada à mudança, por statusCategory, não texto? Cloud ID, projeto, issue e vínculo do host | [GET issue](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issues/), [REST v3](https://developer.atlassian.com/cloud/jira/platform/rest/v3/) | OAuth 3LO read:jira-work e permissões do projeto/issue; fields selecionados; até 8 |
| slack | Existe recibo de comunicação da mudança no canal correto antes do limite? Identidade do canal/equipe mais recibo do host | [conversations.info](https://docs.slack.dev/reference/methods/conversations.info/) | channels:read / groups:read conforme tipo; somente metadados, nenhum histórico de mensagens |
| teams | Recibo de mudança no canal e janela corretos, inclusive canal arquivado? Team/channel ID + recibo do host | [GET channel](https://learn.microsoft.com/en-us/graph/api/channel-get?view=graph-rest-1.0) | acesso de leitura ao canal (permissões delegadas ou RSC conforme implantação); $select=id,isArchived; sem leitura de chats |
| kubernetes | Geração nova realmente observada e réplicas atualizadas/disponíveis suficientes, ou pods antigos mascaram? Namespace/name/UID, generation, observedGeneration, réplicas | [Deployment apps/v1](https://kubernetes.io/docs/reference/kubernetes-api/apps/deployment-v1/) | RBAC get deployments/apps limitado por namespace/resourceNames; sem listagem global |
| google | Cloud Run expõe a revisão esperada ou apenas a criou? Service, revisão, generation, reconciling e trafficStatuses | [Cloud Run services v2](https://docs.cloud.google.com/run/docs/reference/rest/v2/projects.locations.services) | run.services.get; até 20 entradas de alocação; percentuais de configuração, não volume de requisições |
| azure | Container App informa a revisão esperada como pronta? Resource ID, latest/ready revision, provisioning/running status | [GET Container App](https://learn.microsoft.com/en-us/rest/api/resource-manager/containerapps/container-apps/get?view=rest-resource-manager-containerapps-2025-07-01) | Microsoft.App/containerApps/read no recurso selecionado; não prova tráfego ou saúde de réplicas |
| digitalocean | Deployment esperado ativo ou falhou enquanto outro permaneceu ativo? App ID, deployment ID, fase e active_deployment | [Apps API](https://docs.digitalocean.com/reference/api/reference/apps/) | app:read, acesso ao app; sem prova de capacidade efetiva |
| railway | Serviço/instância/ambiente corretos e deployment esperado bem-sucedido ou falho? IDs, status e réplicas configuradas | [Railway API](https://docs.railway.com/integrations/api), [Manage services](https://docs.railway.com/integrations/api/manage-services) | Bearer de conta/equipe com acesso autorizado; operações GraphQL fixas; sem validar token de projeto, réplicas configuradas não são saúde |
| render | Deploy esperado live ou revisão anterior live após falha? Service ID, deploy ID, commit SHA, status | [GET deploy](https://api-docs.render.com/reference/retrieve-deploy), [GET service](https://api-docs.render.com/reference/retrieve-service) | API key com acesso ao serviço; seleção até 8; sem prova de réplicas |
| fly | Máquinas selecionadas executam imagem esperada e checks passing suficientes? App/machine ID, digest, state, checks e mínimo do host | [Machines API](https://docs.fly.io/machines/api/machines-resource/) | token com acesso de leitura ao app; até 8 máquinas, 20 checks cada; sem generalizar para toda a frota |

Acesso efetivo e escopo de tokens (particularmente CircleCI, Railway, Render e Fly) requerem revisão de least privilege antes da promoção. Nenhuma API de remediação faz parte dos coletores. Um sucesso de CI não prova deploy nem tráfego; timestamp não prova identidade. Vínculos de tickets e recibos são registros selecionados pelo host, não inferências do texto nem confirmação de leitura. Todos os relatórios dizem respeito à seleção delimitada, não à conta inteira. Estado desconhecido não equivale a zero; ausência de dados em campos omitidos pelo provedor pode reduzir cobertura. Sem snapshot distribuído atômico ou inferência causal automática.

## Portabilidade AWS / Azure — 2 coletores locais

`02-delivery/aws_focus` e `02-delivery/azure_focus` recebem registros já normalizados pelo host (não abrem arquivos nem consultam contas): FOCUS 1.0, recurso físico explicitamente selecionado, BillingAccountId, BillingCurrency, ChargePeriodStart/End, ChargeCategory Usage, sem ChargeClass Correction, BilledCost em string decimal com precisão de até 6 casas, identificador de linha imutável e declaração de cobertura. A identidade lógica do recurso é mapeada explicitamente pelo host. Não há igualdade automática entre recursos físicos. Exportação AWS [FOCUS 1.0](https://docs.aws.amazon.com/cur/latest/userguide/table-dictionary-focus-1-0-aws-columns.html), Azure [Cost and usage details FOCUS](https://learn.microsoft.com/en-us/azure/cost-management-billing/dataset-schema/cost-usage-details-focus) e [FOCUS 1.0 ChargePeriodStart](https://focus.finops.org/docs/specification/v1-0/columns/cost-and-usage/charge-period-start/) fundamentam o contrato. O adaptador não é um leitor geral de CSV nem de fatura. Custo por recurso, não conta, nem custo amortizado/efetivo; sem extrapolação para custo total. Atestação de completude e zero explícito é responsabilidade do host.

A mesma receita de comparação opera sobre micro-unidades monetárias inteiras, moeda USD, população lógica selecionada, custo de uso faturado, janelas UTC adjacentes de 60 segundos:

| Caso sintético | Antes | Depois | Resultado |
|---|---:|---:|---|
| AWS → AWS | 10,00 | 12,00 | +2,00 USD |
| AWS → Azure | 10,00 | 11,00 | +1,00 USD |
| Azure com base EffectiveCost | 10,00 | — | refused: incompatible_contract |
| Azure com janela desalinhada | 10,00 | — | refused: incompatible_window |
| Azure parcial | 10,00 | desconhecido | inconclusive: incomplete_evidence |
| Reconcile mesmo recurso AWS/mesma janela | 10,00 | 10,00 | 0,00 USD |

Troca válida significa compatibilidade de contrato e mapeamento da população, não equivalência econômica automática. O runtime CE existente não foi usado por não garantir o mesmo grão de recurso e base FOCUS. `recipes.json` contém duas receitas e seis exemplos de bindings/observações/resultado esperado. O teste usa um oráculo estreito de fixtures; interpretador geral pertence à frente 01, não foi duplicado aqui.

## Arquitetura e arquivos

Diretório `packages/runtime/providers/candidates/02-delivery/`:

- `index.mjs`: 16 contratos Zod estritos, IDs, kind, configuração host e respostas; nenhum registro global.
- `core.mjs`: 14 coletores, cruzamentos e evidências delimitadas.
- `transport.mjs`: operações HTTP fixas (GET e somente consultas GraphQL nomeadas em POST), origens estáticas exceto origem HTTPS de cluster configurada exclusivamente pelo host, sem redirects, uma requisição por vez, 32 chamadas por sessão, 512 KiB por resposta, sem retries, timeout por requisição 10 s e total 45 s padrão. Sem propagação de corpo upstream ou credenciais nos erros.
- `focus.mjs`: normalização monetária exata, recusa de incompatibilidades.
- `recipes.json`: receitas declarativas e contraprovas.
- `fixtures.mjs`, `core.test.mjs`, `transport.test.mjs`, `binder.test.mjs`: evidência sintética e testes.

O relatório analítico é limitado a 48 evidências e 17.500 bytes, deixando margem para o envelope de 20.000 bytes. Dados fora de contrato ou limites falham explicitamente. O binder existente é reutilizado em teste isolado; o registry estável permanece intacto. A conexão futura requer credenciais fornecidas pelo host, não por input MCP. Não há drivers ou dependências de fornecedor adicionais além de HTTP/Node; Zod e SDK pertencem ao runtime existente.

## Estado e próximos gates

Ver [VERIFICACAO.md](./VERIFICACAO.md) para execução real. Os 14 alvos e os 2 adaptadores FOCUS foram implementados como candidatos; testes de lógica e transporte passaram no escopo documentado. Não foi possível executar o binder/SDK MCP, os testes Node completos do core nem CI Linux do monorepo: dependências ausentes e clone bloqueado por DNS no ambiente. Os contratos escritos ainda precisam desse gate. Revisão de shape real de API, políticas de acesso, eventuais versões/edições específicas, replay autorizado de respostas sanitizadas e integração com interpretador da frente 01 ainda são pendências. Não afirmar compatibilidade de produção, nem promover o catálogo estável antes disso.
