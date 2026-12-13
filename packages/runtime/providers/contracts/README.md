# Official API review of the 108 mock scenarios

The files below map each existing catalog ID to the operations used by its experimental adapter, links to the official references, and the result of reviewing its examples. Look up the ID from the host selection. Additional modes can use operations absent from the default example.

| Review | IDs | Scope |
| --- | ---: | --- |
| [AWS](aws.json) | 24 | CloudWatch, EC2, IAM, Lambda, RDS and security records |
| [PagerDuty and Stripe](billing.json) | 27 | Incidents, schedules, service metadata, billing, payments and Issuing |
| [Cloudflare and Sentry](edge.json) | 28 | Account records, configuration, issue data and event queries |
| [Supabase and Vercel](deploy.json) | 29 | Management, deployments, build and project records |

## What was checked

The review covers the request and response fields used by these diagnostics. Positive examples are projections of provider responses. A test can omit unrelated response fields. Deliberately malformed responses, missing data and conflicting records exercise rejection or partial coverage. No account or API key is needed to reproduce the synthetic checks.

- **checked** means no task-specific correction was needed for the reviewed fields.
- **corrected** means a fixture, request, interpretation or test for that task needed a correction.
- **local** means the adapter has no live request mode. Its inputs are host records or local projections. The note identifies any external format used.
- **partial** identifies a gap in what the official material could establish.

The shared transport also follows the [PagerDuty REST schema](https://github.com/PagerDuty/api-schema/blob/a46b03f8acd06df9db1cf873c6d1754b9bba175c/reference/REST/openapiv3.json) for the API key, v2 Accept header and JSON Content-Type. This common change is counted separately from task-specific corrections. Additional transport references cover [Sentry regions](https://docs.sentry.io/api/), [Sentry tokens](https://docs.sentry.io/api/auth/), [Cloudflare tokens](https://developers.cloudflare.com/fundamentals/api/how-to/make-api-calls/), [Stripe authentication](https://docs.stripe.com/api/authentication), [connected accounts](https://docs.stripe.com/connect/authentication), [Supabase](https://api.supabase.com/api/v1-json), [Vercel](https://openapi.vercel.sh/) and [AWS identity](https://docs.aws.amazon.com/cli/latest/reference/sts/get-caller-identity.html).

## Reproduce the offline checks

From `packages/runtime` with dependencies installed, run

```sh
node --import tsx --test providers/*.test.mjs providers/tasks/*.test.mjs
node --import tsx test/provider-decisions-smoke.mjs
node test/provider-tasks.mjs --all
node --import tsx test/history-smoke.mjs
```

The tests compare the reviewed IDs with the catalog, check local versus provider capability, and match the simulated requests in these three runners against the reviewed method and path or AWS CLI operation for the exact ID. Provider-specific tests cover parameters, response fields and interpretation. The checks do not download specifications at runtime. Refresh the references and review the fixtures together when a provider changes. Optional modes have targeted tests. No conclusions are drawn about live permissions, account configuration, reliability or latency.

## Specification snapshots

The audit used AWS CLI v2 documentation and Botocore 1.44.23 service models. Sentry references point to the operation pages, including endpoints absent from the downloadable subset. The table records the SHA-256 of the vendor files used for comparison. Moving URLs can now serve different bytes.

| File | SHA-256 |
| --- | --- |
| [Botocore wheel](https://pypi.org/project/botocore/1.44.23/) | `881ae605df66fd9e45da8c8147ca20807a553bdf253da7432321db5c51b4bac8` |
| [Cloudflare](https://raw.githubusercontent.com/cloudflare/api-schemas/main/openapi.json) | `90e7e602eea2e08726d305b58453c5127eae12886d6908c0fa697f9243af186e` |
| [PagerDuty](https://raw.githubusercontent.com/PagerDuty/api-schema/a46b03f8acd06df9db1cf873c6d1754b9bba175c/reference/REST/openapiv3.json) | `5d94888ecd300f142e6978f2983008d8da79f5731912d29e590d100abb5d2408` |
| [Stripe](https://raw.githubusercontent.com/stripe/openapi/bcfd59f49dcac84a84d63d304c62793dff6e5916/openapi/spec3.json) | `7cff4cc46d0654101a36a3302f7544640f5f73e4f3cad6f264f0e23c19fa1776` |
| [Supabase](https://api.supabase.com/api/v1-json) | `a0451cbebfbc404d492707b1dd5ec4bf46f86cffba9820d94d47148dff279063` |
| [Vercel](https://openapi.vercel.sh/) | `543c5a57d7c32ce06813c81ce6159b61bc8b90ee8060019d3c992c116fcdb491` |
