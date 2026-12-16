# Investigations across providers

These six opt-in questions run against one host-selected service and environment. Each case is a fixed snapshot. No new entry enters the qualified offline catalog. All six reuse the observation protocol, validated analyzers and the existing stdio server.

**Version note.** These instructions target 2.0.0-rc.2. Use the checkout until matching release assets are available. For the earlier behavior see the [beta 2 guide](https://github.com/gustavomhss/hugr_mcp/blob/v0.2.0-beta.2/docs/investigations.md).

## Decision rules

| Question | Primary evidence | Independent checks and limits |
| --- | --- | --- |
| `investigate_revenue_drop` | Compare gross captures from Stripe or optional revenue statements for two adjacent windows in one currency | Check failed-only Stripe orders, higher Sentry release error rates and persistent Vercel deployment failures. Failed orders alone cannot establish lost money. |
| `investigate_deployment_regression` | Higher Sentry release error rates in matched route windows or more CloudWatch errors after a change | Compare persistent Vercel failures for the selected deployment target. A recovered retry is distinct from a persistent failure. No cross-system revision identity is inferred. |
| `investigate_latency_spike` | Rising Sentry p95 at baseline route mix or a rising sample-weighted CloudWatch mean | Check queued Supabase pool pressure and observed Cloudflare monitoring interruptions. Distinguish route mix changes from a slower service. |
| `investigate_incident_blast_radius` | PagerDuty service impact during the case and at the cutoff when history exists, or at the observation time for a point sample | Look for contemporaneous CloudWatch errors or a verified Sentry event. Selected PagerDuty dependency paths are possible exposure only. Never count reachable services as affected. |
| `investigate_cost_anomaly` | Read AWS and Vercel costs, current Supabase add-ons or optional historical statements | Rank increases within one currency. Compare with attributed RDS and Supabase project costs. Never add a component to its parent bill or infer a bill from build time. An increase is a review signal, not a statistical outlier test. |
| `investigate_payment_failure` | Stripe failures still unrecovered at the selected cutoff, with recoveries and unresolved attempts separate | Check a verified Sentry event and Cloudflare interruption intervals against recorded failed attempts. A cutoff after the case end makes this signal inconclusive. A cutoff equal to the end is supported. |

Time is UTC Unix seconds. A case covers `[start,end)`. Never count a touching boundary as overlap. Startup binds a bounded source set once. A report retains unavailable, incomplete and out-of-window evidence explicitly. Cross-provider overlap supports a hypothesis to check, never a causal verdict. Unsupported scopes, duplicate identities or malformed inputs are rejected. No remediation is executed.

## Try the six questions without credentials

With Node.js 22.12+ and `npx`, download the [synthetic case](https://github.com/gustavomhss/hugr_mcp/releases/download/v2.0.0-rc.2/investigation.json) into a new directory and preview it. The plan reads the case and any selected finance file locally. It lists eligible questions, missing sources and the collectors selected for startup without contacting providers or testing account permissions.

```sh
curl -fL https://github.com/gustavomhss/hugr_mcp/releases/download/v2.0.0-rc.2/investigation.json -o investigation.json
npx --yes --ignore-scripts --package=https://github.com/gustavomhss/hugr_mcp/releases/download/v2.0.0-rc.2/hugr-mcp-2.0.0-rc.2.tgz hugr-mcp --investigation-plan "$PWD/investigation.json"
```

Add a server to your MCP client. Replace the case path with the absolute path to your download.

```json
{
  "mcpServers": {
    "investigations": {
      "command": "npx",
      "args": [
        "--yes",
        "--ignore-scripts",
        "--package=https://github.com/gustavomhss/hugr_mcp/releases/download/v2.0.0-rc.2/hugr-mcp-2.0.0-rc.2.tgz",
        "hugr-mcp",
        "--investigate",
        "/absolute/path/to/investigation.json"
      ]
    }
  }
}
```

From a [source checkout](../README.md#local-installation-source-checkout), use `node packages/runtime/bin/local-decisions.mjs` as the launcher and the cases in `packages/runtime/examples/`. For an extracted archive, use `node /absolute/path/to/package/bin/hugr-mcp.mjs`. The two case files are separate release downloads.

Try asking the agent to run `investigate_latency_spike` with `{}`. Ask for `{"detail":"evidence"}` to inspect the queries, aliases and event windows. At the original route mix, p95 moved from **at most 100 ms** to **over 100 ms and at most 900 ms**. The histogram cannot tell a 1 ms increase from a much larger one. The measurement overlaps queued connections and 35 seconds of monitor interruption. The data cannot establish which requests waited for the pool.

The demo case, plan and findings carry `synthetic: true`. The MCP instructions and tool descriptions warn about simulated data. Unchanged 1.0.0 wizard demos are recognized too. Keep the marker on edited examples that still contain synthetic inputs. Start a fresh case for real observations.

### Choose the level of detail

Start with `{}` or `{"detail":"summary"}`. Both return an executive summary in `findings`. Read `outcome`, `explanation`, `uncertainty` and `nextCheck` together. The summary also includes the scope, time range, coverage, source IDs, gaps and causality limit. For example, the demo distinguishes a rise in the p95 bucket at fixed route mix from the unknown exact change. It suggests which request traces to check.

Call the same tool with `{"detail":"evidence"}` for the measurements, normalized queries, timeline, overlaps, hypotheses and any supported review or sensitivity calculations. Clients that read these fields from earlier defaults must request evidence explicitly. Both calls use the same startup snapshot and check expiration. Neither call repeats provider collection.

To verify a match, hash the exact UTF-8 JSON text of the full observation envelope in the evidence response with SHA-256. Compare its lowercase hex digest with `findings.evidenceSha256` from the summary. Reformatting or reordering JSON changes the digest. This links the two responses without authenticating the upstream data. The server validates the entire evidence envelope and its 20,000-byte limit before returning a summary. The summary also passes the observation protocol checks.

### Reading partial evidence

- In a deployment check, compare assigned requests with `unknownVersionRequests` and `unknownVersionWithError`. A negative match only covers attributable traffic. The CloudWatch signal compares counts. Check `rates` for opposite movement, small denominators and omitted operations. A rate reversal makes coverage partial.
- In a latency check, `histogramRanges` bounds the quantiles. A difference between bucket ceilings is not the exact slowdown. A route added after the baseline appears separately and has zero baseline weight. Losing a positively weighted route still prevents a fixed-mix comparison.
- For current PagerDuty API reads, choose a case end after collection. The wizard closes Sentry at setup. If the case expires, use a fresh case or a historical export. When history stops early, `currentImpact` shows a later in-window reading separately. It cannot fill the intervening timeline.

### Which route should I inspect first?

When adjusted p95 rises, the latency evidence includes `routeScenarios`. Each row replaces one recent route distribution with its baseline distribution and recomputes aggregate p95 using the original route weights. Other routes keep their recent samples. Rows sort by the lowest modeled p95, with ties preserved. A route can affect aggregate p95 even when its own p95 stays flat.

Compare `modeledP95Ms` with adjusted p95 and baseline p95. For histogram-only inputs read `histogramRange` too. Returning to the same bucket does not establish an exact recovery. Use `baselineSamples` and `recentSamples` to spot thin evidence. Inspect traces for the leading candidates and check shared dependencies if no single replacement helps. The scenarios overlap, so never sum their effects. They establish neither causality nor the outcome of a rollback. See the [paired evaluation](../benchmarks/latency/README.md).

### Reading the optional review

Evidence mode can return a typed `findings.review`. Read its `kind` before interpreting the values. The overall `outcome` still describes the original question. A missing review means that the extra calculation was unavailable. Never substitute zero.

| Question | Additional decision | Limits |
| --- | --- | --- |
| Revenue from Stripe | `capture_mix` holds the earlier average fixed at the current positive capture count. Compare `volumeDeltaMinor` with `averageDeltaMinor` and check pending charges. | Round the modeled total once, half up. The residual includes rounding. A missing baseline average prevents this split. This uses gross captures by creation time. |
| Revenue from a statement | `signed_lines` separates changes in the sum of positive lines and the signed sum of negative lines. | A negative line need not be a refund. Counts of lines cannot stand in for orders. |
| Deployment | `release_exposure` applies the predecessor error rate to release traffic within each comparable route window. Compare the observed and expected totals and inspect `leadingRoutes` for the largest positive excess after summing windows per route. | Expected errors may be fractional. Pairs lacking volume or a required sample minimum are excluded. Unassigned traffic cannot be attributed. A rate increase can still appear in the original outcome while failing the minimum for this review. |
| Incident | `impact_duration` reports the union of confirmed historical intervals, summed service-seconds, peak concurrent services and seconds with at least two services affected. | Gaps and conflicting history add no confirmed time. Treat partial history as a lower bound. Point observations and overlapping error windows cannot establish impact duration. For `current_impacts_only`, use `metrics.observedAt` and `metrics.impacted` for the instant observed. The four historical measures in that row are null, including peak concurrency. Never coerce them to zero. |
| Costs | `bill_scenarios` reports the net change across selected complete parent bills and the residual if each provider separately stayed at its prior total. | Requires at least two selected comparable bills in one currency. UTC and Pacific periods are kept separate. Verify that bills are disjoint. Missing components may leave the investigation partial. |
| Payment | `failure_overlap` counts failed-only units with one or more interrupted attempts. `alsoOutside` is a subset of those units. `outsideOnly` requires complete evidence for every failure. | Use `unit` to distinguish payment intents, orders and linked commercial orders. `unknownOverlap` covers units with no confirmed hit and insufficient observation. End boundaries are exclusive. An overlap cannot establish why a payment failed. |

For example, a failure rate that rose from 1% to 2.5% over 2,000 requests represents 30 errors above the predecessor-rate estimate. A larger jump from 10% to 20% over 50 requests represents five. Start the trace review with the first route while retaining both estimates. See the [paired decision study](../benchmarks/decisions/README.md) for the underlying case.

### Sensitivity checks

Would the conclusion hold if one assumption changed? Evidence mode includes an optional, tool-specific `findings.sensitivity`. It uses the records already collected, before timeline and label truncation. The existing `review`, outcome and coverage retain their meanings. Missing sensitivity means the check does not apply or the available evidence cannot support it.

For example, ask `investigate_latency_spike` how much of the slower measurement window had both queue pressure and an interruption. In the checkout example, 35 seconds had both and 85 had only observed queue pressure. Their sum covers the entire 120-second window. This cannot establish which requests waited for a connection.

| Investigation | What to check | Interpretation |
| --- | --- | --- |
| Revenue | Could a single large entry erase the recorded decline? | `drop_concentration` removes earlier positive entries and later negative entries in descending magnitude. `deltaWithoutLargestMinor` is the new signed delta after removing one. `minimumEntriesToEraseDrop` counts the smallest number needed to reach a nonnegative delta. Direct Stripe reads use earlier positive captures only. Pending charges have no assigned value. This tests sensitivity to individual records, without treating any entry as an error. |
| Deployment | Could missing serving versions reverse the sign of the excess errors? | `unassigned_exposure` varies the assignment of unknown-version traffic within the same eligible route windows. Assigning all unassigned failures to the predecessor and successes to the release minimizes total excess. The reverse maximizes it. Windows excluded for low volume or missing peers stay excluded. `uncertain` includes the possibility of zero. These are arithmetic bounds, independent of the identity of the deployed code. |
| Latency | How many seconds did the two signals actually share? | `latency_context` partitions each rising measurement into seconds with observed queue pressure alone, monitor interruption alone, both or neither. It unions concurrent queues. Check `incompleteContext` before reading the exclusive bins. Missing signals may reflect missing coverage. Never add p95 and mean windows together. |
| Incident | Which services were involved at the first confirmed peak? | `confirmed_peak` identifies the first constant group at peak concurrency. `totalPeakSeconds` includes later groups at the same peak. `duringRisingErrorWindowSeconds` counts peak seconds inside the CloudWatch window of increased error counts and stays null without that window. A point reading alone produces no peak. Gaps can hide a higher peak. |
| Costs | Would holding just one bill flat erase the net increase? | `offsets` separates gross increases from the magnitude of decreases. For comparable selected bills, `minimumFlatSets` lists every smallest set of rising providers whose combined return to baseline would make the remaining change nonpositive. An empty list means there was no net rise. The same currency, period and disjoint scope assumptions as `bill_scenarios` apply. |
| Payment | Did any units keep failing after an interrupted attempt? | `failure_sequence` counts failed-only units with covered failures outside interruptions before their first observed hit and after their last. One unit may satisfy both. `interruptedOnly` requires every attempt to be timed and interrupted. `hitWithUnknownAttempts` identifies units with a hit and incomplete timing or coverage. The possible overlap count ranges from known hits through hits plus unresolved units in this failed-only cohort. A failed attempt at an interruption’s exclusive end falls outside it. |

The [paired scenario tests](../packages/runtime/providers/investigation-review.test.mjs) exercise independent assignment enumeration, coincident queues, changing service groups, offsetting bills and incomplete histories. The [stdio checks](../packages/runtime/test/investigations-smoke.mjs) use synthetic observations. They do not establish live account compatibility.

## One case, one authorized selection

Use `version: 1` and choose one non-sensitive `service` alias, `environment`, `start` and `end`. Choose the Vercel `target` independently of the environment. It defaults to `production`. For `preview`, supply local deployment records with `data` and `query`. The wizard, plan and server reject preview with a remote Vercel deployment source before collection. Bind the same service, environment, account set and time basis across inputs. You own this mapping. The launcher checks explicit service and environment fields and rejects Stripe test mode for prod/production. It cannot verify aliases against organizations, join customers to errors or infer which revision received traffic. Sentry issue events may span environments and are marked incomplete.

Use either or both source formats below. Each of the 13 [supported source IDs](../packages/runtime/providers/investigation-signals.mjs) can occur once.

- For automatic collection, use an existing [provider selection](../packages/runtime/providers/README.md#select-sources) row with `id`, `options`, optional `connection` and supported evidence bindings. Supply `query` only for arguments the underlying analyzer still needs after host binding. Use `--provider-schemas` to inspect the options. Provider permissions, expenses and limits apply unchanged.
- For an offline analysis, use `id`, `data` and `query` with an existing local analyzer. Use `--schemas` to inspect its record format. The server recomputes the result from the records. Precomputed MCP responses are not accepted as data. The plan validates each local query against its source mode. For example, historical `pagerduty/incident_health_snapshot` data requires `{"incidentId":"matinee","minimumStableMinutes":2}` with your own incident ID and recovery threshold. For a current snapshot supply only `incidentId`.

For example, the following case uses automatic Stripe and Sentry collection. Replace the synthetic IDs and times with an authorized test PaymentIntent, organization, project and issue. Pick a recent closed period for Sentry and a case window containing the creation of the PaymentIntent through collection. Only run `--investigate` after selecting the resources and providing the scoped credentials via the host environment.

```json
{
  "version": 1,
  "service": "shop",
  "environment": "test",
  "start": 1699999700,
  "end": 1700000000,
  "questions": ["investigate_payment_failure"],
  "sources": [
    {
      "id": "stripe/payment_failure_triage",
      "options": { "live": false, "paymentIntent": "pi_A" }
    },
    {
      "id": "sentry/issue_triage_and_forensics",
      "connection": { "region": "global" },
      "options": { "organization": "acme", "projectId": "123", "issueId": "77", "start": 1699999700, "end": 1700000000, "toleranceSeconds": 5 }
    }
  ]
}
```

Omit `questions` for automatic discovery. Cross-provider questions need a primary source and two providers. A billing selector also enables its own investigation independently. Payment and infrastructure observations remain available even when monetary data is missing. To narrow discovery, specify the exact names and remove unused sources. Invalid, duplicate or unused selections fail before network access.

The server collects once at startup and reuses the results across all questions. Clients can only change the level of detail. Restart to take a new snapshot. The default is strict startup. Optional `isolateProviders: true` keeps healthy groups when another provider fails. A failed group is reported as unavailable and a completely failed collector batch stops startup. Expired evidence blocks affected calls. Use a separate session for refresh or encrypted history. Keep trusted files private and within the 1 MiB file limit. The existing [collection budgets](../packages/runtime/providers/README.md#coverage-and-boundaries) apply.

### Direct billing reads

**Statements are optional.** Start with the [API-only example](../packages/runtime/examples/investigation-apis.json). Keep just the providers you authorize. The host sets `billing` on the case alongside any operational `sources`. No other selection implicitly enables billing reads. These four optional selectors run once during `--investigate`. Review them locally with

```sh
curl -fL https://github.com/gustavomhss/hugr_mcp/releases/download/v2.0.0-rc.2/investigation-apis.json -o investigation-apis.json
npx --yes --ignore-scripts --package=https://github.com/gustavomhss/hugr_mcp/releases/download/v2.0.0-rc.2/hugr-mcp-2.0.0-rc.2.tgz hugr-mcp --investigation-plan "$PWD/investigation-apis.json"
```

Replace the sample identifiers and dates before collection. Use the [existing provider environment variables](../packages/runtime/providers/README.md#select-sources) and read-only permissions. The sample dates intentionally span the US spring clock change. For AWS and Vercel, select closed dates with UTC midnight boundaries spanning up to 182 days. The launcher derives an equally long preceding baseline. Choose dates available under your provider's retention policy.

| Selector | Authorization and measurement |
| --- | --- |
| `billing.stripe` | Supply `currency` (lowercase), `live`, and a `customer` ID or explicit `accountWide: true`. Optionally supply `connectedAccount`. Read [charges](https://docs.stripe.com/api/charges/list) by creation time through both windows using cursor pagination. Sum successful `amount_captured` in the selected currency, report pending and excluded counts. This is gross captured volume grouped by charge creation time. Later captures can change a historical cohort. Refunds, fees, settlement and recognized revenue are outside this measure. |
| `billing.aws` | Supply `accountId`, `region`, optional cost allocation `tag` with key and value, and `acceptCostExplorerCharges: true` because requests can incur charges. AWS CLI v2 verifies STS identity before [GetCostAndUsage](https://docs.aws.amazon.com/aws-cost-management/latest/APIReference/API_GetCostAndUsage.html). The linked account and selected region constrain daily USD UnblendedCost. Missing, repeated or estimated days prevent a total. |
| `billing.vercel` | Supply `teamId` with access to [FOCUS charges](https://vercel.com/docs/rest-api/billing/list-focus-billing-charges). Sum BilledCost for that team's SubAccountId, including signed adjustments. A team may span multiple projects. Match the requested calendar dates in America/Los_Angeles, with actual boundaries in evidence. The day may be 23 or 25 hours. Compare provider changes by calendar dates only. Do not infer simultaneous events from different accounting calendars. |
| `billing.supabase` | Supply project `ref` to [list project add-ons](https://supabase.com/docs/reference/api/v1-list-project-addons). Current variant prices and their pricing intervals are context only. Historical spend remains unknown unless supplied independently. |

Provider costs use each API's accounting basis. USD amounts round to cents once per window. An individual API can show a change on its own. Ranking requires at least two comparable amounts in the same currency. No provider totals are added together. Missing credentials, denied requests, incomplete pages or invalid data leave explicit gaps. An optional billing failure does not erase the operational results. A full Stripe read with matching charges in one window can establish zero in the other. Two empty windows or an empty Vercel period are inconclusive. Standard request, timeout and response size limits apply. Vercel accepts at most 10,000 JSONL rows within 2 MiB.

### Optional financial imports

A statement can supply a provider's monetary series instead of direct collection. Selecting both for the same amount fails before collection. Supabase prices can accompany a separate Supabase statement because they are context only.

Use `finance` inline or `"finance":{"file":"/absolute/private/statement.json"}` to import a normalized JSON export. Match `service`, `environment`, `start` and `end` exactly to the case. Each provider has one statement. Stripe represents revenue on a consistent operator-selected accounting basis. AWS, Supabase and Vercel represent separate costs. No billing credential or extra billing request is inferred from a statement.

Each statement supplies `provider`, uppercase `currency`, `baselineStart`, `complete` and up to 1,000 lines with unique non-sensitive `id`, UTC `at` and signed integer `minor` amounts. The prior period ends at case start and has the same duration. Explicit zero lines can document a known zero period. Empty periods and incomplete statements are unknown. Different currencies prevent ranking. Do not include the same cost twice or compare inconsistent accounting bases. See the example file for all four statements.

### Reading results

**Deployments.** With complete traffic data, a new route lacking a baseline no longer hides a regression on another route. For example, if checkout errors rise from 10 to 20 per 1,000 requests and search only has the new version, the report retains the one percentage point rise and marks search as unmatched. If checkout improves and search remains unmatched, the summary still counts the matched window. The release signal remains unknown for the full selection. Incomplete traffic data cannot establish a rate change. In evidence view, check `routeWindows` for requests and errors on each side. When a minimum is supplied, check `minimumRequests` and `sufficientVolume` before acting on a small sample.

**Incident impact.** Historical evidence separates `impactedInWindow` from `impactedAtCutoff`. A service that recovered before the cutoff can still have overlapped a measured error window. Only confirmed portions of impact intervals support these comparisons. Check `unknownAtCutoff` and `unknownCutoffLabels` for gaps in historical coverage. A separate positive reading at or after the cutoff and before case end also establishes observed impact. Check its time and service IDs in `currentImpact`. The historical counts, duration, peak and overlaps still use only confirmed intervals.

**Revenue.** With direct Stripe collection, use `beforeCaptures` and `afterCaptures` together with `beforeAverageMinor` and `afterAverageMinor`. Starting from ten USD 1.00 captures, five USD 1.00 captures and ten USD 0.50 captures both yield `deltaDisplay` of `USD -5.00`. Only the second case shows a lower average. Counts include positive successful captures in the chosen currency. Pending charges remain separate. The average is null for a window without eligible captures. Statement totals alone cannot provide these breakdowns.

**Latency.** For Sentry, `p95Method` distinguishes samples from histogram estimates. CloudWatch compares sample-weighted means using the decimal values of the supplied averages. The comparison uses exact cross-products before rounding the displayed means and delta. Changing sample counts alone cannot produce a spike when every average is the same. Each positive pair keeps the first intersection in `start` and `end`. Before truncating the timeline, the report merges overlapping or adjacent intersections and returns their `count`, `totalSeconds` and `longest` interval. For example, a five-second and a separate ninety-second interruption give 95 seconds of overlap. The gap between them contributes nothing.

**Payments.** A payment intent is not necessarily a commercial order. Use the [Stripe guide](../packages/runtime/providers/stripe.md) to supply explicit order links. The creation window provides context. Only timed failures of unrecovered orders can support an overlap with another provider. Missing timestamps do not justify substituting the whole window.

**Daily costs.** The Vercel API uses Pacific billing days. A single-bill summary gives the actual UTC boundaries of the current period, which may span a daylight saving change. Repeated charge rows produce `duplicate_charge` even if the JSON fields appear in another order. Other dimensions such as SKU and tags distinguish charges. Each Pacific billing date in both periods needs charge rows or independent confirmation of zero cost. If you have verified a zero for the selected team, list that date in `billing.vercel.confirmedZeroDays`, for example `["2025-03-08"]`. Dates must be unique and inside the comparison. A date with both a confirmation and charge rows is a conflict. An unconfirmed gap excludes the incomplete comparison from the ranking. This option requires no statement file.

- `outcome` concerns the primary observation. `coverage` and `gaps` describe the remaining evidence. A partial result can contain a directly observed signal. The case excludes aggregates crossing a boundary rather than prorating them.
- `timeline` orders measurement intervals and one-second event buckets. The first actual overlapping interval per positive cross-provider pair appears in `overlaps`. `hypotheses` gives follow-up checks and names the two sources behind each. The full tool never asserts causality.
- `evidence` includes mode, metrics and source/query SHA-256 digests. They identify inputs, not authenticity. Evidence mode includes normalized queries, up to 24 timeline entries and up to 12 labels per source. Omitted counts remain explicit. The validated envelope retains the 20,000-byte limit.

### Verification

Run `node packages/runtime/test/investigations-smoke.mjs` for the official SDK stdio check. In `packages/runtime`, run `node --import tsx --test providers/investigations.test.mjs providers/investigation-billing.test.mjs providers/investigation-review.test.mjs` for synthetic collector and decision tests. Foundation also checks the extracted Linux package. The tests cover every profile and all 13 projections, with scope errors, partial observations, disjoint intervals, denial, recovery, cost attribution and mixed currencies. They establish no live-account compatibility or comparative performance claim.
