# PagerDuty grouping session — connected candidate

## Decision and scope

The next selected collection path is **PagerDuty alert grouping for one explicitly bound service**. The operator question is: which grouping strategy and time window are reported for this service, and which observations are missing or inconsistent?

This candidate reports a numeric window only for the `time` strategy, in seconds; zero means grouping until the incident is resolved. Other recognized strategies return `strategy_only`, without inferring a time window.

The local session connects the existing REST inspector to bounded HTTP reads. A separate observation adapter now exposes it through an isolated MCP candidate host. Both remain development exports from the checkout, outside the qualified production registry and v0.1.0 offline archive. The 108 qualified registrations and their contracts remain unchanged.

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

This collection result is **not a canonical MCP envelope**. Its final candidate report retains a six-MiB bound, separate from the 20,000-byte canonical-object limit. The observation adapter admits the whole report when the complete wrapper fits that smaller boundary and returns `payload_too_large` otherwise. It does not reduce the session's limits, truncate evidence or substitute an unavailable-source finding. An oversized MCP call provides no report; the original programmatic session remains available with its existing contract. Transport duplication does not change the canonical limit.

## Isolated MCP observation adapter

A successfully observed configuration is an ordinary successful observation even when it has no meaningful numeric score. The existing `hugr/1` envelope requires a score. This session does not invent one, label a valid observation `insufficient_evidence`, or relax any existing offline contract to make the new question fit.

The separate [observation-result contract](observation-result.md) supplies `{ protocol: "hugr/observation/1", tool, findings }`. Findings contain exactly `{ scope, answer, observations }`. A strict semantic validator recomputes the complete read sequence and answer from the retained projections, including page/detail linkage, coverage, identity and cursor fingerprints. It preserves explicit nulls, omitted metadata and complete pages even when the inspector stops at a conflicting row.

`createPagerDutyGroupingObservationContext(env, fetcher?)`, exported from `@hugr/pagerduty/grouping-observation-pilot`, snapshots only the four configuration variables above and uses the original session factory for validation. Its frozen public scope contains only the service ID and name; credentials remain in the original session. All-absent configuration returns `null`.

The runtime candidate `pd_service_grouping_observation` accepts exactly `{}`. Its host supplies that context and the adapter invokes the session for the fixed service name. Caller-supplied scope, credential, endpoint or cursor arguments are rejected before reads. Missing host configuration produces `not_configured`. The candidate is placed in an explicit one-entry map passed to the existing stdio server; it is not imported by the production CLI or qualified registry.

Official-client tests check discovery before calls, rediscovery, full JSON/Summary parity, independent literal results and atomic overflow. The Linux standalone-install job also runs a dependency-only candidate smoke from an unrelated working directory, using the official client and a fixed synthetic HTTP host. This is installation evidence for the candidate test host, not an archive release or live account acceptance. See the [observation evidence](../evidence/pagerduty/service_grouping_observation.md).

## Validation boundary

The checkout provides a [one-execution capture command](pagerduty-live-capture.md) for a future authorized account check. Preflight makes no provider calls; live execution is explicit, uses the official client and saves the complete returned MCP result with a local receipt. The command was delivered without an available live account, so real-account acceptance remains `NOT_RUN`. Its synthetic installation proof does not change that status.

The session tests use controlled HTTP requests and responses to verify actual URL, method and header construction, scope and identity checks, page/detail linkage, bounded bodies, malformed data, typed failures, timeout, cancellation, closure and evidence retention. They are transport and integration fixtures, not calls to a real PagerDuty account.

An authorized live validation still requires a selected account, region, service and read credential. It must observe the real feature availability, response fields and pagination for that account. A separate utility assessment must apply to the selected REST/host contract before claiming task-level gains. The old synthetic token result is retained as prioritization evidence, not transferred to this implementation.

The local transport/configuration implementation, additive observation contract and isolated installed-MCP path have separate regression evidence. Authorized live acceptance, representative utility for this REST contract, catalog metadata changes and production registration remain separate gates. The implementation PR records the exact candidate tests, Linux CI revision and merge outcome; no isolated test promotes this candidate automatically.
