# Operational interface for 2.0 development

**The 2.0 development branch removes the optional composition interface.** See [migration](upgrade.md) and [diagnostic changes](diagnostics.md). The 108 tool names, six investigation names, read scopes and host selection format carry forward. Pin the archive and verify its checksum before deployment. The [review baseline](../catalog/rc-contract.json) maps each of the 108 operational IDs to its exact MCP name and lists the six opt-in investigations separately. The [inventory](../catalog/inventory.json) remains authoritative for lifecycle status. The separately pinned v0.1.0 offline command, its names and the `hugr/1` protocol keep their own release history.

## Which version matters?

- The package and executable are `hugr-mcp`. `--version` prints the release version, also returned in MCP `serverInfo.version`. The GitHub tag prefixes it with `v`. MCP transport protocol negotiation is independent.
- Host source files, provider selections and investigation cases use numeric `version: 1`. Use [setup](setup.md) and [provider-specific guides](../packages/runtime/providers/README.md) for configuration. The host owns connections, credentials, files and account scope.
- Successful observations use `protocol: "hugr/observation/1"`. Read the selected tool's actual `inputSchema` and `outputSchema` through MCP `tools/list` after connecting. Repo modules, generated bundle internals and encrypted file encodings are private. See [upgrade and replay](upgrade.md) before switching releases.

## Command line

Invoke one form per process. Use absolute paths. Stdio servers reserve stdout for MCP. Other non-server commands exit after producing their output. Check the exit status before parsing output. A failed startup exits nonzero with a diagnostic on stderr. Human-readable messages and wizard prompts may change.

| Arguments | Behavior |
| --- | --- |
| `--help`, `--version` | Print usage or the installed version |
| `--init SELECTION` | Interactively create a private selection or investigation case and print setup instructions |
| `--schemas`, `--provider-schemas` | Print JSON arrays of local data schemas or provider connection and option schemas |
| `--preflight SELECTION`, `--evidence-templates SELECTION` | Print local validation status or JSON templates for selected evidence. Preflight reports `providerAccess: "not_checked"` |
| `--collect-once SELECTION` | Collect once and print JSON with `ready` and `seeded` ID lists. Seeded baselines need a later collection |
| `--upgrade-plan SELECTION [NEW_ABSOLUTE_DIR]` | Inspect saved answers offline. Supplying a destination requests a separate selection |
| `--investigation-plan CASE` | Print eligible questions, planned collection and unchecked provider access as JSON |
| `--demo`, `SOURCES`, `--migrations DIR REVISION HISTORY_PATH` | Serve synthetic refunds, supplied local data or a local Supabase migration comparison |
| `--providers SELECTION`, `--replay SELECTION` | Serve selected snapshots from collection or from matching unexpired encrypted history |
| `--investigate CASE` | Serve only eligible [investigations](investigations.md) |

## Discovery and results

A provider selection contains 1–38 distinct sources. The 38 local analyzers can expose query fields. The other 70 questions take `{}` once configured. A host can fix fields to constants. With `bindScope: true`, omit those fields entirely. Even an identical override fails. Discovery depends on selection, source mode and startup availability. Reconnect to change scope. Calls normally reuse startup data. Opt-in refresh can recollect within the same scope. Replay never falls back to provider reads.

For example, call `stripe_refund_reconciliation` in `--demo` with `{"chargeId":"demo_charge","asOf":1700000100}`. Read `structuredContent.tool`, `protocol` and `findings`. Operational findings include the effective `query`, `sourceSha256` and tool-specific `answer`. Fixed questions report `kind` as `direct` (provider records), `hybrid` (provider records and independent evidence) or `local` (host evidence only). The digest identifies input evidence and cannot establish authenticity or completeness. Interpret monetary units, denominators, gaps and time boundaries using the individual answer contract. Missing evidence cannot establish a zero.

For investigations, `{}` and `{"detail":"summary"}` return an executive summary. Inspect `findings.outcome` (observed, not_observed or inconclusive), `coverage` (complete or partial), `explanation`, `uncertainty`, `gaps` and `nextCheck`. The selected evidence sources are in `sources`. A partial result can still support a specific observation.

Use `{"detail":"evidence"}` on the same tool in the same session for the timeline, omitted counts, measurements, supporting calculations and source queries. To match the evidence to the summary, compare the lowercase SHA-256 of the evidence reply’s exact UTF-8 `content[0].text` with the summary’s `findings.evidenceSha256`. Hash before reformatting JSON. A new capture may produce a different digest. The digest establishes correspondence within this session. It cannot authenticate the provider.

UTC windows are half-open. Overlap can suggest a check. Causality stays `not_established`. No tool executes remediation.

Tool errors set `isError: true` with a text item containing JSON such as `{"error":"invalid_arguments"}`. Handle unknown codes as failures. A successful report with partial coverage is still an observation.

| Codes | Meaning |
| --- | --- |
| `unknown_tool`, `invalid_arguments`, `arguments_too_large` | Check discovery, scope and the 16,384-byte JSON argument limit |
| `busy`, `cancelled`, `timeout` | Admission or interrupted execution. Defaults allow four active calls and 30 seconds per call |
| `snapshot_expired`, `snapshot_refresh_failed`, `not_configured` | The host must supply a usable source or snapshot |
| `tool_failed`, `invalid_configuration`, `invalid_envelope`, `wrong_tool`, `non_json_result`, `payload_too_large` | No usable answer. The canonical observation limit is 20,000 UTF-8 bytes |

## Compatibility and review

**2.0.1** adds [dynamic discovery](clients.md#dynamic-discovery). The default desktop demo adds three tools. A selected case retains its own investigations. Only the descriptions of the six investigations and their optional detail argument changed in existing schemas.

**2.0.0** preserves the reviewed RC2 inputs, outputs and example fingerprints. See the [migration guide](upgrade.md) for changes from 1.4.0.

**2.0.0-rc.2** keeps all 108 diagnostic and six investigation names, MCP inputs and the case plan. Reconnect to refresh output schemas before collecting. Strict readers must allow the following additions.

- `aws_lambda_work_boundary_review` can report `reversed` in `gaps` for disjoint windows supplied in reverse order. Treat this as a failed handoff comparison.
- `aws_lambda_url_declaration_review` and `aws_guardduty_review_changes` can mark a timestamp with `subMillisecond: true` when the integer millisecond omits a nonzero fraction. Prefer the reported comparison when checking a tie.
- `pd_incident_deployment_candidates` can return `subsecondNanoseconds` on candidate and excluded rows. Add this fraction of a second to `at` when ordering changes. Earlier snapshots may have lost precision.

The host source for `stripe_refund_reconciliation` accepts an optional `chargeConflict: true` in refunds-only observations. Contradictory evidence can yield inconsistent coverage and no exposure estimate. Two example fingerprints change. `vercel_canary_comparison` now aliases the logical check ID so that retries share an identity. `investigate_deployment_regression` reports matched and unmatched windows with corrected wording. Read structured values instead of matching display text. See [upgrade notes](upgrade.md#upgrading-from-rc1) for Sentry checkpoint compatibility.

**2.0.0-rc.1** changes the default result for all six investigations. Clients that read `evidence`, `timeline`, `overlaps`, `hypotheses`, `review` or `sensitivity` must request evidence explicitly. The output schema accepts the executive and detailed shapes. The default and expanded replies use the same authorized snapshot. This change updates the six output and example fingerprints. The 108 diagnostic contracts, investigation input schemas and case plan are unchanged from the preceding development build. See [migration](upgrade.md) for retired commands.

The [26 additional provider modes](automatic-collection.md) extend host options. A local selection keeps its original privileges. The reviewed input and output fingerprints include an entry per mode. Adding modes changes these fingerprints even though the MCP argument is still `{}` and the answer schema is unchanged. Inspect `findings.kind` to distinguish direct reads, hybrid results and local replay. A direct read may cover only one part of a question.

The [diagnostic guide](diagnostics.md) now covers all 108 names. The final 37 reviews add optional answer fields without changing host options, tool inputs or provider reads. Near the 20,000-byte response limit, EC2 case and PagerDuty policy or queue reviews may omit an optional summary to keep the original evidence intact. The example latency and payment failure investigations now include an updated `sourceSha256` for the richer Cloudflare interruption record. Their measurements, conclusions and schemas are unchanged.

The preceding 56 diagnostic reviews also add optional answer fields. Calls and collection scope stay the same. Two optional [Sentry host settings](../packages/runtime/providers/tasks/sentry.md) control follow-up age (`reviewAfterSeconds`) and the number of hypothetical issue resolutions (`resolutionBudget`). For fixed questions, the normalized answer contributes to `sourceSha256`. A fresh collection can have a different digest even if the underlying provider rows are identical. Replay preserves the saved answer without filling in absent fields. The [Stripe delivery sample](delivery-signals.md) now breaks equal-priority timestamp ties by delivery alias.

The [1.0.1 patch](releases/v1.0.1.md) corrects coverage and surfaces optional evidence, synthetic demo markers and field hints on local refund scope errors. Existing tool names, request fields and error codes are preserved.

From stable 1.0.0 onward, patches may fix defects within documented semantics. Minor releases may add opt-in commands, tools or optional fields that preserve existing valid calls, meanings and defaults. Consumers should tolerate additional output fields. Removing or renaming an interface, narrowing accepted input, changing required output, units, enum meanings, default access or evidence interpretation requires a new major version and migration instructions. Deprecations must identify a replacement and remain usable through 1.x. Document security corrections and provider-imposed limitations explicitly. Never silently widen account access.

RC1 established the baseline after [scope and timing corrections](https://github.com/gustavomhss/hugr_mcp/pull/74) and [diagnostic and investigation revisions](https://github.com/gustavomhss/hugr_mcp/pull/75) since beta 2. Recheck old assumptions about missing data, retries and time windows. Two additions in RC1 changed operational answers.

- `cloudwatch_error_recurrence` returns `groups[].distinctAfterAliases` for the second window. Missing aliases or incomplete window coverage leave the count unknown (`null`).
- `vercel_deployment_retries` returns `successfulPreviewRevisions`. A successful preview does not establish production recovery.

RC1 added `--version` and `--upgrade-plan`. RC2 tightened input checks, corrected provider results and added coverage details. Review the [RC2 changes](releases/v1.0.0-rc.2.md) and [1.0 migration steps](upgrade.md) before switching. A readable snapshot can still contain an old calculation.

Run from the checkout with frozen dependencies installed.

```sh
cd packages/runtime
node --import tsx --test ../../scripts/rc-contract.test.mjs
```

The gate compares SHA-256 over compact JSON with recursively sorted object keys and preserved array order. Each question pins host schemas, MCP inputs (including host-bound scope), outputs and a full synthetic findings example. Local schemas and alternate fixed-mode descriptors are included where supported. Investigations pin discovery schemas, the synthetic plan and both detail levels. The fixture clock is fixed at case end because the Cloudflare collector includes collection time in its evidence digest. Additional tests exercise selected errors and CLI usage. These fixtures sample behavior. They cannot prove equivalence for every input, upstream API or live account.

For an intentional change, generate a candidate with `node --import tsx ../../scripts/rc-contract.mjs > candidate.json` from the same directory. Compare it against the baseline, inspect the underlying schemas and examples, and record affected names, compatibility classification and migration steps in release notes. Add regression cases before replacing the reviewed baseline in the same PR. Never refresh fingerprints just to clear CI.

### 1.1.0 latency review

The [paired latency study](../benchmarks/latency/README.md) exercises an additive optional output, `routeScenarios`, on `sentry_latency_mix` and `investigate_latency_spike`. All six investigations share the evidence schema, so their output fingerprints change together. Only the latency diagnostic and investigation change example output. Existing calls, input schemas, permissions and p95 semantics are unchanged. Tolerate missing scenarios on old snapshots and recompute from the original data to obtain them. The 1.0.1 archives remain unchanged.

### 1.1.0 investigation reviews

The [decision study](../benchmarks/decisions/README.md) adds optional `findings.review` for `investigate_revenue_drop`, `investigate_deployment_regression`, `investigate_incident_blast_radius`, `investigate_cost_anomaly` and `investigate_payment_failure`. The six output fingerprints share this schema. The latency example is unchanged. Review kinds are documented in the [interpretation guide](investigations.md#reading-the-optional-review). The point-only incident example now reports the observation time and explicit nulls for four unknown historical measurements in its existing evidence metrics map. No numeric duration can be inferred from an overlap marker. The incident example fingerprint changes without a schema change. Cost summaries distinguish comparable selected bills from missing context.

The 108 diagnostic names, six investigation names, calls, inputs, permissions and plan are unchanged from 1.0.1. Among individual diagnostics only the latency mix output schema changes. Treat an absent review as unavailable. Clients on 1.0.1 should continue reading the existing fields and tolerate the additive object when upgrading. No stored records require migration. Recompute on the new code for the additional analysis.
