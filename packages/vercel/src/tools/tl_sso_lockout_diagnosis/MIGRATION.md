# SSO access evidence — bounded offline observations

The existing catalog ID is `vercel/sso_lockout_diagnosis`. The candidate MCP name is `vercel_sso_access_evidence_snapshot`, exported as `@hugr/vercel/sso-access-evidence-snapshot`. Its public symbols are `TOOL`, `SsoAccessEvidenceInput`, `SsoAccessEvidenceFindings` and `assessSsoAccessEvidence(raw, now)`.

## Operator question and preserved implementation

For the selected user aliases, which supplied membership observations explicitly confirm membership, report an unconfirmed membership or explicitly confirm its absence? Which independent invitation observations and team SAML configuration accompany that evidence?

The preserved live handler substitutes an empty invitation list for a failed request, defaults absent SAML configuration to `enforced: false`, chooses the first matching member/invite and derives a lockout root cause from membership and SAML configuration. It does not check that a returned team identity equals the requested one. The new analyzer keeps those uncertainties explicit and does not establish authentication success, effective authorization, an IdP failure or a lockout cause.

The original handler, schema, types, metadata, index and regression tests are unchanged and unqualified. This implementation neither calls the legacy collector nor accepts credentials or emails. It is distinct from access-group assignment comparison: it relates selected users to separately observed membership and invitation lookups, checks requested versus returned identities, and preserves team SAML context independently of membership confirmation.

## Strict input contract

Every object is strict and all fields below are required. Every alias uses 1–48 ASCII letters, digits, underscores or hyphens. Epochs are integer seconds from 1 through 4,102,444,800. Null metadata means unknown, not a measured false value or a confirmed absence.

| Field | Contract |
| --- | --- |
| `scopeAlias` | A non-sensitive scope label. |
| `capturedAt` | Supplied point used for all timestamp offsets. |
| `basis` | Literal `supplied_sso_access_evidence`. |
| `selections` | `{state, userAliases}`, up to six unique user aliases. |
| `team` | `{requestedAlias, outcome, returnedAlias, samlEnforced, connectionStatus}`. |
| `memberships` | `{state, records}`, up to six unique requested-user lookup rows: `{requestedAlias, outcome, returnedAlias, confirmed, roleAlias, joinedAt}`. |
| `invitations` | `{state, records}`, up to six unique requested-user lookup rows: `{requestedAlias, outcome, returnedAlias, status, roleAlias, createdAt}`. |

Source state is `complete`, `partial` or `unavailable`. An unavailable collection must be empty. Complete describes the supplied selection, not a full API traversal, all team members or evidence that an omitted lookup was attempted. A missing row remains missing in both complete and partial sources. Individual observations in a partial source remain usable; their source does not become complete.

Lookup outcome is `found`, `confirmed_absent` or `unknown`. Found requires a non-null returned alias. Non-found outcomes require null returned alias and null/unknown object metadata: the team has null enforcement and unknown connection; a membership has null confirmation, role and joined time; an invitation has unknown status and null role/creation time. Explicit absence must be a scoped observation, not a failed, denied, paginated, omitted or timed-out lookup.

`samlEnforced` and membership `confirmed` are boolean or null. `connectionStatus` is `active`, `inactive`, `pending`, `none`, `other` or `unknown`. Invitation `status` is `pending`, `accepted`, `revoked`, `expired`, `other` or `unknown`. Role aliases and timestamps may be null. These supplied labels are observations; role meanings and authentication rights are not evaluated.

Each source has its own requested-alias uniqueness namespace. The same alias across membership and invitation collections is the intended user relation. At most one normalized membership and one normalized invitation observation per requested user can be supplied. A collector facing multiple ambiguous records must not silently choose one; it must resolve that ambiguity explicitly or supply an unknown normalized lookup. This analyzer does not ingest a complete invitation-event history.

## Identity joins and evidence retention

Selections sort by user alias; both lookup collections sort by requested alias using ordinal comparison. Every supplied record remains present, including unknown outcomes, identity mismatches and unused lookups.

For each selected user, each source joins only on `requestedAlias`. The joined row's `returnedAlias` is then checked against that requested alias. A returned identity never redirects a join or supplies a missing requested lookup.

| Observation | Lookup resolution |
| --- | --- |
| No matching requested lookup, complete/partial source | `lookup_not_supplied` |
| Unavailable source | `source_unavailable` |
| Joined lookup with unknown outcome | `lookup_unknown` |
| Joined lookup with explicit absence | `confirmed_absent` |
| Found row whose returned alias differs | `identity_mismatch` |
| Found row whose returned alias matches | `identity_matched` |

Each selected `users` row retains the alias, `membershipIndex`, `membershipResolution`, `invitationIndex`, `invitationResolution`, `confirmation`, `confirmationReason` and `invitationObservation`. Indices address the sorted arrays and are null when no lookup joined. A joined mismatch, unknown result or confirmed absence still has an index.

Each membership and invitation retains its reverse `selectionIndex`, or null when unused. Memberships add `joinedOffsetSeconds = joinedAt - capturedAt`; invitations add `createdOffsetSeconds = createdAt - capturedAt`. Unknown times yield null. Known equal times yield zero. Future times retain positive offsets; no age, expiration, sign-in chronology or freshness conclusion is manufactured.

## Confirmation and independent context

| Membership evidence | `confirmation` | `confirmationReason` |
| --- | --- | --- |
| Identity-matched member, `confirmed: true` | `confirmed` | `confirmed_member` |
| Identity-matched member, `confirmed: false` | `not_confirmed` | `unconfirmed_member` |
| Explicit confirmed absence | `not_confirmed` | `confirmed_membership_absence` |
| Identity-matched member, null confirmation | `unknown` | `unknown_confirmation` |
| Mismatch, unknown, omitted or unavailable lookup | `unknown` | `unresolved_membership` |

Invitation observation is its supplied status only for an identity-matched found lookup. Confirmed absence becomes `absent`; all other resolutions become `unresolved`. A matched found row with unknown status retains `unknown`, which is distinct from an unresolved lookup.

The team retains all original fields, `identityResolution` and `configurationState`. Team identity outcomes are `identity_matched`, `identity_mismatch`, `confirmed_absent` and `lookup_unknown`. Configuration is `unresolved_team` unless returned team identity matches. For a matched team, null enforcement yields `enforcement_unknown`; false yields `not_enforced`; true with active connection yields `enforced_active_connection`; true with unknown connection yields `enforced_connection_unknown`; true with inactive, pending, none or other connection yields `enforced_other_connection`.

An active connection is not proof of authentication. Unknown enforcement never defaults to false. A known absent connection is not conflated with an unknown one. Invitations, SAML configuration and role labels do not substitute for membership confirmation. A confirmed member and pending invite, or an absent team and independent membership observation, remain supplied facts without inventing a consistent chronology or diagnosing their cause.

## Counts, score and coverage

Findings retain the context, selection, team and both source collections. Counts include `selected`, `confirmed`, `notConfirmed`, `unknown`, `determinate`, `memberships`, `usedMemberships`, `unusedMemberships`, `invitations`, `usedInvitations` and `unusedInvitations`. Used means joined by a selected requested alias, regardless of returned identity or outcome.

The share and canonical score are `notConfirmed / determinate * 100`, rounded by the shared percentage helper to two decimals. Determinate is confirmed plus not-confirmed selected membership observations. Each selected user counts once. Canonical confidence and `coverage.confirmationFraction` are `determinate / selected`, without rounding. Unused lookups never enlarge that denominator.

This is a descriptive membership-confirmation share over supplied selected observations. Team resolution and invitation context do not gate it. It is not a rate within an independently verified team, a lockout rate, effective access, compromise likelihood, operational severity or a causal diagnosis.

Quality is evaluated independently of the numerical coverage:

- Selection quality requires a complete selection source and every selected user to have determinate confirmation plus a known invitation observation (neither unknown nor unresolved).
- Team quality accepts explicit confirmed absence, or an identity-matched found team with known enforcement and connection status. Unknown or mismatched team data degrades quality. Confirmed absence is known evidence; it does not certify usable team configuration.
- Membership quality requires a complete source, every outcome known, and every found record identity-matched with non-null confirmation, role and non-future joined time.
- Invitation quality requires a complete source, every outcome known, and every found record identity-matched with known status, role and non-future creation time.

These checks include unused records. Required null/unknown placeholders on an explicit absent lookup are not additional defects. Known `other` invitation and connection labels remain independent metadata. `coverage.state` is complete only when all four quality checks pass; it describes supplied evidence, not successful access. Complete confirmation coverage may coexist with partial context quality and a zero numerical confidence penalty.

Zero determinate confirmations returns complete typed `not_scored` findings. The `hugr/unscored/1` boundary retains all rows, source states, identities, independent SAML and invitation fields, offsets, forward/reverse witnesses, counts and null share. An empty selection has null confirmation coverage. A nonempty wholly unresolved selection has coverage zero. Neither becomes a scored zero; a fully observed all-confirmed selection has a genuine score of zero.

The findings schema reconstructs normalized input and recomputes ordering, joins, offsets, confirmation states, independent context, witnesses, counts, quality and percentages. Fabricated or inconsistent derived fields are rejected. No evidence is silently truncated to fit the publication cap.

## Verification and specified-fixture sizes

The handwritten provider fixture has six selected users, six membership lookups and six invitation lookups. It includes a confirmed member, an unconfirmed member, explicit absence, returned-identity mismatch, unknown confirmation and omitted lookup. An unused membership contains unknown role metadata and a future timestamp. Its independent calculation is two confirmation gaps out of three determinate users: score **66.67**, confidence **0.5**. Complete expected findings are literal data. The unscored variant preserves all independent evidence and every lookup.

Provider typecheck passed. The full Vercel suite passed **506 tests in 34 files**, including **34 new tests**, with all original regressions preserved. An initial test run exposed a shared expected-counts object modified by the output-tampering test; each expected fixture now owns a fresh count object. The complete suite passed after that test-isolation correction, without changing the analyzer or its frozen contract. The new tests cover lookup outcome normalization, SAML unknown/false distinctions, all supplied invitation and connection states, unmatched identities, source absence versus unavailable/omitted data, unused-row degradation, independent metadata, future and zero offsets, complete unscored retention, invalid and excess input, output tampering, ordering and input immutability.

Maximum-cardinality fixtures use six selections, six membership lookups and six invitation lookups, all with 48-character aliases. At fixed reporting time `2026-01-01T00:00:00Z`, the exercised UTF-8 JSON sizes are:

| Specified record | Bytes |
| --- | ---: |
| Input | 3,796 |
| Scored envelope, all joins | 11,357 |
| Scored envelope, one join and unused lookups | 11,923 |
| Scored envelope, mixed confirmation and identity evidence | 11,831 |
| Complete unscored outer record, unknown confirmation | 6,704 |
| Complete unscored outer record, mismatched identities | 6,740 |

The test emits `HUGR_SSO_ACCESS_EVIDENCE_BOUND`. Scored records pass the unchanged 20,000-byte canonical-envelope boundary. These measurements describe specified fixtures, not an exhaustive maximum, full MCP transport size, token saving, latency result or model-utility benchmark. The absence of provider calls is established by source review, not instrumented network tracing.

The analyzer imports only Zod and shared offline snapshot primitives. It performs no provider call, credential loading, file access, persistence, sign-in, authentication bypass, account change, invitation sending or remediation. Live permissions, API pagination, retries, rate limits, network cancellation and collection scope remain outside this qualification. Alias syntax cannot prove anonymization, authorization or source integrity.

Official-client MCP fixtures, independent review, Linux Foundation CI, production registry promotion, clean production-only installation and final merge are separate parent-owned gates. This candidate alone is not a public runtime release.
