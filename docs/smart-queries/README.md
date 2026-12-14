# Build a Smart Query in Studio or JSON

**Source preview** · Node 22.12+ · synthetic examples · no accounts required

A recipe describes a question with named inputs and checks. The operator selects the files and binds each input to a tool and period. Share the recipe alone. Keep the host selection and actual records private.

## Open Studio and Exchange

Run `pnpm install --frozen-lockfile` once at the repository root. Build one standalone HTML file and open it in a browser.

```sh
cd packages/runtime
node --import tsx studio/build.mjs studio.html
```

1. In **Exchange**, search for “paid” and open “How did paid order value change?” in **Studio**. Compare R$12.00 and R$23.00, then swap Stripe and AbacatePay. **Recipe JSON** stays the same because source selection belongs to the host.
2. Turn on **Cross-check both periods** and choose **Pending checkout**. The missing confirmation blocks the change. Open **Evidence** to inspect the checks, observation windows in UTC seconds and evidence digests.
3. In **Exchange**, open “Did completions fall?” and choose **Conflicting counts**. The disagreement blocks the conclusion. Try **Reconcile** to see the difference directly.
4. **Save** stores a recipe in this browser when local storage is available. **Export recipe** downloads a portable JSON file. Share it with someone who can use **Exchange → Import recipe**. Choose an ID safe to share. Both actions omit source bindings, records and scenario settings. Opening a recipe restores default sample sources.

Studio uses synthetic observations built from the repository fixtures through the local MCP collectors. It runs the same compiler and decision policy as the CLI. The page works offline, has no provider credentials or live connections, and never uploads a recipe. Exchange includes seven curated templates and up to 50 local saves. Sharing is by file or copied JSON. There is no hosted community directory. The importer accepts only these seven v1 structures with a custom ID, up to 32 KiB. Use the CLI for other supported recipes.

### Replay a Studio export

From `packages/runtime`, supply the exported file and optionally two sample sources in display order. The command reconstructs the host from bundled examples and runs the default synthetic case. Additional failure scenarios are browser exercises. The **Evidence** panel shows the exact command for your selection.

```sh
node --import tsx studio/replay.mjs examples/recipes/paid-orders.json abacatepay stripe
node --import tsx studio/replay.mjs examples/recipes/verified-change.json csv json
```

For a site build, pass a second argument pointing to the site root with a HuGR lockup under `folio/lockup.svg` and the Inter variable font under `assets/`. These assets are embedded only in that build. Serve it at `/tools/mcp/studio` alongside the catalog at `/tools/mcp`.

## Try three questions

Run `pnpm install --frozen-lockfile` at the repository root first. Then run the following commands.

```sh
cd packages/runtime
node --import tsx bin/smart-queries.mjs catalog
node --import tsx bin/smart-queries.mjs init > my-query.json
node --import tsx bin/smart-queries.mjs check my-query.json examples/recipes/shop.host.json
node --import tsx bin/smart-queries.mjs run my-query.json examples/recipes/shop.host.json
node --import tsx bin/smart-queries.mjs run examples/recipes/paid-orders.json examples/recipes/orders.host.json
```

### Did completed work fall, and do both exports agree?

[Verified change](../../packages/runtime/examples/recipes/verified-change.json) reconciles CSV and JSON counts in each interval before reporting the change. Both exports show 100 completions followed by 66. The rate fell from 50% to 22%. Holding cohort weights fixed, the second rate is 50%. The mix shifted toward a group with a lower completion rate. These are two serializations of the same synthetic rows. Matching totals alone establish neither independence nor agreement of the underlying records or rates.

Edit the [example selection](../../packages/runtime/examples/recipes/shop.host.json) to mark the JSON source partial. The result should now be `inconclusive` with a null delta. Restore coverage and change a single numerator in a copy of the JSON export to see `conflict`. A failed cross-check suppresses the headline comparison. Individual observations remain visible for review.

### Can a payment source change without rewriting the question?

[Paid orders](../../packages/runtime/examples/recipes/paid-orders.json) compares the face value of selected, independently linked, fully paid one-time BRL orders by **creation** time. The [example host](../../packages/runtime/examples/recipes/orders.host.json) binds the first interval to Stripe and the second to AbacatePay. It sees 1,200 and 2,300 centavos. The change is +1,100 centavos, or R$11.00.

In a copy of the host file beside the example, change both bindings to Stripe and remove the unused AbacatePay entry from `sources`. Repeat with AbacatePay alone. In all three runs the recipe digest and result agree. Each synthetic file covers the whole selected population. In a real migration, disjoint provider populations would require a separate selection and coverage model. Never assume that missing orders have zero value.

The host attests BRL, a common cutoff, one-time orders, no adjustments and explicit order mappings. Every selected provider must independently cover every selected order. The adapter checks expected amounts, modes, timestamps, status and linkage. Partial captures and pending payments block the answer. This measure excludes settlement, net revenue, currency conversion and capture-time reporting. The fixtures exercise **local snapshots** only. No live API call is made by the recipe launcher.

### What changed when a workload moved between clouds?

Open **Cloud usage cost** in Studio or append `#recipe=cloud_cost` to its URL. Under **Export recipe**, **Copy example link** points to the default template on the same web host. Localhost links only work where that host is reachable. For offline use, share the JSON and a copy of Studio.

```sh
node --import tsx studio/replay.mjs examples/recipes/cloud-cost.json aws azure
node --import tsx studio/replay.mjs examples/recipes/cloud-cost.json azure aws
node --import tsx bin/smart-queries.mjs check examples/recipes/cloud-cost.json examples/recipes/cloud.host.json
node --import tsx bin/smart-queries.mjs run examples/recipes/cloud-cost.json examples/recipes/cloud.host.json
```

The [same recipe](../../packages/runtime/examples/recipes/cloud-cost.json) with [local host bindings](../../packages/runtime/examples/recipes/cloud.host.json) compares consecutive UTC days. AWS to Azure goes from USD 120.25 to USD 96.25. Reversing the providers compares USD 105.50 to USD 104.125. Each pair uses the earlier day from the first export and the later day from the second. The result is the change in selected billed usage. Traffic, capacity and rates can also change. The numbers alone cannot establish savings caused by migration.

For private use, edit a copy of the host and provide normalized local JSON following [the AWS example](../../packages/runtime/examples/recipes/focus-aws.json) and [the Azure example](../../packages/runtime/examples/recipes/focus-azure.json). These are selected FOCUS 1.0 fields in a HuGR envelope. Convert timestamps to UTC seconds and preserve exact decimal strings. The Studio itself uses only synthetic fixtures.

- Map a single logical workload to an authorized account and resource for each provider. Explicitly attest equivalence. The launcher checks identifiers and currency against each export and every selected row. Set `synthetic` to reflect your evidence. Remove unused sources. You can omit a period in a source if no role uses it.
- Each period accepts up to 48 Usage rows with an empty or null ChargeClass. Use stable record IDs unique across both periods of the export. Only BilledCost in a single billing currency is accepted. MCP amounts are signed integer millionths, with up to six decimal places in the input. No conversion, taxes, credits or invoice totals are computed.
- Equal-length adjacent windows must have ended and may each span up to 31 days. Partial coverage at either the host or export blocks the comparison. An empty period stays unknown unless the host lists that period in the source's `confirmedZero` array and both coverage declarations are complete. Never mark an unverified gap as zero.
- Two unrelated cloud bills cannot validate each other. This profile supports one `compare` step. Account IDs, resource IDs and rows stay out of the MCP result. Choose a safe logical scope alias, which is included in the report.

## Author and review a recipe

Generate an editor schema with `node --import tsx bin/smart-queries.mjs schema > recipe.schema.json`. Start from `init`, rename the ID and edit the inputs and steps. The recipe contains no provider names, file paths, credentials or code.

```json
{
  "version": 1,
  "id": "change_in_completions",
  "inputs": {
    "earlier": "work.completed.v1",
    "later": "work.completed.v1"
  },
  "steps": [
    { "op": "compare", "left": "earlier", "right": "later", "as": "change" }
  ],
  "output": "change"
}
```

For this example keep only CSV in the shop selection and set `bindings` to `{"earlier":["csv","before"],"later":["csv","after"]}`. All roles must be bound exactly once. The host resolves file paths relative to its own directory. Only use a host file that you have reviewed and control. The recipe digest identifies the parsed content and does not authenticate the publisher.

| Rule | Meaning |
| --- | --- |
| `catalog` | Lists the six local projections currently enabled in this launcher. Only declared capability versions are eligible. The rest of the MCP catalog stays out of scope. |
| `check` | Validates the recipe, host, roles, semantic constraints, window alignment and budget without opening source files. It cannot verify data quality. |
| `compare` | Right minus left across consecutive equal-length UTC windows in Unix seconds, start inclusive and end exclusive. |
| `reconcile` | Right minus left over the same interval on two different selected adapters. Cloud costs support comparison only. Payment inputs may also use `all` for the union of the two windows. |
| `output` | Names the single headline step. All other steps must reconcile an input to that step. Unknown coverage blocks the headline. A known disagreement takes precedence. |
| `run` | Reads each selected file once, invokes the bound diagnostics and publishes a typed observation with a digest, provenance and limitations. |
| `serve` | Uses the same arguments as run and starts the existing MCP stdio server with only `sq_<id>`. Call with `{}`. Restart to load a different snapshot. |

For an MCP client, set its working directory to `packages/runtime`, command to `node` and arguments to `["--import","tsx","bin/smart-queries.mjs","serve","examples/recipes/verified-change.json","examples/recipes/shop.host.json"]`. Run from a checkout with the runtime dependencies installed. This preview does not change the released npm command, the offline registry or existing investigations.

Version 1 supports 2–8 named inputs and 1–8 steps. Each step uses source roles directly. No arbitrary expressions, step chaining or widening access from a recipe. One profile per selection. The launcher caps each recipe and host at 32 KiB and each evidence file at 1 MiB. It rejects ambiguous JSON members and incomplete bindings. The existing 20,000-byte observation limit applies. A tool name or a compatible JSON shape alone cannot establish accounting, population or timing equivalence.

## Contribute a question

Exchange opens a public GitHub proposal form with empty prompts. Review your text before posting. It never submits a proposal automatically. For an implementation pull request, submit a recipe, a separate synthetic host and small synthetic fixtures, plus the expected answer, a counterexample and a missing-data case. Explain the decision and which change in evidence reverses it. Link any additional capability to the [qualification standard](../tool-standard.md). Test through the checkout and MCP with the commands below. No community registry or automatic execution of downloaded recipes is enabled.

```sh
node --import tsx --test providers/recipes.test.mjs providers/recipe-focus.test.mjs providers/studio.test.mjs providers/candidates/01-data/*.test.mjs providers/candidates/02-delivery/*.test.mjs providers/candidates/03-commerce/*.test.mjs
```

The [data candidates](integrations/01-data/ENTREGA.md) and [commerce candidates](integrations/03-commerce/ENTREGA.md) describe the separate adapter work. Additional drivers and transports in those candidates are outside this launcher's allowlist.
