# Capability requirement transition snapshot

## Qualification scope

`stripe_capability_requirement_transition_snapshot` compares two caller-supplied Accounts v1 capability observations for one aliased account. It answers which selected capability statuses and requested flags changed, which requirement memberships changed where both corresponding lists are complete, and how supplied deadlines relate to each capture.

This is an offline qualification of the imported `stripe/account_capability_inspector` ID. The original `stripe_account_capability_inspector` handler, schema, metadata, types, index and tests remain preserved and unqualified. No live handler is imported by the snapshot. No provider access, credentials, account discovery, mutation, persistence or remediation execution is involved. `providerCalls: 0` in evidence means the import path was reviewed as offline; it is not network instrumentation.

Public subpath: `@hugr/stripe/capability-requirement-transition-snapshot`.

Exports: `TOOL`, `CapabilityRequirementTransitionInput`, `CapabilityRequirementTransitionFindings`, and `assessCapabilityRequirementTransition`.

## Input and evidence boundaries

The strict input requires `scopeAlias`, the literal basis `supplied_same_account_capability_observations`, `baselineAt`, `currentAt`, `selectionState`, and `capabilities`. Capture times are integer epoch seconds from 1 through 4,102,444,800, and baseline capture must precede current capture. There are no default fields. The caller attests the same-account scope, alias identity across observations, and selection completeness.

At most six distinct capability aliases are accepted. Every alias uses the shared 1–48 character ASCII identifier contract. Each baseline and current observation independently contains:

- `requested`: a Boolean or explicit null for unknown.
- `status`: `active`, `inactive`, `pending`, `unrequested`, or explicit `unknown`.
- `deadline`: `{state: "known", timestamp: ...}`, `{state: "none"}`, or `{state: "unknown"}`. Confirmed absence is known evidence.
- `requirements`: independently observed `currentlyDue`, `pastDue`, `eventuallyDue`, and `pendingVerification` lists. Each list has `state: complete | partial | unavailable` and an `aliases` array.

Each list accepts at most 12 unique requirement aliases. At most 48 memberships are accepted across all capabilities, categories and both captures. An unavailable list must be empty. Complete empty, partial empty and unavailable remain distinct. Unknown keys, duplicate capability aliases, duplicate aliases within a single list, invalid epochs, and exceeded bounds are rejected.

Requirements can occur in multiple categories and capabilities. Every supplied link remains in the findings. The input does not require categories to be disjoint or enforce that `pastDue` is a subset of `currentlyDue`: inconsistent supplied observations remain visible without being repaired or used to infer real account state. Aliases represent requirement fields, not their personal data values. Do not supply raw account identifiers, email addresses, verification documents, credentials, or arbitrary provider objects.

## Deterministic interpretation

Rows and requirement aliases are sorted using the shared ASCII comparator. Both full observations remain in findings. Unknown baseline and current status and request fields are distinguished separately. Requested flags never determine capability status; capability status never determines requested flags.

Known status pairs are classified as changed or unchanged. Active gains, active losses, continued activity, neither active and unknown are retained separately. A change is descriptive and can represent activation, an intentional request change, or another transition. It does not establish restriction, causation, account readiness or payment availability.

Requirement added/removed aliases are exact set differences only when both corresponding lists are complete. Partial or unavailable evidence produces null additions and removals, including when one list is complete and the other is partial. `observedIntersectionCount` counts only the intersection of explicitly supplied aliases; a zero does not establish that the underlying full lists are disjoint. Complete empty comparisons produce empty arrays, not unknown results.

`secondsToDeadline = deadline.timestamp - captureTimestamp` uses each observation's own capture time. Negative, zero and positive values are labeled `before_capture`, `at_capture` and `after_capture`. A deadline that has passed does not create a `pastDue` membership or change a supplied status. `deadlineShiftSeconds = currentDeadline - baselineDeadline` exists only when both timestamp observations are known. Unknown requested or status evidence does not suppress independent deadline arithmetic.

## Denominator, scoring and degradation

Let D be the number of selected capabilities with known status in both captures, and N the number of those pairs whose statuses differ. The score is `round(10000 * N / D) / 100`. It describes status-change prevalence among comparable supplied pairs, not risk or readiness. Request, requirement and deadline completeness never change this denominator.

`statusPairCoverageFraction` is D divided by the number of selected capabilities, or null for empty selection. A scored envelope uses this structural coverage as its `confidence`; it is not statistical certainty, accuracy or a completeness estimate for the real account.

Partial selection, any unknown requested/status/deadline field, or any noncomplete requirement list marks the report degraded. A confirmed absent deadline does not. These limitations remain visible even when all supplied status pairs are comparable and structural coverage is 1.

When D is zero, the assessor returns `kind: "not_scored"`, `reason: "insufficient_evidence"` and full typed findings. It does not call the supplied generation clock or invent an envelope. The runtime publishes the existing `hugr/unscored/1` error contract. Known request changes, requirement deltas, observed intersections and deadline results remain available. Empty selection has null coverage; nonempty selection with no comparable status pairs has coverage zero.

The shared envelope does not assess onset, maintain history, estimate cost or execute a next action. `affected_resources` contains only supplied aliases whose known status pair changed; it is not an account outage or business-impact list.

## Examples and validation scope

The small scored fixture has two comparable capability status pairs. One changes from active to inactive, while the other remains unrequested despite a requested-flag change. The expected score is 50 and coverage is 1. Overlapping requirement memberships remain linked to their capability and category. The independently reasoned expected findings and every decision field are literal assertions.

The small unscored fixture has unknown status at both captures but a known false-to-true request change, two complete requirement comparisons, and a known deadline shift of 110 seconds. It preserves partial empty and unavailable requirement lists, a deadline 10 seconds before baseline capture, and a deadline exactly at current capture. The full expected findings are literal assertions.

Tests also cover all 25 status pairs, nine requested-flag pairs, all nine list-state pairs in each category, all nine deadline-state pairs, the exact denominator and rounding, independent degradation, overlapping and inconsistent memberships, input immutability, strict schema rejection, epoch endpoints, and all 216 permutations of a three-row/two-three-alias-list fixture.

The large scored and unscored fixtures exercise six rows, 48 memberships, 48-character aliases, extreme signed timestamp arithmetic, and all 48 membership aliases repeated in exact added/removed deltas. Four lists of 12 form two complete disjoint comparison pairs; other requirement lists are explicitly unavailable and empty. The scored fixture changes all six known status pairs so all six long capability aliases also appear in `affected_resources`. Both fixtures print `HUGR_INGRESS_CAPABILITY_FINDING` byte measurements before the publication gate or findings-validation assertion and require a canonical payload at most 20,000 UTF-8 bytes. These fixtures exercise the approved bounds; they are not a mathematical proof of an exhaustive maximum over every schema combination. No evidence is truncated.

These tests run through the authorized Linux CI; observed results are recorded below. They were not run locally during implementation; no typecheck or analyzer execution was performed locally. Runtime registration, manifests, catalog lifecycle, production smoke tests and qualification evidence are owned by the root integration change.

## Source rationale and exclusions

The legacy live implementation treats every non-active status as blocked, conflates inactive with unrequested, assigns requirement ownership from name prefixes, loses capability links when globally deduplicating requirements, and combines charge data without proving capability causation. Those behaviors and their existing tests are preserved as historical source, not promoted into this contract.

The current official Capability reference lists `active`, `inactive`, `pending` and `unrequested`. Requested state is independent; requesting a capability can produce active, inactive or pending status. Requirement categories can overlap and pending verification can coexist with a due category. Deadline arithmetic alone cannot establish a real account restriction. Account flags, charge records, financial impact, verification ownership, alternatives, errors, future requirements and provider collection remain outside this bounded snapshot.

Primary sources reviewed:

- [Stripe Capability object](https://docs.stripe.com/api/capabilities/object)
- [Accounts v1 capabilities](https://docs.stripe.com/connect/account-capabilities?accounts-namespace=v1)
- [Capability request semantics](https://docs.stripe.com/api/capabilities/update)
- [Accounts v1 verification requirements](https://docs.stripe.com/connect/handling-api-verification?accounts-namespace=v1)
- [Official Stripe Capability SDK model](https://github.com/stripe/stripe-go/blob/master/capability.go), fetched blob `6b44c78f39651d7e5bed4ee2b8f32a37e8a0737f`

The nested API reference requirement query could not be retrieved during review. The official SDK supplies the current capability-specific deadline and overlapping verification definitions. No account-specific conclusion or unsupported ownership assignment is taken from those sources.

## Qualification evidence

The scoped candidate passed [Foundation run 48830875626](https://github.com/gustavomhss/hugr_mcp/actions/runs/48830875626) at commit `1c0f61a4c9a4b4b8604baabbbc13fb103b8a52b2`, with all 18 jobs successful. Its provider suite passed 453 tests, including 32 new analytical cases. The 130-test runtime suite exercised the three candidate adapters through real stdio in both text modes, including complete unscored records and production quarantine.

See the [qualification record](../../../../../evidence/stripe/capability_requirement_transition_snapshot.md) for reviewed semantics, exact measured payload sizes, source-review limits and the separate production-registration gate tracked in [PR #31](https://github.com/gustavomhss/hugr_mcp/pull/31). The original live name remains unqualified.
