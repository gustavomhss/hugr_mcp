# Run a saved query from YAML

This opt-in launcher runs from the source checkout with Node 22.12+ and a frozen pnpm install. It leaves the published CLI and default tool list unchanged. Start at the repository root. Both examples use synthetic local data and require no accounts.

Use [catalog composition](compose.md) to filter and join diagnostic answers from the full registry. For ordered events across three or four providers, try [application sequences](applications.md).

## Agent skills

Use [`$hugr-compose-query`](../../skills/hugr-compose-query/SKILL.md) to turn a question into a validated declaration. Use [`$hugr-run-query`](../../skills/hugr-run-query/SKILL.md) to run a saved query and interpret the evidence. Each folder contains standalone instructions and a separate reference for the source CLI. Only the execution skill is needed for an attached MCP server serving a saved plan.

If one diagnostic answers the question, call it directly. When the choice matters, name the skill explicitly. [Selection trials](../../benchmarks/investigation-pilot/AUTHORING.md#selection-and-saved-plan-transfer) include a direct refund request that the model misclassified.

Start at the repository root, or download the **hugr-smart-query-skills** artifact for the matching Foundation run on GitHub Actions. The artifact name ends in the checkout SHA. It contains both guides, their references, UI metadata, the MIT license and SHA-256 checksums. After extracting it, run `shasum -a 256 -c SHA256SUMS` from the directory containing `skills/` and check that all seven files pass.

To build the same directory locally, run `node scripts/package-skills.mjs ./hugr-skills` with an unused output path. For Codex, run these commands from the checkout or extracted directory. They install both skills and leave existing copies alone.

```sh
dest="${CODEX_HOME:-$HOME/.codex}/skills"
mkdir -p "$dest"
for name in hugr-compose-query hugr-run-query; do
  if [ ! -e "$dest/$name" ] && [ ! -L "$dest/$name" ]; then
    cp -R "skills/$name" "$dest/$name"
  fi
done
```

In a new session, try these prompts with the example host or a configured server.

> Use $hugr-compose-query with the synthetic build-growth host to find stages slower than a configurable threshold and show project artifact growth. Save the validated query.

> Use $hugr-run-query to list all matching stages above 30 seconds. Report growth once per project and flag gaps.

The skills provide instructions. The operator supplies a source checkout or an attached server and authorized selection. The published 1.4 package stays unchanged. See [model trials](../../benchmarks/investigation-pilot/AUTHORING.md#skill-trials) for observed behavior and limits.

## Which orders failed after a release?

```sh
pnpm install --frozen-lockfile
cd packages/runtime
host="$PWD/examples/pilot/shop.json"
query="$PWD/providers/pilot/planner/examples/linked.yaml"
node bin/local-pilot.mjs find "$host" 'Quais pedidos ficaram sem pagamento na nova versão?'
node bin/local-pilot.mjs plan "$host" "$query"
saved="$(mktemp)"
node bin/local-pilot.mjs save "$host" "$query" > "$saved"
node bin/local-pilot.mjs run "$host" "$saved"
```

The [query](../../packages/runtime/providers/pilot/planner/examples/linked.yaml) selects two measurements, one operation and a projection.

```yaml
question: investigate_deployment_regression
use: [payment_outcome, release_exposure]
operation: compare_exposure
output:
  view: rows
  fields: [ref, amountMinor, currency]
  limit: 50
```

The [host fixture](../../packages/runtime/examples/pilot/shop.json) supplies one service, environment, comparison window, cutoff, currency and completeness declarations. It holds separate orders, attempts and requests with matching order keys. The host must establish these mappings and authorize the records. The runtime links observations, checks coverage and computes the result locally. An aggregate failure count cannot establish order identity.

Expect `review_candidate` with four failed-only orders, one recovery and 40,000 BRL minor units at risk. Review the coverage, gaps and counterevidence before attributing a cause. Amount at risk is distinct from realized loss.

- `find` searches the curated catalog in English or Portuguese within the selection. A match can still require additional host evidence.
- `plan` reports readiness without provider reads. A direct diagnostic recommendation stops here. A missing source or invalid declaration cannot be saved or executed.
- `save` emits JSON to stdout. Typed intents pin capability definitions and a digest. Reuse checks the current selection again. A digest detects drift, and the operator controls which file is trusted.
- `run` accepts either the original declaration or the saved JSON and prints the structured result. It omits individual order pages.
- `serve` starts a stdio MCP server. Supply the same absolute paths as for `run`. For [parameterized compositions](compose.md#reuse-the-same-query-with-different-inputs), pass declared values and use the resulting report ID for paging. For fixed queries, invoke `smart_query_saved` with `{}`. When a fixed query requests rows, call `smart_query_page` with `{}` and then `{"cursor":"<next>"}` until `next` is null. Fields and page size stay fixed. A summary-only intent exposes one tool. The linked snapshot expires after five minutes. Restart with fresh host data to refresh it.

## Correlate events by order

[Compose a sequence](correlation.md) to find candidate failures or recoveries, group distinct orders and retrieve the supporting events. The examples use the same shop fixture. [Switch to services](services.md) to correlate deployments and incident openings. [Switch to revisions](revisions.md) to follow successful requests and errors on a deployed commit.

## Use provider APIs with the same declaration

[Bind Stripe events and Sentry logs](checkout-api.md) to collect orders, payment outcomes and served revisions on the first summary call. This requires a common order key and structured logging. Local snapshot mode remains available.

## Run a diagnostic graph

From the same runtime directory, try a [build comparison](../../packages/runtime/examples/pilot/build.yaml) using the existing v1.4 plan schema.

```sh
node bin/local-pilot.mjs run "$PWD/examples/build-growth.json" "$PWD/examples/pilot/build.yaml"
```

This example returns `observed` with zero provider reads. For diagnostic graphs the host is a v1.4 demand selection with approved source options. A [typed check](../../packages/runtime/providers/pilot/planner/examples/checks.yaml) compiles to a graph. A [native plan](../../packages/runtime/providers/pilot/planner/examples/native-composition.yaml) can also express explicit prerequisites. Saving a native plan preserves its JSON structure. The host validates it on every load.

A final integer argument sets a session ceiling of 0 to 192 provider reads, default 0. A positive allowance can permit billable provider calls on execution. Inspect the plan first. Independent eligible steps run in groups of up to three, one per provider family. A prerequisite must have observed checks before its dependent step can read. All steps share one allowance, including pagination. A failed group cancels and drains outstanding reads. Each MCP invocation recollects eligible diagnostics with the remaining allowance. Results preserve dependency order.

## Boundaries

The declaration is one UTF-8 YAML 1.2 core or JSON mapping up to 32 KiB. Duplicate keys, tags, aliases and merge keys are rejected. Host JSON is separate and limited to 1 MiB in this launcher. MCP callers cannot change the host, budget, projection or plan. Provider credentials stay with the host.

Linked reports support the deployment comparison, checkout sequences, service incident sequences and revision traffic sequences. Other graph checks keep their original measurements and scopes. Inferring missing identities, joins beyond explicit equality keys in catalog composition, Datadog and streaming large host inputs are outside this pilot. See [integration results](integration.md) for the separate in-memory scale exercise.
