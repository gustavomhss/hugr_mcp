# Eight operational read pilots

Run this comparison with workspace dependencies installed.

```sh
pnpm --filter @hugr/mcp-runtime run demo:operations
```

The [test registry](../../packages/runtime/test/utility/operations/targets.ts) maps eight existing offline snapshot IDs to isolated provider readers. Each scenario has a scripted sequence of logical reads and a literal expected answer. The linked fixtures document the provider references and synthetic wire projections. No provider credentials, live calls, model, public registration or change to the original handlers is involved.

## Results

Both paths matched all six expectations for every target. Each cell of the last two columns sums the UTF-8 byte length of JSON-encoded MCP `content` for those six cases. The measurement excludes structured content, tool descriptions and transport framing.

| Target and fixtures | Example observation | Reads per path | Composite bytes | Batch bytes |
| --- | --- | ---: | ---: | ---: |
| [CloudWatch](../../packages/runtime/test/utility/operations/aws-cloudwatch.ts) | Two entries into ALARM across four updates | 11 | 2,259 | 2,006 |
| [EC2](../../packages/runtime/test/utility/operations/aws-ec2.ts) | System check impaired | 6 | 1,508 | 1,433 |
| [Lambda](../../packages/runtime/test/utility/operations/aws-lambda.ts) | Enabled mapping with a processing problem | 6 | 2,046 | 1,763 |
| [RDS](../../packages/runtime/test/utility/operations/aws-rds.ts) | Two of three rows tagged failover | 8 | 2,146 | 1,958 |
| [PagerDuty](../../packages/runtime/test/utility/operations/pagerduty.ts) | Acknowledged high-urgency incident on a critical service | 10 | 1,732 | 1,436 |
| [Sentry](../../packages/runtime/test/utility/operations/sentry.ts) | Three observed issues, one high priority, two unassigned | 6 | 7,628 | 7,346 |
| [Supabase](../../packages/runtime/test/utility/operations/supabase.ts) | Active version 12 matches expectation | 6 | 3,023 | 2,776 |
| [Vercel](../../packages/runtime/test/utility/operations/vercel.ts) | Two errors, one ready, one canceled | 6 | 3,017 | 2,875 |
| Total | 48 cases per path | 59 | 23,359 | 21,593 |

The [runner](../../packages/runtime/test/utility/operations/runner.ts) makes one MCP call per case on each path, 96 calls overall. Both return the same evidence. The composite includes the server's answer and the batch returns a null answer. The client applies the same evaluator to both, checks against independent expectations, and compares the evidence and exact read scripts. This checks delivery and consistency. A shared evaluator can share mistakes. The composite increased content size by 1,766 bytes (8.18%). Neither arm requires the operator to gather the individual fields. This comparison cannot estimate savings against manual collection, total model tokens or human effort.

## Concurrency and scope

Each of six sets runs twice, once per path. The official SDK clients finish discovery in two separate in-memory sessions before dispatching four requests each. Each invocation yields once to show all eight calls in flight. This checks concurrency under the default per-session limit. It provides no throughput or latency measurement. Readers and scripts are independent. Pagination and reads that rely on confirmed identities stay sequential.

- AWS uses simulated operations on a host-scoped reader. History for a CloudWatch metric alarm is name-based and limited to 20 updates in an hour. EC2 observations cover two checks. Lambda reports mapping state, batch size and the last recognized processing observation. RDS counts rows across at most three pages of 20. Neither alarm entries nor failover rows identify unique incidents.
- PagerDuty verifies incident and service identities in sequence. The two observations may have different timestamps. Service status alone cannot establish application availability.
- Sentry projects at most 40 unresolved issues. Without continuation headers the total stays unknown even for an empty page.
- Supabase verifies the configured project and function metadata. A version match cannot establish runtime readiness.
- Vercel covers at most 40 production attempts in the selected creation window. A cursor indicates partial coverage. A ready deployment does not establish traffic or cause.
