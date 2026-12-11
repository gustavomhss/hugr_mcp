# SSL certificate health — supplied validity intervals

The catalog candidate is `vercel/ssl_cert_health`. The bounded offline implementation is `vercel_certificate_validity_snapshot`, exported through `@hugr/vercel/certificate-validity-snapshot`. It answers: which selected, supplied X.509 validity intervals are not yet valid, expired, or inside the operator's review horizon at a supplied assessment time?

The original `vercel_ssl_cert_health` live handler and its tests remain unchanged and unqualified. This snapshot does not invoke that handler, load a provider client, fetch certificates, inspect TLS endpoints, read credentials, or change configuration.

## Input and retained evidence

The strict input contains an anonymous `scopeAlias`, integer epoch-second `asOf`, integer `reviewHorizonSeconds` from 0 through 2,678,400 inclusive, complete/partial `selectionState`, the fixed basis `supplied_x509_validity_intervals`, and 1–24 unique anonymous rows. Scope and row aliases use the shared 1–48 character observation identifier contract. All supplied timestamps use the shared epoch-second range of 1 through 4,102,444,800 inclusive. This deliberately bounded input is not a parser for all dates or encodings allowed by X.509.

Each row contains only `alias`, complete/partial/unavailable `state`, `notBefore`, and `notAfter`. Complete rows require both endpoints. Unavailable rows require both endpoints to be null. Partial rows may supply either, both, or neither endpoint, and always remain incomplete for scoring. Any pair of known endpoints with `notAfter < notBefore` is rejected, including partial pairs. Equal endpoints are accepted as a single inclusive instant; accepting these supplied numbers does not establish that an actual certificate is trusted or otherwise valid.

Findings retain scope, assessment time, horizon, basis, selection state, each original endpoint and observation state, and signed `secondsUntilStart = notBefore - asOf` and `secondsUntilEnd = notAfter - asOf` independently whenever the endpoint is known. Null means unavailable evidence; zero means a known endpoint exactly at the assessment time. Negative deltas remain negative. Rows are sorted by alias without relying on locale or input ordering.

Raw certificates, PEM/DER content, hostnames, domains, certificate IDs, provider account IDs, credentials, renewal flags and other provider fields are outside the strict schema.

## Temporal decision semantics

The primary source is [RFC 5280, section 4.1.2.5, Validity](https://www.rfc-editor.org/rfc/rfc5280.html#section-4.1.2.5). It specifies an interval that includes both `notBefore` and `notAfter`. This snapshot applies that boundary rule to normalized, supplied integer timestamps. It performs no certificate parsing or independent validation of their provenance.

Only complete rows are comparable, with classification in this order:

1. `asOf < notBefore`: `not_yet_valid`.
2. `asOf > notAfter`: `expired`.
3. Otherwise, `notAfter - asOf <= reviewHorizonSeconds`: `within_review_horizon`.
4. Otherwise: `beyond_review_horizon`.

Thus exact `notBefore` has entered the temporal validity interval. Exact `notAfter` is still inside that interval and is within the review horizon, including when the horizon is zero. A zero-duration interval at its shared endpoint is comparable; unavailable evidence is incomplete. The second before the shared endpoint is not yet valid, and the second after it is expired.

Counts explicitly report selected, comparable, incomplete, expired, not-yet-valid, within-horizon, beyond-horizon and total review-flag rows. `reviewSharePercent`, and the decision score, are `(expired + notYetValid + withinReviewHorizon) / comparable * 100`, rounded to two decimal places by the shared percentage helper. This is a share of selected comparable rows requiring temporal review, not a calibrated risk, trust, reliability, renewal, compliance, fleet or domain-health score.

Confidence is `comparable / selected`. It describes evidence coverage. Selection marked partial or any incomplete row produces `partial_certificate_validity_observations`; a partial selection can still have confidence 1 for its selected rows. Complete evidence produces `observed_certificate_validity_intervals`. No selected observation is extrapolated to unselected certificates or domains.

When no rows are comparable, the existing `SnapshotReport` returns `not_scored` with reason `insufficient_evidence`, null `reviewSharePercent`, and all typed findings. The runtime preserves this through its existing [`hugr/unscored/1` publication contract](../../../../../docs/unscored-evidence.md); the snapshot does not invent a score, verdict or confidence for the missing denominator.

## Limits and qualification gates

A temporal classification does not verify signatures, certification paths, trust anchors, hostnames, revocation, renewal, live TLS behavior or domain health. [RFC 5280 section 6.1.3](https://www.rfc-editor.org/rfc/rfc5280.html#section-6.1.3) treats time, signatures and revocation as separate aspects of certificate processing. This snapshot compares only the supplied times. It makes no assertion about automatic renewal, remediation or operational impact, and provides no mutation or executable remediation.

The candidate tests cover the two inclusive endpoints and one-second neighbors, zero and maximum review horizons, all four temporal states plus incomplete rows, independent signed partial deltas, zero-duration versus unavailable evidence, unscored evidence retention, chronology and state/null refinements, strict fields, duplicates, selection bounds and permutation determinism. A maximum-selection case validates the qualified envelope below 20,000 UTF-8 bytes and logs `HUGR_BINDING_TOPOLOGY_VALIDITY`; its measured envelope is 9,053 bytes. The literal zero-provider-call field is supported by source inspection, not network instrumentation. The [qualification record](../../../../../evidence/vercel/certificate_validity_snapshot.md) records all 18 analytical cases, scored/unscored stdio evidence and [candidate Foundation CI](https://github.com/gustavomhss/hugr_mcp/actions/runs/48813899768), which passed 18/18 jobs. The exact production-registration commit and final 55-tool standalone installation gate are recorded in [PR #28](https://github.com/gustavomhss/hugr_mcp/pull/28) before merge.
