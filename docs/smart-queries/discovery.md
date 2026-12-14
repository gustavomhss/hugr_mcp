# Resource suggestions in local Studio

Open **Live data** in the [local Studio](README.md#run-studio-with-local-providers). The Find buttons use your host's read-only credentials. Each click sends one GET request to the selected provider. Only use accounts you have permission to read. The public page stays offline.

For example, to find GitHub deployments, enter the environment and `owner/repository`. For a public repo, select **Public repository** to omit authorization. Choose **Find deployments**, then select the IDs to inspect. The displayed date is the creation time. The checkout query separately checks success reports against the requested periods.

| Lookup | Enter first | Provider operation |
|---|---|---|
| GitHub deployments | Repository and environment, public mode or `GITHUB_TOKEN` | [List deployments](https://docs.github.com/en/rest/deployments/deployments#list-deployments) |
| Vercel projects | Team ID, `VERCEL_TOKEN` | [Retrieve projects](https://vercel.com/docs/rest-api/projects/retrieve-a-list-of-projects) |
| Vercel deployments | Team ID, project ID and target environment, `VERCEL_TOKEN` | [List deployments](https://vercel.com/docs/rest-api/deployments/list-deployments) |
| Sentry projects | Region and organization slug, `SENTRY_AUTH_TOKEN` | [List organization projects](https://docs.sentry.io/api/organizations/list-an-organizations-projects/) |
| Stripe charge IDs | Test or production mode, 1–10 unique order aliases, UTC creation times and amounts in centavos, `STRIPE_SECRET_KEY` | [Search charges](https://docs.stripe.com/api/charges/search) by `metadata.order_alias` |

A lookup takes at most ten seconds, reads at most one page and returns up to 20 suggestions. Response limits are 512 KiB for GitHub and 2 MiB elsewhere. No pagination links are followed. Missing, denied, stale or partial results leave manual ID entry available. Stripe Search can lag behind recent writes and has [regional restrictions](https://docs.stripe.com/search). A charge suggestion requires matching mode, alias, creation time and fully captured BRL amount with no refund or dispute. The operator still confirms order identity and independently provides any ledger postings.

Selection invalidates the previous review and clears the affected coverage confirmation. Review the individual IDs and confirm the population separately before running the query. A successful lookup does not attest complete coverage. Discovery never runs from an MCP call or a saved recipe.

Provider fixtures, transport errors, input limits and the protected loopback operation are covered by [Studio discovery tests](../../packages/runtime/providers/studio-discovery.test.mjs). Authenticated real account behavior remains unverified.
