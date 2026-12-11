# GuardDuty finding details — bounded offline qualification

The imported catalog ID is `aws-security/guardduty_finding_details`. The offline candidate is `aws_guardduty_finding_detail_snapshot`, exported as `@hugr/aws-security/guardduty-finding-detail-snapshot`.

It answers: among the supplied detector finding details, which observations meet an explicit numeric minimum severity, how do those observations group by supplied finding type and resource type, and which details remain unavailable?

## Preserved source and distinct scope

The original `aws_security_guardduty_finding_details` handler lists GuardDuty finding IDs using a minimum severity, then fetches those findings. It formats severity, type, title, resource type and update timestamp. Its default severity filter is 4, with `low` mapped to 1 and `high` mapped to 7. Missing severity is formatted as zero; missing text is formatted as empty. It does not consume a continuation token and its output budget can truncate text. The original handler, schema, metadata and regression tests remain unchanged and unqualified.

The offline implementation replaces neither AWS collection nor its live authorization. It accepts bounded, explicitly supplied observations, retains nulls instead of converting missing severity to zero, computes a reproducible threshold share and verifies per-type and per-resource aggregates against the preserved rows. It contains no AWS SDK import, provider request, credential lookup, filesystem access or remediation action.

The existing Inspector finding-selection snapshot answers a different question: exact conjunction of four categorical criteria (status, severity category, exploit availability and fix availability). This candidate uses supplied numeric GuardDuty severity and retains type, resource-type and update-time detail. It does not map Inspector categories to GuardDuty numbers or compare their scores. The legacy hints for `tl_threat_detection_dashboard` and `tl_security_findings_unified` do not establish qualified integrations; those names have no implementation in the current package tree.

## Input and limits

The strict input requires:

| Field | Contract |
| --- | --- |
| `scopeAlias` | Caller-supplied scope alias; no account or detector ID is requested. |
| `capturedAt` | Integer epoch seconds from 1 through 4,102,444,800. |
| `sourceState` | `complete`, `partial` or `unavailable`, as reported by the caller. |
| `basis` | Exactly `supplied_guardduty_finding_details`. |
| `minimumSeverity` | Required finite numeric value from 0 through 10, inclusive. No default. |
| `rows` | Zero through 24 observations with unique finding aliases. |

Each row requires exactly `alias`, `severity`, `typeAlias`, `resourceTypeAlias` and `updatedAt`. Severity is a finite numeric value from 0 through 10 or explicit null. Type and resource-type aliases are aliases or null. Update time is an integer epoch in the same range as capture, or null; a known update time later than capture is rejected.

All aliases use the shared 1–48 character `[a-zA-Z0-9_-]` syntax. Null is distinct from an omitted field; missing fields fail validation. An unavailable source must have no rows. Unsupported fields, duplicate finding aliases, malformed values, future update observations and more than 24 rows fail closed without truncation.

The numeric domain is this local observation contract. It does not define official GuardDuty severity bands, imply compatibility with a provider's future API, normalize other services, or assign a remediation ranking. Collection completeness and aliases are caller assertions; syntax does not prove anonymization. The caller must replace identifying values before invoking the snapshot. No raw titles, findings, ARNs, account IDs, detector IDs or credentials are accepted as dedicated fields.

`complete` describes the supplied collection's declared state, not verified detector/account completeness. The tool cannot distinguish why a source was unavailable or partial, perform pagination, retry a provider request, or verify rate limiting, permission denial, timeout or provenance. Such live-provider behavior remains outside this qualification.

## Deterministic findings

The analyzer retains every supplied row and adds:

| Observation | Derived value |
| --- | --- |
| Known severity greater than or equal to the explicit minimum | `thresholdCheck: "at_or_above"` |
| Known severity less than the minimum | `thresholdCheck: "below"` |
| Null severity | `thresholdCheck: "unknown"` |
| Known update timestamp | `updateAgeSeconds = capturedAt - updatedAt` |
| Null update timestamp | `updateAgeSeconds: null` |

Zero severity is a known observation and participates in the denominator. Update age is arithmetic relative to supplied capture; it is not event onset, a freshness assessment, confirmation of an active threat or time since investigation. The reporting clock controls only envelope generation time.

Rows sort by descending known severity, then alias; null severities sort last by alias. This is a deterministic display convention, not remediation priority. Counts retain selected rows, known and unknown severity, at-or-above/below/unknown threshold classifications, known/unknown type, known/unknown resource type, known/unknown update time, and fully observed rows.

Type and resource-type groups retain each known alias with its selected, at-or-above, below and unknown-severity counts. Null aliases are retained in the rows and corresponding unknown counts; they never become an invented group. All groups sort by alias. Both scored and unscored findings validate counts, classifications, ages, row ordering, group witnesses, coverage and share against the underlying observations, so a syntactically valid but inconsistent aggregate is rejected.

## Share, coverage and missing evidence

`thresholdSharePercent = 100 × atOrAboveThreshold / severityKnown`, rounded to two decimal places by the shared percentage helper. The canonical decision score equals this share. Unknown severities stay outside its denominator. The share is null when no supplied row has known severity.

`severityCoverageFraction = severityKnown / selected`. The canonical confidence field equals this exact coverage for a scored result. It is null for an empty collection and zero for a nonempty collection with all severities unknown. It does not measure calibrated confidence, source correctness, collection completeness, actual risk, compromise probability or operational impact.

Any partial collection or missing detail produces `partial_finding_details` and a degraded source. Otherwise the verdict is `observed_finding_details`. A report can have coverage one and remain partial because type/resource/update details are missing or collection state is partial. Affected aliases identify only rows meeting the threshold. No next actions are emitted or executed.

A zero severity-known denominator produces `not_scored` with `insufficient_evidence` and complete typed findings. Complete-empty, partial-empty and unavailable-empty preserve their different source states. Unknown-severity rows preserve their known type/resource/update observations and groups. The runtime adapter must publish this through the existing `hugr/unscored/1` contract, retaining both the legacy first error block and the full evidence record in JSON and Summary modes.

## Verification and promotion gates

The provider tests use independently hand-calculated scored and unscored fixtures; inclusive numeric thresholds including known zero; null versus missing fields; grouping and missing details; partial collection with full coverage; strict chronology and epoch bounds; aliases and row limits; malicious extra fields; inconsistent output counts/classifications/ages/groups/shares; deterministic permutations; no input mutation; and canonical payload-size checks with full retained observations.

Maximum-cardinality fixtures use 24 rows with all alias fields at their 48-character limit and unique type/resource groups. At the fixed reporting clock `2026-01-01T00:00:00Z`, the scored fixture is 5,539 input bytes and 18,057 canonical envelope bytes; the all-unknown-severity fixture is 5,587 input bytes and 13,943 bytes for the complete `hugr/unscored/1` record. These are actual UTF-8 JSON measurements of those fixtures, not token counts, an exhaustive mathematical maximum or a claim of compression. The unchanged canonical publication cap is 20,000 bytes and no rows or groups are dropped. Logged provider-call zero is supported by source inspection, not runtime network instrumentation.

Provider typecheck, provider regression tests and independent review are candidate prerequisites. The campaign root owns official MCP-client stdio discovery/invocation, full Linux Foundation CI, reviewed evidence records, catalog promotion, explicit production registration, clean production-only installation and final green-merge verification. This file alone does not qualify a live integration or publish a runtime release.
