# Identity provider/application reference snapshot

Existing inventory ID: `cloudflare/identity_incident_triage`. The legacy `cf_identity_incident_triage` handler is preserved and remains unqualified. The candidate `cf_identity_provider_application_snapshot` analyzes supplied observations locally. It does not collect Cloudflare data or diagnose the legacy handler's SSO, token or SCIM incidents.

## Operator question

Which explicitly supplied provider references in these Access applications resolve to identity-matched provider lookups? Which have explicit confirmed absence, and which remain unresolved? Provider type and SCIM configuration remain independent context.

This uses the legacy application's `allowed_idps` relationship. It does not infer a provider reference from an authentication log's connection label. Empty lists do not establish authentication defaults. Known SCIM flags do not establish provisioning delivery, user access, authentication outcomes or identity-service health.

## Inputs and scope

`IdentityProviderApplicationInput` is strict and requires a scope alias, focal account alias, supplied capture epoch and the literal basis `supplied_identity_provider_application_references`.

- Up to eight application rows, each with a unique alias and up to four unique explicit provider-reference aliases.
- An independently supplied application collection account alias, nullable when unknown.
- Up to eight provider point lookups keyed by an exact requested account/provider tuple. Other requested accounts and unused lookups are retained.
- Each point lookup has a `found`, `confirmed_absent` or `unknown` outcome; independent returned account/provider identities; a nullable provider-type alias; SCIM configuration `present`, `confirmed_absent` or `unknown`; and independently nullable enabled/remote-IdP-initiated flags.
- Both collections and each reference list carry `complete`, `partial` or `unavailable` selection state. Caller-declared completeness does not prove complete account coverage or verified pagination.

Every object rejects undeclared fields. Aliases use the existing 1–48-character restricted ASCII syntax. Non-sensitive normalization is the caller's responsibility; syntax alone does not establish anonymization, authorization or provenance. Epochs use the shared bounded integer schema. No credentials, token values, email addresses, user records, raw expressions or arbitrary payload fields are part of this contract.

An unavailable application collection cannot assert an account or rows. An unavailable provider collection cannot contain lookups. An unavailable reference list must be empty. Partial and complete lists may also be empty and remain distinct. Non-found lookups cannot assert returned identities or provider metadata. An unknown or absent SCIM configuration cannot assert boolean flags; neither state silently becomes false.

## Exact selection and resolution

Applications are sorted by alias, each reference list by alias, and lookups by requested account then provider using the shared ASCII comparator. Every derived index names these canonical arrays.

Each reference selects the focal `(accountAlias, providerAlias)` requested tuple. A lookup for another requested account cannot satisfy it. The selected lookup index and reciprocal `{applicationIndex, referenceIndex}` witness remain visible even when application scope blocks attribution. Unused lookups are explicit; no row is discarded.

Reference resolution uses this precedence:

| Condition | Resolution | Reason |
| --- | --- | --- |
| Application collection account differs | unknown | `application_scope_mismatch` |
| Application collection account is unknown | unknown | `application_scope_unknown` |
| Focal requested tuple is omitted | unknown | `lookup_not_supplied` |
| Lookup outcome is unknown | unknown | `lookup_outcome_unknown` |
| Lookup explicitly confirms absence | confirmed_absent | `lookup_confirmed_absent` |
| Returned account differs | unknown | `returned_account_mismatch` |
| Returned provider differs | unknown | `returned_provider_mismatch` |
| Returned account is unknown | unknown | `returned_account_unknown` |
| Returned provider is unknown | unknown | `returned_provider_unknown` |
| Both returned identities match | present | `identity_matched` |

Known identity mismatches precede unknown identities. Both returned identity labels are also retained independently, against that lookup's own requested tuple; non-found outcomes use `not_returned`. A known point observation remains usable under a partial collection or partial reference list because its claim concerns only that supplied relationship. A complete collection never turns an omitted point lookup into confirmed absence.

## Findings, score and unknown evidence

`IdentityProviderApplicationFindings` retains every accepted observation, canonical forward/reverse witness, unused lookup, per-application count and aggregate count. Its validator reconstructs the full strict input and recomputes every derived field, including order, identities, reasons, references, ratios and quality.

The descriptive score is `present / (present + confirmed_absent)` supplied references, as a percentage rounded to two decimals. Repeated references in different applications count as separate relationships; the share is not a distinct-provider inventory fraction. Numerical coverage is the unrounded number of determinate references divided by all supplied references. It is not calibrated certainty or source completeness.

With no determinate reference, the analyzer returns complete typed `not_scored` findings. A nonempty unresolved population has zero coverage and a null share. No supplied references has null coverage and a null share. Independent context, empty complete lists and known SCIM flags cannot create a score denominator.

Quality is unavailable only when both top-level sources are unavailable. Otherwise incomplete selections, unmatched application scope, unresolved references, an unknown lookup outcome, or unknown/mismatched found-lookup metadata make it partial. A found lookup's absent SCIM configuration is complete metadata, with both flags still null. An unused unknown point observation also makes quality partial; this prospective contract-v2 amendment changes no resolution, score or numerical coverage. Full reference coverage can therefore coexist with degraded context.

Aggregate SCIM enabled/disabled counters describe raw found-lookup rows, including unused or wrong-scope observations. They do not attribute those flags to the focal application or resolve a relationship.

## Publication and execution boundary

Exports are `TOOL`, `IdentityProviderApplicationInput`, `IdentityProviderApplicationFindings` and `assessIdentityProviderApplication`. The package subpath is `@hugr/cloudflare/identity-provider-application-snapshot`. The analyzer uses the existing shared `snapshotReport` and `SnapshotReport` contract. Root-owned runtime integration must publish successful `hugr/1` and full `hugr/unscored/1` evidence through the existing reviewed boundary.

The canonical 20,000-byte payload cap remains unchanged; accepted evidence is never trimmed to fit. The complete MCP transport can contain duplicate text and structured copies and may be larger. Input bounds and maximum-size regression fixtures are separate from that transport size.

The implementation performs no provider calls, credential access, filesystem reads, probes, expressions, persistence, mutations or remediation. Its envelope makes no onset, causal, cost, user-impact, actual-permission, login, token-validity or SCIM-delivery claim, and adds no executable action. Capture time is supplied context; report generation time is injectable for deterministic tests.

## Qualification evidence

Provider tests include complete handwritten scored and unscored expectations, scoped tuple selection, identity precedence, partial positives and explicit negatives, omitted versus absent point lookups, reciprocal and unused witnesses, empty versus unavailable selections, independent SCIM true/false/null values, the unused-unknown quality amendment, strict input bounds, canonical ordering and rejection of mutated derived findings. Maximum 8-application × 4-reference / 8-lookup fixtures retain all accepted evidence.

The original six legacy files remain unmodified. This provider candidate does not change the runtime registry, canonical catalog, shared protocol, dependencies or CI workflows. Isolated MCP compatibility, independent review, final registration and clean production installation remain separate gates owned by the integrating batch.

### Local provider receipt

The first actual executions on base `97b8c3c60ff82a119a3c04beba117193e647bbc0` passed with pinned `corepack pnpm` 10.32.1:

- Provider typecheck: exit 0. Log SHA-256 `6a4ad927bf3b99171a3eb0ed4e521dce8139d5059ee411f32a44f9500955c35f`.
- Full Cloudflare provider suite: **374 tests in 29 files**, all passed, including **38 new snapshot cases**. The first run used verbose reporting and captured the boundary marker directly. Log SHA-256 `c738c4a92a76847625aa4282a8c1b5e1b16b079a6de575bd6c97b52b13484eb0`.
- The six legacy module files remain byte-identical to the base. The approved contract-v2 SHA-256 is `1c2eded41d9486241aed0c8b09540f0b194472add154cdced46fea97d4d2bf48`; the prospective amendment only adds degradation for any unknown point outcome, including unused lookups.

At the maximum 8 applications × 4 references / 8 lookups, with every alias 48 characters, the input measured **6,614 bytes**. Canonical envelopes measured **18,034 bytes** for dense complete observations, **18,376** for declared partial selections and **18,441** for a mixed known/unknown case. Complete unscored outer records measured **13,218 bytes** for unrelated requested tuples and **14,679** for a blocked application collection identity. All observations and reciprocal witnesses remain present. These are UTF-8 JSON byte counts, not token counts or compression claims. The zero-provider-call statement comes from source review, not network tracing.

This local receipt covers only the isolated provider candidate. It does not claim later MCP compatibility, shared-manifest integration, Foundation CI, production registration, standalone installation or merge.
