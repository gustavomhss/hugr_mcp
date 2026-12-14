# Collect a Studio question on your own host

All eight Studio templates have a collection path in the source checkout. A question can travel unchanged between operators. Keep the host JSON, credentials and data private. The CLI reads the selected providers once at startup. The public Studio runs offline. [Run Studio locally](README.md#run-studio-with-local-providers) to configure sources and run the same checks through a form.

| Question | What the host reads |
| --- | --- |
| Paid orders, order reconciliation, verified order change | Selected Stripe charges or AbacatePay checkouts linked to the same order population |
| Completed work, count reconciliation, verified change | REST or GraphQL endpoints implementing the cohort contract below |
| Cloud usage cost | Existing, version-pinned FOCUS CSV exports in S3 or Azure Blob Storage |
| [Checkout overlap](checkout-live.md) | Deployment, latency and payment APIs, plus the operator's postings if revenue is selected |

## From Studio to MCP

The [1.4 launcher](preview.md) can [save a private profile and copy MCP settings](saved.md) directly in local Studio. Use the following separate source launcher for manually maintained host files.

Install with `pnpm install --frozen-lockfile` at the repository root. Use Node 22.12+ from `packages/runtime`. For example, to check a change against two independent work counts, use the bundled question or supply a Studio export.

```sh
cd packages/runtime
question=examples/recipes/verified-change.json
umask 077
host=$(mktemp)
node --import tsx bin/smart-queries.mjs init-live "$question" > "$host"
```

Edit that private file. Drafts deliberately have a blank scope and `synthetic: true`, so they cannot run against providers. Fill in the mappings and any required attestations, set a non-sensitive scope alias and change `synthetic` to `false`. Keep `asOf: "now"` for API reads. Check the two periods, which default to the previous two full UTC days. Times are Unix seconds with an inclusive start and exclusive end. Only mark a source `complete` when it covers the selected population. A partial source blocks an unqualified answer.

```sh
node --import tsx bin/smart-queries.mjs check "$question" "$host"
node --import tsx bin/smart-queries.mjs run-live "$question" "$host"
# Alternatively start one frozen, empty-argument MCP tool over stdio.
node --import tsx bin/smart-queries.mjs serve-live "$question" "$host"
```

`check` is offline and validates the plan without checking credentials or reaching the services. `run-live` and `serve-live` require an all-API selection. The file commands `run` and `serve` reject API selections. Operators can also hand-author v1 recipes supported by the compiler. The template generator covers Studio shapes and v2 checkout subsets.

A source is collected once even when several steps use it. Simple comparisons can point both roles at one provider. Remove the unused source and any unused identifiers. Reconciliation requires two distinct providers. A different endpoint alone cannot prove independent evidence. Keep sources aligned in scope and time. The cutoff records the start of a sequential collection, so provider state can change between reads. Restart to refresh. Session time is bounded by 60 seconds and provider charges are unknown.

## Work counts

For the generated `verified_change` draft provide the selected `cohorts` and the following variables in the host environment. Only configured sources are required. Endpoints must use HTTPS, without embedded credentials, query parameters or fragments. Use separate read-only bearer tokens. No endpoint or token can come from the recipe, host JSON or MCP arguments.

| Binding | URL | Token |
| --- | --- | --- |
| `rest` | `HUGR_WORK_REST_URL` | `HUGR_WORK_REST_TOKEN` |
| `graphql` | `HUGR_WORK_GRAPHQL_URL` | `HUGR_WORK_GRAPHQL_TOKEN` |

REST uses GET with `scope`, `start`, `end`, repeated `cohorts`, `limit` and an optional `cursor`. A page looks like this.

```json
{"rows":[{"id":"period-a","scope":"shop","cohort":"fast","at":1735689600,"numerator":80,"denominator":100}],"nextCursor":null}
```

GraphQL uses a fixed read operation over POST. It expects the same page inside `data.cohortEvidence`.

```graphql
query CohortEvidence($scope:String!, $start:Int!, $end:Int!, $cohorts:[String!]!, $first:Int!, $after:String) {
  cohortEvidence(scope:$scope, start:$start, end:$end, cohorts:$cohorts, first:$first, after:$after) {
    rows { id scope cohort at numerator denominator }
    nextCursor
  }
}
```

Both endpoints must implement this contract. Each record represents disjoint completed and eligible counts at a UTC timestamp. Repeated keys, missing cohorts or a truncated result prevent a complete comparison. Each source is limited to four pages, 128 records, 1 MiB and ten seconds. A source disagreement blocks a verified headline even if the primary change looks plausible.

## Fully paid orders

Use `examples/recipes/paid-orders.json` or either Studio order reconciliation question. Map up to 32 independently selected orders with one provider ID per selected provider. Each provider verifies the entire population, including both periods. The host defines the order alias, creation second, expected value in BRL centavos and independent paid reference. Set `live` to match production or test data. Confirm the BRL, one-time and no-adjustment attestations only when supported.

- [Stripe](https://docs.stripe.com/api/charges/retrieve) uses `STRIPE_SECRET_KEY`, a charge ID and `metadata.order_alias`.
- [AbacatePay](https://docs.abacatepay.com/pages/payment/list) uses `ABACATEPAY_API_KEY`, an exact checkout ID and `externalId`.

The result compares the full face value by creation time. Partial captures, refunds or an unproved order link block a complete answer. Posted revenue and settlement require different evidence. No order discovery or merchant-wide scan is performed. Each provider permits 32 requests and 2 MiB total.

## FOCUS usage cost

Use `examples/recipes/cloud-cost.json`. The operator provides a resource mapping and attests workload equivalence. Reads fetch an existing uncompressed UTF-8 [FOCUS 1.0](https://focus.finops.org/focus-specification/v1-0/) CSV per source. Prepare one scoped object containing only the selected billing account, exact resource, currency and bound periods. The collector neither starts export jobs nor lists storage. A general invoice or a differently defined cost metric cannot substitute for usage BilledCost.

- [AWS S3](https://docs.aws.amazon.com/cli/latest/reference/s3api/get-object.html) uses AWS CLI v2 with explicit `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` and optional `AWS_SESSION_TOKEN`. Supply `region`, expected bucket owner `accountId`, `bucket`, `key` and immutable `versionId`. The CLI writes a bounded range to a fresh private temporary directory removed after the read.
- [Azure Blob Storage](https://learn.microsoft.com/en-us/rest/api/storageservices/get-blob) uses `AZURE_STORAGE_ACCESS_TOKEN` with blob read access. Supply `storageAccount`, `container`, `key` and the blob's unquoted ETag such as `0x8DABCD123456789`. A conditional GET must match the supplied version.

Each object permits 1 MiB and 15 seconds. The reader requires unique headers, keeps the following columns and ignores additional columns. Timestamps must include a timezone and represent whole seconds. Charges cannot cross a boundary. Each bound period accepts up to 48 Usage records with an empty ChargeClass and at most six decimal places. Leave `confirmedZero` empty. No rows means incomplete evidence. Costs are signed millionths of the billing currency.

```csv
BillingAccountId,ResourceId,BillingCurrency,ChargePeriodStart,ChargePeriodEnd,ChargeCategory,ChargeClass,BilledCost
billing-a,checkout-a,USD,2026-11-01T00:00:00Z,2026-11-02T00:00:00Z,Usage,,120.250000
```

## Verification

Run `node --import tsx --test providers/recipe-sources.test.mjs providers/recipe-live.test.mjs` from `packages/runtime`. The v1 suite uses injected HTTP and AWS CLI responses and exercises the local MCP server. The v2 checkout [public GitHub probe](checkout-live.md) is separate. These tests do not establish authenticated account acceptance.
