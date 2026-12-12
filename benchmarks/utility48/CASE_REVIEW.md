# Utility48 independent case and oracle review

## Review boundary

Reviewer: the independent protocol-review agent, `/root/utility_protocol_review`. Case author: `/root/utility_case_design`. This review was completed before measured consumer sessions and before any production snapshot output for these cases was supplied to the reviewer.

The reviewer read the public task prompts, answer schemas, all seven synthetic source files, the expected answers and rubric definitions. Public migration contracts were used to check the direction of dependency edges, route-identity requirements, requested-field semantics and the distinction between missing evidence and observed zero. No product analyzer, product test or candidate output was executed or used as an oracle. Existing historical examples in public migration documents were visible; this is not a claim that the reviewer had never seen any example of the tool's semantics.

**Outcome: PASS for pre-execution case/oracle consistency.** This establishes neither consumer performance nor utility. Those require the separate paired sessions and evaluation.

## Independent recomputation

| Case | Independently checked expected result |
| --- | --- |
| `payments-complete` | The four rows contain 261 attempts: 179 succeeded, 38 failed, 30 pending and 14 unknown. The resolved denominator is 217, giving 17.51%. `partner-api` leads by failure percentage: 12/41 = 29.27%, compared with 17/109 = 15.60% for `north-web` and 9/67 = 13.43% for `mobile-app`. `north-web` leads by failed count. `kiosk` is observed empty. |
| `payments-unresolved` | The rows contain 50 observed attempts, all unresolved: 30 pending and 20 unknown. The resolved denominator is zero; the percentage and both rankings are null under the public task rule. `kiosk` remains an observed empty cohort. Partial selection cannot describe omitted cohorts. |
| `dependencies-complete` | Nine nodes and nine directed edges. `api` and `worker` directly depend on `database`. Adding `checkout`, `scheduler` and `notifier` gives five distinct non-focus dependents out of eight, or 62.5%. The complement is `audit`, `dashboard`, `metrics`. Observed cycle components are the `audit` self-loop and the `dashboard`/`metrics` pair. |
| `dependencies-partial` | Observed edges are `api -> database` and `checkout -> api`. The two observed dependents remain known; all five selected non-focus services remain in the denominator, giving 40%. `api` and `audit` have partial lists; `worker` is unavailable. `standby` has a complete empty list. No cycle is observed, and missing edges cannot be ruled out. |
| `routes-complete` | Three routes match, `store/checkout` differs and `store/legacy` is explicitly absent. All five are determinate, giving (1+1)/5 = 40%. Checkout matches type, differs in destination and has extra method `PUT` with no missing requested method. `dashboard/landing` has no requested method criterion. Matching route aliases in different projects remain separate. |
| `routes-unresolved` | All three requested routes are unresolved: `dashboard/status` has no supplied lookup; `store/checkout` has known matching type/destination but unknown methods; `store/landing` returned the wrong project. The denominator is zero and the share is null. `dashboard/archive` is an unused lookup. No method-set difference is established. |
| `raw-control` | The one matching `store/webhook` observation directly supplies methods `GET` and `POST`, destination `queue`, and no evidence of authorization enforcement. Composite analysis is unnecessary to answer the inventory question. |

The selected next-action labels follow the available evidence: inspect failure reasons for the complete payment selection; collect unresolved/missing evidence for its incomplete counterpart; review observed dependents or collect incomplete dependency lists; review confirmed route deviations or collect correct-scope and missing route configuration. No case supports a root-cause, actual-impact or authorization-enforcement claim.

The reviewer also checked all seven rubric definitions programmatically: each totals 100 points; every required top-level answer field appears exactly once across its rubric items; expected-answer fields match the public required-field set. All sources start at a null cursor. There are twelve source pages in total. These checks parsed JSON and compared fixture metadata; they did not invoke product analysis.

The independent source review of `grade.mjs` and `grade.test.mjs` found the same policy implemented: exact field comparison without object-key ordering, public-schema validation, full rubric coverage, rejection of duplicated rubric fields, and no automatic conversion of critical-error review prompts into observed failures. Wrong denominators, omitted evidence, extra fields and malformed rubrics are covered by the root's focused grader tests. The reviewer inspected those tests rather than claiming another independent test execution. A schema-invalid answer can retain partial field credit but cannot be marked fully correct.

## Fairness and scope observations

The sources are common to both arms. Payment data contains per-cohort aggregates as a source observation, so the study does not measure collection of individual payment events. Both arms receive those same aggregates. A HuGR consumer must still retrieve pages, map aliases and field names, prepare the input and pay the additional invocation if it chooses one.

The prompts explicitly define the desired denominator and important evidence limits. This makes the operator task reproducible in both arms; it does not measure whether a model independently invents those requirements from an ambiguous incident report. Public instructions mention no private expected counts, rankings or classifications. The raw control intentionally permits a direct answer.

The answer contracts retain known requested criteria in the unresolved route case. This makes loss of useful unscored findings observable. The methods question is conditional on a known requested comparison; unknown or unrequested methods must not generate fabricated differences.

The review found no task/oracle divergence requiring correction. It reviewed the case author's pre-freeze addition of `matchedRequestedCriteria` and `differentRequestedCriteria`; those fields preserve useful facts in the unresolved case. No consumer result or analyzer output motivated that addition.

## Reviewed content identities

Paths are relative to `benchmarks/utility48`. Data was committed by the case author as `f4efaec6e2ad19be1da650e05b1b0cb1afe6ec90`. Later changes to these bytes require a new review or an explicit scoped review amendment before the study freezes.

| Path | Bytes | SHA-256 |
| --- | ---: | --- |
| `public/cases.json` | 26,576 | `f33407f006b18212778289030c4ac475e4697a782b1891c72a96cd5d4e70f743` |
| `private/oracles.json` | 21,527 | `0de9b6859398289ecce933bec86b8d8a903938b6c1eead40211e8630208c63be` |
| `public/sources/dependencies-complete.json` | 3,442 | `21e6113dc966f8cf893bae2f3ae7af46f455dce8ad6cd544d436e4b62ae71596` |
| `public/sources/dependencies-partial.json` | 2,710 | `9a6a41bd6c64bf3106e35002419d341ada787ef0c975f003dd182f8426717d85` |
| `public/sources/payments-complete.json` | 2,294 | `43bdf2feb56efbf0c4a64d9d72e5598e379feed7419a3b7544cf91784753c164` |
| `public/sources/payments-unresolved.json` | 2,047 | `937347d22a9f5aec4e1aad7ddd4ab54112c1b1ad23c4bd35eb6b4e5dda6d3479` |
| `public/sources/raw-control.json` | 2,742 | `599c0ef809237429670e0447d978996d50ff5707be724286cb2e6d1572b6da5a` |
| `public/sources/routes-complete.json` | 6,354 | `9f69f0ace6edf2ed1589640bc2a74c219688326d3691c3a87a262062d2a079d9` |
| `public/sources/routes-unresolved.json` | 4,971 | `56398abf8f55d5c5dcc6c1bde2601538d35bfd8158b4249d3e13abdffddfa9af` |
