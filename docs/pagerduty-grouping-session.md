# PagerDuty grouping session — connected candidate

## Decision and scope

The next selected collection path is **PagerDuty alert grouping for one explicitly bound service**. The operator question is: which grouping strategy and time window are reported for this service, and which observations are missing or inconsistent?

This candidate reports a numeric window only for the `time` strategy, in seconds; zero means grouping until the incident is resolved. Other recognized strategies return `strategy_only`, without inferring a time window.

The local session connects the existing REST inspector to bounded HTTP reads. It is a development export from the checkout, not a qualified MCP adapter or part of the v0.1.0 offline archive. The 108 qualified registrations and their contracts remain unchanged.

PagerDuty was selected because the earlier [operator comparison](../evidence/agent-utility/workflows.md) and [holdout](../evidence/agent-utility/holdout.md) justify investigating this question. Those model results used an earlier normalized fixture contract. They do not establish the utility or correctness of this HTTP session. The [REST evidence](../evidence/agent-utility/pagerduty-rest.md) retains that distinction.

## Local configuration

The operator supplies all four variables in the host environment. Import `createPagerDutyGroupingSession` from the development export `@hugr/pagerduty/grouping-session-pilot` and call `createPagerDutyGroupingSession(env)`. The factory returns `null` when all four are absent and rejects partial or invalid configuration without printing supplied values.

| Variable | Meaning |
| --- | --- |
| `HUGR_PAGERDUTY_API_TOKEN` | Operator-owned API token with the required read access. It is used only in the Authorization header. |
| `HUGR_PAGERDUTY_REGION` | Explicit `us` or `eu`, selecting the corresponding fixed PagerDuty API origin. |
| `HUGR_PAGERDUTY_SERVICE_ID` | The one service the operator authorizes this session to inspect. |
| `HUGR_PAGERDUTY_SERVICE_NAME` | Exact service name expected alongside that ID. A mismatch does not authorize another service. |

The default HTTP transport uses `https://api.pagerduty.com` or `https://api.eu.pagerduty.com`. It accepts no arbitrary endpoint or implicit credential discovery. A different caller-supplied service name is outside scope and causes no provider reads. The session does not create, update or delete provider resources.

## Read contract and limits

Each inspection can perform at most six GETs: one service lookup, up to four grouping-setting pages and one detail lookup. A detail ID must have appeared in a validated list for the bound service during that same inspection. The session rejects unexpected paths and query fields.

The list uses the explicit service filter, `total=true`, `limit=100` and opaque cursor pagination. The inspector confirms complete coverage only when the returned numeric total matches the collected records. Missing or null total remains `coverage_unknown`; a cursor alone does not become proof of absence. The [pinned PagerDuty API schema](https://github.com/PagerDuty/api-schema/blob/adc095352b94db9b3c6392733c9ac18e18c21186/reference/REST/openapiv3.json) documents opt-in totals and cursor pagination. Region and authentication references are [service regions](https://docs.pagerduty.com/get-started/service-regions) and [REST authentication](https://docs.pagerduty.com/developer/authentication).

Each request has a five-second deadline covering headers and body, with a one-MiB body limit. There are no implicit retries or followed redirects. The caller's abort signal and session closure cancel in-flight work and reject with a fixed error, without a completed report. Concurrent inspections keep separate reference sets and read budgets.

The result is `{ answer, observations }`: the typed answer and the accepted projection of every observed read, plus typed reasons for unavailable or malformed observations. Earlier accepted evidence remains available when a later read fails. Shared-setting member service IDs remain because the inspector compares list and detail associations; their names and arbitrary metadata are discarded. Cursor values, including each page's requested cursor, are retained as SHA-256 fingerprints. Unvalidated response fields, credential-bearing text and arbitrary exception messages are not copied into the report.

This collection result is **not a canonical MCP envelope**. Its final candidate report has a six-MiB bound, separate from the existing 20,000-byte canonical-object limit. A production adapter must define a source/output budget that preserves all accepted findings within that boundary; transport duplication does not change the canonical limit.

## Explicit contract gate before MCP promotion

A successfully observed configuration is an ordinary successful observation even when it has no meaningful numeric score. The existing `hugr/1` envelope requires a score. This session does not invent one, label a valid observation `insufficient_evidence`, or relax any existing offline contract to make the new question fit.

Promotion therefore requires a separately reviewed observation-result contract with a validated output schema, explicit source states and complete findings. That adapter must then pass the official-client and installed stdio gates. Until then, this session remains outside the production registry and the public archive.

## Validation boundary

The session tests use controlled HTTP requests and responses to verify actual URL, method and header construction, scope and identity checks, page/detail linkage, bounded bodies, malformed data, typed failures, timeout, cancellation, closure and evidence retention. They are transport and integration fixtures, not calls to a real PagerDuty account.

An authorized live validation still requires a selected account, region, service and read credential. It must observe the real feature availability, response fields and pagination for that account. A separate utility assessment must apply to the selected REST/host contract before claiming task-level gains. The old synthetic token result is retained as prioritization evidence, not transferred to this implementation.

This block closes the local transport/configuration implementation and its Linux regression gate. It does not close the observation-result contract, installed MCP promotion, authorized live acceptance or representative utility decision. The implementation PR records the exact tests and CI revision.
