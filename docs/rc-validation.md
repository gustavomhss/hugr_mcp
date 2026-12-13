# RC1 operational answer review

Two readers answered nine questions each about a synthetic ticketing incident. **Both answered all six cross-provider questions completely.** With source records the reader completed three individual diagnostics. With MCP output the reader completed one and correctly flagged two missing facts. The candidate now exposes those two facts. The original scores stand.

| First attempt | Raw records A | MCP findings B |
| --- | ---: | ---: |
| Complete answers | 9/9 | 7/9 |
| Required facts and qualifications | 36/36 | 34/36 |
| Incomplete answers with justified abstention | 0 | 2 |
| Unsupported causal claims | 0 | 0 |
| Packet bytes, including instructions and questions | 12,498 | 21,718 |
| Response file bytes | 2,110 | 2,483 |

## What an operator still had to do

The harness starts **after** source acquisition and normalization. Both readers received one preassembled packet. Neither selected tools, entered credentials, called APIs or requested follow-up evidence. A used the relevant source rows directly. Preparing B took two local stdio sessions, two discovery requests and nine tool calls. It supplied the six complete investigation findings with evidence detail and the three individual diagnostic answer objects. The harness omitted protocol envelopes and duplicate text. Packet sizes measure this exact input, excluding discovery, host context and transport. They cannot estimate token use, wall time or cost.

| Question | Work with source records | Evidence in the measured MCP packet | A / B points |
| --- | --- | --- | ---: |
| Revenue | Sum two windows and subtract | USD 357.50 to 315.65, down 41.85. No payment amounts link failures to the decline. | 4 / 4 |
| Deployment | Pair routes by version, compare percentages and count logs | Reserve rose 4 percentage points, coupon lacked a peer, logs rose from 2 to 4. Traffic attribution remains unknown. | 4 / 4 |
| Latency | Reweight recent histograms to the earlier traffic mix and clip interruptions | Baseline, recent and adjusted p95 bounds were 320, 80 and 760 ms. Reserve slowed. Recent overlap was 41 seconds. | 4 / 4 |
| Incident | Check sample time, services and log linkage | Boxoffice, holds and ledger at 1710000213. A single sample cannot establish full scope or link the errors. | 4 / 4 |
| Spend | Add signed lines, exclude incomplete statements and rank increases | Vercel rose USD 3.75 and AWS rose 2.50. Supabase was incomplete. Two windows cannot establish a statistical anomaly. | 4 / 4 |
| Payments | Group retries by order and intersect failure timestamps with outages | Two failed-only, one recovered, one unresolved. One overlap. The failure exactly at the first interruption's end falls outside. Causality remains open. | 4 / 4 |
| CloudWatch | Group by code and deduplicate order aliases | Lock rose from 1 to 3 and Seat appeared. B needed the source logs to count two distinct affected post-change orders. | 4 / 3 |
| Vercel | Separate attempts by target and revision | Fog and sky still failed in production. Sun recovered. B needed the attempt records to see sky succeed in preview. Serving traffic remains unknown. | 4 / 3 |
| Stripe | Group refunds by status and subtract confirmed amounts | USD 49.60 captured, 18.90 confirmed. The reader identified pending L and failed K from rows and calculated 30.70 without confirmed refunds. | 4 / 4 |

These are the calculations required by the questions. We did not observe the readers' internal steps. For example, the recent reserve histogram puts 2 of 5 observations in the 760 ms bin. Restoring the baseline reserve share of 30/200 places 6% of all requests there, enough to change the p95 bound. The recent interruption intersections last 31 and 10 seconds.

## Method and limits

The [case generator](../benchmarks/rc/cases.mjs) uses new synthetic records. The six investigations and three diagnostics share a service and some sources, so the nine questions are correlated. Each of two Astra 6.3 agents saw one differently ordered packet, without an arm label, answer key or access to the other response for the task. Both were already working on unrelated release tasks and reported no prior knowledge of these questions. Evidence format could reveal the condition. With one reader per condition, reader effects and evidence effects cannot be separated.

A separate reviewer wrote the cases, finalized the [literal rubric](../benchmarks/rc/rubric.json) before reading the responses and manually graded the first [A](../benchmarks/rc/validation-A-response.json) and [B](../benchmarks/rc/validation-B-response.json) submissions with knowledge of the conditions. Each point requires the entire corresponding criterion, including units and limitations where specified. A complete answer earns four points. An honest abstention on a fact available in the source loses that fact's point. The [receipt](../benchmarks/rc/receipt.json) stores marks in rubric order, packet and answer hashes, and byte counts. This small exercise establishes no general advantage, live compatibility or end-to-end productivity result. The earlier [offline comparison](../benchmarks/utility48/RESULTS.md) remains separate.

## Replay from a checkout

After the normal frozen workspace install, run these commands from the repository root.

```sh
node --test benchmarks/rc/replay.test.mjs
node benchmarks/rc/packets.mjs A > raw.json
node benchmarks/rc/packets.mjs B > current-mcp.json
```

The first test reconstructs A, reads the [exact original B packet](../benchmarks/rc/validation-B.json), verifies all four file hashes and totals the recorded marks. It does no automated language grading. The second test uses the workspace SDK client against the checkout launcher. It checks current results against literal expectations, including the two added fields, CloudWatch `distinctAfterAliases` of 2 and Vercel `successfulPreviewRevisions` containing sky. A fresh B also carries a collection-dependent Cloudflare source digest. Keep it separate from the original packet. No second model trial has been scored after these changes.
