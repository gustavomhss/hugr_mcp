# JWT configuration inventory — bounded offline contract

The imported catalog ID is `supabase/jwt_rotation_scope`. Its offline candidate is `supabase_jwt_configuration_inventory_snapshot`, exported through `@hugr/supabase/jwt-configuration-inventory-snapshot`. The public analyzer/schema API is `assessJwtConfigurationInventory`, `JwtConfigurationInventoryInput` and `JwtConfigurationInventoryFindings`.

## Operator question

Among the supplied function observations, which explicitly report JWT verification enabled, and what separate PostgREST configuration-presence and secret-name classification evidence is available for review?

The answer preserves three independent families of observations. A function's flag, a PostgREST presence flag and a matching secret-name rule do not establish the same fact. They are never joined into an inferred signing-key dependency graph or rotation-impact count.

## Original implementation and scope change

The preserved live handler fetches PostgREST configuration and functions as required sources, with secrets as optional enrichment. It selects functions whose `verify_jwt` value is exactly true, selects secrets by a case-insensitive name substring, and formats configuration and selected records. Its context and hints infer rotation blast radius, authentication failures, redeployment and configuration-reload requirements from those observations. Those inferences are not established by the fetched fields alone and are outside this qualification.

The legacy masking helper returns a secret unchanged when its length is at most four; for longer values it retains the suffix. The offline contract accepts neither secret values nor suffixes, and it has no material to mask. The imported handler, schema, metadata, types, index and original tests are unchanged and remain unqualified. This snapshot does not expose that live handler or repair its provider collection path.

The existing Supabase snapshots cover charge, utilization, recovery windows, projected budgets, migration sequences, storage reconciliation and repeated build sizes. This candidate adds a distinct inventory of JWT-related configuration observations. It does not measure authentication behavior or duplicate a deployment/readiness gate.

## Strict input and bounds

The input requires `scopeAlias`, `capturedAt` and the fixed basis `supplied_jwt_configuration_inventory`. Capture time is an integer epoch from 1 through 4,102,444,800. It scopes the observations; no expiry, freshness or rotation chronology is inferred from it.

| Family | Required observations |
| --- | --- |
| `postgrest` | Source `state`; nullable boolean `legacySecretConfigured`; `signingKeyReference` equal to `present`, `absent` or `unknown`. |
| `functions` | Source `state`; zero through 24 records containing `alias` and nullable boolean `verifyJwt`. |
| `secrets` | Source `state`; `nameRuleAlias`; zero through 24 records containing `alias` and nullable boolean `nameMatchesRule`. |

All source states are `complete`, `partial` or `unavailable`. An unavailable function or secret collection must contain no records. Unavailable PostgREST configuration must have `legacySecretConfigured: null` and `signingKeyReference: "unknown"`; a false/absent flag would still be a known observation and is rejected in that state. The secret name-rule alias is caller-owned selection context and remains required even when the source is unavailable.

PostgREST flags are independent. Both legacy-secret configuration and a signing-key reference may be reported present, both may be absent, or either may be unknown. The analyzer does not impose an unverified exclusivity rule or infer the actual verification mechanism.

Each collection has unique aliases within its own namespace. A function and a secret can use the same alias without being joined or deduplicated across families. All aliases are 1–48 ASCII letters, digits, underscores or hyphens. Empty aliases, whitespace, dotted tokens, raw email syntax, excess cardinality, duplicate aliases, unsupported fields, omitted flags and nonboolean flag values are rejected. Null is an explicit unknown; omission is malformed input.

No raw project IDs, names, descriptions, tokens, secrets, signing keys, partial secret suffixes or credentials are accepted as dedicated fields. Aliases are caller assertions: syntax alone cannot verify anonymization, authorization or provenance. The caller must remove identifying and sensitive values before invoking the snapshot.

`complete` describes the caller's declared selected collection. It does not verify all pages or project-wide completeness. If observations from a larger intended collection are clipped to the local bound, they must remain `partial`. A partial empty collection is not evidence that no objects exist. The tool performs no provider pagination, lookup, retry or discovery.

## Deterministic findings and share

Findings retain every input observation, source state and name-rule alias. Function and secret records sort independently by exact alias. The output includes:

- Function counts: selected, known flags, enabled, disabled and unknown.
- Secret counts: selected, known classifications, matches, nonmatches and unknown classifications.
- `coverage.state`: complete only when all three source states are complete and all supplied configuration/classification fields are known; partial otherwise.
- `coverage.knownFunctionFlagFraction`: known function flags divided by supplied function records, or null for an empty function collection.
- `functionVerificationSharePercent`: enabled function flags divided by known function flags, rounded to two decimal places, or null when there is no known function flag.

The canonical score equals the function verification share. Canonical confidence equals the function-only known-flag fraction. Neither measures probability, source correctness, authentication safety, signing-key dependence, rotation readiness, coverage of the PostgREST/secret evidence, nor completeness of the project. Secret classifications and PostgREST observations never enter either denominator.

An enabled flag is a supplied configuration value; it does not establish which key is consumed, whether a token will be accepted, or whether rotation will affect the function. A disabled flag does not prove the function is unauthenticated, unaffected by rotation or safe to change. A matching name rule does not prove a secret contains or references a signing key. A nonmatch does not prove that it does not. No name matching is performed locally: the supplied boolean is the caller's normalized classification under `nameRuleAlias`.

Scored results use `observed_jwt_configuration_inventory` when all retained evidence is complete, or `partial_jwt_configuration_inventory` otherwise. A partial report can have confidence one when all supplied function flags are known but another family is incomplete; the degradation remains explicit and its function-coverage penalty is zero. No affected-resource list, dependency edges, onset, persistent history or next actions are invented.

The findings schema reconstructs the validated input and recomputes exact sorted observations, all counts, coverage and share. Fabricated totals, altered ratios, unsupported fields, inconsistent unavailable-source claims and noncanonical record order fail output validation.

## Empty, unavailable and unscored evidence

When no supplied function has a known verification flag, the analyzer returns `not_scored` with reason `insufficient_evidence` and complete typed findings. Known PostgREST configuration and secret classifications remain available even though they cannot supply the function score's denominator.

Complete-empty, partial-empty and unavailable function selections retain their different source states and null function coverage. A nonempty selection with every function flag unknown has zero function coverage. These states do not become a zero score. A known collection of false flags can produce a scored zero, describing only those observed values.

The root adapter must use the existing `hugr/unscored/1` path: `isError: true`, the compatible first text block `{"error":"insufficient_evidence"}`, and all findings in structured content plus the matching second JSON text block. JSON and Summary preserve identical unscored evidence. The canonical 20,000-byte limit fails explicitly; rows are never trimmed.

## Verification and measurement

The provider suite uses hand-calculated scored/unscored fixtures and exercises all three evidence families, true/false/null distinctions, independent PostgREST flags, complete/partial/unavailable states, empty selections, function-only denominators, separate alias namespaces, strict scalar and cardinality bounds, raw-field rejection, inconsistent output rejection, deterministic ordering and input immutability. Report-generation time does not alter analytical results.

A fixed fixture contains 24 function observations and 24 secret classifications, maximum-length 48-character aliases, unknown PostgREST flags, partial source selections and extreme accepted capture time. At the fixed reporting clock `2026-01-01T00:00:00Z`, it measures **4,296 input bytes**, **8,934 bytes for the complete scored envelope**, and **4,785 bytes for the complete unscored outer record** after replacing all function flags with unknown. All 48 observations are retained. These are actual UTF-8 JSON measurements of specified fixtures, not token counts, an exhaustive maximum-size proof or a compression claim. The test emits `HUGR_JWT_CONFIGURATION_INVENTORY_BOUND` for the CI record. Its zero provider-call label is supported by source review, not instrumented network tracing.

The implementation imports only Zod and the shared snapshot protocol. There is no provider client, credential lookup, filesystem read, network access, persistence, rotation, revocation, redeployment or configuration mutation. Live permissions, denial, rate limiting and timeouts cannot be evaluated from these offline flags; those integration behaviors remain unqualified. The bounded synchronous analyzer uses the existing runtime cancellation/admission behavior without adding new cancellation guarantees.

Provider typecheck, original regressions, analytical tests and independent review precede qualification. Root owns official-client stdio proof, full Linux candidate CI, the reviewed evidence record, catalog promotion, explicit production registration, clean production-install verification and the final green merge. This migration document alone does not qualify a live integration or release a runtime package.
