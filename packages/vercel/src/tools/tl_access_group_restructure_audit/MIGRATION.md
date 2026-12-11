# Access-group assignment comparison snapshot

## Operator question and boundary

Which supplied member and project assignments are shared, have different role labels, occur only in one access group, or lack enough evidence for comparison?

The staged offline implementation is `vercel_access_group_assignment_comparison_snapshot`, exported from `@hugr/vercel/access-group-assignment-comparison-snapshot`. It accepts two separately supplied, anonymous, same-team group snapshots. It performs no Vercel requests, credential lookup, identity enrichment, file access or mutation. The original `handler.ts`, input schema, types, metadata and tests remain unchanged and unqualified. The historical catalog ID remains `vercel/access_group_restructure_audit`.

The original live handler fetches source and target group metadata, but fetches member and project assignment lists only for the source group. It reports a source assignment inventory and metadata counts; it does not prove source/target assignment overlap. This offline candidate explicitly requires independently supplied target lists for such a comparison. It does not claim that the preserved live collector supplies that additional evidence.

The source and target names indicate the operator's intended comparison direction. Source-only and target-only assignments are symmetric set differences, not decisions to migrate or remove access. The result does not establish role hierarchy, effective permissions, inherited access, exposure, successful migration, affected users, production readiness or operational impact. Existing environment-presence and webhook-manifest snapshots cover different objects and do not supply these assignment-level witnesses.

## Supplied observations

`AccessGroupAssignmentComparisonInput` is strict:

- `scopeAlias`: an anonymous alias for the one team being compared.
- `capturedAt`: integer Unix seconds, between 1 and 4,102,444,800.
- `basis`: exactly `supplied_same_team_access_group_assignments`.
- `sourceGroupAlias` and `targetGroupAlias`: distinct group aliases.
- `source` and `target`: each contains separate `members` and `projects` collections.
- Each collection declares `state` (`complete`, `partial` or `unavailable`) and `records` containing `{alias, roleAlias}`. The role alias is either an explicit string or explicit `null` for unknown.

Each of the four lists has at most eight distinct assignment aliases. An unavailable collection must have no records. Duplicate aliases in one list are rejected; the same alias may appear in both groups to join an observation, or in the separate member and project namespaces without merging those objects. Aliases are 1–48 ASCII letters, digits, underscores or hyphens. The syntax restriction does not prove anonymization; the caller must not supply actual identities, emails, project/team IDs, credentials or other sensitive payloads.

Stable aliases must denote the same member, project and role label across both groups at the declared capture point. Same-team scope, contemporaneous observations and provenance are caller assertions, not independently verified facts. `complete` means the supplied group/kind collection is exhaustive, including all pages. Do not truncate a larger collection to eight rows and label it complete. A partial sample is allowed, but missing counterparts remain unknown; groups requiring more than eight observations per complete list exceed this candidate's current complete-input bound.

## Comparison contract

The complete supplied records and their source states are retained in findings, including records that cannot support a score. Arrays are sorted by ASCII alias for reproducibility. Each member/project union row retains the two presence witnesses and both role aliases:

| Evidence | Relation | Meaning |
| --- | --- | --- |
| Both present with the same known role label | `same_role` | Exact supplied-label equality only. |
| Both present with different known role labels | `different_role` | Exact supplied-label difference; no hierarchy or privilege direction. |
| Source present and target absent from a complete target list | `source_only` | Confirmed set difference within the supplied complete target collection. |
| Target present and source absent from a complete source list | `target_only` | Confirmed set difference within the supplied complete source collection. |
| Missing counterpart from partial/unavailable collection | `inconclusive` | Missing membership observation does not prove absence. |
| Both present, but either role label unknown | `inconclusive` | Null labels do not establish equality. |

Known absence is enough for a source-only or target-only comparison even if the present record's role is unknown. Known pairs remain comparable when their wider collections are partial. No alias outside the supplied union is invented, and an empty union creates no comparison rows.

`counts` separates the member and project union sizes, total observed rows, comparable rows, same-role, different-role, source-only, target-only and inconclusive rows. The difference share is:

`100 × (differentRole + sourceOnly + targetOnly) / comparable`, rounded to two decimal places.

It counts each member and project assignment once in its own namespace, with equal weight. It is a descriptive share among comparable observed assignments, not migration readiness or a calibrated risk probability. `comparisonFraction` (and envelope `confidence`) is `comparable / observedRows`, without rounding. It measures only known comparisons within the supplied union and does not estimate the number of unseen assignments. A declared partial collection can therefore yield confidence 1 when all observed rows are comparable; the report still marks the source as degraded and the verdict as partial.

A zero difference share requires at least one known comparable row. If no row is comparable, the analyzer returns `not_scored` with `reason: insufficient_evidence` and complete typed findings. Known empty complete collections, unavailable collections and nonempty but wholly inconclusive observations remain distinguishable. Zero comparable rows never become an assumed perfect match. The runtime candidate adapter preserves these findings through `hugr/unscored/1`; production qualification/registration is a separate gate.

The findings schema recomputes exact sorted observations, union witnesses, classifications, counts and ratios, rejecting inconsistent or omitted evidence. The analyzer does not mutate caller input. Its decision and affected alias list identify observed differences only. There is no cost model, historical trend, inferred onset, causal claim, permission model or executable next action.

## Deterministic fixture

The provider test supplies three source members and three target members: one same-role pair, one different-role pair, one missing counterpart in a partial target list, and one target-only member with a complete source list. Two source projects and two target projects supply one same-role pair and two opposite set differences.

The expected union has seven rows: six comparable, two same-role, one different-role, one source-only, two target-only and one inconclusive. The score is 66.67 and comparison fraction is 6/7. These expected witnesses and totals are literal fixtures; they are not calculated by calling the analyzer under test.

## Validation and payload bounds

The focused provider suite covers known equality/difference, partial and unavailable lists, null-role pairs, same-team group distinction, duplicate aliases, namespace independence, unknown fields, raw identity-shaped strings, bounds, output tampering, deterministic order, input immutability, zero versus unscored evidence and full retention.

Maximum-cardinality fixtures use eight rows in each list, maximum 48-character aliases and roles, and a 32-row union without evidence truncation. The complete differing fixture measures 18,668 UTF-8 bytes for the full validated envelope. A wholly inconclusive fixture measures 13,627 bytes for the full `hugr/unscored/1` wrapper. Additional mixed and partial cases also pass the 20,000-byte publication limit in tests. These are measured adversarial fixtures, not an exhaustive mathematical proof of every schema combination, and are byte measurements rather than model token counts. The canonical publication boundary remains the enforcement point.

Run `corepack pnpm --filter @hugr/vercel run typecheck` and `corepack pnpm --filter @hugr/vercel run test`. Provider success alone does not qualify the tool: official-client candidate stdio, independent review, complete Linux Foundation CI, recorded evidence and subsequent production registration CI are required before catalog promotion and release claims.
