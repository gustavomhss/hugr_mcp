# Warning/dispute charge-reference association

## Operator question

Which supplied dispute rows share an explicit charge reference with at least one supplied warning, which have no matching reference within a complete warning selection, and which remain unresolved? For every equal-reference pair, what signed timestamp difference was observed?

The candidate MCP name is `stripe_warning_dispute_association_snapshot`, for existing catalog ID `stripe/fraud_coverage_gap_analysis`. Its scope is `offline_snapshot`. Package export `@hugr/stripe/warning-dispute-association-snapshot` exposes `TOOL`, `WarningDisputeAssociationInput`, `WarningDisputeAssociationFindings` and `assessWarningDisputeAssociation`.

This contract describes supplied reference and timestamp evidence. It does not measure Radar effectiveness, fraud prevention, a dispute rate, financial exposure, monitoring-program compliance, detection latency or the suitability of changing a rule. A warning after a dispute still associates by reference; the independently retained chronology prevents that association from being represented as a prior warning.

## Strict normalized input

All keys are required and all objects reject additional fields:

```ts
{
  scopeAlias,
  capturedAt,
  basis: "supplied_warning_dispute_charge_references",
  disputes: {
    state: "complete" | "partial" | "unavailable",
    records: [{ alias, chargeRef, createdAt, reasonAlias, statusAlias }]
  },
  warnings: {
    state: "complete" | "partial" | "unavailable",
    records: [{ alias, chargeRef, createdAt, fraudTypeAlias, actionable }]
  }
}
```

Each source accepts at most **8 records**, retaining all **64 possible pairs**. Aliases use 1–48 ASCII letters, digits, underscores or hyphens. Row aliases must be unique within each source; the two sources may use the same row alias. Repeated charge aliases are valid and remain distinct dispute or warning observations. Alias syntax alone does not establish redaction, common scope or provider provenance.

`chargeRef` is exactly `{state: "known", alias}`, `{state: "none"}` or `{state: "unknown"}`. `none` is an explicit observation of no supported charge reference. A legacy `charge: null`, an omitted field or a record containing only `payment_intent` does not by itself authorize normalization to `none`. Without evidence establishing the supported reference state, supply `unknown`. This analyzer never joins payment-intent identifiers or guesses a charge reference from row names or other metadata.

Known timestamps are integer epoch seconds from 1 through 4,102,444,800. `createdAt` can be null. Reason, dispute status and fraud-type aliases can be null; `actionable` can be true, false or null. Null means unknown, not a default status or false flag. There are no accepted raw charge/payment/customer identifiers, payment payloads, amounts, currencies, arbitrary text or provider credentials.

An unavailable source must contain no records. Complete describes the caller's selected normalized observations, not verified pagination, collection permissions or account-wide coverage. An intentionally clipped selection must remain partial. There is no implicit time-window filter, provider lookup, deduplication by charge, history expansion or source discovery.

## Deterministic pair evidence

Sources retain their states; each record collection sorts by ASCII alias. Every dispute/warning pair is classified exactly once:

| Supplied references | Pair classification |
| --- | --- |
| Either reference is explicitly `none` | Nonmatching |
| Both known and aliases equal | Matching |
| Both known and aliases differ | Nonmatching |
| Otherwise | Unknown |

Every dispute retains `matchingWarningIndexes`, `nonmatchingWarningIndexes` and `unknownWarningIndexes`. Every warning retains reciprocal `matchingDisputeIndexes`, `nonmatchingDisputeIndexes` and `unknownDisputeIndexes`. Index arrays are increasing and refer to the corresponding canonical collection. Metadata, unknowns and rows unused by a positive association all survive.

Each equal-reference pair also appears once in `associations`, ordered by dispute index and then warning index. Its record contains `disputeIndex`, `warningIndex`, `chronology` and `warningMinusDisputeSeconds`. With both timestamps known, the signed difference is warning time minus dispute time: negative is `before_dispute`, zero is `same_time`, positive is `after_dispute`. Otherwise chronology is `unknown` and the difference is null. All rows independently retain `createdOffsetSeconds`, equal to row time minus capture time, or null for unknown time.

Timestamps do not alter the exact-reference association. A future timestamp relative to capture remains a known signed observation and degrades data quality; it does not silently disappear or become an unknown reference. The `actionable` flag, reason alias and fraud-type alias are independent metadata. Matching descriptive labels cannot manufacture a reference association or certify any provider configuration.

## Aggregate association and denominator

Dispute row classifications have this precedence:

1. Explicit `none` reference: `not_applicable` / `no_charge_reference`.
2. Unknown reference: `unknown` / `unknown_charge_reference`, including against a complete empty warning selection.
3. Known reference with any matching warning: `observed_match` / `matched_charge_reference`, including when another warning reference or source completeness is unknown.
4. Known reference with no match and an unavailable warning source: `unknown` / `warnings_unavailable`.
5. Known reference with no match and a partial warning source: `unknown` / `warnings_incomplete`.
6. Known reference with no match, complete warnings and at least one unknown pair: `unknown` / `unresolved_warning_references`.
7. Otherwise: `no_match_in_complete_selection` / `complete_no_match`. A complete empty warning selection satisfies this last bounded negative for a known dispute reference.

`summary` retains dispute/warning row counts, linked/unlinked/unknown/inapplicable dispute counts, eligible/comparable dispute counts, matching/nonmatching/unknown pair counts and the four chronology counts. Pair counts partition the full Cartesian product; chronology counts partition the positive-reference pairs. A source row is never removed merely because it is not comparable.

The descriptive score `noWarningAssociationSharePercent` is **unlinked dispute rows / comparable dispute rows × 100**, rounded to two decimals. Comparable means linked plus unlinked. The exact `comparisonCoverage` is **comparable dispute rows / eligible dispute rows**, where eligible means all dispute rows minus explicit no-reference rows. Every dispute row is counted separately even when several refer to one charge. Multiple warnings for one dispute do not increase the dispute denominator. No distinct-charge count, charge cohort, amount or external threshold enters the score.

No comparable dispute produces complete typed unscored findings. The share is then null. Coverage is zero for a nonempty eligible but unresolved selection; it is null when there are no eligible rows. Unscored findings retain all metadata and negative/unknown pair witnesses; a known negative pair under partial source coverage does not establish aggregate absence.

`dataQuality` is unavailable only when both sources are unavailable. It is complete only when both sources are complete and every retained reference, nullable metadata field and timestamp is known, with no timestamp later than capture. Other cases are partial, including unknown metadata on inapplicable or unmatched rows. Explicit `none` is a known reference observation. Data quality and comparison coverage are independent; a descriptive scored result can have full comparison coverage and partial contextual quality.

The strict findings validator reconstructs the input and recomputes every derived classification, ratio, count, chronology, offset, witness index and canonical order. It rejects missing witnesses, changed reciprocal indexes, invented scores and inconsistent source states. The unchanged canonical publication cap is 20,000 UTF-8 bytes. Inputs beyond the 8-by-8 domain are rejected rather than truncated.

## Legacy boundary and qualification

All original handler, schema, types, metadata, index and regression files remain preserved. The imported live handler uses charge-list counts, distinct disputed-charge references and dispute-row counts in different calculations; labels reference joins as Radar coverage; emits fixed monitoring thresholds and rule-tuning guidance; and describes warnings as prior without comparing the corresponding timestamps. Those claims and the legacy MCP name remain outside this offline qualification.

The new provider suite covers exact associations, missing/unknown references, incomplete/empty/unavailable sources, duplicate row rejection, repeated charge references, independent chronology, future observations, independent metadata, full unscored retention, tampered findings and bounded dense, sparse and mixed cases with maximum aliases. The boundary coverage also includes dense evidence with incomplete sources and long capture-relative offsets. Complete MCP discovery/invocation, production registration and final installation qualification remain separate runtime gates.

Byte receipts measure the specified fixtures and complete unscored outer record; they are not exhaustive mathematical maxima, token savings, latency or model-utility results. Provider-call absence is established by source review only, not instrumented network tracing. The analyzer imports only strict schemas and shared offline reporting primitives. It does not make provider calls, read files, load credentials, persist observations, send payments, alter rules or perform remediation. The shared runtime supplies its existing admission, timeout and cooperative cancellation behavior; no live-request cancellation guarantee is added here.
