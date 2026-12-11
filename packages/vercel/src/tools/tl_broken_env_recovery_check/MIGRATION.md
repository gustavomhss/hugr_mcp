# vercel_env_presence_transition_snapshot — supplemental offline scope

Catalog ID: `vercel/broken_env_recovery_check`. This supplemental implementation compares supplied environment-variable presence observations. The original live handler, meta/schema/types, and existing tests remain unchanged and unqualified. The legacy name `vercel_broken_env_recovery_check` remains outside the qualified runtime.

## Operator question and source boundary

For a selected set of anonymous variable aliases in one declared project scope and deployment target, which presence expectations match at both observations, newly match, newly mismatch, or remain mismatched? What one-sided evidence survives when a full transition cannot be assessed?

The original live handler checks key presence within a target and combines that result with project and deployment observations. This offline slice retains the target-scoped presence question and adds explicit baseline/current comparison. It does not fetch variables, inspect values, establish secret validity, interpret project live state or deployment readiness, identify a root cause, claim successful recovery, or recommend or execute a redeployment.

This differs from `vercel_release_flag_comparison_snapshot`: that tool compares one expected/observed pair of release flags. This tool preserves the same variable's two ordered presence observations, derives their transition, and separately compares both with a fixed expectation.

## Strict supplied input

- `scopeAlias`: an anonymous project-scope label.
- `target`: exactly `production`, `preview`, or `development`; the same target applies to every row at both observations.
- `baselineAt`, `currentAt`: integer epoch seconds from 1 through 4,102,444,800, with `currentAt > baselineAt`. Supplied times determine chronology; the injected clock only supplies the scored envelope's generation time.
- `selectionState`: `complete` or `partial`, an operator attestation about the selected manifest, not independently verified project coverage.
- `basis`: exactly `supplied_same_scope_target_env_presence`.
- `rows`: 1–24 unique aliases, each containing `expected`, `baseline`, and `current`.

`expected` is `present`, `absent`, or `unknown`. `absent` expresses the operator's expectation; it is not an observation. `baseline` and `current` are `present`, `confirmed_absent`, or `unknown`. `confirmed_absent` requires affirmative evidence for that alias and target. Missing fields, absent records in incomplete retrieval, access denial, and unavailable sources must not be converted to confirmed absence. All three row states are required, including explicit unknowns.

Each alias must refer to the same variable at both observations, with one unchanged expectation, scope, and target. Aliases and the scope label are 1–48 characters matching `[A-Za-z0-9_-]+`; aliases are case-sensitive and are not normalized. This syntax cannot itself verify anonymization. Use anonymous labels, never actual variable names, values, secret references, URLs, project/team identifiers, deployment identifiers, or credentials. Strict objects reject unsupported fields. There are no provider credentials, calls, retries, pagination, persistence, or mutations in this scope.

## Independent findings and deterministic classification

Every input observation is retained, with rows sorted lexically by alias. A known expectation is compared independently with baseline and current presence to produce `baselineCheck` and `currentCheck`: `matched`, `mismatched`, or `unknown`. Expected `absent` matches only observed `confirmed_absent`.

When both observations are known, `presenceTransition` is `remained_present`, `remained_absent`, `became_present`, or `became_absent`. An unknown expectation does not erase this observed change. If either observation is unknown, the presence transition is `unknown`.

| Baseline check | Current check | `alignmentTransition` |
| --- | --- | --- |
| matched | matched | `sustained_match` |
| mismatched | matched | `new_match` |
| matched | mismatched | `new_mismatch` |
| mismatched | mismatched | `persistent_mismatch` |
| either check unknown | — | `incomplete` |

These labels describe only supplied presence and expectation alignment. A new match does not establish that a repair occurred, a value is correct, a secret resolves, a deployment picked up the variable, or an application works.

## Counts, score, and retained unscored evidence

`baselineComparable`, `baselineMatched`, and `baselineMismatched` describe independently assessable baseline checks. `currentComparable`, `currentMatched`, and `currentMismatched` describe independently assessable current checks. These denominators may differ.

The score uses a fixed cohort: `comparable` counts rows with a known expectation and both observations. `incomplete` is selected minus comparable. The four alignment counts partition the comparable cohort.

```text
baselineMismatchSharePercent = 100 × (newMatch + persistentMismatch) / comparable
currentMismatchSharePercent  = 100 × (newMismatch + persistentMismatch) / comparable
```

Both percentages round to two decimals using the shared percentage helper. The decision score is `currentMismatchSharePercent`; it is a descriptive current mismatch share among fully comparable rows. It is not the independent `currentMismatched / currentComparable` share, a recovery rate, a severity, an availability measure, or a readiness decision. Comparing the two percentages is meaningful because they use the same rows; their difference does not prove causation.

The evidence coverage fraction is `comparable / selected`. The verdict is `partial_env_presence_transitions` when selection is partial or any triple is incomplete; otherwise it is `observed_env_presence_transitions`. Partial selection remains degraded even when every supplied row is known. Coverage describes supplied evidence, not statistical certainty or independently verified completeness.

Affected aliases are every row with `currentCheck = mismatched`, including a known current mismatch whose baseline is unknown. This list therefore need not have the same cardinality as the score numerator. It describes supplied presence mismatch only and is not an operational blast-radius estimate.

If no triple is comparable, both shares are null and the analyzer returns `not_scored` with `insufficient_evidence`. Full typed findings retain scope, target, both timestamps, selection/basis, all row observations, independently known checks, presence transitions, and counts. The runtime's explicit offline unscored opt-in publishes those findings as `hugr/unscored/1`; it does not invent a successful decision, confidence, or score. An all-unknown expectation can therefore coexist with a known presence transition, and a wholly unscorable selection can still contain affirmative one-sided mismatch evidence.

## Validation and review status

The supplemental suite independently specifies all 27 expectation/baseline/current combinations. Additional cases cover all four alignment categories, unequal one-sided coverage, fixed-cohort rounding, unknown versus confirmed absence, partial selection, full unscored evidence, strict field and timestamp validation, case-sensitive aliases, row bounds, permutation invariance, and input immutability.

Maximum 24-row fixtures use 48-character aliases and upper timestamp bounds. The scored fixture validates through `prepareQualifiedEnvelope` at the 20,000-byte limit; the unscored fixture validates its full findings and bounds the complete versioned evidence record. Runtime integration separately validates publication and JSON/Summary parity through the official MCP client. The executed `HUGR_EVENT_CHANGE_ENVIRONMENT` fixtures measured 11,731 scored envelope bytes and 7,055 unscored payload bytes; literal `providerCalls: 0` is based on source inspection of this pure module, not instrumented network tracing, a token measurement, or a live-performance benchmark.

The [qualification record](../../../../../evidence/vercel/env_presence_transition_snapshot.md) records 39 analytical cases, full scored/unscored stdio findings and [candidate Foundation CI](https://github.com/gustavomhss/hugr_mcp/actions/runs/48819567216), which passed 18/18 jobs. The exact production-registration commit and final 58-tool standalone gate are recorded in [PR #29](https://github.com/gustavomhss/hugr_mcp/pull/29) before merge.
