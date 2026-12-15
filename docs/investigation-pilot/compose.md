# Compose diagnostics from the catalog

Prefer TypeScript for composition? The [typed SDK](../../sdk/README.md) builds an ordinary pinned query through the same planner.
Use `operation: compose` to filter and combine answers from any of the 108 registered diagnostics. A query can reference 2–38 aliases or one [portable measurement](portable.md). One host selection can authorize up to 38 distinct sources. Reusing the same diagnostic under different aliases reuses its collection. The YAML can change the question, predicates, arguments and output without changing the provider adapters.

## Try a saved query locally

From `packages/runtime` after the [source install](yaml.md), run the [build example](../../packages/runtime/providers/pilot/planner/examples/compose-build.yaml). Its host contains two synthetic local reports. No API credentials are needed.

```sh
host="$PWD/examples/build-growth.json"
query="$PWD/providers/pilot/planner/examples/compose-build.yaml"
node bin/local-pilot.mjs catalog
node bin/local-pilot.mjs catalog vercel/build_cache_health
node bin/local-pilot.mjs find "$host" 'build cache delta seconds'
node bin/local-pilot.mjs plan "$host" "$query"
saved="$(mktemp)"
node bin/local-pilot.mjs save "$host" "$query" > "$saved"
node bin/local-pilot.mjs run "$host" "$saved"
```

```yaml
operation: compose
from:
  - as: cache
    source: vercel/build_cache_health
    on: [project]
    where:
      - {field: 'rows[].deltaSeconds', op: gt, value: 0}
  - as: assets
    source: vercel/artifact_storage_audit
    on: [project]
    require:
      - {field: complete, op: eq, value: true}
    where:
      - {field: knownGrowth, op: gt, value: 0}
      - {field: netBytes, op: eq, value: 0}
select:
  project: cache.project
  stage: cache.rows[].stage
  slowerBySeconds: cache.rows[].deltaSeconds
  growthBytes: assets.knownGrowth
limit: 25
```

For project `store`, compilation took 50 seconds longer than its baseline. Some files grew by 30 bytes while the total stayed unchanged. The query selects these signals for investigation. It cannot tell whether the file changes caused the slowdown.

## Generate a starting file from public contracts

From `packages/runtime`, start with one portable measurement or two to six catalog IDs in the desired order. Each occurrence gets a separate alias. This step needs no host file, credentials or provider calls.

```sh
draft="$(mktemp)"
node bin/local-pilot.mjs draft vercel/build_cache_health vercel/artifact_storage_audit > "$draft"
node bin/local-pilot.mjs plan "$PWD/examples/build-growth.json" "$draft" --compact
```

The JSON file contains the declaration directly at the root. Replace the sample columns and page size, add the requested predicates, arguments and join keys, then preview the edited file. The starter prefers scalar fields. Review the grain if a source has only arrays. A valid preview confirms that the declaration fits the selected contracts. It cannot tell whether the report answers your question.

For MCP, enable `composeWorkspace(config, guides, {drafts:true})` and call `catalog` with `{"sources":["vercel/build_cache_health","vercel/artifact_storage_audit"],"draft":true}`. Check `draft.choices` by alias for arrays, local row identities, metric paths, required arguments and currency guard requirements. Local row identities alone do not establish equivalence across providers. The host may already bind required arguments. Send only the edited `draft.declaration` as the declaration in `preview_query`. The normal confirmation step still applies.

## Complete omitted join keys

Use compact MCP authoring or `--compact` on `plan` and `save`. The compiler fills omitted `on` lists only when a single reviewed identity fits every joined alias and every supplied key in order. The preview shows the resulting join. The saved plan contains the full ordered keys and needs no inference when reopened. The ordinary file compiler still requires explicit joins.

- Two aliases reading rows from the same diagnostic may have a published local identity. Build cache stages use both `project` and `rows[].stage`. See [supported identities](../../packages/runtime/providers/pilot/planner/keys.mjs).
- For two checkout measurements, one explicit full key of `[scope, environment, route, start, split, end]` can supply the other. Two unkeyed scalar measurements stay unjoined.
- For different diagnostic arrays, the operator can define a reusable `keyRelations` list in the **pilot host JSON**. Omit it unless the selected data uses a known shared identity. For instance, if every artifact key identifies its generating stage within that project, add this property alongside `version` and `sources`.

```json
{
  "keyRelations": [{
    "vercel/build_cache_health": ["project", "rows[].stage"],
    "vercel/artifact_storage_audit": ["project", "rows[].key"]
  }]
}
```

Both arrays must already be referenced by the declaration. A relation cannot add a source, pick an unused array or decide whether duplicate matches should expand. Verify the scope and meaning of identifiers before enabling a relation. Identical field names, timestamps, types or values alone do not prove identity. Competing mappings require explicit disambiguation. Removing host metadata later does not revoke previously reviewed, explicit saved keys.

## Check user intent

A queue can reconcile at the aggregate level even when nobody recorded the identity of each job. A query that additionally requires verified individual jobs may return zero. In the pilot, supply the original question to review such assumptions before saving. Use the same local JSON file on later runs to keep checking the saved query. The file is independent of the declaration.

```sh
cd packages/runtime
intent=$(mktemp)
printf '%s\n' '{"question":"Compare stages with deltaSeconds > 7 against project artifact growth."}' > "$intent"
node bin/local-pilot.mjs plan "$PWD/examples/build-growth.json" "$PWD/providers/pilot/planner/examples/compose-build.yaml" --compact --intent "$intent"
```

The example declaration uses a threshold of zero. The preview identifies the conflicting comparison. The pilot checks a limited set of Portuguese and English signals for aggregate versus individual evidence, data modes, optional fields and clearly named numeric thresholds. It also flags whole-source joins between row sets, inconsistent positions in composite keys and incompatible units or value domains. It warns when a composite key retains different global fields or a numeric context filter is written as a prerequisite despite an explicit request for zero rows. These warnings are advisory. The compiler cannot infer every business relationship or verify arbitrary natural language. Review omissions and ambiguous aliases manually.

Pass `--intent ABSOLUTE_JSON` last on `plan`, `save`, `run` or `serve` for compose declarations. Plans expose `review.semantic`. Other modes send advice to stderr, leaving stdout available for the saved plan, result or MCP protocol. The file is never embedded in the plan. Supply it independently on each invocation. An empty object enables automatic key and zero-result review only.

For MCP authoring and reuse, set `userIntent` on the trusted scope config passed to `composeWorkspace`, `discovery`, `savedLibrary` or `savedWorkspace`. A client cannot overwrite it through a tool call. Review the preview or opening result and preserve the existing signed metric confirmation. When running a saved query, check `summary.zeroIssues` even for zero matches. Each entry identifies a row condition that alone excluded input rows with otherwise matching keys, without reading a provider again. The count refers to input rows, not expanded matches. Keep intentional filters. The review never drops predicates, relaxes coverage or turns missing evidence into zero.

An operator who knows the exact contract may additionally supply `keys` and `filters` in the intent object. Unlike advisory language checks, mismatches here stop the request before collection. For example, this independent specification matches the build example above.

```json
{
  "keys": { "cache": ["project"], "assets": ["project"] },
  "filters": [
    {"as":"cache","kind":"where","field":"rows[].deltaSeconds","op":"gt","value":0},
    {"as":"assets","kind":"require","field":"complete","op":"eq","value":true},
    {"as":"assets","kind":"where","field":"knownGrowth","op":"gt","value":0},
    {"as":"assets","kind":"where","field":"netBytes","op":"eq","value":0}
  ]
}
```

- `keys` specifies ordered local paths for a subset of aliases or exact source IDs. Use an empty array for unkeyed context. This checks keys after compilation. It never supplies missing keys.
- `filters` is exhaustive and supersedes filter heuristics. Match every normalized predicate, including duplicates, alias, guard versus row condition, field, operator and operand. Use raw field direction after metric expansion. For parameterized comparisons specify the input reference. The check validates the reference rather than the value supplied at execution.
- Reports expose at most 16 review findings and mark truncation. The empty-result analysis is conservative. It requires complete evidence, a single emptied row set, valid peer keys and a single rejecting predicate on a candidate. A missing warning cannot prove that the query captured the intended population.

## Review the direction before saving

Suppose a queue closed with 40 jobs and reopened with 47. The question asks for an increase of more than five. The diagnostic reports closing minus opening, so the raw field is −7. A filter of `boundaryDifference > 5` would exclude this queue and include a drop of seven.

`node bin/local-pilot.mjs catalog aws-lambda/event_source_triage` shows the formula, units and conditions for unknown values. The metric `openingChange` follows the next opening relative to the previous closing. Its factor is −1. A ready composition's `plan` includes a review with the following interpretation for an alias named `q`.

| Raw filter | Equivalent comparison | Example that matches | Example on the excluded boundary |
| --- | --- | --- | --- |
| `q.rows[].boundaryDifference < -5` | `q.openingChange > 5` | opening +6, raw −6 | opening +5, raw −5 |
| `q.rows[].boundaryDifference > 5` | `q.openingChange < -5` | opening −6, raw +6 | opening −5, raw +5 |

The preview shows sources, join keys, filters, output columns and coverage. Numeric probes use the runtime comparator with synthetic field values at and around the threshold, its reflection, zero and null. Input references use both ends of the declared range. These are per-condition examples. They do not simulate whole provider records or prove that a row can satisfy the entire join.

For the build example above, write the comparisons you want independently of the filters. The operator can require them with a local file.

```sh
checks="$(mktemp)"
cat > "$checks" <<'JSON'
[
  {"metric":"cache.stageChange","op":"gt","value":0},
  {"metric":"assets.netChange","op":"eq","value":0}
]
JSON
node bin/local-pilot.mjs save "$host" "$query" --expect "$checks"
```

Try changing the first `gt` to `lt`. A mismatch exits with an error on stderr, often with a concrete counterexample. No saved bytes go to stdout. Keep previous saves in separate files so shell redirection cannot truncate them. A successful checked save has the same digest and format as a normal save. The expectation file is independent of the saved query.

### MCP authoring host

Enable `discovery(scopes, guides, {review:true})` and `savedLibrary(config, plans, {review:true})` in the source pilot. Existing integrations can opt in separately. The fixed-plan stdio server still executes only its configured query.

1. Inspect the scoped measurement index and the source catalog. Call `save_query` or `revise_query` with a composition. The response includes a preview without opening an execution session. A revision leaves the last confirmed report available.
2. Submit `confirm_query` with the current review digest and `expect`. Supply one entry per filter carrying a named metric, including repeated bounds. Use an empty list if none are present. For a variable comparison use `{"input":"floor"}` or `{"input":"floor","negate":true}` for a reversed sign. A missing or surplus metric name can be corrected with the same digest. A conflicting direction or threshold requires a new preview.
3. For reuse, inspect the comparisons in `list_saved`. Pass the desired comparisons with the selected digest to `open_saved`. If no query matches, stop. A mismatch closes selection before provider reads.
4. Hosts with an independent requirement can pin the same list as `expectedComparisons` on the scope and library configuration. This also rejects dropping a required metric. Use `expectedOutput` separately for column and paging requirements.

The [measurement definitions](../../packages/runtime/providers/pilot/catalog/measurements.mjs) cover selected fields in six diagnostics. Only named metrics support direction checks. The host checks the exact alias, operator, input reference and signed threshold. It cannot infer the user's intent, verify every filter or catch a model that repeats the same error in both the declaration and the expectation. Review the [paired direction trials](../../benchmarks/investigation-pilot/direction) for observed failure cases.

## Author with a single workspace

When an operator has already selected the diagnostic sources, use `composeWorkspace(config, guides)` from [the discovery host](../../packages/runtime/providers/pilot/host/discovery.mjs). It exposes the selected IDs in the input schema of `catalog`. The question stays with the agent. No classifier, model service or extra server is required.

1. Call `catalog` with up to six selected IDs. The result includes their contracts and a short composition guide. An optional `read_skill` remains available when the host supplies guides.
2. Call `preview_query` with the declaration. Check the join keys, signed comparisons and output. For a correction before saving, repeat the preview. For a revision, also submit the last confirmed digest.
3. Call `confirm_query` with the preview digest and independent comparisons for exactly the names in `confirmMetrics`. Use an empty array if the list is empty. The existing execution session is available only after confirmation. A failed revision keeps the last confirmed plan intact.

The workspace is bound to the operator's selection. The client cannot supply a different scope. For multiple diagnostic workspaces, `discovery(scopes, guides, {compact:true})` keeps explicit scope selection and canonical schema access. Mixed and event-only selections use the full reviewed interface. Clean sessions can use the [saved workspace](#find-and-run-a-saved-query).

### Write the comparison in the direction of the question

In either reviewed interface a named metric can replace a raw field in a numeric predicate. Use only metrics published by the source. For example, these alternatives select the same rows when a queue opens more than four jobs below its previous closing count.

```yaml
# Opening change as asked by the user
where: [{metric: openingChange, op: lt, value: -4}]
```

```yaml
# Equivalent provider field stored in the saved plan
where: [{field: 'rows[].boundaryDifference', op: gt, value: 4}]
```

Projection and join paths stay in the raw source contract. A reversed metric accepts a literal. For variable thresholds on a reversed metric, compare the raw field with a signed input and check its negation at confirmation. Normalization happens before validation. Equivalent declarations with the same explicit output contract produce the same saved digest. A metric from another diagnostic, a simultaneous field and metric, and a conflicting output type are rejected.

### Local YAML

The [short build example](../../packages/runtime/providers/pilot/planner/examples/compose-compact.yaml) lets the compiler pin column types from the validated projection. Pass `--compact` immediately after the query path for planning and saving. Use `output.pageSize`. For many-to-many queries, declare `join.maxRows` once. The compiler copies the ceiling into the output contract. Choose the expansion strategy explicitly. Compact authoring can fill an omitted key under the [key completion rules](#complete-omitted-join-keys). An explicit type, cap or host contract still has to match.

```sh
host="$PWD/examples/build-growth.json"
query="$PWD/providers/pilot/planner/examples/compose-compact.yaml"
node bin/local-pilot.mjs schema "$host" compose --compact
node bin/local-pilot.mjs plan "$host" "$query" --compact
saved="$(mktemp)"
node bin/local-pilot.mjs save "$host" "$query" --compact > "$saved"
node bin/local-pilot.mjs run "$host" "$saved"
```

Use the same optional `--expect` file as above to enforce independent comparisons on save. The [paired trials](../../benchmarks/investigation-pilot/concise) include both the initial compact design and the subsequent single-workspace experiment.

## Reuse the same query with different inputs

Which checkout had a deployment, slow responses and a high share of failed payments in the same window? The [threshold query](../../packages/runtime/providers/pilot/planner/examples/compose-thresholds.yaml) joins four portable measurements and includes sales for comparison. The operator sets two thresholds. From `packages/runtime`, use the [synthetic values](../../packages/runtime/examples/pilot/thresholds.json).

```sh
host="$PWD/examples/recipes/checkout.host.json"
query="$PWD/providers/pilot/planner/examples/compose-thresholds.yaml"
node bin/local-pilot.mjs plan "$host" "$query"
saved="$(mktemp)"
node bin/local-pilot.mjs save "$host" "$query" > "$saved"
node bin/local-pilot.mjs run "$host" "$saved" --inputs "$PWD/examples/pilot/thresholds.json"
```

With `{"latencyMs":500,"failureShare":0.1}`, the synthetic checkout matches. Its p95 reached 720 ms and 20% of 20 terminal attempts failed. At a threshold of exactly 720 ms or 0.2, the strict greater-than filter excludes it. These signals alone cannot explain the drop in sales.

Declare up to 16 required inputs. Use `{input: latencyMs}` in place of a whole `where` value or a scalar diagnostic argument such as `args: {minimumRequests: {input: sampleFloor}}`. A single input can feed several filters or arguments. Each reference must agree with the catalog type. For arguments the whole allowed domain must fit the diagnostic schema. The host still binds and enforces its own scope.

| Type | Required constraints |
| --- | --- |
| `integer`, `number` | Inclusive `min` and `max` |
| `string` | `enum` with 1–32 distinct nonempty strings |
| `boolean` | Either JSON boolean |

An optional `description` explains units or intent. No defaults, coercion or text interpolation. The saved digest covers input definitions, references and fixed literals. The values supplied at execution stay outside the saved file. Keep secrets out of all inputs. Fixed requirements, provider selection, keys, projection and limits stay under operator control. Only parameterize choices that callers may make. Keep mandatory constraints as literals.

### Explore one snapshot over MCP

Run `node bin/local-pilot.mjs serve "$host" "$saved"`. For a remote host, append the read allowance after the saved path. The same allowance goes before `--inputs` in a one-shot run. The input file is a UTF-8 JSON object with unique keys, up to 32 KiB.

1. Inspect `smart_query_saved` through tool discovery or look at `inputSchema` in the plan. Call it with `{"latencyMs":500,"failureShare":0.1}`. Missing, extra or out-of-range inputs fail before collection.
2. Call `smart_query_page` with `{"reportId":"<reportId>"}` from the summary. Include that ID and the returned cursor for subsequent pages.
3. Call `smart_query_saved` with `{"latencyMs":800,"failureShare":0.1}`. Expect zero matches. A successful change replaces the report and invalidates old IDs and cursors. Unchanged inputs keep the current report. Wait for each summary before sending the next one.

The first valid call collects once. Filter changes reuse diagnostic answers. Argument changes recalculate affected answers locally. `providerReads` counts the shared collection once across the session, so do not add this figure across reports. The session expires five minutes after collection or sooner if the evidence expires. Changing inputs does not refresh evidence. A new CLI process starts a new session.

## Discover fields and correct a declaration

Use `find` with the operator question. The diagnostic search scores distinct terms across source IDs and field paths, giving more weight to terms that occur in fewer selected diagnostics. It splits camel case and normalizes common English plurals. Check the actual field descriptions and data meaning before using a suggested match.

Use `catalog SOURCE` to inspect the field types and `allowedValues`. The latter lists explicit string enums from the published schema. An absent choice list leaves the domain unspecified. For example, Vercel reports destination discrepancies on approved routes in `rows[].destination`. The `outsideManifest[].state` field describes routes missing from the approved manifest.

The `plan` command reports a static repair hint for recognized composition errors and still exits unsuccessfully. For example, a two-source route join needs one local route field on each side. Listing both paths on a single source fails validation before collection.

## Combine provider answers

The [route declaration](../../packages/runtime/providers/pilot/planner/examples/compose-routes.yaml) uses four diagnostic answers across three providers.

1. Start with Sentry release windows whose error rate rose with sufficient traffic.
2. Match a Sentry latency row with recent samples and a Vercel manifest row with a new method discrepancy on that route.
3. Include the Cloudflare monitor's interrupted minutes as independent context. Only return matches when interruption reporting is complete and recorded time exceeds zero.

The [MCP test](../../packages/runtime/providers/pilot/host/compose.test.mjs) supplies synthetic traffic, route policies and monitor observations. Its result includes the `cart` route and one minute of monitor interruption. The monitor has no route key. The report identifies it in `context`. There is no claim of an outage on that route.

### Output contracts and verified subsets

A report can have five combinations and use three pages. A query with `join: {mode: many_to_many, maxRows: 32}` can request pages of two and check the projected names and types before saving.

```yaml
output:
  pageSize: 2
  maxRows: 32
  fields:
    item: string
    adjustment: number
```

- `pageSize` sets the page size from 1 to 100. The byte ceiling still applies. Omit the older `limit` or give it the same value. Existing declarations using only `limit` retain their behavior.
- Optional `maxRows` checks the declared many-to-many expansion ceiling. Optional `fields` checks the entire projection excluding the automatic trace. Types are string, number and boolean. A projected value can still be null.
- A client that already knows the requested shape can supply the same object as `expectedOutput` on the discovery scope and saved-library configuration. The author may omit `output` to inherit it. Conflicts fail before pinning. The contract is part of the digest and persists across revisions. A library with an independent requirement refuses a saved plan lacking the matching contract. Without an independent requirement the compiler can only compare the declarations it receives.

For example, a shift report may have comparable ledgers for some queues and an unknown boundary for others. To accept individually verified matches, use the following block **instead of** the previous example.

```yaml
output:
  pageSize: 2
  coverage: verified
  auditKeys: true
```

Default coverage is `complete`. The verified mode tolerates unknown row predicates whose impact can be isolated. Failed prerequisites, incomplete source answers, missing keys, ambiguous unique lookups and expansion overflow still withhold the report. Keep explicit coverage requirements for any source whose completeness matters.

1. Call `smart_query_saved`. On a partial report, `verifiedRows` counts proven combinations, `matchedRows` stays null and `gaps` names the affected sources. A verified count of zero still leaves the overall count unknown. Never treat a subtotal as the population total.
2. Read `smart_query_page` through its last cursor. Partial pages keep `complete: false` and `total: null` even on the last page. Discovery signals `completion: partial` when the verified subset is exhausted.
3. For source-level decisions use `smart_query_audit` with its own cursor. Pass the same current report ID to both streams when the plan takes parameters. Audit pages cover input rows, including exclusions, so their total counts audit entries. Each record identifies a source alias and zero-based row index. They refer to the returned diagnostic answer identified by the source and result digests.
4. A row is included if it contributes to a verified combination, excluded if a predicate is false or no match is possible, or indeterminate if its own predicate or a required partner is unresolved. A repeated row contributes once to its source count even when several combinations use it. Unkeyed scalar context has no audit rows.
5. With `auditKeys: true`, selected row-level join keys can appear even on excluded records. Enable this only when those identifiers may be disclosed. The default omits identities. No audit call collects another provider snapshot.

[Regression cases](../../benchmarks/investigation-pilot/output.test.mjs) replay the original model declarations with explicit contracts. The [exhaustive join test](../../packages/runtime/providers/pilot/evidence/classification.test.mjs) checks 729 combinations of true, false and unknown filters against a separate enumeration.

### Authoring rules

- `catalog` lists the public source IDs and [portable measurements](portable.md). Pass one ID to see its published input schema and projectable scalar fields. A path such as `rows[].stage` refers to a single row in a collection. `find` searches selected IDs and fields alongside the curated capabilities. A catalog listing grants no access.
- Give each entry in `from` a unique `as` name and a registered `source`. Optional `args` accept literals and declared scalar inputs. The host supplies authorized projects, accounts, provider options and credentials through a normal [provider selection](../../packages/runtime/providers/README.md). Set `bindScope: true` when the host should bind scope arguments. The bound diagnostic enforces actual arguments at invocation. Automatic history, scheduled refresh and isolated provider sessions are outside this launcher.
- `require` applies to scalar answer fields before filtering. A failed or unknown requirement withholds matches. Use it for diagnostic-specific completeness conditions. `where` filters by `eq`, numeric `gt` or numeric `lt`. All predicates on one alias apply to the same row. Reference one array per alias. A second alias can address another array in the same answer.
- `on` lists one to eight fields for exact equality in order. The first keyed alias drives the inner join and may contain repeated keys. By default later keyed aliases must have at most one qualifying row per key. Use the explicit many-to-many mode below to retain duplicates. Missing or ambiguous keys withhold all rows and report a gap. Unmatched valid keys produce no match. Multiple arrays require explicit keys in the saved plan. Scalar inputs without keys supply context. Without any arrays or keys, matching scalar answers produce one projected row.
- Map aliases to the same real identity, scope, units and time basis before joining. Include tenant and time in a compound key when needed. Matching types and values alone cannot verify those semantics. For shared event histories and ordered gaps, use [application correlation](applications.md).
- `select` names up to 24 typed columns. Values come from public answer paths only. Missing optional values are null. The reserved `trace` column gives zero-based source row offsets per alias, or null for scalar answers. Each source receipt carries the diagnostic ID, collection time and evidence and result digests.
- `limit` sets a page size of 1–100, also bounded by bytes. `run` prints the summary and first page with `hasMore`. For queries without inputs, use `serve`, call `smart_query_saved` and then `smart_query_page` with each returned cursor. A session reuses one snapshot for at most five minutes, subject to earlier evidence expiry. A failed collection needs a new session.
- `plan` and `save` make no provider calls. A saved query pins the declaration and input/output contracts. It contains any literal arguments and filters, so treat it as private. Authorization is rechecked on reuse. Append a read allowance for remote sources. Default zero, maximum 192 across the query and at most 32 times the number of remote sources in total. Provider usage may incur costs.

## Retain every matching combination

The [many-to-many example](../../packages/runtime/providers/pilot/planner/examples/compose-many.yaml) pairs each build stage with each artifact in the same project for review. Try it from `packages/runtime` with the synthetic build reports.

```sh
node bin/local-pilot.mjs run "$PWD/examples/build-growth.json" "$PWD/providers/pilot/planner/examples/compose-many.yaml"
```

Add `join: {mode: many_to_many, maxRows: 1000}` only when you want combinations. Two stages and two artifacts produce four pairs. Each pair carries both source row offsets. The first page contains three pairs. With `serve`, use the cursor for the last one. A shared project alone cannot identify which stage produced an artifact.

The engine filters first, indexes exact ordered keys, and counts matching combinations before returning any rows. The first keyed alias determines anchor order. For each anchor, the last keyed alias advances fastest. Page access decodes those offsets without materializing the full result. `maxRows` is a required ceiling from 1 to 1,000,000 across all keys. `limit` controls just the page size. Exceeding the ceiling yields `join.max_rows`, an inconclusive count and no partial rows. Missing keys and unknown filter outcomes still block a complete result.

**Count combinations separately from entities.** Never sum a repeated payment amount, count repeated context values as separate incidents or treat duplicate matches as proof of causation. Keep the default unique lookup when each source should have only one row per key.

### Interpretation

`matchedRows` counts matches within **returned diagnostic answers**. Some diagnostics summarize or sample records. An evaluated zero cannot establish the absence of events in the original population. An inconclusive report has a null count and named gaps. The generic checks recognize `complete: false`, partial coverage and omitted `rows` reported by `rowSummary`. Use explicit requirements for other coverage signals. A missing response, failed provider or exhausted allowance fails the collection.

The [catalog suite](../../packages/runtime/providers/pilot/host/compose-catalog.test.mjs) compares the registry with the canonical inventory and exercises each diagnostic in a saved two-source query. HTTP and AWS boundaries are simulated. This covers binding and execution of every diagnostic. Individual cross-provider mappings still need validation for the question being asked.

## Find and run a saved query

For one request over a trusted collection of saved compositions, register the three tools from `savedWorkspace(config, plans)` in [the source pilot](../../packages/runtime/providers/pilot/host/discovery.mjs). Close the workspace after the request. The client needs no second MCP connection, dynamic tool registration or cursor storage. Use the reviewed `savedLibrary` when the client needs to change inputs repeatedly on one snapshot or inspect individual pages.

The operator selects the collection and the current read scope. A workspace exposes column and source names in its schemas. Cards expose aliases, join keys, input definitions, comparison thresholds, literal filters and output limits. Use only plans whose selection criteria the client may inspect. Connection settings and diagnostic call arguments stay private. Plans that differ only in private arguments or ambiguous projections require operator disambiguation. Discovery alone makes no provider calls.

1. Call `find_saved` with a distinctive column or source. Both filters together require both matches. Omit them to browse. Continue with the same filters and `offset` set to the previous `nextOffset` until null. Each result contains at most five cards. Check the full contract. Stop on ambiguity or no exact match.
2. Call `run_saved` once with the listed digest, typed inputs and one comparison for each entry in `expectMetrics`. Take the direction and threshold from the user's question. Supply `expect: []` for an empty list. A terminal failure locks selection. Correct a rejected input before selection in the same session.
3. Read `summary` and the first result pages. While `remaining.rows` exists, call `next_saved` with `stream: rows` and the indicated part number. For source decisions use `remaining.audit` and `stream: audit`. Each call returns up to four original pages with row traces. A page size above 50 yields one page per call. The two streams have independent positions. Repeated or skipped part numbers do not advance either stream.

For example, given a plan with a build-duration change and a separate minimum delay input, a request for builds more than 12 seconds faster than the comparable median and a delay above 120 seconds would use these arguments.

```json
{
  "digest": "<digest returned by find_saved>",
  "inputs": {"floor": 120},
  "expect": [{"metric": "b.stageChange", "op": "lt", "value": -12}]
}
```

An empty `remaining` object means the available pages are exhausted. Check the summary before reporting a total. A partial report can establish verified matches only. An inconclusive report has no decision. An evaluated report with complete coverage supports totals within the selected population. Count distinct purchases before summing amounts across combinations. The [saved query experiment](../../benchmarks/investigation-pilot/reuse) separates selection, evidence and interpretation.

### Reuse a sequence of events

A saved workspace can also contain a collection of pinned `correlate` plans for one event host. Keep composition and sequence collections separate. The host checks each plan against the public catalog and revalidates the chosen digest against the current scope and read budget before opening it.

Call `find_saved` with optional `windows` and `outcome` filters. For a request followed by a failure within 13 seconds, another failure within 29 more and a capture within 61 more, use the following arguments.

```json
{"windows":[13,29,61],"outcome":"recovered"}
```

The windows are ordered and must match exactly, including the number of gaps. A match on time alone cannot distinguish failed from pending attempts, different revisions or grouping fields. Inspect the returned sequence, grouping and projection before calling `run_saved` with only the digest. Stop if the requested sequence is missing or ambiguous. A summary-only plan has no pages. For row projections, retain the original trace references and follow `remaining.rows` as above.

The [192-plan benchmark](../../benchmarks/investigation-pilot/scale-library) compares the same checkout decisions with direct reading of vendor MCP responses and a reusable JavaScript program.
