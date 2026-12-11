# Device posture evidence — bounded offline qualification

The existing catalog ID is `cloudflare/device_posture_triage`. The offline candidate is `cf_device_posture_evidence_snapshot`, exported as `@hugr/cloudflare/device-posture-evidence-snapshot`.

It answers: for selected supplied device aliases and one focal rule, which devices have a reported true, false or unknown posture result, which exact fleet and integration observations join, and which observations remain unmatched or unavailable?

## Preserved source and useful scope

The imported handler fetches devices, one posture rule, posture integrations and fleet status. It discards devices unless the first matching posture entry reports `passed === false`, joins the remaining devices to fleet status, and selects the referenced integration. A missing integration match, an unavailable integration list and an absent rule reference can all become the same null result and a claim that the rule references no integration. Empty configuration or an 80-percent connection pattern then drives root-cause labels and operational guidance. Those observations do not establish integration health, actual device compliance or causation.

The new analyzer retains true, false, unknown and omitted focal results before deriving a share. It joins posture by both device and rule, independently joins fleet by device, and reports the relationship between the rule reference and the supplied integration selection. Exact forward and reverse witnesses retain other-rule and unselected-device observations. The posture-by-fleet table is a descriptive cross-tab with traceable rows, not a cause or temporal-correlation test.

This is distinct from the existing interruption-interval union, workload-throughput arithmetic and Worker binding-target contracts. It does not diagnose Worker targets or reproduce a generic graph traversal. Original handler, schemas, metadata, types, index and regression tests remain preserved and unqualified. No live collection is added or repaired.

## Strict normalized input

`DevicePostureEvidenceInput` requires:

| Field | Accepted evidence |
| --- | --- |
| `scopeAlias`, `ruleAlias` | Non-sensitive aliases for the supplied selection and focal rule |
| `capturedAt` | Integer epoch seconds in the shared range 1 through 4,102,444,800 |
| `basis` | Exact value `supplied_device_posture_observations` |
| `selectionState`, `selectedDevices` | Independent source state and zero through 12 unique device aliases |
| `postureState`, `posture` | Source state and zero through 16 `{deviceAlias, ruleAlias, passed}` observations; `passed` is required true, false or null |
| `fleetState`, `fleet` | Source state and zero through 12 `{deviceAlias, connection, observedAt}` observations |
| `ruleState`, `integrationReference` | Source state and an explicit known reference with alias, known `none`, or `unknown` |
| `integrationsState`, `integrations` | Source state and zero through 6 `{alias, configPresent}` observations; the flag is required true, false or null |

Every source state is `complete`, `partial` or `unavailable`. Unavailable selections/collections must be empty. An unavailable rule must carry an unknown integration reference. A partial source may still contain independently known observations. Declared completeness refers only to the caller's supplied selection and does not establish account-wide inventory, pagination completion or provenance.

Aliases use the shared 1–48 ASCII letter/digit/underscore/hyphen contract. Selected aliases, posture `(deviceAlias, ruleAlias)` pairs, fleet device aliases and integration aliases must each be unique in their own namespace. Ambiguous duplicate observations are rejected instead of taking the first or last record. Unselected-device and other-rule observations are allowed and retained as unused evidence; they do not implicitly expand selection.

Fleet `connection` is `connected`, `disconnected`, known `other`, or `unknown`. `observedAt` is required and uses the same epoch range or null for unknown. This timestamp is a separate reported observation. No freshness, ordering against capture time, contemporaneity with a posture result or time alignment is inferred.

The integration reference is a strict union: `{state: "known", alias}`, `{state: "none"}` or `{state: "unknown"}`. `none` means the caller explicitly observed no rule reference. A known reference does not establish that its resource exists. `configPresent: true` reports nonempty configuration presence; false reports observed absence or emptiness, and null means unknown. No configuration contents or credential validity are examined.

Unsupported properties, omitted required fields, malformed categories, excess rows and contradictory unavailable states are rejected. There are no dedicated fields for device/user/account IDs, names, addresses, OS details, raw rule criteria, raw settings, integration configuration values, secrets or credentials. Alias syntax alone cannot establish anonymization; callers must remove sensitive or identifying data before invocation.

## Exact joins and retained witnesses

`DevicePostureEvidenceFindings` retains all accepted context, source states and observations. Selected device findings sort by alias. Posture observations sort by device alias then rule alias; fleet and integration observations sort by their identity alias. Numeric witnesses index these canonical arrays, never the original input order.

Each selected device has `postureIndex`, a `posture` category and exact `postureReason`:

| Supplied focal posture evidence | Category | Reason |
| --- | --- | --- |
| Exact device/rule match, true | `reported_pass` | `reported_result` |
| Exact device/rule match, false | `reported_fail` | `reported_result` |
| Exact match, null result | `unknown` | `result_unknown` |
| No match, source complete or partial | `unknown` | `observation_not_supplied` |
| Source unavailable | `unknown` | `source_unavailable` |

A missing focal row stays unknown even under a complete declared posture selection. A false result for a different rule on the same selected device stays unused and cannot satisfy the focal join. A known result for an unselected device likewise cannot enter any selected-device denominator. Each posture observation has `deviceIndex`, which is non-null only for an exact selected-device/focal-rule join. A matched unknown result is a used observation even though it is not comparable.

Fleet joins use device alias alone. Each device retains `fleetIndex`, a fleet category and `fleetReason`: known categories use `reported_status`; an explicit unknown uses `status_unknown`; omitted and unavailable observations use separate reasons. Missing fleet evidence never becomes disconnected. Fleet observations retain reverse `deviceIndex` witnesses, including null for unused rows. Unknown timestamps remain visible alongside independently known categories.

The integration relationship has a nullable canonical `integrationIndex` and the following classification:

| Evidence | Classification |
| --- | --- |
| Explicit rule reference `none` | `reference_absent` |
| Unknown rule reference | `reference_unknown` |
| Known reference matches one supplied integration | `referenced_observation` |
| Known reference omitted from a complete supplied integration selection | `not_in_complete_selection` |
| Known reference omitted from a partial selection | `observation_not_supplied` |
| Known reference and unavailable integration source | `source_unavailable` |

`not_in_complete_selection` establishes only absence from that supplied selection. It does not mean the resource is nonexistent, the rule has no reference, or an integration is broken. Every integration observation remains in the findings with a `referenced` boolean, including unused rows. Configuration presence does not affect the relationship classification or the posture score.

Counts preserve selected devices, posture and fleet categories, source rows, and used/unused observations. `postureByFleet` crosses `reported_pass`, `reported_fail` and `unknown` against the four fleet categories. Its unknown buckets combine unresolved comparison categories only for counting; the individual reasons, original records and witnesses remain available. This descriptive association does not establish a shared event time or causal relationship.

The strict findings schema reconstructs accepted input and recomputes every join, reverse witness, classification, count, cross-tab, coverage fraction, percentage and canonical order. Fabricated derived evidence, incompatible source states, extra properties and inconsistent ordering fail validation.

## Score, coverage and full unscored evidence

`reportedFailureSharePercent` is **reported false / (reported true + reported false) focal-rule observations among selected devices × 100**, rounded to two decimal places. The canonical score equals that descriptive share. Each selected device counts once. Unknown results, omitted rows, other rules and unselected devices do not enter this denominator.

`coverage.postureResolutionFraction` is **known true/false focal-rule results / selected devices**. The canonical confidence equals this fraction for scored results. Fleet records, integration records, timestamps and configuration flags cannot inflate or otherwise change either posture denominator. These metrics do not certify actual compliance, authentication, integration health, risk, incident scope or calibrated certainty.

Overall `coverage.state` is partial when any source is incomplete, any selected posture/fleet relationship is unresolved, any retained observation contains an unknown field, or the integration relationship is unresolved. Independent contextual uncertainty can therefore degrade a report while posture coverage remains one. The confidence penalty is zero in that case because confidence is explicitly the posture-only resolution fraction. An explicit absent integration reference and a known false configuration flag are not themselves unknown data.

Without any known focal posture result, the analyzer returns `not_scored` with `insufficient_evidence` and complete typed findings. An empty selected-device denominator has null coverage; a nonempty all-unknown selected population has zero coverage. Complete-empty, partial-empty and unavailable selections retain their separate states. A known all-pass selection can produce a scored zero; missing results cannot.

The runtime adapter must opt in to the existing `hugr/unscored/1` boundary, preserving the compatible first error text block, complete structured findings and matching JSON evidence in both text modes. Known fleet categories, integration references/configuration flags and unrelated posture results remain useful evidence even when no posture score exists. They cannot substitute for the missing denominator.

## Verification and measured bounds

Tests use handwritten complete scored and unscored expectations. They cover focal versus other-rule joins, unselected records, pass/fail/unknown, missing data under complete selections, independent fleet status and time, the original 80-percent connectivity threshold without causal labels, all integration-reference states, false versus unknown configuration flags, partial/empty/unavailable sources, strict boundaries, ambiguous identities, fabricated witnesses/counts/cross-tabs, deterministic ordering, input immutability and reporting-clock independence.

Maximum-cardinality fixtures use 12 selected devices, 16 posture observations, 12 fleet observations, 6 integrations, 48-character aliases and maximum accepted epochs. A sparse focal match with long missing-observation reasons and unused reverse witnesses has **5,348 input bytes** and a **13,123-byte complete scored envelope**. A dense-join variant measures **12,851 scored bytes**. The wholly unresolved focal variant retains known unrelated results and all contextual evidence in a **9,030-byte complete unscored outer record**. Measurements use UTF-8 JSON and the fixed reporting clock `2026-01-01T00:00:00Z`.

These are measured adversarial fixtures, not an exhaustive mathematical maximum, token count, latency result or model-utility comparison. All records and witnesses are retained. The unchanged canonical cap is 20,000 bytes, and oversize publication fails explicitly instead of trimming data. The zero-provider-call label is supported by source review, not instrumented network tracing.

This pure bounded analysis performs no provider requests, credential lookup, file access, discovery, persistence, remediation or mutation. Provider permissions, rate limiting, retries, live paging and network cancellation are outside this qualification. The existing shared runtime owns admission, timeouts and cooperative cancellation; no new guarantee is introduced.

Provider typecheck and regressions are candidate prerequisites. Independent review, actual official-client candidate stdio and full Linux Foundation CI precede promotion. Explicit catalog/registry changes, final production-only installation and exact-head green merge remain separate gates. This specification neither qualifies the preserved live handler nor publishes a runtime release.
