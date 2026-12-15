# Read-only integration across MCP servers

## First scored results

| Consumer | Broadcast | Telescope | Reports | Failure cases | Tool calls | Lines | Source tokens | Author time |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| [Direct SDK](receipts/direct.json) | 24/24 | 20/20 | 28/28 | 16/16 | 238 | 203 | 2,227 | 149 s |
| [HuGR CLI](receipts/via.json) | 24/24 | 20/20 | 28/28 | 16/16 | 238 | 172 | 2,046 | 116 s |

Each arm ran the same 22 cases on two deployments, with 119 tool calls
per deployment. Counts exclude the MCP handshake and discovery. There
were no edits between deployments. The checker compares exact output
including evidence, verifies tool allowlists and checks the relevant
organization, batch and snapshot reads across each deployment. Snapshot
reuse within a deployment is allowed. See [task](setter/task.md),
[upstreams](setter/provider.mjs) and [judge](setter/judge.mjs).

- Broadcast clearance resolves station and cue identities, point-in-time
  contract revisions, cancellations, overlapping denials and unions of
  partial grants. Telescope admission reconciles quality precedence,
  reservation conflicts and team credits in deterministic priority order.
- One source stayed constant, two were replaced. Tool names, argument and
  result shapes, time representation, and paging changed. The demonstrations
  exposed both vendor families. Evaluation changed aliases, order and cases.
  This tests mapping portability for known formats, without demonstrating
  automatic binding of a new vendor.
- Both authors wrote explicit adapters after live discovery. The [CLI
  implementation](submissions/via/solution.mjs) used the persistent pipe
  for catalog and calls. It left paging, transformations and decision
  logic in JavaScript. The [direct implementation](submissions/direct/solution.mjs)
  used the official client. The declarative plan feature was exercised in
  integration tests separately. The CLI reduced authored source tokens by
  8.1% here. It did not change correctness or the number of reads.
- Session times were self-reported and include different amounts of local
  testing. The source counts exclude CLI internals, SDK internals, test
  code, tool use, reasoning and prompts. There is no inference cost claim.

## What works without a provider-side SDK

The [bridge](../interop/README.md) discovers approved local tools, maps
reviewed semantic roles, composes reads and exposes saved plans over stdio.
Operators configure launch commands, scope, schemas, pins, field meanings
and conversions. Descriptions help discover options. They cannot prove
semantic equivalence. The bridge does not inspect provider implementations.

[Existing-server smoke](existing.mjs) installs the published
@modelcontextprotocol/server-filesystem 1.0.0 from a locked dependency tree.
It allows only read_text_file in an isolated directory with synthetic data.
The unchanged recovery_gap server from a prior [official SDK submission](../author-sdk/submissions/direct/small.mjs)
receives the points from that document. The first exploratory attempt
encountered an envelope containing a JSON string. Explicit format=json
selects the textual JSON response. Discovery pins both descriptors before
execution. The [receipt](receipts/existing.json) contains age 20, latest
success 80 and verdict late. This is a local integration check, separate
from the blind evaluation. No live customer account was involved.

[Demo builder](demo.mjs) produces a self-contained Node 22 directory for
two interchangeable synthetic providers and an owner directory. It uses
ordinary MCP servers, distinct units, paged reads and a many-to-many join.
Start from this directory after the workspace install.

```sh
dest="$(mktemp -d)"
node demo.mjs "$dest"
cd "$dest"
echo '{}' | node cli.mjs run old.json report
echo '{}' | node cli.mjs run fresh.json report
```

The reports should agree with four matches and one unmatched row on each
side. The traces should differ. Launch `node cli.mjs serve fresh.json`
in that directory to expose only the saved report through a single MCP tool.

## Unseen study design

The [protocol](../interop/protocol.md), implementation and interface
documentation were frozen at 632ca3f before spawning the independent
setter. The setter could use only an empty directory with the official
SDK, Node and Zod. Neither the setter nor either author inherited the
orchestrator's conversation. Authors received the same brief, two demo
host manifests, and local stdio access for discovery and unscored calls.
No author was given the hidden cases or provider source. Agents were
instructed to work only in their own directories and communicate with
providers through the MCP protocol. This relied on instructions and
separate working directories, without an OS-level sandbox.

The [challenge](setter) was committed at 6976491 before authoring began.
Both submissions were frozen at 6a578ab before scoring. The independent
setter reported checking a reference consumer and a negative control. The
executable judge and both submissions are retained. The reference consumer
was temporary.

The official arm uses the installed MCP SDK, the other runs the frozen
CLI as a subprocess. There is no HuGR library import in either solution
or in the upstream servers. The runner replays the CLI arm from a fresh
directory containing only its solution and the self-contained CLI.
The delivery includes all consumer glue. External integration costs,
operator configuration in real deployments and inference billing are
outside this synthetic study. One author per approach limits inference.

## Replay the frozen artifacts

From this directory, after the workspace install, run

```sh
node replay.mjs "$(mktemp -d)"
node summary.mjs
```

The first npm installs need registry access. Provider calls are local.
[Replay](replay.mjs) checks the bridge, the existing servers, and every
recorded case outcome including historical failures. A successful replay
means the original outcomes were reproduced. Optional source-size
measurement with [sizes.py](sizes.py) uses tiktoken 0.13.0 and o200k_base.
