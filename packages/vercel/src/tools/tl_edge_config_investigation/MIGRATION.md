# Edge Config fingerprints — bounded offline comparison

The imported catalog ID is `vercel/edge_config_investigation`. Its offline candidate is `vercel_edge_config_fingerprint_snapshot`, exported from `@hugr/vercel/edge-config-fingerprint-snapshot`. The public API is `EdgeConfigFingerprintInput`, `EdgeConfigFingerprintFindings`, `assessEdgeConfigFingerprint` and `TOOL`.

## Operator question and preserved implementation

Which explicitly selected Edge Config metadata observations have the same or different supplied digest label as a designated reference, what independent item-count and update-time differences accompany each observation, and where is comparison evidence incomplete?

The original handler resolves one configuration by ID or slug, fetches its metadata and lists team projects. Its propagation mode reports one digest and item count without obtaining another observation to compare. Its rollback verdict is based on whether the last-update age exceeds one hour. It does not fetch tokens, and its team-project list supplies candidate projects rather than verified configuration consumers. The imported handler, schema, metadata, types, index and original regression tests remain unchanged and unqualified.

This candidate accepts a separately supplied reference and comparison set. The original single-configuration collector does not supply that complete set, and this analyzer does not repair or invoke it. It compares normalized metadata without importing the legacy propagation, rollback, token-audit or project-relationship claims.

The existing release-flag snapshot compares expected and observed flag states, and the environment-presence snapshot compares two ordered presence observations with an expectation. This contract compares opaque digest labels against an explicitly chosen reference and retains independent numeric count differences and signed update offsets. It accepts neither flag values nor configuration contents and does not infer a change's cause, deployment effect or correctness.

## Strict normalized input

The input requires `scopeAlias`, `comparisonAlias`, `capturedAt`, the fixed basis `supplied_comparable_edge_config_metadata`, `selectionState`, one `reference` and zero through 16 `observations`.

The comparison alias identifies the caller's declared comparison basis. The caller must supply observations for which digest-label comparison is meaningful, using stable label meanings across the reference and every selected observation. Scope, comparability and provenance are caller assertions. Equal item counts, timestamps, labels or team membership never create a project association or imply that the observations came from the same live configuration.

Each reference or comparison observation has the same strict shape:

| Field | Local contract |
| --- | --- |
| `alias` | Unique anonymous observation alias; distinct from every other observation, including the reference. |
| `state` | `complete`, `partial` or `unavailable` source state. |
| `digestAlias` | Known anonymous digest label, or null when no usable fingerprint observation is supplied. |
| `itemCount` | Integer from zero through 1,000,000,000, or null for unknown. This is a local numeric bound, not an asserted provider limit. |
| `updatedAt` | Integer epoch seconds from 1 through 4,102,444,800, or null for unknown. |

All aliases contain 1–48 ASCII letters, digits, underscores or hyphens. Labels are case-sensitive. Observation identities and digest labels have separate meanings: several distinct observations may share a digest label, and the analyzer does not deduplicate them. Unique observation aliases and reference exclusion prevent an accidental self-comparison through the same declared observation identity.

Capture time uses the same required epoch range. The input accepts reported update times before, equal to or after capture. It preserves those observations with signed offsets; it does not silently discard them or use them to certify freshness, chronology or source correctness. The injected reporting clock affects only envelope generation time.

`selectionState` describes the supplied non-reference selection. An unavailable selection must be empty, while the reference remains independently available or unavailable. An unavailable reference or row must have all three metadata fields null. A complete or partial source may still have unknown fields; a partial source may contain useful known fields. Omitted fields are malformed input, not unknown evidence.

A known item count of zero describes an observed empty content inventory; it does not prove that a configuration is absent. Null is distinct from zero. This contract has no configuration-existence assertion, and neither a missing record nor an unavailable request establishes absence. Empty or missing raw digest material cannot be used as a known digest alias; a caller without a usable normalized fingerprint must supply null. Complete-empty, partial-empty and unavailable-empty selections remain different states.

`complete` describes the caller's selected metadata and collection, not verified team-wide or provider-wide coverage. A larger selection clipped to 16 rows must remain partial. No pagination, lookup, provider request or automatic comparison-set discovery occurs.

Strict objects reject unsupported fields at every boundary. There are no dedicated fields for actual config/team/project identifiers, URLs, raw digest material, configuration items, tokens, credentials or secret values. Alias syntax does not establish anonymization, authorization or provenance; normalization remains the caller's responsibility.

## Findings, comparisons and signed offsets

Findings retain the entire input context, reference and all comparison observations. The reference remains in its designated role; comparison rows sort by exact alias. Each observation contains these derived witnesses:

| Field | Meaning |
| --- | --- |
| `digestComparison` | `same` or `different` only when both reference and observation digest aliases are known; `unknown` otherwise. |
| `digestReason` | Exact matching/different label reason, unknown reference, unknown observation or both digests unknown. |
| `itemCountDelta` | Observation count minus reference count when both are known; null otherwise. |
| `updateOffsetSeconds` | Observation update time minus reference update time when both are known; null otherwise. |
| `captureOffsetSeconds` | Observation update time minus capture time when known; null otherwise. The reference retains its own capture offset too. |

A positive update offset means the supplied observation's timestamp is later than the reference's timestamp. A positive capture offset retains a reported time after capture. Neither is a propagation-lag measurement, an incident onset, an age threshold or evidence that the input is correct. Equal timestamps do not establish one shared update event. Equal counts do not establish equal contents. Exact digest-label equality establishes only the caller-normalized label comparison; it does not verify cryptographic identity or inspect bytes.

Digest comparison, count differences and update offsets are independent. Unknown reference digest does not erase known reference count or time. Unknown observation time does not erase a known fingerprint comparison. Different counts or timestamps do not turn a matching supplied digest label into a mismatch, and equal counts or timestamps cannot substitute for an unknown digest.

Counts retain `selectedObservations`, `comparableDigests`, `matchingDigests`, `differingDigests`, `unknownDigestComparisons`, `comparableItemCounts` and `comparableUpdateTimes`. Each selected observation counts once. The reference is never an extra comparison row, and repeated digest labels do not reduce the denominator.

## Score, coverage and unscored evidence

The score and `digestDifferenceSharePercent` are:

`100 × differingDigests / comparableDigests`, rounded to two decimal places.

Canonical confidence and `coverage.digestComparisonFraction` are:

`comparableDigests / selectedObservations`, without rounding.

These describe known fingerprint comparisons within the supplied set. They are not a propagation-failure rate, calibrated confidence, team coverage, freshness, security, content correctness or operational impact. Item-count and timestamp comparisons never enter either denominator.

Coverage is partial when the selection or any observation source is not complete, or when any digest, count or timestamp is unknown. Independent metadata gaps can therefore produce a partial report with digest coverage one and a confidence penalty of zero. Known timestamps after capture are preserved arithmetic, not an automatic source-degradation or freshness rule.

Without a known digest pair, the analyzer returns `not_scored` with `insufficient_evidence` and complete typed findings. An unknown reference digest prevents every digest pair from being comparable, even when all selected digest labels are known. Known count differences, update offsets, one-sided capture offsets, source states and all original observations remain available. An empty selected denominator has null digest coverage; a nonempty wholly unknown comparison set has zero coverage. Neither receives an invented zero score. A known matching set with at least one comparable pair can produce a scored zero.

The runtime adapter must use the existing `hugr/unscored/1` record: `isError: true`, the exact first text block `{"error":"insufficient_evidence"}` and complete findings in structured content plus the matching second JSON text block. JSON and Summary must preserve the same full unscored evidence. Invalid input remains invalid, without an evidence payload or echo of raw fields.

The findings schema reconstructs validated source observations and recomputes exact sorted rows, comparisons, reasons, signed offsets, counts, coverage and share. Fabricated derived values, inconsistent unavailable-source claims, dropped required fields, extra properties and noncanonical ordering are rejected. All supported evidence remains in the canonical record; oversize publication fails explicitly instead of trimming it.

## Hand-calculated fixture and verification

At capture time 1,000, the reference has digest label `fingerprint_a`, count 10 and update time 900. Three selected observations supply a matching digest with count 12 and unknown update time; a different digest with unknown count and update time 800; and unknown digest with count zero and update time 1,100. The expected score is 50, coverage 2/3, count deltas are +2/null/−10, and update offsets are null/−100/+200. The third observation retains a positive capture offset of +100.

Replacing only the reference digest with unknown makes the result unscored while preserving both known count deltas and both known update offsets. Those expected findings are handwritten, not generated by invoking the analyzer.

The 21 analytical cases cover all digest unknown reasons, reference exclusion, repeated labels, exact case-sensitive equality, independent metadata gaps, signed arithmetic, future timestamps, known zero, partial sources, unavailable consistency, all empty selection states, strict fields and bounds, fabricated output, canonical ordering, input immutability and reporting-clock independence. Provider typecheck passed, and the complete Vercel suite passed 415 tests across 31 files. Original live regressions remain intact.

The full-bound fixtures use one reference and 16 observations, 48-character scope/comparison/observation/digest aliases, extreme accepted count and timestamp values, and partial source declarations. At reporting time `2026-01-01T00:00:00Z`, the fixture measures **3,207 input bytes**, **10,670 bytes for the complete scored envelope** and **6,292 bytes for the complete unscored outer record** after replacing only the reference digest with unknown. Both outputs remain below the unchanged 20,000-byte canonical publication cap with every observation and independent metadata difference retained. The test emits `HUGR_EDGE_CONFIG_FINGERPRINT_BOUND` with actual UTF-8 JSON sizes. These exercised measurements are not an exhaustive mathematical maximum, token count, latency benchmark or model-utility comparison. The provider-call zero is supported by source review, not instrumented network tracing.

The implementation imports only Zod and the shared snapshot protocol. It performs no provider calls, credential lookup, file reads, project joins, persistence, token rotation, rollback, deployment or mutation and introduces no dependency. Live permissions, paging, denied access, rate limits, retries, network timeouts and actual provider cancellation remain outside this qualification. The bounded synchronous analyzer uses existing runtime admission, timeout and cooperative-cancellation behavior without adding guarantees.

Provider typecheck and the complete Vercel regression suite precede root-owned official-client stdio proof, independent review, Linux candidate CI and recorded qualification evidence. Explicit catalog promotion, production registration, clean production-install verification and the final exact-head green merge remain separate gates. This migration contract does not qualify the original live handler or publish a runtime release.
