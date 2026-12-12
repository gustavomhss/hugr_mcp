# Account actor-reference snapshot — migration contract v1

Root approved and froze contract v1 before implementation. Contract SHA-256: `ff52bd583205eaf9c8eb4b5208ea58c8509ecadad4ca1829585ac1d98a9fe6eb`. This file specifies the new bounded offline implementation; runtime registration, CI and final qualification remain separate gates.

## Identity, purpose and preserved scope

- Existing catalog ID: `cloudflare/account_security_investigation`.
- MCP name / exported `TOOL`: `cf_account_actor_reference_snapshot`.
- Package subpath: `@hugr/cloudflare/account-actor-reference-snapshot`.
- Module: `packages/cloudflare/src/tools/tl_account_security_investigation/snapshot.ts`.
- Exports: `AccountActorReferenceInput`, `AccountActorReferenceFindings`, `assessAccountActorReference`, `TOOL`.
- Operator question: which explicit actor aliases on supplied audit rows occur in the supplied member or token inventory for the same account, and what independent action, time, status and configured-2FA observations accompany those references?

This is a composite of audit observations, member observations and token observations. Actor-kind labels and aliases are explicitly caller-normalized observations; the implementation does not infer that a Cloudflare actor ID, member ID, user ID, token ID, email or token prefix are interchangeable. It does not match names or prefixes. Multiple exact inventory matches mean observed reference presence, not uniquely authenticated attribution. Audit source timing is descriptive and independent of the reference comparison.

Preserve all six existing legacy files. Add only `snapshot.ts`, `snapshot.test.ts`, `MIGRATION.md` and the package export. No live collector, provider client, credential access, actual token values, emails, addresses, probes, threat ranking, compromise judgment, permission analysis or remediation. No network or filesystem effects. Inputs are caller-supplied non-sensitive aliases; syntax does not establish anonymization, authorization or provenance. The contract is defined by these normalized inputs, not by an asserted upstream API response schema.

## Primitive definitions

Reuse `observationId`, `epochSeconds`, `sourceState`, `compare`, `pct`, `snapshotReport` and `SnapshotReport` from the existing shared snapshot module.

- `Alias`: ASCII `[a-zA-Z0-9_-]`, length 1–48, case-sensitive; no trimming/coercion.
- `Time`: integer epoch seconds, 1–4,102,444,800 inclusive.
- `State`: `complete | partial | unavailable`.
- Nullable fields are required keys: `null` means unknown, not false, zero, absent or an empty string.
- Every object is strict; all array limits and duplicate checks are enforced at input and reconstructed findings validation.
- Sort strings with the existing binary `compare`, not locale comparison.

## Exact input schema

All keys below are required; array order is arbitrary at input.

```ts
type AccountActorReferenceInput = {
  scopeAlias: Alias;
  accountAlias: Alias;
  capturedAt: Time;
  basis: "supplied_account_actor_references";
  windowStart: Time;
  windowEnd: Time; // windowStart <= windowEnd; closed interval
  audit: {
    state: State;
    accountAlias: Alias | null;
    observedAt: Time | null;
    records: Array<{
      alias: Alias;
      actorKind: "member" | "token" | "other" | "unknown";
      actorAlias: Alias | null;
      occurredAt: Time | null;
      actionAlias: Alias | null;
      actionResult: "success" | "failure" | "other" | "unknown";
    }>; // 0..8, unique record alias
  };
  members: {
    state: State;
    accountAlias: Alias | null;
    observedAt: Time | null;
    records: Array<{
      alias: Alias; // observation/member row key, not the actor join key
      actorAlias: Alias | null;
      status: "accepted" | "pending" | "other" | "unknown";
      twoFactorEnabled: boolean | null;
    }>; // 0..8, unique record alias
  };
  tokens: {
    state: State;
    accountAlias: Alias | null;
    observedAt: Time | null;
    records: Array<{
      alias: Alias; // observation/token row key, not the actor join key
      actorAlias: Alias | null;
      status: "active" | "disabled" | "expired" | "other" | "unknown";
    }>; // 0..8, unique record alias
  };
};
```

For each unavailable collection require `accountAlias === null`, `observedAt === null` and an empty records array. Complete/partial collections may be empty and may have unknown scope or timestamps; these remain gaps rather than becoming fabricated values. Record aliases are unique only inside their own collection. Repeated nonnull `actorAlias` values are valid and retained. Alias equality across member and token namespaces is not itself a join: `actorKind` selects the namespace. No unknown actor kind is inferred from a supplied alias.

`capturedAt` is snapshot context, not a cutoff. Known timestamps after capture or outside the supplied window are valid observations. `windowStart === windowEnd` is valid; reversed windows are rejected. The caller declares selection completeness. Even a complete supplied inventory is not independently attested account-wide coverage.

## Canonical findings schema

Retain the four root context keys (`scopeAlias`, `accountAlias`, `capturedAt`, `basis`) and both window keys exactly. Sort each collection's records by `alias`. Indices are zero-based into those separately canonical arrays.

Each collection retains `state`, `accountAlias`, `observedAt`, all accepted row fields, and adds:

- `scopeIdentity: matched | mismatch | unknown`: null account -> unknown; exact focal account -> matched; otherwise mismatch. This is independent of selection state.
- `captureOffsetSeconds: integer | null`: `capturedAt - observedAt`; preserve signed values.

Each audit row additionally has:

```ts
{
  captureOffsetSeconds: number | null; // capturedAt - occurredAt
  windowMembership: "inside" | "outside" | "unknown";
  rawMemberIndexes: number[]; // 0..8, each 0..7
  rawTokenIndexes: number[]; // 0..8, each 0..7
  reference: "present" | "not_observed" | "unknown" | "not_applicable";
  reason:
    | "other_actor_kind"
    | "audit_scope_mismatch" | "audit_scope_unknown"
    | "actor_kind_unknown" | "inventory_unavailable"
    | "inventory_scope_mismatch" | "inventory_scope_unknown"
    | "actor_alias_unknown" | "matching_actor_alias"
    | "inventory_actor_alias_unknown" | "inventory_partial"
    | "complete_inventory_no_match";
}
```

Each member and token row additionally has `rawEventIndexes: number[]` (0..8, indices 0..7). Root additionally contains `unusedMemberIndexes` and `unusedTokenIndexes`, each listing inventory rows with an empty raw reciprocal index array.

Raw matches are computed independently of account identities, completeness, dates, action results, member/token status and configured 2FA. For an audit row with kind `member`, its nonnull actor alias is compared literally with every nonnull member actor alias; all equal rows enter `rawMemberIndexes`. Its token indexes are empty. Kind `token` works only with the token collection. Kinds `other` and `unknown`, and a null audit actor alias, yield empty raw match lists. Reciprocal arrays must contain every such raw match, in ascending canonical event-index order. All multiple witnesses survive. Nothing is selected arbitrarily as the first identity match.

`windowMembership` is unknown when `occurredAt` is null, inside for `windowStart <= occurredAt <= windowEnd`, outside otherwise. Time comparison and signed offsets are retained even for wrong-scope observations or unresolved references. Neither window membership nor action success filters the primary reference comparison.

### Exact primary precedence

For each canonical audit row evaluate these branches in order:

1. Kind `other`: `not_applicable / other_actor_kind`.
2. Audit collection scope mismatch: `unknown / audit_scope_mismatch`.
3. Audit collection scope unknown: `unknown / audit_scope_unknown`.
4. Kind `unknown`: `unknown / actor_kind_unknown`.
5. Choose members for kind member, tokens for kind token. Selected inventory unavailable: `unknown / inventory_unavailable`.
6. Selected inventory scope mismatch: `unknown / inventory_scope_mismatch`.
7. Selected inventory scope unknown: `unknown / inventory_scope_unknown`.
8. Audit actor alias null: `unknown / actor_alias_unknown`.
9. The selected raw match list is nonempty: `present / matching_actor_alias`.
10. Any selected inventory row has null actor alias: `unknown / inventory_actor_alias_unknown`.
11. Selected inventory state is partial: `unknown / inventory_partial`.
12. Otherwise: `not_observed / complete_inventory_no_match`.

A positive witness survives partial selection. A negative is only a bounded statement that a known alias has no match in the complete supplied, identity-matched inventory with all join keys known. It is not confirmed account absence or evidence that an audit actor is unauthorized. Unknown timestamps and metadata may degrade quality without preventing an exact reference comparison. Disabling/expiration/2FA states never establish that an observed actor reference is or is not present.

### Summary, exact fields

Root `summary` is a strict object with these integer fields, derived from canonical records:

- `auditEvents`, `memberRecords`, `tokenRecords`: array sizes, each 0..8.
- `presentReferences`, `notObservedReferences`, `unresolvedReferences`, `notApplicableEvents`: audit counts by reference; sum equals auditEvents.
- `insideWindowEvents`, `outsideWindowEvents`, `unknownTimeEvents`: audit counts by window membership; sum equals auditEvents.
- `successfulActions`, `failedActions`, `otherActions`, `unknownActions`: raw audit action-result counts; sum equals auditEvents.
- `memberAliasMatches`, `tokenAliasMatches`: sums of respective raw forward-list lengths; each 0..64, equal corresponding reciprocal sums.
- `referencedMemberRecords`, `referencedTokenRecords`: number of inventory rows with a nonempty raw reciprocal list; each 0..8.
- `twoFactorEnabledMembers`, `twoFactorDisabledMembers`, `unknownTwoFactorMembers`: raw true/false/null counts; sum equals memberRecords.
- `activeTokens`, `disabledTokens`, `expiredTokens`, `otherStatusTokens`, `unknownStatusTokens`: raw token-status counts; sum equals tokenRecords.

All per-record counts above have bound 8 unless the explicit pair bound is 64. Array contents, uniqueness, canonical ordering, reciprocal coverage, unused complements, count formulas, offsets, reasons, ratios and quality must be recomputed from reconstructed input by `AccountActorReferenceFindings`. No arbitrary derived value, removed record, fake count, reordering or coerced field can pass. Preserve shared schema behavior for harmless object-key order by parsing into canonical strict object schemas before equality comparison.

## Score, coverage, unscored and quality

Root findings append exactly:

- `presentReferenceSharePercent: number | null`: if `D = presentReferences + notObservedReferences` is positive, `pct(presentReferences,D)` (rounded to two decimals); else null.
- `referenceComparisonCoverage: number | null`: `D / auditEvents` when any audit rows were supplied, else null. Includes all supplied audit rows in the coverage denominator, including other actors, unknown kinds and wrong-scope rows. This is coverage of this specific reference comparison, not completeness or confidence in the entire investigation.
- `dataQuality: State`, defined below.

Return `kind: not_scored`, `reason: insufficient_evidence`, with the complete exact findings when D=0. An empty audit selection has null coverage; nonempty entirely unresolved/non-applicable audit rows have zero coverage. `not_applicable` is distinguishable from unresolved. No finite score is invented for absent comparable evidence. `0%` is a valid scored result when D>0 and no present reference exists.

For a source, its contextual gap is true if state is not complete, scopeIdentity is not matched, observedAt is null, or its corresponding row gaps occur:

- Audit row gap: occurredAt null, actionAlias null, actionResult unknown, actorKind unknown, or a member/token kind with null actorAlias. A known other kind does not itself create a gap.
- Member row gap: actorAlias null, status unknown, or twoFactorEnabled null.
- Token row gap: actorAlias null or status unknown.

`dataQuality` is unavailable only when all three source states are unavailable. Otherwise partial if any source gap or any unresolvedReference exists; otherwise complete. Empty complete collections with known matching scope and timestamp can be complete. Known future timestamps or raw other labels do not independently degrade quality. A partial unused token inventory still degrades contextual quality, although member references can remain comparable.

For scored output use `snapshotReport`. Decision score is the reference share, confidence is referenceComparisonCoverage, and decision counts equal summary. Verdict is `observed_account_actor_references` if dataQuality complete, otherwise `partial_account_actor_references`. Sources are `supplied_account_audit`, `supplied_account_members`, `supplied_account_tokens`, status degraded iff the corresponding source gap is true, records equal supplied array size. A single partial_data degraded record is present iff dataQuality is not complete, with confidence_penalty `1 - confidence`; zero is valid when comparisons are complete but context is partial. No onset, impact amount, affected resource claim, global risk, authentication conclusion or automatic next action.

## Bound and meaningful verification

Canonical scored envelope and complete unscored outer object must each fit the unchanged 20,000 UTF-8-byte publication cap. No truncation or deleted evidence. Test max 8+8+8 rows, 48-character aliases and signed timestamp extremes; dense repeated actor aliases with all reciprocal witnesses; sparse known unequal aliases; mixed unknown aliases/scope/metadata; full-coverage degraded context and nonempty unscored evidence. Measure original full-suite outputs with `HUGR_ACCOUNT_ACTOR_REFERENCE_BOUND`, including tool, audits=8, members=8, tokens=8, memberPairDomain=64, tokenPairDomain=64, aliasLength=48, inputBytes, denseBytes, degradedDenseBytes, sparseBytes, mixedBytes, unscoredBytes, providerCalls=0 and providerCallBasis=source_review_only.

Meaningful semantic cases cover namespace separation, case sensitivity, duplicate actor aliases preserving all witnesses, duplicate row-alias rejection, scoped positive and bounded negative, partial positive, partial no-match, unknown join keys preventing negatives, mismatched versus unknown collection identities, unavailable invariants, exact precedence collisions, other/unknown actor kinds, independence of status/2FA/action/time, equal interval endpoints, future timestamps, canonical input permutation, missing-vs-false metadata, schema tampering, full unscored parity, max valid input and max+1 rejection. Runtime official-client tests cover both text modes, full scored/unscored findings, invalid-input non-echo, byte bound and eventual production discovery/invocation while retaining legacy-name rejection.

This contract makes no upstream API version or field-semantics claim. Its provenance is the preserved legacy composite's supplied audit/member/token observation families, not a claim of live qualification.


## Local implementation handoff evidence

The first actual `corepack pnpm --filter @hugr/cloudflare typecheck` execution passed. The first full Cloudflare suite, run with `--reporter=verbose`, passed **475 tests / 32 files**, including **32** tests in this module and 64 new tests across the two-module isolated worktree. No failed attempt or extraction rerun occurred. These local results do not certify later MCP registration, CI, or merge.

Implementation SHA-256: `ba5766f433b029b10e3f0dd5622c7efd84eeb087133a3fdaf46384adf75f9a7e`. Test SHA-256: `51adfbaf1c44ff580cc99d74ce7bd0b5614798b1b7ff2a527f2587a373c18e47`. Typecheck log SHA-256: `f7e65a88f22f5b0ca4177c582e886f3965495f4f81b7aa5b446b52ec924d6fb4`. Full suite log SHA-256: `7277699a358573b64b910589888df507c4d65ad81d08221cf2ae3b38f79dbcad`.

The measurement was emitted by that original full suite; provider-call absence is a source-review statement, not live network instrumentation.

```json
{
  "tool": "cf_account_actor_reference_snapshot",
  "audits": 8,
  "members": 8,
  "tokens": 8,
  "memberPairDomain": 64,
  "tokenPairDomain": 64,
  "aliasLength": 48,
  "inputBytes": 5111,
  "denseBytes": 11734,
  "degradedDenseBytes": 12048,
  "sparseBytes": 11599,
  "mixedBytes": 11871,
  "unscoredBytes": 8006,
  "providerCalls": 0,
  "providerCallBasis": "source_review_only"
}
```
