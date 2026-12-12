# Vercel deployment checks and alias assignment

Given an explicit production deployment ID, did the configured checks succeed, and which deployment is assigned the alias? This isolated pilot exercises the SDK client and runtime against synthetic responses. The operator sets team, project, GitHub branch, alias and required check IDs in advance. No project discovery, HTTP transport, account access, model inference or promotion is involved.

Run from the workspace after installing dependencies.

```sh
pnpm --filter @hugr/mcp-runtime run demo:vercel
```

## Results

| Scenario | Check decision and alias result | Reads per arm |
| --- | --- | ---: |
| Required check succeeded, direct assignment | PASS/selected | 3 |
| Ready candidate staged, previous deployment assigned | PASS/other | 3 |
| Same display name, different check ID | UNKNOWN/selected | 3 |
| Two runs for the required check | UNKNOWN/selected | 3 |
| An additional blocking check failed | BLOCK/selected | 3 |
| Rolling deployment | UNKNOWN/unavailable | 3 |
| Redirected alias | UNKNOWN/unavailable | 3 |
| Failed check and alias timeout | BLOCK/unavailable | 3 |
| Check runs timed out | UNKNOWN/selected | 3 |
| Unexpected project | UNKNOWN/unavailable | 1 |

[SDK assertions](../../packages/runtime/test/utility/vercel-rest.test.ts) compare each arm with explicit expectations. Both reached 10/10 with one MCP invocation per case and 28 logical GETs overall per arm. Both used the same reduced evidence and decision code. The batch client computes the verdict. The composite supplies it and the client checks it. These results measure delivery and consistency. They provide no independent provider verification.

The [demo](../../packages/runtime/test/utility/vercel-demo.ts) measures UTF-8 bytes of the JSON-serialized MCP content array, excluding structured content, descriptors and transport. The composite used 5,199 bytes versus 5,040 for the batch (+3.15%). Its extra text carries the answer. A client with the evaluator already installed gained no call or size advantage from the composite. The [previous model experiment](holdout.md) used different normalized inputs. No new model token, cost or latency result follows from these byte counts.

## Contract and limits

The [Vercel OpenAPI document](https://openapi.vercel.sh/) retrieved on 2026-12-12 had SHA-256 `543c5a57d7c32ce06813c81ce6159b61bc8b90ee8060019d3c992c116fcdb491`. It marks `getAllChecks` deprecated. The pilot uses `listDeploymentCheckRuns`. The [reader and evaluator](../../packages/vercel/src/tools/tl_check_gated_promotion/rest.ts) project only fields needed for this decision. Fixtures omit unrelated fields.

1. GET [deployment](https://vercel.com/docs/rest-api/deployments/get-a-deployment-by-id-or-url) with the bound team. Require owner, project, ID, GitHub branch and production target. Stop before reading runs or alias on mismatch. Reduced permission views may lack these fields.
2. GET `/v2/deployments/{deploymentId}/check-runs` for that team. Accept only the documented single array envelope and up to 100 runs. Check owner and deployment on every run and project when supplied. A required check needs one stable check ID and a completed, successful result. A nonempty blocking phase other than `none` also requires success. The [tests](../../packages/vercel/src/tools/tl_check_gated_promotion/rest.test.ts) cover missing IDs, retries, aggregate conflicts, contradictory task counts, extra blocking checks, cancellation and partial failures. Policy coverage depends on the operator's configured IDs. There is no project-wide policy discovery.
3. GET [alias](https://vercel.com/docs/rest-api/aliases/get-an-alias) scoped by team and project. Verify the hostname, project and any nested deployment reference. Withhold direct routing on redirects, deleted aliases, microfrontends, missing IDs, rolling deployments or conflicting stage information. Assignment is a point-in-time observation. It cannot prove that a client received traffic from a particular deployment.
4. PASS concerns the configured checks only and requires known assignment. A known blocker survives missing routing. The client distinguishes missing checks from multiple attempts and recomputes the answer from structured evidence. The three reads are sequential and may observe changes between them.

An initial local run failed 27 new cases because the parser required the optional microfrontends property on ordinary aliases. The corrected parser accepts omission and still withholds direct assignment when the property is populated. The original expectations remain in place. Both arms stay outside the qualified registry. An authorized environment is still needed to validate live behavior.
