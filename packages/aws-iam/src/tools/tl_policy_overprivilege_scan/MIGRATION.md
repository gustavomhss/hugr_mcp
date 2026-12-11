# Offline Action-pattern evidence

## Scope and operator question

The catalog ID remains `aws-iam/policy_overprivilege_scan`. The bounded offline name is `aws_iam_action_pattern_snapshot`, exported through `@hugr/aws-iam/action-pattern-snapshot`. Its question is: **which supplied candidate action strings match which supplied Action patterns, separately for Allow and Deny statements, and which absence claims remain unknown?**

The original handler, parser, models, metadata and tests remain unchanged and unregistered. Their policy collection, heuristics, Access Advisor work, escalation, cost and blast-radius conclusions are not qualified by this snapshot. No pending design or extra catalog ID is introduced.

This implementation uses operator-supplied normalized statement evidence, never raw policy documents. The operator must be authorized to examine the underlying environment. The snapshot makes no provider calls, loads no credentials, persists no history, and performs no changes. It remains free, MIT and standalone; no HuGR account, billing, telemetry or proprietary runtime is required.

## Input and bounded grammar

Every input field is required. Objects are strict; extra fields fail validation.

| Field | Meaning and limit |
| --- | --- |
| `scopeAlias` | Synthetic scope alias; 1–48 ASCII letters, digits, underscores or hyphens |
| `capturedAt` | Supplied epoch seconds, integer 1–4,102,444,800 |
| `selectionState` | `complete` or `partial` for the declared selected Action evidence |
| `basis` | Literal `supplied_selected_action_statements_and_candidate_actions` |
| `statements` | 0–8 normalized statements with unique aliases |
| Statement `effect` | Exactly `Allow` or `Deny`, retained as an observation label |
| Statement `actionPatterns` | `null` for unavailable evidence, or 1–4 known patterns |
| `candidateActions` | 1–12 explicitly supplied action strings |
| Candidate/pattern string | At most 96 ASCII characters |

Candidate syntax is `[A-Za-z0-9-]+:[A-Za-z0-9]+`. Pattern syntax is global `*`, or `[A-Za-z0-9-]+:[A-Za-z0-9*?]+`. A namespace is literal; namespace wildcards such as `*:GetObject` or `ia*:GetRole` are rejected. Wildcards are permitted only in the action-name segment, except for the standalone global `*`. This bounded syntax is not the full IAM policy grammar and is not an AWS action catalogue. Syntactically accepted service/action names may not exist in AWS. The snapshot does not enumerate or validate the AWS action universe.

Case-insensitive duplicate candidate strings and duplicate patterns within a statement are rejected rather than silently deduplicated. Patterns can recur in different statements, including statements with opposite effects. Distinct overlapping patterns within one statement are all retained. A known pattern list cannot be empty; an empty **statement collection** is allowed and has separate complete/partial semantics.

Raw `Action`, `NotAction`, `Resource`, `NotResource`, `Condition`, `Principal`, `Sid`, policy ARNs and policy documents are outside the input contract. Extra fields are rejected. Unknown effects are also outside the contract; an unavailable list requires a known supplied effect and explicit `null` patterns.

## Matching and evidence

Matching ignores ASCII case in both namespace and action name. The whole action name must match. `*` matches zero or more characters, and `?` matches exactly one. A global `*` matches every supplied candidate. A literal service namespace cannot match a different namespace.

The implementation uses dynamic programming with two boolean rows. There is no regular-expression construction, backtracking, global cache or provider lookup. There are at most 384 candidate/pattern comparisons. The conservative work bound is `12 × 32 × 96²` character states, with at most 97 boolean cells per row per comparison. Strict schema witness validation recomputes these same bounded results.

Statements are ordered by alias. Candidate strings and patterns are ordered by their lowercased value, then by their original value as a deterministic secondary comparator. Original-case strings are retained. For each candidate, `allowMatches` and `denyMatches` retain every matching statement and every matching `patternIndexes` entry. The zero-based indices refer to the canonical **emitted** pattern array for that statement. No matching witness is discarded, and no Deny match cancels an Allow match.

For each effect independently:

| Evidence | Match state |
| --- | --- |
| At least one known matching pattern | `matched` |
| No known match, and the collection is partial or a selected statement of that effect has unavailable patterns | `unknown` |
| No known match, with a complete collection and no unavailable patterns of that effect | `not_matched` |

Named unknown statement aliases are retained separately for Allow and Deny. A partial collection can imply unknown omitted statements without any named null-pattern row. Complete empty statements produce `not_matched` for both effects. Partial empty statements produce `unknown` for both. A known Deny-only collection provides known zero Allow matches; this is not a denial decision.

The strict findings schema validates the complete canonical witness, including all indices, statement identities, independent states, unknown lists, counters, score and ordering. It rejects omitted matching patterns, duplicate or fabricated witnesses, references to nonmatching patterns, and inconsistent aggregates. This validates internal consistency, not the provenance or completeness of the supplied observations.

## Score and unscored semantics

`allowMatchSharePercent = round(100 × allowMatched / (allowMatched + allowNotMatched), 2)`.

This is a descriptive share of supplied candidate actions with an observed Allow Action-pattern match among candidates with a determinate Allow match state. Unknown Allow states are excluded. Deny matches remain independent and never change this score. In particular, **a partial selection can score 100% when only its positive Allow matches are determinate**; that is not complete coverage, authorization assurance or an overprivilege score.

`confidence` is the number of determinate Allow match states divided by all supplied candidates. It is evidence coverage, not confidence in effective permissions. Unknown Deny patterns can leave confidence equal to one while still producing a partial verdict. A partial selection or any null pattern list marks the source degraded and the scored verdict partial.

When the Allow denominator is zero, the analyzer returns `not_scored` with `insufficient_evidence` and complete typed findings. The runtime publishes these through the existing `hugr/unscored/1` error record; no score, successful verdict, generated time or authorization conclusion is invented. Known Deny matches remain present. Complete empty statement evidence has a known candidate denominator and returns a scored zero; partial empty evidence is unscored.

The impact resource list contains matched statement aliases only. Full candidate strings, effects and exact witnesses remain in findings. The envelope uses concise interpretation text and emits no advisory `next_actions`; detailed review guidance remains in this document. Onset, financial impact, policy precedence, effective permissions, condition/resource/principal applicability, privilege escalation and overprivilege are not evaluated. A `complete` selection says nothing about other policies, boundaries, SCPs/RCPs, resource policies or session policies.

## AWS semantics reviewed

Only official AWS primary documentation was used for the matching semantics and scope limitation:

- [IAM JSON policy elements: Action](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_elements_action.html) documents case-insensitive service prefixes and action names, multi-character `*`, single-character `?`, and wildcards within action names. The source does not make a pattern match a complete authorization evaluation.
- [Policy evaluation logic](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic.html) describes request context and multiple policy types, including explicit Deny and permissions-boundary intersections. Those inputs are absent here.
- [IAM JSON policy elements: NotAction](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_elements_notaction.html) explains the relationship between complementary actions and resource applicability. This first slice rejects `NotAction` rather than constructing an unsupported complement.

These references establish the documented string semantics. Provider action validity, supplied evidence authenticity and full AWS policy evaluation remain unverified.

## Isolation, tests and publication

The snapshot imports only `zod` and `@hugr-datadog/shared/protocol/snapshot`. The package's narrow export points directly to `snapshot.ts`; it does not import the legacy tool index, handler or IAM adapter. `@aws-sdk/client-iam` remains pinned to `3.1055.0` and moves to development dependencies for legacy typechecks and mocked tests. Runtime integration and the lockfile are maintained separately.

Checked-in tests contain an independently derived complete mixed fixture; known-empty and unavailable fixtures; independent Allow/Deny uncertainty; wildcard boundaries, case and anchoring; complete witness-tampering rejection; strict input and size boundaries; input immutability and permutation determinism; an exhaustive small-pattern comparison with an independent recursive partition oracle; and a maximum-length repeated-star case. Maximum accepted scored and unscored evidence retain all witnesses beneath the 20,000-byte canonical payload cap, without truncation. The bound applies to the canonical payload; full MCP responses can contain duplicate text and structured copies.

The maximum scored fixture simultaneously uses eight 48-character statement aliases, four distinct 96-character matching patterns per statement, twelve distinct 96-character candidates, both effects, a maximum-length scope alias and maximum timestamp. It logs serialized envelope bytes before the publication check, so a size failure still reports the actual payload. Its source-reviewed measurement marker is `HUGR_ACTION_ROTATION_REFERENCE`, with `providerCalls: 0`. The fixture is a bounded offline correctness/reference check, not a live-provider benchmark or a claim of superiority over conventional MCP use.

The provider tests are paired with root-owned discovery, actual stdio invocation, JSON/Summary parity, negative legacy-name checks, unscored publication and clean production-install smoke coverage. Candidate implementation and test source are not evidence of a green run; qualification requires the recorded Linux CI gate.

## Recorded candidate gate

Candidate `08e6eddbf582cf77d2629b4bebc19713b00bcb08` passed [Foundation CI 48825832601](https://github.com/gustavomhss/hugr_mcp/actions/runs/48825832601) with 18/18 jobs. This provider passed 40 tests, including 30 new analytical cases; the runtime passed 126 tests. Full semantics, observed byte measurements, independent review and dependency-isolation evidence are recorded in [the qualification record](../../../../../evidence/aws-iam/action_pattern_snapshot.md).

The separate production-registration commit and its final CI gate are recorded in [PR #30](https://github.com/gustavomhss/hugr_mcp/pull/30). Registration must retain every original live-name rejection and exercise all 61 scored and unscored tools in the clean production installation before merge.
