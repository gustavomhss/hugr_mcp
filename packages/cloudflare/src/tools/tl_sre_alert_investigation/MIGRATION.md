# Alert notification association snapshot

## Scope and status

The existing inventory identity remains `cloudflare/sre_alert_investigation`. Its imported handler, schema, types, metadata, entry point and regression tests remain unchanged. This additive offline candidate is exported as `@hugr/cloudflare/alert-notification-association-snapshot` and reports the truthful MCP identity `cf_alert_notification_association_snapshot`.

The operator question is: **Which supplied notification rows explicitly reference the selected policy within a supplied inclusive time window, which rows are known nonmatches, and which remain unresolved?** The report also checks the identity of a separately supplied policy lookup and retains independent Logpush observations. It distinguishes an observed matching notification from a bounded no-match result and from missing evidence. It performs useful association, three-valued comparison, timestamp classification, witness indexing and evidence accounting without fetching or rewriting provider data.

This provider-only record does not register or promote the candidate. Independent review, official-client candidate stdio, full Linux candidate CI, explicit catalog/registry promotion, clean production installation and final CI remain separate gates. The legacy live tool remains unqualified through this change. No public package release, live credential integration or production incident diagnosis is claimed.

## Preserved legacy limitations

Source review of `handler.ts` and `types.ts` at base `12ad9c5a96994db0b2b32c873b744e0301f38300` identified these limitations:

- `AlertHistoryEvent` contains a history ID, name, description, alert type and sent timestamp, but no explicit policy reference. Filtering history by equal `alert_type` does not establish that a notification belongs to a particular policy. The legacy lookup also does not compare the returned policy identity with the requested identity.
- One-hour and 24-hour counts depend on the current wall clock and lower time bounds. Future timestamps can enter those counts. Collection failures can flow through empty-list defaults, which obscure the distinction between no observations and unavailable evidence.
- Silence and Logpush failures can resemble empty selections. Boolean coercion cannot represent unknown Logpush enabled/error metadata. A reported completion timestamp or error flag alone does not measure Logpush throughput or current health.
- Legacy prose associates no recent firings with quietness or recovery, frequent firings with possible flapping, active silence with muted notifications and policy state with escalation advice. These conclusions require evidence beyond a supplied association snapshot. Zone status is likewise not an observed service-health result.
- Display limits slice history and Logpush rows, and live Logpush observations include destination configuration. The new contract instead accepts bounded normalized observations and preserves every accepted row.

These observations explain the narrower additive contract; the historical implementation and its regressions are preserved. No silence configuration or silence-history analysis is included in this candidate.

## Required normalized input

`AlertNotificationAssociationInput` is a strict schema. Every field is required and every nested object rejects undeclared fields. There is no coercion, provider discovery, fallback identity, hidden default, raw payload field or top-k trimming.

| Field | Required meaning and bounds |
| --- | --- |
| `scopeAlias`, `policyAlias` | Caller-selected scope and focal policy aliases. |
| `capturedAt` | Supplied capture timestamp, integer epoch seconds from 1 through 4,102,444,800. |
| `basis` | Literal `supplied_alert_notification_associations`. |
| `window` | Required `startAt` and `endAt` using the same epoch-second bounds; `startAt <= endAt`; both endpoints included. |
| `policy.state` | `complete`, `partial` or `unavailable`. |
| `policy.observation` | Exactly one variant: `found` with required `returnedAlias`, `enabled: boolean|null` and `alertTypeAlias: alias|null`; `confirmed_absent`; or `unknown`. |
| `notifications.state` | `complete`, `partial` or `unavailable`. |
| `notifications.records` | At most 12 rows, each with unique `alias`, required `policyRef`, `alertTypeAlias: alias|null` and `sentAt: epochSeconds|null`. |
| Notification `policyRef` | Exactly `known` with a required alias, `none` without an alias, or `unknown` without an alias. |
| `logpush.state` | `complete`, `partial` or `unavailable`. |
| `logpush.records` | At most 6 rows with unique `alias`, `enabled: boolean|null`, `errorPresent: boolean|null` and `lastCompleteAt: epochSeconds|null`. |

All aliases use the shared 1–48 character `[a-zA-Z0-9_-]` syntax and case-sensitive equality. Unique row aliases are required within each source; different sources have independent alias namespaces. Syntax does not certify anonymization, authorization, provenance or a real provider identifier. Callers must provide stable non-sensitive aliases; original messages, email addresses, destination configuration, credentials and raw provider payloads have no dedicated accepted fields.

An unavailable policy source must have outcome `unknown`. Unavailable notification and Logpush sources must have empty arrays. `confirmed_absent` is an affirmative caller-supplied lookup observation, not a substitute for a failure. A complete empty list is distinct from an unavailable or partial empty list. Source completeness describes only the supplied selection; the analyzer does not verify account inventory, pagination, provenance, extraction permissions or provider response semantics.

The legacy history model cannot supply an explicit policy relationship by itself. If callers have no separate evidence of the relationship, `policyRef` must be `unknown`, including when the notification and policy have equal alert types. `none` means a known absence of a policy reference, whereas `unknown` means the relationship was not established.

Capture time need not be after the selected window or every row timestamp. Future and past timestamps remain supplied observations. Invalid reversed windows and out-of-domain timestamps are rejected; known future timestamps are not independently treated as incomplete data.

## Findings and association rules

`AlertNotificationAssociationFindings` retains every input field and row. Notification and Logpush arrays are sorted by alias using deterministic code-point string comparison. Index arrays refer to those sorted notification rows and remain in ascending order. The output validator reconstructs the strict normalized input and checks every derived field against it, rejecting forged counts, classifications, offsets, coverage, witnesses, policy attribution and array ordering.

Each notification retains its raw normalized fields and adds:

- `membership`: `focal_policy`, `other_policy`, `reference_none` or `unknown`.
- `windowPosition`: `in_window`, `before_window`, `after_window` or `unknown`.
- `typeComparison`: `same`, `different` or `unknown`. A type comparison requires a `found` lookup with returned alias equal to `policyAlias` and both type aliases known. It remains an independent comparison on every row, including known other-policy rows.
- `association`: `matches`, `does_not_match` or `unknown`, with an explicit `reason`.
- `sentOffsetSeconds`: signed `sentAt - capturedAt`, or null when sent time is unknown.

Association is the three-valued conjunction of an explicit focal-policy reference and a known timestamp within the window. The reason precedence is fixed:

| Evidence | Association | Reason |
| --- | --- | --- |
| Known different policy reference, regardless of time | `does_not_match` | `other_policy_reference` |
| Explicit absence of policy reference, regardless of time | `does_not_match` | `no_policy_reference` |
| Known outside-window time with focal or unknown reference | `does_not_match` | `outside_window` |
| Exact focal reference and known in-window time | `matches` | `focal_in_window` |
| Unknown reference and unknown time | `unknown` | `unknown_policy_and_time` |
| Unknown reference and known in-window time | `unknown` | `unknown_policy_reference` |
| Exact focal reference and unknown time | `unknown` | `unknown_sent_at` |

One known incompatible component resolves a nonmatch even when the other component is unknown. Equal types cannot resolve an unknown reference; different types cannot erase an explicit focal reference. A disabled policy, unavailable lookup, confirmed absence or mismatched returned identity does not rewrite separately supplied notification references.

`policyEvidence.identity` is `matched`, `identity_mismatch`, `confirmed_absent` or `unknown`. Only a found, identity-matched lookup contributes its observed enabled flag and type to `policyEvidence`. Otherwise these two attributed fields are null, while any returned metadata remains unchanged in `policy.observation`. `policyEvidence.notificationIndexes` retains every exact focal reference regardless of timestamp or lookup result. A confirmed absence and a separately observed explicit notification reference may therefore coexist visibly without a fabricated resolution of their relationship.

`presence` retains both `matchedIndexes` and `unresolvedIndexes`. Any positive witness produces `observed_match` / `matching_notifications`, even with an incomplete source or other unresolved rows. With no positive witness, only a complete notification selection with no unresolved candidate yields `no_match_in_supplied_selection` / `complete_selection_without_possible_match`. Other cases are `unknown`, with reason `incomplete_selection`, `unresolved_candidates` or `incomplete_selection_and_unresolved_candidates`. A complete empty selection can have a bounded no-match finding while remaining unscored.

Each Logpush row only gains `lastCompleteOffsetSeconds`, the signed supplied timestamp minus capture time or null. Counts separately retain true, false and unknown enabled flags and error-presence flags. No Logpush field participates in notification association, policy identity, presence or the primary denominator. An error-presence observation does not establish a current failure, and an explicit false value does not certify success.

## Score, coverage and unscored evidence

The report counts all accepted notification rows as `notifications`, partitions them into `matches`, `nonmatches` and `unknown`, and sets `determinate = matches + nonmatches`. It also reports `logpushJobs`, `logpushEnabled`, `logpushDisabled`, `logpushEnabledUnknown`, `logpushErrorReported`, `logpushNoErrorReported` and `logpushErrorUnknown`.

`associationSharePercent` and the canonical decision score equal `matches / determinate * 100`, rounded to two decimal places with the shared percentage helper. Known other references, explicit no-reference observations and known outside-window rows are determinate nonmatches and belong in this denominator. The score is a fraction of the supplied determinate association observations, not a notification delivery rate, policy firing rate, population estimate, risk score, service-health indicator, incident probability or recommendation.

Decision confidence and `coverage.determinateNotificationFraction` are the exact fraction `determinate / notifications`, without percentage rounding. This is row determinacy coverage, not calibrated statistical confidence or verified collection completeness. A partial supplied selection can have score zero and full row determinacy while `presence` remains unknown because unsupplied rows may exist. Independent policy or Logpush gaps may also coexist with full row coverage and a zero confidence penalty.

`coverage.state` is partial if any source is partial or unavailable; the policy outcome is unknown; a found lookup has a mismatched identity or null enabled/type metadata; any notification has an unknown policy reference, null type or null time; or any Logpush field is null. Metadata gaps on known excluded rows still count as partial quality. A confirmed-absent lookup is a known observation; its necessarily null derived attribution fields do not create a fabricated quality defect. Known disabled flags, error flags and future timestamps do not themselves mean missing data.

When there are no determinate notifications, the analyzer returns `kind: not_scored`, `reason: insufficient_evidence` and complete typed findings. Empty notifications have null coverage and a null score; nonempty wholly unresolved notifications have zero coverage and a null score. A known zero association share is a valid scored observation and is distinct from a missing denominator. All supplied policy and Logpush context remains present on every unscored path.

The runtime adapter must opt into the existing `hugr/unscored/1` boundary, retaining the compatible first error text block, complete typed structured findings and matching JSON fallback in both text modes. Invalid input and unrelated failures cannot gain synthetic evidence. No rows are discarded to meet the byte limit.

## Independent small fixture

The provider tests use a complete handwritten scored oracle with capture time 1,000, window [900, 1,000], policy alias `focus`, found matching policy metadata `enabled: false` and type `type_a`. The notification source is complete:

| Alias | Explicit reference | Sent time | Type | Association |
| --- | --- | ---: | --- | --- |
| `a` | `focus` | 900 | `type_a` | Match |
| `b` | `other` | 950 | `type_a` | Nonmatch: different reference |
| `c` | unknown | 950 | `type_a` | Unknown reference |
| `d` | unknown | 1,100 | `type_b` | Nonmatch: outside window |
| `e` | `focus` | null | `type_b` | Unknown timestamp |
| `f` | none | null | null | Nonmatch: no reference |

The independently calculated result is one match, three nonmatches, two unresolved rows and four determinate rows: score 25, exact coverage 4/6, matching index [0], unresolved indexes [2, 4] and exact-reference indexes [0, 4]. Type comparisons are [same, same, same, different, different, unknown], and timestamp offsets are [-100, -50, -50, 100, null, null]. The disabled policy does not delete the positive witness.

The same fixture retains three independent Logpush observations: enabled/no error/950; disabled/error/1,100; and all metadata unknown. Their offsets are -50, 100 and null, with one row in each true/false/unknown count. The Logpush source is partial, and overall quality is partial. A second full handwritten oracle keeps only notifications `c` and `e`, preserving all policy and Logpush context; it is unscored with coverage zero, unresolved indexes [0, 1] and exact-reference index [1]. Neither oracle obtains expected findings from analyzer output.

## Verification and bounded output

With Corepack pnpm 10.32.1, provider typecheck passes. The complete Cloudflare suite passes **261 tests across 26 files**, including **43 new cases**, with all 218 existing tests retained. The focused new suite also passes 43/43. Cases include the full handwritten scored and unscored expectations, all 16 explicit-reference/time combinations, inclusive boundaries, type/reference independence, policy identity mismatch and absence, incomplete-source negatives, positive witnesses under missing context, unknown metadata on excluded rows, strict required variants, rejected raw fields, forged derived evidence, deterministic order, input immutability and reporting-clock independence.

Specified adversarial fixtures use all 12 notification rows and all 6 Logpush rows, with 48-character aliases, maximum capture/window endpoints and ten-digit supplied timestamps. A wide scored fixture retains twelve known other-policy rows; a dense fixture retains twelve positive witnesses plus twelve exact-reference indexes; a mixed fixture retains one positive witness and eleven unresolved rows; and a full unscored fixture retains twelve known focal references with unknown sent times. Every fixture keeps all eighteen rows and complete independent policy context.

At reporting time `2026-01-01T00:00:00Z`, UTF-8 JSON measurements are:

| Complete measured object | Bytes |
| --- | ---: |
| Maximum-cardinality input fixture | 4,172 |
| Wide scored canonical envelope | 12,102 |
| Dense scored canonical envelope | 11,950 |
| Mixed scored canonical envelope | 11,833 |
| Full `hugr/unscored/1` outer object | 7,058 |

`HUGR_ALERT_NOTIFICATION_ASSOCIATION_BOUND` emits the measured values, collection bounds, alias length and unchanged 20,000-byte cap. The unscored measurement includes protocol, tool, error and all findings. These are measurements of specified adversarial fixtures, not an exhaustive mathematical maximum, token comparison, latency benchmark or agent-utility study. A full MCP result can duplicate the canonical record in text and structured content; that transport size is distinct from the canonical-envelope limit.

Zero provider calls is a **source-review-only** assertion, not instrumented network tracing. The new analyzer and schemas import local schema/protocol helpers only and introduce no provider client, network request, credential lookup, notification send, silence lookup, file read, persistence, executable action, policy edit or remediation. Live permissions, extraction correctness, pagination, retries, rate limits, network timeouts and provider cancellation are outside this offline qualification. Existing shared runtime admission, timeout and cooperative cancellation behavior remains unchanged. Standalone, MIT and free operation are preserved.
