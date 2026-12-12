# Warning/dispute association — offline qualification

- Catalog ID: `stripe/fraud_coverage_gap_analysis`.
- MCP name: `stripe_warning_dispute_association_snapshot`; scope: `offline_snapshot`.
- Export: `@hugr/stripe/warning-dispute-association-snapshot`.
- Public symbols: `TOOL`, `WarningDisputeAssociationInput`, `WarningDisputeAssociationFindings`, `assessWarningDisputeAssociation`.
- Analyzer and strict schemas: [snapshot.ts](https://github.com/gustavomhss/hugr_mcp/blob/70c86f26e9df29560ab1424b99121fae564c1e84/packages/stripe/src/tools/tl_fraud_coverage_gap_analysis/snapshot.ts); [operator specification](https://github.com/gustavomhss/hugr_mcp/blob/70c86f26e9df29560ab1424b99121fae564c1e84/packages/stripe/src/tools/tl_fraud_coverage_gap_analysis/MIGRATION.md); [provider tests](https://github.com/gustavomhss/hugr_mcp/blob/70c86f26e9df29560ab1424b99121fae564c1e84/packages/stripe/src/tools/tl_fraud_coverage_gap_analysis/snapshot.test.ts).
- Final local provider commit: `3a6ffb30dc9a9c59fb97b87255f0d3bbbfb9eee6`, following implementation commit `daa44b0d29adae24f83cb1d947714da1fa75385c`; final tree `5c91396271c7aa69301e508b8ada14235c692d96`.
- Four-file sorted path-plus-NUL-plus-bytes-plus-NUL digest: `04c99beaea26052554de85b08d7138e8c178887ad8d1717f83eca4ce6cfa7417`.

| Reviewed file | Git blob |
| --- | --- |
| `snapshot.ts` | `5d892c4fb0119e7c644fb22c508c086b01941ccc` |
| `snapshot.test.ts` | `103145262d82e7d1bca4aaa8e8f5d5bf1757881d` |
| `MIGRATION.md` | `24acef91f149fff11eb9162674356baff4f2e27f` |
| `packages/stripe/package.json` | `8b3cf305ffa8813532d03ed9ad0c011642840792` |

## Operator question and strict input

Which supplied dispute rows share an explicit charge reference with at least one supplied warning, which have a bounded no-match in a complete warning selection, and which remain unresolved? For each equal-reference pair, what signed warning-minus-dispute timestamp difference was observed?

The strict input requires `scopeAlias`, `capturedAt`, basis `supplied_warning_dispute_charge_references`, and separately stateful `disputes` and `warnings` collections, each with at most **8 rows**. All fields are required, all objects reject extra keys, aliases are 1–48 ASCII letters/digits/underscores/hyphens, and known timestamps are integer epoch seconds from 1 through 4,102,444,800. Row aliases are unique within each source; repeated charge aliases are valid observations.

A dispute supplies alias, charge reference, nullable creation time, nullable reason alias and nullable status alias. A warning supplies alias, charge reference, nullable creation time, nullable fraud-type alias and nullable actionable flag. False and zero-time offsets are known values; null metadata remains unknown. No raw payment payload, amount, currency, customer/card identifier or credential has a dedicated input field.

A charge reference is exactly `known` with an alias, explicit `none`, or `unknown`. **`none` is an observation, not a missing-field default.** A legacy `charge: null`, including a row containing only `payment_intent`, does not justify `none` or a text-based join. Without proven normalization of the supported reference, the row must use `unknown`. No payment-intent lookup, alias inference or descriptive-label join occurs.

Each source is complete, partial or unavailable; unavailable collections must be empty. Complete describes the caller's selected normalized observations. It does not verify provider paging, collection permissions, common scope, full-account history or anonymization. A clipped intended selection must remain partial.

## Pair witnesses, chronology and denominator

The analyzer sorts both collections by ASCII row alias and retains all accepted fields. All **64 possible pairs** in the maximum 8-by-8 domain are represented in reciprocal matching, nonmatching or unknown index arrays. Indexes are ascending and point into the canonical arrays. Either explicit no-reference observation makes a pair nonmatching; two known aliases are compared exactly; remaining compatible unknown references yield unknown pairs.

Each matching pair also appears once in `associations`, ordered by dispute index then warning index. Known warning-minus-dispute time is negative for `before_dispute`, zero for `same_time` and positive for `after_dispute`; otherwise chronology is unknown and the delta null. Each source row independently retains its signed creation-minus-capture offset. A later warning remains an association without becoming a prior warning. Future times remain observations and degrade contextual quality.

Dispute classification has explicit precedence: no reference is inapplicable, an unknown reference remains unknown, and any matching warning establishes observed presence. With a known dispute reference but no match, unavailable or partial warnings leave the dispute unresolved. Complete warnings still leave it unresolved if any compatible warning reference is unknown. Only a complete selection with no matching or unknown pair yields a bounded no-match. A complete empty warning set can establish that negative for a known dispute reference; it cannot resolve an unknown dispute reference.

| Quantity | Meaning |
| --- | --- |
| `noWarningAssociationSharePercent` / score | Unlinked dispute rows divided by linked plus unlinked dispute rows, times 100, rounded to two decimals |
| `comparisonCoverage` / confidence | Exact comparable dispute rows divided by all dispute rows except explicit no-reference rows |
| Positive pair counts | Independent reference witnesses; multiple warnings never enlarge the dispute-row denominator |
| Repeated charge aliases | Separate dispute rows remain separately counted; there is no distinct-charge substitution |
| `dataQuality` | Complete only for complete sources and known references, metadata and nonfuture timestamps in every retained row, including inapplicable rows; unavailable only when both sources are unavailable; partial otherwise |

Metadata such as fraud type, reason, status and actionable flags does not change the reference association or fill the denominator. Coverage and data quality are independent. A partial warning source can have determinate positive matches and score zero while still having partial context.

No comparable dispute produces full typed unscored findings with a null share. A nonempty eligible unresolved selection has coverage zero; an empty eligible denominator has null coverage. Negative and unknown pairs, inapplicable rows, independent metadata, every offset and every source state remain present. The strict findings validator reconstructs the input and recomputes all canonical orders, witnesses, classifications, chronology, counts, ratios and quality.

The six original handler, handler-test, schema, types, metadata and index files are byte-identical to main90. The legacy live report mixes dispute rows with distinct disputed charges, labels reference joins as Radar coverage, omits a corresponding timestamp comparison for prior-warning prose and includes unsupported monitoring/rule-tuning advice. Those semantics and `stripe_fraud_coverage_gap_analysis` remain unqualified.

## Frozen literal MCP cases and independent review

The root authored and froze the complete scored and unscored literal expectations before reviewing the analyzer. The Stripe-only oracle SHA-256 is `2fc2b5e4e9f1b8205644af282efe487fdc825abd840cf69c2dded37fde380ea0`. The [combined checked-in fixture](https://github.com/gustavomhss/hugr_mcp/blob/70c86f26e9df29560ab1424b99121fae564c1e84/packages/runtime/test/issue-warning-function-cases.mjs) has SHA-256 `e535741cc1f4a15d33075e5a059615560e01de53bb9ba06af8bef2992b981459`. Expected findings are literal data; the fixture does not derive them from analyzers.

The scored case retains six disputes and six warnings: three linked disputes, one bounded unlinked dispute, one unknown and one inapplicable. Four comparable rows out of five eligible rows give **score 25 and coverage 0.8**. The full 36-pair table contains 7 matches, 24 nonmatches and 5 unknowns. Seven positive associations preserve two warnings before their disputes, one at the same time, one after and three unknown chronologies. Repeated charge references, multiple warnings, a future warning, nullable metadata and an explicit no-reference warning remain visible.

The unscored case keeps all twelve rows with a partial warning source. It retains **31 nonmatching and 5 unknown pairs** in both directions, five unresolved eligible disputes and one explicit inapplicable dispute. There is no positive association, no defensible aggregate no-match and no score. Coverage is zero, the share null and quality partial; individual negative pairs do not certify absence from an incomplete warning selection.

Independent Sentry code-agent review passed on the final provider commit and digest above. It checked the four candidate files, all six preserved originals and manually recalculated both complete literal oracles without analyzer or suite execution. The provider author did not read those oracles before the implementation handoff.

## Local provider validation sequence

Typecheck and the first complete Stripe suite passed: **615 tests / 31 files**, including **58 new tests** and all **557 previous regressions**. The passing suite was followed by an expansion of the existing boundary test to cover dense evidence with incomplete sources and long signed capture offsets, resolving a concrete remaining size-cap risk. The focused boundary case then passed; the other 57 new cases were outside that test-name selection.

After the first implementation commit, root source review found that the scored headline could call a partial warning selection complete. The final follow-up commit changes only that sentence to: `X / Y comparable supplied dispute rows have a confirmed no-match within the supplied warning selection.` It changes no contract, finding or arithmetic. The boundary case passed again after that wording correction; the full suite was not repeated for this sentence. The final measurements below supersede the earlier scored byte receipts by one byte.

No original regression, dependency, lockfile or workflow changed. The complete-suite result and the later focused checks have different scopes; the record does not represent a second full-suite run on the final one-line wording change.

## Candidate identity and validation

The recorded baseline is main90 `ed873a712d1ef67c24fecef8d6b8481aa186f646`, tree `26d54185fb8c01e85d8706d84d2a5ee7b9bdc276`. Its separate [PR #41 final Foundation run 48921121161](https://github.com/gustavomhss/hugr_mcp/actions/runs/48921121161), run number 235, attempt 1, passed **18/18 jobs**, including 90 scored + 90 unscored + 3 distinction installation cases, both text modes, exact evidence parity and all 11 excluded live SDK checks. That is historical 90-tool evidence, separate from the three batch42 additions and their final 93-tool gate.

The published batch42 candidate is [`70c86f26e9df29560ab1424b99121fae564c1e84`](https://github.com/gustavomhss/hugr_mcp/commit/70c86f26e9df29560ab1424b99121fae564c1e84), with tree `6e8539268fab432fc77ef19ad4749a9697062f73`, identical to the reviewed local runtime tree. Its actual CI checkout is `bf39f0a37f28b866bfe4edce673d931840d2ed44`, with ordered parents `ed873a712d1ef67c24fecef8d6b8481aa186f646` and `70c86f26e9df29560ab1424b99121fae564c1e84`, and that same tree. All seventeen jobs that performed a checkout identify this merge.

[Candidate Foundation CI 48923501797](https://github.com/gustavomhss/hugr_mcp/actions/runs/48923501797), run number 237, attempt 1, passed **18/18 jobs**. The aggregate gate recorded PLAN, CORE, WORKSPACE and STANDALONE successful. Root verified the completed run and critical receipts. An independent Sentry code-agent reviewer read all eighteen logs/conclusions, the seventeen checkout records and the merge identity, and compared all nine new measurement markers byte for byte with the local receipts: **PASS, no divergence**. No tests were repeated during that review.

This candidate's **production registry had 90 qualified / 108 imported IDs**. Its separate **isolated fixture registry contained only the 3 new candidates**. The candidate installation and isolated MCP tests therefore have different scope from the later final installation of 93 registered tools.

Local runtime commit `6e97ee436c14959c1623bb87a5f3f56d1a80f4d7`, tree `6e8539268fab432fc77ef19ad4749a9697062f73`, passed typecheck and **4 official-client tests / 1 file on the first execution**. Its five-file sorted path-plus-NUL-plus-bytes-plus-NUL digest is `24e0846f620dbd68fe8fcedebf2426d091ae80cdd9aed09a80f3b372b9a7e9f9`. Independent Sentry code-agent review confirmed that digest, the literal composition, strict schemas, fixed clock, full scored/unscored equality, error behavior and production quarantine without running analyzers or suites again. The six expected findings needed no adjustment to match the implementations.

| Gate | Recorded candidate result | Evidence boundary |
| --- | --- | --- |
| Local provider typecheck and suite | PASS, detailed above | Original regressions retained; local provider commit and focused checks are recorded precisely |
| Independent provider code-agent review | PASS | Source, tests, migration, export, preserved legacy files and both frozen literal oracles reviewed at the recorded digest |
| [Provider CI](https://github.com/gustavomhss/hugr_mcp/actions/runs/48923501797) | **615 tests / 31 files PASS**, typecheck PASS | Actual candidate checkout; exact provider byte marker agrees with the local receipt |
| Local official-client candidate | **4/4 PASS**, runtime typecheck PASS | Complete literal findings; JSON and Summary modes; complete unscored evidence; unsupported input rejected without echo; 3 candidate and 3 legacy names quarantined from the 90-tool production CLI |
| Independent runtime code-agent review | PASS | Exact five-file digest and six frozen literal cases; read-only review, no repeated suite |
| [Runtime CI](https://github.com/gustavomhss/hugr_mcp/actions/runs/48923501797) | **174 tests / 42 files PASS**, typecheck PASS | Includes all four batch tests through the official client and subprocess transport |
| [Candidate production-only installation](https://github.com/gustavomhss/hugr_mcp/actions/runs/48923501797) | **90 scored + 90 unscored + 3 distinction cases PASS** | Two text modes, full evidence parity, unrelated working directory, clean production dependencies and 11 excluded live SDK clients |
| Candidate inventory | **90 qualified / 108 imported IDs** | The production registry remains unchanged; only the separate three-tool fixture exposes the new candidates |
| Independent candidate CI code-agent review | PASS | All eighteen logs/conclusions, seventeen checkouts, ordered parents, matching tree and nine exact measurement markers verified |
| Final registration, installation and merge receipt | [PR #42](https://github.com/gustavomhss/hugr_mcp/pull/42) | Separate exact-content gate for 93 tools: 93 scored + 93 unscored + 3 distinction cases, both modes, registry parity, production dependencies only and 11 excluded live SDK clients |
| Live provider collection/authorization testing | N/A | Caller-supplied normalized observations; no live integration qualified |
| Comparable live, token, latency or model-utility benchmark | NOT_RUN | Serialization measurements do not establish these comparisons |

The candidate installation proves the existing **90-tool** production registry and isolated candidate compatibility. The promotion to **93 qualified / 108 imported IDs**, leaving **15 unqualified**, has a separate final registration, installation and merge receipt in [PR #42](https://github.com/gustavomhss/hugr_mcp/pull/42). The candidate run above does not claim the result of that later 93-tool gate. All 128 unique pending designs remain outside this batch. Code-agent reviews are not human GitHub approvals.

## Serialization measurements and limits

| Specified provider fixture | UTF-8 bytes |
| --- | ---: |
| Maximum-cardinality dense input | 4,662 |
| Dense canonical scored envelope | 18,530 |
| Sparse canonical scored envelope | 11,757 |
| Mixed canonical scored envelope | 15,100 |
| Dense, incomplete-source canonical scored envelope with long offsets | 19,001 |
| Complete unscored outer object | 7,831 |

`HUGR_WARNING_DISPUTE_ASSOCIATION_BOUND` records 8 disputes, 8 warnings, 64 pairs and 48-character aliases. Its final receipt has `providerCalls: 0` and `providerCallBasis: "source_review_only"`. All rows and pair witnesses survive, including in the largest measured incomplete-source case.

| Local isolated official-client object | UTF-8 bytes |
| --- | ---: |
| Full JSON MCP response | 18,464 |
| Summary MCP response | 9,230 |
| Identical scored structured content | 8,821 |
| Complete unscored structured object, identical in both modes | 3,975 |

The local `HUGR_ISSUE_WARNING_FUNCTION_STDIO` receipt reports the scored objects above and zero provider calls. `HUGR_ISSUE_WARNING_FUNCTION_UNSCORED` records `findingsParity: true` and `textModes: 2`. The candidate provider and runtime CI markers exactly match these local measurements; root and the independent CI reviewer confirmed all nine batch receipts.

The unchanged **20,000-byte cap applies to the canonical scored envelope or complete unscored outer object**, not duplicated text-plus-structured MCP transport. Inputs beyond the 8-by-8 contract are rejected before analysis. Nothing is truncated to make the fixtures fit. These are specified-fixture measurements at a fixed report clock, not an exhaustive mathematical maximum, token savings, latency or model-utility comparison.

No Radar effectiveness, fraud prevention, dispute rate, financial exposure, monitoring-program compliance, detection latency or rule suitability is established. The analyzer loads no credentials, reads no files, makes no provider calls, stores no history and performs no payment, rule change or remediation. Provider-call absence is **source-review-only**, not network tracing. Live permissions, pagination, retries, rate limits and upstream cancellation remain outside qualification. MIT, free, self-hosted operation and the absence of a required HuGR account remain unchanged.
