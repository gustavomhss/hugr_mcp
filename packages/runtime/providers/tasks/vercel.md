# Vercel operator questions

Use the [experimental launcher](../README.md) with one of the twelve existing `vercel/` IDs below. Copy the host options from the [executable synthetic examples](./vercel.examples.mjs) and replace the sample values with authorized records. The MCP argument is always `{}`. All examples are simulations. Live compatibility is unverified.

Use Unix seconds for host times and opaque aliases for projects, commands, people, owners, routes and destinations in local records. Keep native IDs, fingerprints, check names, credentials and webhook URLs private. Generated `ref_` labels contain the first 24 hexadecimal digits of SHA-256 of the exact native ID or flag slug, so the operator can reproduce them locally. Keep evidence files private. The tables name the fields eligible for import.

## Comparison limits

When a comparison exceeds its row limit, `rowSummary.totalRows` counts all qualifying rows and `rowSummary.omittedRows` counts those left out of `rows`. At or below the limit, the summary is absent. For groups and flags, `rowSummary.byState` counts each classification across the full comparison. Coverage fields still describe the source reads. Separate approved inventory differences remain subject to the overall response byte limit.

- `access_group_restructure_audit` returns the first 88 differences or planned assignments across both groups and the plan, ordered by members then projects and by ID within each type.
- `feature_flag_deployment_state` returns the first 96 comparison rows by slug, including changes found only in the plan. The `unexpected` list includes all unexpected changes, even those outside the displayed rows.
- `build_cache_health` compares the union of stage names in the selected build and its earlier comparable builds. Above 24 distinct stages, it returns all current stages in descending delta order, with unknown deltas last, then fills the remaining slots with historical stages in alias order.

## Team-scoped provider reads

Use a least-privilege `VERCEL_TOKEN` for the selected team with read access to the listed resources. Every request includes `teamId`. Scope disagreement, denied or failed reads, invalid responses and exceeded bounds fail collection. Responses can include sensitive metadata that is discarded. Requests are sequential, so assignments may change between calls. Use one Git repository per project and standard deployment environments.

GET paths and fields follow [Vercel's OpenAPI specification](https://openapi.vercel.sh/). Deployment detail below means `GET /v13/deployments/{id}`.

| ID suffix | Importable records | Reads and interpretation |
| --- | --- | --- |
| `access_group_restructure_audit` | Optional `plan` or `approvedGroups` | Read `/v1/access-groups/{id}` and its `members` and `projects` lists for two groups. Each list follows up to three pages of ten. Remaining cursors and group count discrepancies prevent inferring absence. Compare exact changes by assignment type and ID. Member team roles are context, project roles are assignments. Omit the plan for unclassified differences. An empty plan approves nothing. |
| `canary_rollback_context` | `approved` | Read `/v1/projects/{projectId}/rolling-release`, `/v4/aliases/{aliasId}` and deployment details. Select the active canary and one non-redirecting alias by ID. Compare stage and alias targets independently to the approved deployment, full Git SHA and environment. Missing revisions stay unknown. The percentage is the stage target. The collector repeats the rollout and alias reads after the deployment checks, for up to six requests. Compare the first observations and `final`. If stage, percentage, either deployment or alias target differs, `stability` becomes `unstable` and both `agreement` and `conflicts` become null. The rows describe the first read. Matching endpoints cannot exclude intervening changes. No traffic measurement or rollback. |
| `check_gated_promotion` | `policy` | Read deployment detail and `/v2/deployments/{id}/check-runs` (128 runs). Require matching project and full revision. Match required check IDs to the newest creation timestamp on this deployment. Ties remain unresolved. Only succeeded checks clear the result column. Completed runs use completion minus start in milliseconds. A running check can exceed its budget before completion. Both comparisons are strictly greater than the budget. A late success remains a success. No promotion authorization. |
| `feature_flag_deployment_state` | `plan` | Read details and `/v1/deployments/{id}/feature-flags` for each selected deployment. Compare up to 48 discovered definitions per side with the approved transitions in one environment. Non-boolean defaults, project mismatches and absent discovery status leave values unknown. A count discrepancy prevents inferring omissions. This describes default definitions only. |
| `ssl_cert_health` | `inventory` | Read `/v8/certs/{id}` for up to 32 distinct authorized certificates. Provide observed bindings and validity starts independently. The provider's creation time cannot substitute for a validity start. Expiration at the observation instant counts as expired. A registered replacement never clears a bound certificate's warning. The review cutoff `by` is inclusive. The `alternatives` array follows `registeredOnly` in the same order for each known binding. `gapMs` measures time from bound expiry to a later validity start, floored at zero. `overlap` requires a positive common interval. `expiresAfterShift` checks expiry alone. `coversThroughShift` also requires a start by the bound expiry clipped to the shift interval. Missing starts can leave comparisons unknown. No compatibility or switching claims. No network probes. |
| `webhook_registration_check` | `destinations`, optional `snapshot` | Read [project webhooks](https://vercel.com/docs/rest-api/webhooks/get-a-list-of-webhooks) with `projectId` (64 hooks, 12 selected IDs, 32 events each). Only explicit project membership confirms presence. For independent checks, place `"confirmedAbsent":{"validSeconds":3600,"checks":[{"event":"deployment.error","checkedAt":1699999900}]}` on the selected webhook or profile hook. The operator supplies a positive lifetime per hook and one Unix second per expected event. A current independent check can establish a missing event even if the API omits the entire webhook (`observed: false`). At or after expiry, or with legacy undated arrays, omissions return to pending. Future checks and conflicts with fresh confirmations fail collection. Other omitted expected events stay pending. The comparison covers selected IDs only. It cannot establish delivery. |

To compare prior webhook observations without any API request, omit `confirmedAbsent` and include an authorized `snapshot` with the same team and project. Use one status per event. The [test case](./vercel.test.mjs) demonstrates that dropping the explicit absence makes the event pending.

```json
{
  "teamId": "team_demo",
  "projectId": "prj_demo",
  "destinations": [{"destination": "chat", "webhookId": "hook_a", "expected": ["deployment.ready"]}],
  "snapshot": {
    "teamId": "team_demo", "projectId": "prj_demo", "at": 1700000000,
    "subscriptions": [{"webhookId": "hook_a", "events": [{"event": "deployment.ready", "status": "confirmed_absent"}]}]
  }
}
```

## Optional API collection

Use the [artifact, build and configuration guide](../../../../docs/vercel-build-api.md) or the [release records guide](../../../../docs/vercel-release-api.md) to switch the relevant host selection to provider reads.

## Local record formats

These comparisons need independent historical evidence. They use no token, contact no service and perform no remediation. Each manifest or capture accepts up to 24 items unless specified.

| ID suffix | Importable records | Interpretation |
| --- | --- | --- |
| `artifact_storage_audit` | `baseline`, `revised` | Supply two same-scope CI manifests with stable logical keys, fixed labels and byte sizes. Each version accepts up to 512 files with at most 48 distinct labels across both versions. Per-label totals show known growth, shrinkage and signed change. Above 48 distinct keys, rows show the largest 24 absolute changes, with ties ordered by key. `remainder` counts omitted keys and unknown changes and reports known delta and net bytes. Incomplete inventories preserve measured changes and leave the total unknown. Logical size excludes billing and physical deduplication. |
| `build_cache_health` | `records` | Choose one build ID among up to 32 timed builds. Compare each of up to 12 stages per build against at least three earlier observations with matching command, environment and execution profile. Stage medians use available timings. Durations may overlap. For a known hit or miss, `sameCache` repeats the per-stage comparison with the same cache state. It reports the sample count and leaves the median and delta null below three observations. |
| `edge_config_investigation` | `baseline`, `revised`, optional `plan` | Use one Edge Config scope. Export anonymized key aliases and 64-character lowercase hexadecimal content fingerprints under the same convention, including serialization and salt. Partial manifests cannot prove omissions. An independent plan such as `{"project":"store","before":"v1","after":"v2","convention":"teamV1","changes":[{"key":"A","operation":"changed"}]}` may list up to 24 unique keys with operations `added`, `removed` or `changed`. Read `assessment` for planned, unexpected, unapplied or unverified changes. An empty plan approves no changes. No content values or causal inference. |
| `firewall_bypass_audit` | `capture`, `approvals`, `approvalsComplete` | Compare documented exceptions against up to 128 approvals. The latest approval for the same project and exception effective by capture supersedes earlier approvals. Use a stable `revision` alias on each captured exception and each approval. `scopeMatch` compares these revisions separately from temporal validity. A missing revision on either side leaves scope unknown. Ties, incomplete history, expiry at capture, missing owners, uncertain references and any unverified or mismatched scope require review. |
| `firewall_incident_state` | `baseline`, `revised`, `policies` | Select the unique policy covering each capture in a start-inclusive, end-exclusive interval. Foreign control identities, null values, policy gaps and overlapping policies prevent definitive comparisons. For resolved differences, `resolution` distinguishes `control_changed` from `requirement_changed` using the observed endpoints only. No intervening action is inferred. |
| `route_exposure_audit` | `approved`, `baseline`, `revised` | Compare approved fields and separately list routes outside the manifest across two reports for one project and manifest. Method order is irrelevant. Each field has independent history. Persistent means that the field diverged at both captures. Unknown destinations never establish reachability. |

## Interpret differences and pending checks

- **Groups.** With `approvedGroups`, `stateDifferences` compares each member and project against the approved inventory for its own group. A project approved as `PROJECT_VIEWER` but observed as `ADMIN` in both groups has two differences and no transition in `rows`. An observed `null` means confirmed absence. An omitted approved assignment on a partial read has `observed: "unknown"`. An explicit transition list only compares changes.
- **Flags.** Two complete approved snapshots add `stateDifferences` with expected and discovered defaults per deployment. A deviation at both captures is `persistent`, at the second only is `new`, and at the first only is `resolved`. If either value is unknown, the comparison is `unverified`. For example, a default on in both releases despite two off approvals yields one persistent deviation and zero changes. A transition list, even an empty one, makes no claim about unchanged defaults. The runtime rejects oversized reports atomically.
- **Checks.** For a running attempt with a known start, `minimumElapsedMs` and `minimumOverrunMs` use the beginning of the host capture second. At 90 seconds of execution against a 60-second budget it appears in both `unresolved` and `late`, with at least 30,000 ms of overrun. Until an overrun is proven, active `overBudget` stays null. Queued attempts report `minimumQueueMs` from creation and stay unresolved. Time waiting never counts toward execution.
- **Routes.** Set `"complete": true` independently in each report only when it covers the entire route inventory. Omitted coverage and `false` are both treated as partial. In `outsideManifest`, a revised-only route is `new` after a complete baseline and `without_history` otherwise. A baseline-only route is `resolved` after a complete revised report and `unknown` otherwise. A route in both is `persistent`. These labels describe configuration observations only. No external access is inferred.

### What would change the decision?

These comparisons use the full selected evidence before limiting displayed rows. They make no additional requests and perform no changes.

- **Groups.** `assignmentImpact` pairs each member with each project in the same group and compares the project roles. Adding one member and one project to a group with one of each adds three pairs. The two scenarios count differences remaining if only the destination member set or only its project assignments matched the source. Partial lists give lower bounds and null scenarios. Team roles and access through other groups do not enter this calculation.
- **Artifacts.** With complete manifests, `sizeScenarios.restoreLabels` gives one smallest set of whole labels whose return to baseline would eliminate net growth. It takes the largest net increases first and includes each label's savings. `residualBytes`, `afterLargestLabelBytes` and `withoutAdditionsBytes` are signed changes from baseline after restoring that set, restoring just the largest growing label, or excluding all newly added files respectively. Partial manifests yield null.
- **Builds.** `sensitivity` ranks current stages by the smallest slowdown after dropping any one earlier timing. It uses matching cache observations when the current cache state is known. Otherwise it uses all comparable timings. `leaveOneOut` needs four samples to retain at least three. A minimum delta of zero rules out `alwaysSlower`. Stage durations may overlap.
- **Checks.** `unresolvedIfActiveSucceeded` keeps blockers that would remain even if all queued and running checks succeeded. With a unique latest attempt and earlier runs, `history` compares the latest outcome with failures, timeouts or successes completed by its creation. `beforeLatestMs` spans first to latest creation. `knownExecutionMs` sums timed attempts including overlaps and the minimum elapsed time of running attempts with a recorded start. `combinedExceedsOneBudget` can be true even on an on-time recovery. Incomplete timings can prove an excess but leave a sum at or below budget inconclusive. Only the latest attempt determines `late`.
- **Flags.** `defaultScenarios` compares revised defaults with their targets, then resets only unexpected changes to their observed prior values. Complete approvals set every target. Transition lists hold unlisted flags at the observed baseline. An unexpected transition can already reach its intended target, so reverting it can create a conflict. A known conflict yields false even under partial coverage. An unresolved comparison without known conflicts yields null.
- **Certificates.** For a known binding, `registeredCoverage` looks for the shortest sequence of registered validity windows covering capture through the inclusive cutoff. A handoff exactly at expiry works. Expiry at the cutoff alone falls short. If coverage stops, `chain` shows the verified prefix and `firstUnverifiedMs` marks its end. Unknown starts that could close all gaps leave `covers` null. Temporal coverage alone cannot verify compatibility or a switch.
- **Webhooks.** `routingCoverage` counts each expected event once. Two or more confirmed expected subscriptions give redundancy. For one confirmed destination, inspect `singleDestination` to see which events would lose all expected subscriptions and which would need verification if it disappeared. With none confirmed, pending evidence keeps an event uncertain. Extras outside expected destinations cannot fill a confirmed gap. Examples show up to three events per loss category per destination and four per gap category.

### Can the release records be reconciled?

**Could the keys have changed while the content stayed the same?** In
`vercel_edge_config_release_diff`, `contentBalance.sameMultiset` compares
anonymous fingerprints including repeated copies. Unchanged keys take their
matches first. Each `candidates` group gives the remaining aliases with equal
fingerprints on both sides. Two earlier aliases and one later alias contribute
one to `otherKeyMatches`. Neither earlier alias has priority. This is a
possible pairing of observed copies, with no evidence of a rename or intent.

`unmatchedBefore` counts earlier copies left over when the revised inventory
is complete. `unmatchedAfter` needs a complete baseline. An unavailable
count is null. Either positive count rules out a pure rearrangement, even
when the list with the surplus is partial. Equality requires two complete
lists. The independent plan still compares operations by key.

**Would choosing one of the latest approvals settle the review?** In
`vercel_exception_approval_review`, `approvalHistory` distinguishes
`latestCount` from `distinctLatest` after normalizing owner, revision and
expiry. If all choices have a current term, matching revision and owner,
and the reference is known, `reviewIfTieResolved` is false. If none would
clear review it is true. Mixed decisions leave it null. Incomplete approval
history also gives null unless the reference or missing capture revision
already requires review.
Ties still appear in `review`, even for identical copies.

`lastSupersededMatchAt` identifies the newest earlier supplied approval
that would independently satisfy the revision, owner and term checks at
capture. It cannot replace a newer record. `priorTermGapSeconds` measures
the gap from the immediately preceding term's expiry to the latest
approval, with zero for overlaps or touching terms. It requires complete
approval history and one agreed, known prior expiry. This comparison
uses dates alone.

**Did a requirement change and return between reviews?** In
`vercel_control_policy_history`, `policyTimeline` examines the supplied
project policies from the first capture second through the last, inclusive.
A policy ending at a given second no longer applies in that second.
`gapSeconds` and `overlapSeconds` count seconds with zero or multiple
applicable policies. Duplicate windows count as overlap.

For each control mentioned in the captures or intervening policies,
`minimumChanges` counts switches between successive known requirements
and the total sums these across controls. Gaps, overlaps, foreign entries,
omissions and nulls add to `controlsWithUnknowns` once per affected control.
Known differences across a gap still count. `firstDifferentAt` marks the
first observation of a switch, which can be later than the switch itself.
`returnedControls` counts changed requirements whose known endpoints agree.
Up to eight examples prioritize these returns, then larger change counts.
The timeline concerns requirements only. It cannot show what the project
did between captures.

**Can one report substantiate all approved route records?** In
`vercel_route_manifest_history`, `reportFit.oneReport` asks whether one
capture matches every approved record. `byRoute` allows a different capture
for each route. `byField` also allows the methods set, destination and type
to come from different captures. If only `byField` is true, the combined
fields do not establish that the approved record existed at one time.
Inspect `records` for the individual comparisons.

A known difference rules out a record even with another field unknown.
An omitted route is absent only on a complete report. Otherwise it is
unknown. Null means available evidence cannot settle that comparison.
The question covers approved routes alone. Extra routes remain separate
in `outsideManifest`. These comparisons describe supplied records only.

### Would one corrected reference be enough?

For `vercel_canary_stable_references`, `scenarios.topology` distinguishes a
shared stable target, a split between deployments, an alias to the active
canary and an unassigned alias. `differentBuildSameRevision` lists references
whose revision and environment agree with the approval despite a different
deployment ID. In the demo, the alias points to another deployment of the
same revision.

`ifAliasMatched` asks whether agreement would hold if only the alias were
fully verified against the approval. `ifStageMatched` does the same for the
stage. Both keep the other observed reference fixed. Unknown evidence on that
other reference leaves the scenario null. Any change on reread makes both
null and yields `changed_during_read`. These are identity comparisons only.
They neither establish serving health nor execute a rollback.

## Optional preparation from existing records

These examples replace the indicated options in the [simulated selections](./vercel.examples.mjs). Keep all other fields. The [automation tests](./vercel.automation.test.mjs) exercise all twelve alternatives. Only authorized, trusted producers can supply evidence. None of these modes adds a provider call.

### Remember one earlier observation

For the following four local tasks, enable [private history](../history.md), omit `baseline` and add `"track":{"environment":"production","series":"storeA"}`. Use a separate series per team, source and alias convention. Supply only the new `revised` record each time. The first collection seeds a checkpoint. A later observation must have a strictly newer capture time and, for release pairs, a different release. Expired or differently scoped checkpoints start a fresh series. The operator still selects the project and validates the origin and coverage of each observation.

| ID suffix | Required records in this mode |
| --- | --- |
| `artifact_storage_audit` | Supply a current manifest and add e.g. `"capturedAt":1700000000` in Unix seconds. For [webpack stats](https://webpack.js.org/api/stats/#asset-objects), use the flat option below instead. Only assert stable names for outputs that keep the same logical file names across releases. A content hash in a name can break that assumption. |
| `edge_config_investigation` | Add `"capturedAt":1700000000`. Keep the current anonymized manifest and its `convention`. Changing the convention starts a new series. The producer still fingerprints content privately. |
| `firewall_incident_state` | Keep `revised.at` and the current authorized control capture. The supplied `policies` must cover both times for a definitive comparison. The checkpoint stores the prior observed controls. |
| `route_exposure_audit` | Keep the current report including `revised.at`, the manifest ID and approved routes. Changing the manifest or approved list starts a new series. Unknown fields stay unknown. |

Flat webpack options use `assets` projected to `name` and `size`. These two columns, `release`, `capturedAt` and `complete` can come from a scoped CI export. The tool hashes exact file names and groups bytes by common extension or `other`. This series is isolated from manually labeled manifests. Without history, each of `baseline` and `revised` can contain `project`, `release`, `complete`, `stableNames` and `assets`.

```json
{"project":"store","track":{"environment":"production","series":"static"},
 "stableNames":true,"capturedAt":1700000000,"release":"v1","complete":true,
 "assets":[{"name":"dist/main.js","size":18200}]}
```

### Derive timings from successful CI jobs

For `build_cache_health`, replace `records` and `build` with `jobs`, `jobId` and one shared command, profile and environment. Select the shown fields from [GitHub Actions workflow jobs](https://docs.github.com/en/rest/actions/workflow-jobs) in one verified repository and comparable job configuration. Steps can also contain `number`. The host must select only the intended builds and consistently named, uniquely timed steps. Use the original mode for mixed profiles or cache observations.

```json
{"project":"store","command":"compile","profile":"linux","environment":"production","jobId":41,
 "jobs":[{"id":41,"head_sha":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","status":"completed","conclusion":"success",
 "started_at":"2026-01-01T10:00:00Z","completed_at":"2026-01-01T10:01:00Z",
 "steps":[{"name":"Compile","status":"completed","conclusion":"success",
 "started_at":"2026-01-01T10:00:03Z","completed_at":"2026-01-01T10:00:53Z"}]}]}
```

The collector computes whole-second step durations inside each job interval, uses job completion for cohort order, hashes job IDs, revisions and step names, and leaves cache status unknown. This single sample has no median. Supply at least three earlier measured samples per stage. Fractional durations, unsuccessful jobs and unsuccessful selected steps are rejected.

### Use approved records and reusable policies

- `access_group_restructure_audit` can derive `plan` from an importable `approvedGroups` object. Include the exact `teamId`, `sourceId`, `destinationId`, and complete approved `before` and `after` states. For example use `{"complete":true,"members":[],"projects":[{"id":"prj_a","role":"PROJECT_VIEWER"}]}` before and the same state with role `ADMIN` after. Members use `id` and team `role`. Never submit a partial list as complete.
- `canary_rollback_context` accepts `"canaryId":"active"` to select the active rollout's canary from the existing project read. Keep the alias ID and an independently approved stable deployment, SHA and environment.
- `check_gated_promotion` accepts `"revision":"all"` **inside** `policy` only for requirements approved across every project revision. Omit the top-level revision to take it from the selected deployment. A missing Git SHA fails collection. Keep the project, deployment ID, check IDs, aliases and time budgets. Retain explicit SHA pins for revision-specific policies.
- `feature_flag_deployment_state` accepts two complete approved boolean snapshots as `plan.changes`, e.g. `{"before":{"complete":true,"defaults":[{"slug":"old_ui","defaultValue":true}]},"after":{"complete":true,"defaults":[]}}`. Keep both deployment IDs and the matching environment and project. Only the approved snapshots determine planned transitions.
- `firewall_bypass_audit` accepts an approval's documented duration, e.g. `"validSeconds":86400`, in place of `expiresAt`. Expiry is computed from `approvedAt`. Keep the real capture, history coverage, owner and scope. Use `expiresAt:null` for unknown terms.
- `ssl_cert_health` accepts `"shiftSeconds":28800` in place of `by` to count from `inventory.at`. In `inventory`, keep `teamId` and `at`, and replace `services` with `"certificates":[{"id":"cert_a","validFrom":1699990000}],"bindings":[{"service":"checkout","boundId":"cert_a","registered":["cert_a"]}]`. Supply independent service bindings, registration lists and validity starts or explicit nulls. Only registered IDs are queried.
- `webhook_registration_check` accepts named event profiles as `destinations`, e.g. `{"profiles":[{"profile":"ci","expected":["deployment.ready"]}],"hooks":[{"webhookId":"hook_a","destination":"chat","profile":"ci"}]}`. Reuse a profile for several selected hooks. Expectations and hook IDs still come from the operator. Each hook needs its own independent confirmation for any missing event. Unconfirmed omissions stay pending.
