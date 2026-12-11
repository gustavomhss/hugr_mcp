# Worker binding target evidence — bounded offline qualification

The existing catalog ID is `cloudflare/worker_dependency_diagnosis`. This candidate is `cf_worker_binding_target_snapshot`, exported as `@hugr/cloudflare/worker-binding-target-snapshot`. Its API is `WorkerBindingTargetInput`, `WorkerBindingTargetFindings`, `assessWorkerBindingTarget` and `TOOL`.

## Operator question and preserved source

For the supplied Worker bindings, which D1/KV references have matching target-lookup identity evidence, which have an explicit missing reference, a reported not-found target or an identity discrepancy, and which remain inconclusive?

The imported handler fetches Worker settings and deployments, then queries only the first D1 target and the first KV namespace. Its binding formatter applies the single D1 response to every D1 binding and the single KV response to every KV binding. Failed, skipped or empty target results become `unreachable`; a recent deployment or an unreachable label drives a heuristic root-cause/rollback recommendation. The handler does not collect the error analytics or tail logs mentioned by its metadata. Original handler, input schema, types, metadata and tests remain preserved and unqualified.

This offline contract replaces none of those collection paths. It accepts separate, bounded observations and joins each supported binding by the exact pair **target kind + requested target alias**. A response for one target cannot stand in for another target merely because both are D1 or both are KV. Multiple bindings may legitimately share one lookup, with explicit reverse witnesses. Unused lookups remain in the output. The existing Cloudflare throughput and interruption-interval snapshots address count/interval arithmetic; this contract supplies a distinct typed reference join.

No SDK, provider client, credential lookup, raw configuration, network request, file access, history persistence or mutation is introduced. No root cause, availability, runtime accessibility, deployment correlation, rollback target or readiness verdict is produced.

## Strict input and limits

The input requires one scope alias, Worker alias, capture time in integer epoch seconds from 1 through 4,102,444,800, the fixed basis `supplied_worker_binding_target_observations`, and independent `bindingsState`/`lookupsState` declarations (`complete`, `partial` or `unavailable`). All observations belong to one caller-declared account/Worker scope and capture point. The reporting clock affects only envelope generation time.

At most **12 bindings** and **12 lookup observations** are accepted. All aliases are 1–48 ASCII letters, digits, underscores or hyphens. Syntax cannot prove anonymization, authorization, same-account provenance or identity; the caller must normalize sensitive/identifying values before invoking the tool. There are no dedicated fields for real account IDs, script names, resource IDs, URLs, settings values, logs, secrets or credentials. Unsupported fields fail validation.

Each binding has a unique alias, kind (`d1`, `kv_namespace`, `other` or `unknown`) and exactly one reference observation:

- `{state: "known", alias: ...}` supplies a stable target alias.
- `{state: "missing"}` asserts that the supported binding's target reference was observed to be absent.
- `{state: "unknown"}` retains missing evidence about the reference.

`missing` and `unknown` cannot carry an alias. A known unsupported kind remains `not_applicable`; an unknown kind remains inconclusive. Neither is silently treated as a D1/KV binding.

Each lookup has a unique observation alias, requested kind (`d1` or `kv_namespace`), `requestedTargetAlias`, outcome (`found`, `not_found` or `unavailable`), and explicit nullable `returnedKind`/`returnedTargetAlias`. Non-found outcomes must carry null returned identity. Found observations may still lack one or both identity fields; those unknowns are preserved. A lookup kind describes the requested target family, while the returned kind is separate evidence and may disagree.

Duplicate `(kind, requestedTargetAlias)` lookup pairs are rejected even if observation aliases differ. This contract takes one observation per typed target at the supplied capture point; competing attempts or historical observations require separate normalization/calls. The same target alias in D1 and KV is not a duplicate pair. Binding and lookup aliases belong to separate namespaces.

An unavailable collection must be empty. Complete/partial/unavailable selections retain their states independently. Complete means the caller's supplied selection is declared complete; it does not establish account-wide coverage or prove that every selected binding has a lookup. Omitted lookups remain unknown even under a complete lookup selection. If a larger Worker inventory is truncated to the 12-binding limit, it must be marked partial. The analyzer neither paginates nor translates denied access, errors or timeouts into absence.

## Deterministic findings and exact witnesses

Bindings and lookups sort by observation alias. Every binding keeps its original reference and kind, the matched `lookupAlias` or null, its classification and a precise reason. Every lookup keeps its original request/outcome/returned identity plus `bindingIndexes`, pointing into the sorted binding array. An unused lookup has an empty witness list.

| Supplied evidence | Classification |
| --- | --- |
| Known unsupported binding kind | `not_applicable` |
| Unknown binding kind or unknown reference | `inconclusive` |
| Supported kind with explicitly missing reference | `reference_missing` |
| Supported known reference without its exact typed-target lookup | `inconclusive` |
| Exact lookup reported unavailable | `inconclusive` |
| Exact lookup explicitly reported not found | `target_not_found` |
| Found lookup with a known kind or alias disagreement | `target_mismatch` |
| Found lookup with no known disagreement but incomplete returned identity | `inconclusive` |
| Found lookup with matching known kind and alias | `matched` |

A known identity disagreement establishes a mismatch even when the other identity field is unknown. Conversely, null is never an equality witness. An explicit not-found observation is a caller assertion about that requested target; the tool does not infer it from a failed request or independently verify provider-side absence.

The findings schema reconstructs the accepted observations and verifies every classification, reason, lookup association, reverse witness, count, ratio and canonical order. Syntactically valid but fabricated derived values are rejected. Original observations and unused lookups are retained without truncation.

## Decision, denominator and incomplete evidence

Determinate bindings are `matched`, `reference_missing`, `target_not_found` or `target_mismatch`. Discrepancies are the last three classes. The decision score is **discrepancy bindings / determinate bindings × 100**, rounded to two decimal places by the shared helper. This is a descriptive share of supplied reference/lookup discrepancies, not an actual failure rate, usability assessment, risk or cause.

Confidence is **determinate bindings / (selected bindings minus known unsupported bindings)**. Unknown kinds remain in this coverage denominator because they cannot yet be excluded as unsupported. Each binding counts once, even when several bindings share a target; this is not a count of distinct affected resources. All lookups remain independent evidence and do not enlarge the score denominator.

Any incomplete collection or inconclusive binding makes a scored report partial. A partial collection can still have coverage one; the source degradation remains visible. The affected aliases identify supplied discrepancy rows only and establish no operational effect. No recommendations or executable actions are emitted.

When there is no determinate binding, the result is `not_scored` with `insufficient_evidence` and complete typed findings. An empty eligible denominator has null coverage; a nonempty but wholly inconclusive eligible selection has zero coverage. Complete-empty, partial-empty and unavailable-empty states remain distinct. The root runtime adapter publishes this through `hugr/unscored/1`, retaining the legacy first error block and the complete evidence record in both JSON and Summary modes.

## Verification and qualification boundary

The 21 new analytical cases cover separate D1 targets with opposite outcomes, shared-target reverse witnesses, equal aliases in different target families, missing/unknown/unsupported observations, partial returned identity, known disagreements despite another unknown field, reported absence versus unavailability, omitted lookups under each source state, empty denominators, source degradation independent of coverage, duplicate/ambiguous joins, strict nested inputs, bounded aliases and rows, fabricated output, deterministic permutations and input immutability. The original regression suite is unchanged.

Provider typecheck passed. The complete Cloudflare suite passed **131 tests across 22 files**, including all 21 new cases. These local checks precede the root-owned candidate official-client proof, independent review, full Linux Foundation CI and separate final production registration/install gate; this document alone does not promote a live integration.

The adversarial fixture uses 12 bindings and 12 lookup observations, 48-character aliases, explicit kind-and-alias mismatches, partial collection states and the maximum accepted capture timestamp. At reporting time `2026-01-01T00:00:00Z`, its input measured **5,564 UTF-8 bytes** and its full scored envelope **12,445 bytes**. The corresponding all-inconclusive returned-kind fixture measured **5,564 input bytes** and **7,926 bytes** for the complete `hugr/unscored/1` outer record. Tests preserve all 12 binding rows, all 12 lookup rows and their witnesses under the unchanged **20,000-byte** canonical cap. These are measurements of specified fixtures, not an exhaustive maximum-size proof, token count or superiority claim. The printed provider-call zero is supported by source review rather than network instrumentation.

Live provider paging, authorization, rate limiting, retries, denied access, transport timeouts and freshness verification are outside this offline contract. Cancellation and admission retain the existing runtime behavior for bounded synchronous analyses. Qualification records, official-client byte/parity evidence, catalog promotion and the final exact-head merge are owned by the batch root.
