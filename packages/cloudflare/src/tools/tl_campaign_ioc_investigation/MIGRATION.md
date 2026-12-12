# Campaign indicator / issue references — offline migration contract v1

Candidate implementation of the approved v1 contract, frozen before code at SHA-256 `e1e8ca05733374b14bbb29be2802c16f2c6e6d3f86b6e5a79355dfffc895c98a`. Base: `e69c8946ef7f0b7e2bc69723da71470ffd1435c2`. Existing live handlers remain preserved and unqualified. Runtime exposure requires its separate qualification and installation gates.

## Operator question and boundary

Which supplied indicator rows explicitly reference the selected dataset/event pair, and which of those rows have literal typed references in the supplied account issue observations? This is a bounded reference-association review. It does not establish compromise, ownership, exposure, campaign attribution, provider availability, urgency or a reason to block anything. It makes no requests, scans, credential accesses, persistence, mutations or automatic recommendations.

The caller supplies non-sensitive, consistently normalized aliases. Domain and address aliases are different kinds; no URL parsing, DNS lookup, case folding, IP normalization or hostname matching occurs. The tool preserves every accepted observation, including unmatched indicators/issues and wrong-scope metadata. It cannot attest authorization, anonymization, provenance or completeness.

Public surface:

- MCP name / `TOOL`: `cf_campaign_indicator_issue_snapshot`.
- Export: `@hugr/cloudflare/campaign-indicator-issue-snapshot`.
- Symbols: `CampaignIndicatorIssueInput`, `CampaignIndicatorIssueFindings`, `assessCampaignIndicatorIssue`, `TOOL`.
- New implementation/test files: `packages/cloudflare/src/tools/tl_campaign_ioc_investigation/snapshot.ts` and `snapshot.test.ts`; migration: `MIGRATION.md` in that directory.
- Evidence path: `evidence/cloudflare/campaign_indicator_issue_snapshot.md`.
- Basis literal: `supplied_campaign_indicator_issue_references`.

## Grounding and deliberate projection

The preserved legacy `types.ts` / `synthesize.ts` combine campaign membership, indicator values and issue hostname/IP observations, but the historical exposure score divides issue count by indicator count and can overstate an association. This contract counts indicator rows with an observed reference, preserving both join directions.

Cloudflare's current indicator documentation represents related events with `datasetId` and `eventId`, and exposes separately capped related-event results. Therefore the input preserves that pair and explicit per-indicator reference completeness. A collection advertised as complete cannot make a partial related-event list complete. Official source, checked during specification: <https://developers.cloudflare.com/api/resources/cloudforce_one/subresources/threat_events/subresources/indicators/>. The old standalone event endpoint is documented as legacy/deprecated: <https://developers.cloudflare.com/api/resources/cloudforce_one/subresources/threat_events/>. This is a normalized caller projection, not a raw API response schema or qualification of the legacy collector.

## Strict input

All objects are strict; all listed fields are required. No defaults, coercion, trimming or extra keys. `Alias` is shared `observationId`: 1–48 ASCII letters/digits/underscore/hyphen. `Time` is shared `epochSeconds`: integer 1 through 4,102,444,800. A nullable value means unknown unless an explicit state says otherwise. `State` is `complete | partial | unavailable`.

```text
Input {
  scopeAlias: Alias,
  accountAlias: Alias,
  datasetAlias: Alias,
  eventAlias: Alias,
  capturedAt: Time,
  basis: "supplied_campaign_indicator_issue_references",
  indicators: {
    state: State,
    accountAlias: Alias | null,
    records: Indicator[0..8]
  },
  issues: {
    state: State,
    accountAlias: Alias | null,
    records: Issue[0..8]
  }
}
Indicator {
  alias: Alias,
  kind: "domain" | "address" | "other" | "unknown",
  valueAlias: Alias | null,
  eventReferences: {
    state: State,
    records: { datasetAlias: Alias, eventAlias: Alias }[0..4]
  },
  updatedAt: Time | null
}
Reference {
  state: "present" | "confirmed_absent" | "unknown",
  alias: Alias | null
}
Issue {
  alias: Alias,
  domainReference: Reference,
  addressReference: Reference,
  severity: "critical" | "high" | "medium" | "low" | "other" | "unknown",
  resolution: "open" | "resolved" | "other" | "unknown",
  observedAt: Time | null
}
```

Invariants: each collection's record aliases are unique. Reference dataset/event tuples within an indicator are unique. `unavailable` collections have null account identity and no rows; `unavailable` event-reference lists have no records. `present` typed references require a non-null alias; `confirmed_absent` and `unknown` require a null alias. Other combinations reject before analysis. Unknown kind may retain a supplied value alias. Two distinct indicator aliases may carry the same typed value; they remain distinct observations and separate score units.

`complete` describes only the caller's declared selection. `confirmed_absent` means the supplied issue explicitly has no reference of that type; null by itself never supplies that fact.

## Canonical findings shape and order

The findings retain the six context fields verbatim and in input declaration order. Their `indicators` and `issues` retain their input fields; both append `scopeIdentity: matched | mismatch | unknown`. For a collection, identity is `unknown` if its account alias is null, otherwise `matched` if equal to focal `accountAlias`, else `mismatch`.

Indicator records are sorted lexicographically by alias using shared `compare`. Each event-reference list is sorted by dataset alias then event alias. Issue records are sorted by alias. All derived index arrays are ascending, unique, zero-based indexes into these canonical arrays; each index is 0–7. No sorting depends on severity or calculated result.

Each Indicator appends, in this order:

```text
updatedAgeSeconds: integer | null,
campaignMembership: "referenced" | "not_referenced" | "unknown",
campaignReason: "explicit_reference" | "complete_without_reference" |
                "references_partial" | "references_unavailable",
matchingIssueIndexes: index[0..8],
unresolvedIssueIndexes: index[0..8],
association: "matched" | "unmatched" | "unknown" | "not_in_campaign",
reason: one of the precedence labels below
```

Each Issue appends, in this order:

```text
observedAgeSeconds: integer | null,
matchingIndicatorIndexes: index[0..8],
unresolvedIndicatorIndexes: index[0..8]
```

Every age is `capturedAt - supplied timestamp`, or null when its timestamp is null. Signed future offsets are preserved without exclusion or clamping. Ages are context and never decide a join.

### Campaign membership

Evaluate only the supplied per-indicator references, independently of collection scope. An exact focal `(datasetAlias,eventAlias)` is `referenced / explicit_reference`, even if the reference list is partial. Otherwise a complete list is `not_referenced / complete_without_reference`; an unavailable list is `unknown / references_unavailable`; a partial list is `unknown / references_partial`. A matching event alias in another dataset is not an exact match. These raw membership findings survive a wrong-account collection.

### Complete raw indicator/issue pair domain

There are `N × M` pairs, at most 64. Their relation is derived independently of source scope and campaign membership, so useful raw context survives an unscored result.

1. For `kind=domain`, select the issue's `domainReference`; for `kind=address`, select `addressReference`. For `other` or `unknown`, the relation is unknown.
2. A selected reference with `state=confirmed_absent` makes the relation false, even if indicator `valueAlias` is unknown.
3. With a present reference and known indicator value, exact alias equality makes true and literal inequality makes false.
4. Every remaining combination is unknown.

For each indicator, true pairs are `matchingIssueIndexes`, unknown pairs are `unresolvedIssueIndexes`; false pairs are their complement within all supplied issue indexes. Reverse issue arrays contain the exact transposed true/unknown relation. These arrays are raw literal relationships, not scoped exposure claims.

### Primary association precedence

For each indicator, select the first applicable row below. This table completely determines `association` and `reason`.

| Condition | association | reason |
| --- | --- | --- |
| Indicator collection account mismatches | unknown | indicator_scope_mismatch |
| Indicator collection account unknown | unknown | indicator_scope_unknown |
| Raw campaign membership is not_referenced | not_in_campaign | outside_selected_campaign |
| Raw campaign membership is unknown | unknown | campaign_membership_unknown |
| Kind is other | unknown | unsupported_indicator_kind |
| Kind is unknown | unknown | indicator_kind_unknown |
| Issue collection unavailable | unknown | issue_source_unavailable |
| Issue collection account mismatches | unknown | issue_scope_mismatch |
| Issue collection account unknown | unknown | issue_scope_unknown |
| At least one raw true pair | matched | literal_reference |
| At least one raw unknown pair | unknown | unresolved_issue_references |
| Issue collection partial | unknown | partial_without_reference |
| Otherwise: issue collection complete and all pairs false | unmatched | complete_without_reference |

A positive literal witness remains usable under partial selection. A negative association requires a complete issue selection and no unresolved pair. Complete empty issues can establish no supplied issue reference, even when the indicator value is unknown; that unknown value still degrades contextual quality. Negative membership in a complete event-reference list does not establish absence of a campaign from any external source.

### Summary and metrics

Append `summary` with these fields in this exact order:

```text
indicators, campaignReferencedIndicators, campaignUnreferencedIndicators,
campaignUnknownIndicators, matchedIndicators, unmatchedIndicators,
unresolvedIndicators, excludedIndicators, issues, rawMatchingPairs,
rawUnresolvedPairs, rawNonmatchingPairs, issuesWithLiteralMatches,
severityCounts: {critical, high, medium, low, other, unknown},
resolutionCounts: {open, resolved, other, unknown}
```

Counts follow their exact raw-membership, association or enum labels. `excludedIndicators` counts primary `not_in_campaign`; it can differ from raw `campaignUnreferencedIndicators` when scope blocks primary classification. `rawMatchingPairs` and `rawUnresolvedPairs` sum the forward index lengths; `rawNonmatchingPairs=N*M-those two`. `issuesWithLiteralMatches` counts issues with a nonempty reverse true array. Severity/resolution counts count all supplied issues, independently of scope and joining.

Append `matchingIndicatorSharePercent`, `associationCoverage`, then `dataQuality`.

- `D=matchedIndicators+unmatchedIndicators`.
- `P=campaignReferencedIndicators+campaignUnknownIndicators` (potentially selected supplied indicator rows).
- Share is shared `pct(matchedIndicators,D)` if `D>0`, otherwise null.
- Coverage is `D/P` without rounding if `P>0`, otherwise null. Raw definitely nonmember rows are outside this coverage denominator, including when their collection has a scope error.
- The score is a descriptive row-weighted literal-reference share. It is neither an exposure percentage nor a risk or probability score.

## Data quality, reporting and validation

`dataQuality=unavailable` exactly when both input collections are unavailable. Otherwise it is partial if either collection is not complete; either collection scope is not matched; any indicator has a non-complete event-reference list, unknown campaign membership, other/unknown kind, null value or null updatedAt; any issue has an unknown typed reference, unknown severity/resolution or null observedAt; or any primary association is unknown. Otherwise it is complete. Known `other` issue labels and known future timestamps are retained without independently degrading quality. A complete score coverage can coexist with partial contextual quality.

Return `{kind:"not_scored",reason:"insufficient_evidence",findings}` exactly when share is null. No accepted row or metadata is removed from unscored findings. Otherwise use the shared snapshot envelope, score=share, confidence=associationCoverage. Verdict is `partial_campaign_indicator_associations` when quality is not complete, else `observed_campaign_indicator_associations`. Scope includes focal account/dataset/event, capturedAt and supplied-observation source text. No affected resources, monetary cost, onset or live effectiveness is asserted; use shared snapshot defaults and empty affected/next_actions. Sources separately describe supplied indicators and supplied issues; source gaps follow each source's incomplete/identity/unknown metadata conditions above. The optional overall degraded record has confidence penalty `1-confidence` and describes contextual/selection gaps.

Source status formulas are explicit. `indicatorGap` is collection state not complete, collection scope not matched, or any indicator with non-complete reference state, unknown raw membership, unsupported/unknown kind, null value or null updatedAt. `issueGap` is collection state not complete, collection scope not matched, or any issue with unknown typed-reference state, unknown severity/resolution or null observedAt. The two envelope sources are degraded iff their respective gap is true, otherwise ok; record counts are N and M. Overall quality additionally preserves any unresolved primary association as partial.

The strict findings schema reconstructs the complete strict input from its raw fields and recomputes every derived field, order, offset, index, reverse witness, count, metric and quality. It rejects any mismatch, additional field, altered relationship or stripped observation. Shared protocol helpers stay unchanged.

Canonical scored envelope and complete unscored outer record must each fit the unchanged 20,000 UTF-8 byte boundary, including maximal 48-character aliases, 8 indicators, 4 event tuples each and 8 issues. No truncation or evidence deletion is permitted. Record dense, degraded dense, sparse, mixed and unscored sizes; marker `HUGR_CAMPAIGN_INDICATOR_ISSUE_BOUND` includes `tool`, `indicators:8`, `eventReferencesPerIndicator:4`, `issues:8`, `pairDomain:64`, `aliasLength:48`, `inputBytes`, all five report byte counts, `providerCalls:0`, `providerCallBasis:"source_review_only"`. Duplicated MCP text/structured transport is measured separately by root.

## Required meaningful tests

Mixed exact/mismatched dataset-event references; partial positive membership; omitted membership in partial/unavailable/complete lists; complete empty lists; account mismatch versus unknown; all primary precedence branches; domain/address kind separation; literal inequality; absent typed reference deciding false with unknown indicator value; unknown reference preventing a negative; positive witness under partial issue selection; complete empty issues; duplicate aliases/tuples and incompatible states rejected; same typed value in distinct indicator rows preserved; all raw reciprocal indexes and complementary negatives; future/missing times; unknown/other labels; zero denominator/full unscored observations; independent severity/resolution context; permutation invariance; strict findings tampering; input non-reflection; full boundary cases. Add no live collector or legacy mutation.


## Implementation validation receipt

The first implementation validation completed successfully in the isolated
`qualification/intel46` worktree. No provider test or analyzer execution preceded
these gates, and no repeat was needed to extract measurements or repair failures.
The external batch46 expected findings and runtime drafts were not consulted.

- `corepack pnpm --filter @hugr/cloudflare typecheck`: exit 0.
- `corepack pnpm --filter @hugr/cloudflare test --reporter=verbose`: exit 0;
  **501 tests passed in 32 files**, including **40** tests in this new
  snapshot test file. The unchanged provider baseline was 411 tests in 30 files;
  both new snapshots together contribute 90 tests across two files.
- Full typecheck log: `/workspace/scratch/fc043a014cd4/batch46-intel-typecheck.log`,
  SHA-256 `92f9aaf8a257f74414585b1648dafb10e2c5212a03cdb43033ef5bb1fe09329b`.
- Full verbose provider log: `/workspace/scratch/fc043a014cd4/batch46-intel-provider-suite.log`,
  SHA-256 `10f3aff12d512d3a8e92147b57279a0bdc0d63b5f097599320e204b779d63d79`.

The first provider run emitted this measurement before its assertions:

```json
{
  "marker": "HUGR_CAMPAIGN_INDICATOR_ISSUE_BOUND",
  "tool": "cf_campaign_indicator_issue_snapshot",
  "indicators": 8,
  "eventReferencesPerIndicator": 4,
  "issues": 8,
  "pairDomain": 64,
  "aliasLength": 48,
  "inputBytes": 8968,
  "denseBytes": 15696,
  "degradedDenseBytes": 15984,
  "sparseBytes": 15540,
  "mixedBytes": 15786,
  "unscoredBytes": 12429,
  "providerCalls": 0,
  "providerCallBasis": "source_review_only"
}
```

The values measure UTF-8 canonical JSON for the contract's maximal dense,
degraded, sparse, mixed, and unscored cases. They remain below the 20,000-byte
publication limit while preserving every observation and derived relationship.
`providerCalls: 0` is a source-review statement: these modules import schemas and
pure report helpers only; it is not an instrumented network trace. No live calls,
credential access, scan requests, payloads, target probing, actions, or automated
remediation are part of either module.

The 15 pre-existing files belonging to these two legacy tools were checked against
the pre-implementation blob and SHA-256 inventory and remained byte-for-byte intact.
No dependency, lockfile, workflow, runtime, catalog, or shared protocol file changed.
Qualification and runtime exposure remain separate gates.
