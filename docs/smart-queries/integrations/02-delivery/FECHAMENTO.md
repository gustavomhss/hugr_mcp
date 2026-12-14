# Fechamento executável 02-delivery

Este incremento mantém a seleção experimental isolada, fora do catálogo estável. Em checkout Linux com as dependências congeladas do runtime instaladas:

```sh
cd packages/runtime/providers/candidates/02-delivery
bash qualify.sh
node --import tsx cli.mjs --schemas
node --import tsx cli.mjs --demo
node --import tsx cli.mjs --preflight /absolute/host-selection.json
node --import tsx cli.mjs --serve /absolute/host-selection.json
node --import tsx cli.mjs --compose focus-recipe.demo.json
```

`--demo` oferece todos os 16 coletores por MCP stdio, usando apenas respostas sintéticas, inclusive a camada HTTP/GraphQL. `--serve` coleta snapshots de fontes explicitamente selecionadas pelo host uma vez ao iniciar; reinicie para atualizar. O arquivo de seleção é escolhido somente pelo operador, máximo 1 MiB. Formato `{"version":1,"sources":[{"id":"02-delivery/github","options":{...}}]}`, com schemas obtidos por `--schemas`; Kubernetes exige `kubernetesOrigin` HTTPS no mesmo objeto. A seleção é validada antes das chamadas. Credenciais vêm exclusivamente do ambiente `HUGR_DELIVERY_GITHUB_TOKEN`, `HUGR_DELIVERY_GITLAB_TOKEN` e assim por diante usando o ID do provedor em maiúsculas; AWS/Azure FOCUS não usam credenciais. Não registrar tokens no arquivo. O host deve prover tokens de escopo mínimo e confiar na origem Kubernetes. A saída de erro da CLI não inclui resposta upstream, configuração ou credenciais.

A receita FOCUS agora passa pelo interpretador real da frente 01. `recipes.json` contém duas receitas versionadas. `--compose` aceita `{version:1,recipe:"compare_delivery_billed_cost",bindings:{before:{provider:"aws",population:"<sha256 da população lógica atestada pelo host>",options:{...}},after:{provider:"azure",population:"<mesmo sha256>",options:{...}}},budget:{requests:2,bytes:40000,millis:2000,chargeMinor:0}}`. Cada papel tem snapshot separado, inclusive AWS→AWS; catálogo/descritores vêm do binder existente; o digest de evidência é o sourceSha256 do envelope validado, não um ID inventado. O orçamento é um limite declarativo local, não uma medição de latência/custo real. População igual depende de mapeamento explícito do operador. Diferenças de moeda, população, janela ou base de custo não produzem delta; cobertura parcial produz inconclusivo.

Azure: além do app, consulta a revisão esperada por [GET revision 2025-07-01](https://learn.microsoft.com/en-us/rest/api/resource-manager/containerapps/container-apps-revisions/get-revision?view=rest-resource-manager-containerapps-2025-07-01). Requer `Microsoft.App/containerApps/revisions/read` e `minimumReplicas` explícito. Distingue revisão inativa, estado não saudável, capacidade abaixo do mínimo, ausência de evidência e alocação zero; `replicas` é número reportado de pods em execução, não uma garantia individual de readiness ou medição de tráfego. Cloud Run normaliza apenas nomes completos de revisões do mesmo serviço e considera percentuais omitidos de alocação como zero; não aceita nomes de outro serviço. Uma revisão esperada não mais recente pode continuar recebendo tráfego; distingue alocação positiva e zero sem inferir readiness a partir da revisão mais recente. GitHub recusa estados conflitantes entre todos os status com o timestamp mais recente.

Os testes integram os 14 caminhos de transporte com respostas sintéticas, as 16 ferramentas no servidor existente, a validação de entrada e saída e o interpretador real. A disponibilidade de uma API em conta específica, permissões e a qualidade de dados de produção continuam dependentes do operador; nenhuma conta real foi acessada nesta rodada. Não confundir merge de fonte experimental com promoção automática de catálogo.

A execução nativa e os hashes dos arquivos qualificados estão registrados em [VERIFICACAO.md](./VERIFICACAO.md).

## Integração posterior do transporte

O [commit `ca27aca9`](https://github.com/gustavomhss/hugr_mcp/commit/ca27aca9a6a7c966f805fca804c88fe412f4c8e4), de outra frente, reutilizou `transport.mjs` na [Smart Query de checkout](../../checkout-live.md). Esse caminho possui seleção explícita de leitura pública do GitHub, sem token. O launcher isolado `cli.mjs --serve` mantém o contrato original de credenciais do host; o modo público pertence ao caminho de checkout, não é uma opção nova no schema da seleção 02-delivery. O transporte recusa seleção pública para outros provedores, uso simultâneo de token e modo público, e não faz fallback autenticado. Não houve acesso a contas reais nesta higiene; os testes do novo caminho foram inteiramente sintéticos.
