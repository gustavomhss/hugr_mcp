# Unseen modular SDK authoring trial

One independent setter and two authors worked in separate fresh agent
contexts. The [protocol and five SDK packages](../modules/protocol.md)
were frozen at 4e2d176 **before the setter started**. The setter could
use only a fresh directory, Node 22, Zod 4 and the official MCP SDK.
The initial public brief allowed only official dependencies. Before freezing
it the setter clarified that the organizer assigns SDKs to each arm. No
acceptance rule changed. The [brief](setter/task.md) and [checker](setter/judge.mjs)
were then committed at e2f4cde **before either author started**.

Each author received the same brief, Node 22, Zod 4.4.3 and official MCP
SDK 1.29.0. Only the modular author also received the five private npm
tarballs and their docs. Authors could choose what to use, including the
official server with just some of the utilities. Both had six minutes
including optional tests, could inspect their dependencies and had no
feedback from the checker. Directory isolation relied on agent instructions,
without an OS sandbox. No external accounts, customer data or model APIs
were used by the benchmark programs.

## Findings

**No demonstrated authoring advantage.** Both versions produced all 21
exact reports. Both also passed the 59 negative cases and two discovery
checks. The modular author chose two of five packages and wrote more code.
The result supports selective integration into existing servers, with
no observed reduction in effort here.

| First submission | Yard | Museum | Exact reports | Error checks | Discovery | HTTP attempts |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [Official SDK](receipts/direct.json) | 42/42 | 40/40 | 21/21 | 59/59 | 2/2 | 78 |
| [Modular access](receipts/modular.json) | 42/42 | 40/40 | 21/21 | 59/59 | 2/2 | 78 |

All four implementations were frozen at 8742719 before the first evaluation.
The initial repack emitted two different source-path comments inside the
unused MCP adapter because esbuild ran from the trial folder. Neither
author imported it. The other four archives were byte-identical, including
both modules used. The replay runner now builds from the original folder.

## Workloads

- **Yard window** requires a consistent two-stream snapshot, validation on
  every page, revision selection with tombstones, and a continuous feasible
  booking across capacity changes. Missing capacity can change a refusal
  into a manual review. Dense data includes 8,000 jobs. Failures include a
  stalled body, drift, conflicting revisions and transport violations.
- **Exhibit clearance** resolves rights across ancestry, markets, time,
  amendments, conflicting grants and global retractions. The tests include
  a 3,000-node chain and 5,000 claims, plus a separate 800-pair schedule
  covering a year. Exact output includes spans and the winning claim IDs.

The checker uses a real MCP client over stdio, with a local synthetic
HTTP service for the first problem. It checks 42 and 40 cases including
discovery, error behavior and input validation. There are nine and twelve
successful report cases, respectively. Treat them as two authoring tasks
with many checks, not 82 independent developer trials.

## Replay

After workspace install, from this directory with Node 22 and npm run

```sh
dest="$(mktemp -d)"
(cd ../modules && sh verify.sh "$dest/sdk")
cp compatibility.mjs "$dest/sdk/app/"
node "$dest/sdk/app/compatibility.mjs"
node replay.mjs "$dest/replay"
node summary.mjs
```

The [runner](replay.mjs) packs the local modules and installs locked npm
dependencies into fresh consumers. Only the setter and the frozen entries
are copied outside the repository. The runner compares each observed
outcome with the recorded one, including any original failure. A matching
replay confirms reproducibility only. [Checksums](receipts/SHA256SUMS)
cover the five archives provided to the modular author in the original run.
The optional [size script](sizes.py) uses tiktoken 0.13.0 o200k_base.

## Author observations

The [direct submissions](submissions/direct) used McpServer.registerTool, Zod,
stdio and node:http. The [modular submissions](submissions/modular) used
@hugr/contracts for descriptor generation and validation and @hugr/data for
deduplication. They registered both tools through the lower-level official
Server, added the destructive annotation and handled domain-specific errors.
They chose node:http for exact HTTP 200 checks and per-page deadlines.
Neither server used @hugr/mcp, @hugr/http or @hugr/evidence. This comparison
measures availability and adoption of the modules. It cannot establish how
the two tasks would fare with mandatory use of the entire preview.

The [separate compatibility probes](compatibility.mjs) reproduce three
limitations of @hugr/mcp on these tasks. Default descriptors omit explicit
destructiveHint false, thrown errors become tool_failed, and inputs over
16 KiB fail before reaching the handler. These probes are outside the score.

| Author | Yard lines / source tokens | Museum lines / source tokens | Total source tokens | Self-reported session |
| --- | ---: | ---: | ---: | ---: |
| Official only | 158 / 1,750 | 175 / 1,959 | 3,709 | 247 s |
| Modular + official | 168 / 2,016 | 194 / 2,237 | 4,253 | 336 s |

Times cover different amounts of testing. Both reported 100 randomized yard
comparisons. The direct author reported 150 randomized museum comparisons,
the modular author 200 plus corrections to two edge cases. Their own tests
were neither scored nor independently verified. Source counts include
comments and repeated code in both standalone files. These are not total
inference tokens or prices. The 14.7% additional source in the modular arm
includes different handling of unexpected input fields. An isolated pairing
cannot separate the effect of authors' choices from the SDK itself.
