# Run a saved query from YAML

This opt-in launcher runs from the source checkout with Node 22.12+ and a frozen pnpm install. It leaves the published CLI and default tool list unchanged. Start at the repository root. Both examples use synthetic local data and require no accounts.

Use [catalog composition](compose.md) to filter and join diagnostic answers from the full registry. For ordered events across three or four providers, try [application sequences](applications.md).

## Agent skills

| What you want to do | Skill |
| --- | --- |
| Filter diagnostic rows, join them on shared keys or change a query’s columns | [`$hugr-compose-query`](../../skills/hugr-compose-query/SKILL.md) |
| Find a sequence of events for the same order, service, revision or application | [`$hugr-compose-correlation`](../../skills/hugr-compose-correlation/SKILL.md) |
| Execute a saved plan, change declared input values, page through evidence or explain gaps | [`$hugr-run-query`](../../skills/hugr-run-query/SKILL.md) |

Call a single diagnostic directly when it answers the question. A server exposing only `smart_query_saved` and `smart_query_page` can execute its existing plan. Authoring requires an interface that exposes the contracts, such as the source CLI.

Start at the repository root, or download the **hugr-smart-query-skills** artifact for the matching Foundation run on GitHub Actions. The artifact name ends in the checkout SHA. It contains all three guides, their references, UI metadata, the MIT license and SHA-256 checksums. After extracting it, run `shasum -a 256 -c SHA256SUMS` from the directory containing `skills/` and check that all ten files pass.

To build the same directory locally, run `node scripts/package-skills.mjs ./hugr-skills` with an unused output path. For Codex, run these commands from the checkout or extracted directory. They install all three skills and leave existing copies alone.

```sh
dest="${CODEX_HOME:-$HOME/.codex}/skills"
mkdir -p "$dest"
for name in hugr-compose-query hugr-compose-correlation hugr-run-query; do
  if [ ! -e "$dest/$name" ] && [ ! -L "$dest/$name" ]; then
    cp -R "skills/$name" "$dest/$name"
  fi
done
```

In a new session, try these prompts with the example host or a configured server.

> Use $hugr-compose-query with the synthetic build-growth host to find stages slower than a configurable threshold and show project artifact growth. Save the validated query.

> Use $hugr-compose-correlation with the synthetic services host to find services where an incident opened within 15 minutes after a successful deployment. Group by team and include the event trace. Validate without collecting data.

> Use $hugr-run-query to list all matching stages above 30 seconds. Report growth once per project and flag gaps.

The skills provide instructions. The operator supplies a source checkout or an attached server and authorized selection. The published 1.4 package stays unchanged. Earlier [selection trials](../../benchmarks/investigation-pilot/AUTHORING.md#selection-and-saved-plan-transfer) covered two skills and included a misclassified direct refund request. Name the skill explicitly when the choice matters.

### Inspect a declaration before saving

From `packages/runtime` after installation, inspect the [Draft 7 JSON Schema](authoring-schema.md) for each synthetic host. For relational queries, inspect the selected diagnostic separately for field paths, units and arguments. A schema describes the declaration structure. Always use `plan` to check the actual query against the host.

```sh
node bin/local-pilot.mjs schema "$PWD/examples/build-growth.json" compose
node bin/local-pilot.mjs catalog vercel/build_cache_health
node bin/local-pilot.mjs schema "$PWD/examples/pilot/services.json" correlate
node bin/local-pilot.mjs plan "$PWD/examples/pilot/services.json" "$PWD/providers/pilot/planner/examples/service-incidents.yaml" 0
```

## Which orders failed after a release?

Run from the repository root.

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
