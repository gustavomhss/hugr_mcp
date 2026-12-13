# Read provider data for a decision

This optional launcher collects records **when the MCP process starts**. The client lists and calls only the selected decisions. Each call works from that snapshot, including repeat calls with new thresholds. Restart to refresh. Use the [experimental archive](../../../docs/experimental-package-readme.md) to run it without a checkout or workspace dependencies; replace the source launcher path in this guide with the absolute packaged `bin/hugr-mcp-experimental.mjs` path. The 108-tool offline command and its standalone archive stay unchanged.

Use `--preflight /absolute/private/selection.json` to check local configuration before collection. To share the latest batch with an MCP process that has no provider credentials, [enable encrypted replay](history.md#query-a-scheduled-collection). The [history guide](history.md) also covers optional cross-session comparisons and importing refreshed evidence. Without these options, the selection remains stateless.

## Run a scoped session

Use Node 22.12+ with the repository's frozen workspace dependencies. Choose a provider below and prepare a private JSON file outside the checkout. Use a dedicated, read-only credential for the selected resources in the process environment. A sample for the Supabase recovery decision follows. Replace the synthetic project reference with an authorized project reference.

```json
{
  "version": 1,
  "sources": [
    {
      "id": "supabase/pitr_restore_readiness",
      "options": { "ref": "abcdefghijklmnopqrst", "project": "shop" }
    }
  ]
}
```

From the repository root, inspect the available configuration schemas without network access and launch the server with your file.

```sh
node packages/runtime/bin/local-decisions.mjs --provider-schemas
node packages/runtime/bin/local-decisions.mjs --providers /absolute/path/to/selection.json
```

In an MCP client, use `node` as the command, followed by the absolute launcher path, `--providers` and the absolute selection path as three arguments. For this example, supply `SUPABASE_ACCESS_TOKEN` through your host's secret manager. Call `supabase_recovery_point` with the project alias, incident time in Unix seconds and allowed distance in seconds, for example `{"project":"shop","incidentAt":1699999800,"toleranceSeconds":300}`. Choose an incident in the actual coverage interval. The response identifies the prior reported point and distance. A successful restore requires separate evidence.

## Let the host fill fixed arguments

Set `"bindScope": true` beside `version` in the selection file to have the host supply every query field that it fixes at collection. For the example above the client sends only `{"incidentAt":1699999800,"toleranceSeconds":300}`. For a decision with all arguments fixed, send `{}`. This does not enable additional provider lookups.

The tool description lists the fixed values. They are omitted from the client input schema, and an attempt to send one of them is rejected even if it matches. The host validates the reconstructed query and returns the full query in `findings.query`. Replay uses the same fields and values and requires the same selection. With the option omitted, continue supplying all fields marked `const` as before.

## Select sources

Choose one or more distinct inventory IDs. Each row in `sources` has `id`, `options` and an optional `connection` object. The examples linked from each guide contain matching host options, query and synthetic upstream replies. Copy only the scoped options, replace illustrative identifiers and times, and supply your own independent evidence where required. Never put tokens in JSON. Use non-sensitive aliases and a trusted, immutable configuration. The generated schemas describe structure. Additional consistency checks run during collection.

| Guide and examples | Environment variables | Connection |
| --- | --- | --- |
| [Stripe](stripe.md) | `STRIPE_SECRET_KEY` | Optional `{"connectedAccount":"acct_..."}` for delegated reads |
| [PagerDuty](pagerduty.md) | `PAGERDUTY_API_TOKEN` | Required `{"region":"us"}` or `{"region":"eu"}` |
| [Cloudflare](cloudflare.md) | `CLOUDFLARE_API_TOKEN` | Omit |
| [Supabase](supabase.md) | `SUPABASE_ACCESS_TOKEN` | Omit |
| [Sentry](sentry.md) | `SENTRY_AUTH_TOKEN` | Required region of `global`, `us` or `de` in `{"region":"global"}` |
| [Vercel](vercel.md) | `VERCEL_TOKEN` | Omit |
| [AWS metrics and logs](aws-metrics.md) and [AWS records](aws-records.md) | `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, and `AWS_SESSION_TOKEN` for temporary credentials | Required `{"accountId":"123456789012","region":"us-east-1"}` |

Use AWS CLI v2 from a trusted PATH for AWS sources. The host uses explicit environment credentials, checks STS account identity per source, and limits CLI calls to named read operations in commercial regions. Cost Explorer uses us-east-1 and requires explicit consent to request charges. Provider plans and API requests can incur fees. See [AWS CLI configuration](https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-envvars.html) and [Sentry regions](https://docs.sentry.io/api/).

Each guide below lists opt-in selectors and their permissions. Examples include [one Lambda target](aws-metrics.md#check-a-single-lambda-proposal-without-maintaining-a-function-list), [one customer’s payment window](stripe.md#one-customers-payment-attempts) and [active subscribers to a price](stripe.md#all-active-subscribers-to-a-price). Each requires explicit host configuration. The MCP client cannot expand the selection.

## Coverage and boundaries

Some providers expose the observations directly. A deployment history can establish which revisions recovered. Comparing payments to approved amounts requires a separate approval record. Supabase cost review and Cloudflare device posture currently verify scope and identity via the provider and require external statements or evaluations. Instrumented Sentry Logs are prerequisites for the request and notification receipt analyses. Check each guide before relying on an answer.

- Every client connected to this process can query all selected sources. Use a separate session per authorized audience. Clients cannot supply URLs, headers, commands, files, raw responses or SQL. By default, fixed query values appear as `const` in the input schema. Both modes enforce scope during invocation.
- Data collection is sequential within a source and runs for up to three sources concurrently. The per-source description reports the start time. Reads across pages and sources are not atomic. Retention, sampling, delayed ingestion, attestations and competing writes can affect results. The source digest covers normalized observations, including any supplied host evidence.
- Configuration is limited to a 1 MiB regular file. Each source permits 32 reads including AWS identity verification, 2 MiB per reply, 15 seconds per request, 60 seconds per source, 180 seconds overall. There are no automatic retries. Configure enough client startup time. Minimize the selection for shorter startup.
- An invalid selection, unavailable required data or transport error stops startup without exposing partial tools, except where a provider guide explicitly permits a validated partial observation. The [current Stripe refund mode](stripe.md#current-refund-status) retains validated rows with explicit coverage and interruption; final totals remain unknown until coverage is complete. Check safe stderr codes such as `not_configured`, `access_denied`, `scope_mismatch`, `invalid_config`, `not_found`, `rate_limited`, `timeout`, `read_limit`, `response_too_large`, `invalid_response`, `upstream_failed` or `invalid_observation`. A valid diagnostic may explicitly report incomplete evidence.

## Reproduce the simulated checks

```sh
cd packages/runtime
node --import tsx --test providers/*.test.mjs
node --import tsx test/provider-decisions-smoke.mjs
node --import tsx test/history-smoke.mjs
```

The checks substitute synthetic HTTP responses and AWS command results. They exercise the existing analyzers, official MCP client, a separate stdio process and rejected calls. The authors supplied the simulated data. These checks do not qualify live accounts, endpoint compatibility, end-to-end operator effort or production registration.
