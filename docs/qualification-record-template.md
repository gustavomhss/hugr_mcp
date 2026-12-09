# Qualification record template

Copy to `evidence/<provider>/<tool>.md` for an actual tool review. This template is not evidence. Keep the catalog status unchanged until the review is complete. Never use a placeholder commit or run ID as a passing result.

## Identity and scope
- Catalog ID and MCP name:
- Exact reviewed commit:
- Operator question and supported scenarios:
- Explicitly excluded scenarios:
- Required / optional observations, operator-owned configuration and permissions:
- Read-only operations, call/page/record/size limits, cancellation behavior:

## Semantics and parity
- Input and findings schema paths:
- Definition of verdict, score, denominator, confidence and degradation:
- Missing/empty/partial/denied/malformed behavior:
- Evidence retained and any unsupported legacy claims retired:
- Impact or savings claims, supporting observations, assumptions and unknowns:

## Validation record
| Gate | Result (PASS / FAIL / NOT_RUN / N/A) | Evidence |
| --- | --- | --- |
| Frozen install and all relevant typechecks | | |
| Original regression tests retained | | |
| Deterministic analysis, boundaries and failure fixtures | | |
| Explicit local configuration and scoped provider integration | | |
| Canonical output and size limits | | |
| Official SDK discovery/invocation with mocked or authorized sandbox data | | |
| Benchmark with comparable baseline and documented tradeoffs | | |
| Review of permissions, data handling and limitations | | |

For each PASS cite actual commit, CI run/job or reproducible test and observed outcome. An N/A requires an explanation. Distinguish mocked provider tests from real authorized sandbox tests. Live provider testing is not implied by mock success.

## Benchmark
Record fixture, baseline, actual byte counts, logical API calls, evidence outcomes and known differences. Token counts, end-to-end latency and agent decision accuracy require separate measurement; do not convert bytes to tokens or claim superior quality solely from serialization size.

## Decision
- Remaining blockers / scope limitations:
- Reviewer and outcome:
- Catalog promotion and registry changes, if accepted:

Any failed or missing required gate blocks promotion. Review and CI evidence must correspond to the implementation actually being promoted; a green repository baseline alone is not sufficient.
