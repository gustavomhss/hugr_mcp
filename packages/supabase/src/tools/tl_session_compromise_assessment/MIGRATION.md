# Auth identity chronology — bounded offline contract

## Operator question and scope

Existing catalog ID: `supabase/session_compromise_assessment`.
Candidate MCP name: `supabase_auth_identity_chronology_snapshot`.
Explicit export: `@hugr/supabase/auth-identity-chronology-snapshot`.
Public symbols: `TOOL`, `AuthIdentityChronologyInput`, `AuthIdentityChronologyFindings`, `assessAuthIdentityChronology`.

For the supplied identity observations of one focal user, which known last-sign-in timestamps precede, equal or follow the identity-checked profile's last-sign-in timestamp? Which comparisons remain unresolved because ownership, the profile lookup or a timestamp is unknown? Provider groups and independent profile metadata remain visible.

This composite validates the returned profile identity and each identity row's owner before comparing timestamps, retains reasons for every unresolved comparison, and groups exact supplied provider aliases with reciprocal indexes. It does not classify a user as compromised or establish whether any session is active, revoked, authorized or suspicious. The six original handler, schema, type, metadata, index and regression files remain unchanged and unqualified.

## Required observations

All objects are strict and every field is required. Null and unknown are explicit evidence states; omitted fields, raw provider payloads and extra fields are rejected.

| Field | Contract |
| --- | --- |
| `scopeAlias`, `userAlias` | 1–48 ASCII letters, digits, underscores or hyphens; `userAlias` is the focal user |
| `capturedAt` | Integer epoch seconds from 1 through 4,102,444,800 |
| `basis` | Exactly `supplied_profile_identity_signin_observations` |
| `profile` | Source state, outcome, returned alias, role alias and five timestamp observations |
| `identities` | Source state and at most **8** identity observations |

Profile fields are `state`, `outcome`, nullable `returnedAlias`, nullable `roleAlias`, and nullable `createdAt`, `updatedAt`, `lastSignInAt`, `confirmedAt`, `emailConfirmedAt`. Every known timestamp has the same epoch domain as capture. Outcomes are `found`, `confirmed_absent` or `unknown`. A found profile requires a known returned alias. A non-found profile requires all identity and metadata fields to be null; these placeholders do not make an assertion about an actual account's sign-in or confirmation history.

Each identity record has a required unique `alias`, nullable `userAlias`, nullable `providerAlias`, nullable `createdAt` and nullable `lastSignInAt`. Known aliases use the same syntax and length bound. Repeated provider aliases are valid and do not collapse identity rows. User, identity and provider aliases are separate namespaces; equal strings across those namespaces are allowed. Joins are exact and case-sensitive.

Source states are `complete`, `partial` or `unavailable`. An unavailable profile must have unknown outcome. An unavailable identity collection must be empty. Complete is the caller's assertion about its supplied selection, not evidence of complete account coverage, provider pagination, collection authorization, common scope, freshness or clock synchronization. An incomplete intended selection must remain partial. Failed or omitted lookups cannot become confirmed absence.

There is no input window and no filtering of timestamps against capture. Capture is used only for signed offsets and contextual quality. No ordering is imposed among the five profile timestamps or between identity creation and sign-in timestamps. Future and reversed observations remain intact. Null sign-in is unknown; it is not interpreted as "never signed in." Null confirmation is unknown rather than an assertion that the account is unconfirmed.

Supply normalized, non-sensitive aliases from an authorized source. No email address, raw user profile, arbitrary metadata, OAuth grant, token, session, credential, IP address or request payload has a dedicated field. Alias syntax alone cannot verify anonymization or truthful provenance.

## Derived identity, chronology and provider groups

Identity records sort by ASCII `alias`. The profile adds `identity`: `matched` for a found returned alias equal to the focal alias, `mismatch` for a different returned alias, `confirmed_absent` for an explicit absence, otherwise `unknown`. Each identity independently adds `owner`: `matched`, `mismatch` or `unknown`, based only on its supplied user alias and the focal alias.

Every known profile timestamp retains its signed timestamp-minus-capture offset in `createdOffsetSeconds`, `updatedOffsetSeconds`, `lastSignInOffsetSeconds`, `confirmedOffsetSeconds` and `emailConfirmedOffsetSeconds`. Each identity retains the corresponding creation and sign-in offsets. Unknown timestamps have null offsets. Accepted differences range from −4,102,444,799 through +4,102,444,799 seconds, including future observations.

`comparisonReason` uses the following precedence. Ownership and profile identity remain independently visible even when another reason takes precedence.

| Condition, in order | Reason |
| --- | --- |
| Known identity owner differs from the focal user | `owner_mismatch` |
| Identity owner is unknown | `owner_unknown` |
| Profile source is unavailable | `profile_unavailable` |
| Profile outcome is explicitly absent | `profile_absent` |
| Profile outcome is unknown | `profile_lookup_unknown` |
| Found profile's returned identity differs from the focal user | `profile_identity_mismatch` |
| Profile sign-in timestamp is unknown | `profile_time_unknown` |
| Identity sign-in timestamp is unknown | `identity_time_unknown` |
| Exact identity checks and both sign-in times are known | `comparable` |

For a comparable row, `signInDeltaSeconds` is identity sign-in minus profile sign-in. Negative, zero and positive deltas respectively yield `signInRelation` of `before_profile`, `same_time` or `after_profile`. Every other comparison has a null delta and an `unknown` relation. Partial source selection does not erase known comparisons. Future values remain comparable when the identities and timestamps support the relation, while degrading contextual quality.

Known provider aliases form `providerGroups`, sorted by ASCII provider alias. Each group retains every matching canonical identity index in ascending order. Each identity has a reciprocal `providerIndex`, or null when the provider is unknown. Grouping includes known provider labels on foreign-owner and otherwise unresolved rows; it does not assert that those identities belong to or are authorized for the focal user. Unknown providers are not inferred from row order, identity name, role or other metadata.

The summary records `identities`, `ownerMatched`, `ownerMismatched`, `ownerUnknown`, `comparableIdentities`, `beforeProfile`, `sameTime`, `afterProfile`, `unknownComparisons`, `providerGroups` and `unknownProviderIdentities`. Each supplied identity counts once, including repeated provider labels and untrusted ownership.

## Score, coverage and contextual quality

`identityAfterProfileSharePercent`, also used as the score, is:

`afterProfile / comparableIdentities × 100`, rounded to two decimals.

It describes the supplied comparable identity rows. It is not a compromise probability, severity score, session activity measure, error rate or recommendation to revoke anything. An identity timestamp later than the profile timestamp can be a completely known observation; the analyzer does not assert simultaneous collection or infer why their timestamps differ.

`comparisonCoverage`, used as scored confidence, is the exact number of comparable identity rows divided by **all supplied identity rows**. Foreign and unknown owners remain in that selected-row coverage denominator. This is observation coverage, not statistical confidence or a verified fraction of all account identities. A nonempty selection with no comparable rows has zero coverage; an empty selection has null coverage.

No comparable row produces complete typed **unscored** findings, with null share. Every accepted profile field, identity row, independent owner, provider group, reciprocal index, raw timestamp, signed offset and comparison reason survives. A measured share of zero with a positive denominator remains scored.

`dataQuality` is complete only when both sources are complete, the profile is found with the focal returned identity, role and all five profile timestamps are known and not future, and every identity has a matching owner, known provider, known creation time and known sign-in time, with neither time future. Known metadata does not require a particular ordering among timestamps. Quality is unavailable only when both sources are unavailable; all other incomplete combinations are partial. Explicit absence with no identities is retained as unscored partial context because complete chronology requires a found focal profile. Context quality does not alter the known-pair arithmetic.

The strict findings validator reconstructs the input and recomputes canonical order, all derived identities, comparison reasons, groups, reciprocal indexes, offsets, deltas, summary counts, share, coverage and quality. It rejects inconsistent derived evidence, not the possible truth or falsity of independently supplied raw facts.

## Compatibility, limits and original behavior

Scored output uses `hugr/1`. The runtime's separate `hugr/unscored/1` contract retains the full typed findings with `insufficient_evidence` and both compatible text blocks. JSON and Summary modes must preserve identical structured evidence. Admission and cooperative cancellation remain shared runtime behavior; this bounded pure analyzer performs no asynchronous upstream work.

The unchanged **20,000-byte canonical-object cap** applies to the scored envelope or full unscored outer record, not duplicated text-plus-structured MCP transport. Fixtures measure eight rows, eight provider groups, 48-character aliases, every metadata field, extreme accepted timestamps and long signed offsets/deltas. Scored dense, sparse and mixed evidence and complete unscored evidence must retain all rows. Inputs above the bound are rejected before analysis; accepted evidence is never trimmed. Fixture byte measurements are not exhaustive mathematical maxima, token savings, latency or model-utility benchmarks.

The preserved legacy handler fetches only the first 50 users regardless of its pagination parameters, then matches email and requests a profile. Its OAuth collector currently returns an empty array unconditionally; the formatter presents that fallback as no grants. It also renders null sign-in as "never," emits indicators for multiple identities and named roles, and uses wall-clock inactivity hints. The existing favorable tests can catch `ToolExecutionError`, so their successful completion does not prove the report's favorable path or security claims. Those imported behaviors remain preserved and unqualified. This contract makes no claim about the availability of a current live provider endpoint.

The new analyzer performs no provider calls, credential loading, file reads, network probes, account discovery, session validation, grant collection, persistence, token revocation or operational mutation. Source-review evidence for zero provider calls is distinct from network tracing. Live authorization, pagination, rate limits, retries and upstream cancellation remain separate qualification work. The product stays MIT, free, standalone and self-hosted without a required HuGR account.

Provider qualification, isolated MCP compatibility, explicit production registration and clean installation are separate gates. The candidate cannot register merely because its provider suite passes.
