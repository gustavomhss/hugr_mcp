# Building standalone MCP servers

Exploratory paired study. Freeze the [brief](brief/task.md) and HuGR prototype
before two independent fresh-context authors begin. Both receive identical
requirements and can run local tests, with no reference outputs, hidden
acceptance tests or contact between authors. Each uses one assigned SDK.
One submission per server. Preserve the first scored artifacts and failures.
Use synthetic loopback HTTP and an official client against installed npm
packages outside the checkout. Require both tools to work without HuGR
services, accounts or other installed workspace packages.

Compare first-pass behavior, calls, implementation size (tokens and nonblank
lines), dependencies and elapsed author session time. Elapsed time includes
tool use and scheduling, and is descriptive only. Measure the prototype's
own source separately. No inference cost estimates. One author per SDK,
so this cannot measure typical developer productivity. No registry publication
or change to the production tool catalog.

## Result

Both blind submissions passed all 46 checks per arm on the first evaluation.
The local task saved two nonblank lines. Most of the observed line difference
on the network task was reproducible by sharing just the HTTP reader.

| Implementation | Local lines / tokens | Delivery lines / tokens | Checks | GET attempts |
| --- | ---: | ---: | ---: | ---: |
| [Official SDK](submissions/direct) | 33 / 342 | 107 / 1,071 | 46/46 | 53 |
| [HuGR preview](submissions/hugr) | 31 / 268 | 83 / 755 | 46/46 | 53 |
| [Official plus reader](control.mjs), exploratory | 33 / 342 | 89 / 918 | 46/46 | 53 |

The last row was constructed **after** scoring. The control swaps the direct
author's HTTP reader for the identical reusable function extracted from the
preview. It retains that author's server, configuration, deduplication and
analysis. The helper is 34 nonblank lines / 341 source tokens, counted
separately. It changes the timeout scope from per attempt to per stream.
HuGR's timeout covers the whole tool call. Only isolated stalls were tested.
The six-line residual also reflects different author choices. Measured in
source tokens, the helper accounts for 153 of the 316-token difference.
Formatting and naming affect both measures.

The two independent agents had fresh contexts, preinstalled dependencies,
the same five-minute budget, their assigned package documentation and no
scoring feedback. Self-reported durations including their own local tests
were 87 s direct and 80 s with HuGR. Neither reported corrections after
testing. No time advantage can be established from one pair. No human
participants. The common brief and the preview were designed together.
The workload fits the helper's exact cursor pattern and has bounded pages.
A developer could also pick another library, or already own equivalent code.

The [preview](sdk/README.md) is a private local tarball built over the
existing [runtime](../../src/server.ts) and official SDK 1.29.0. It added
64 nonblank lines of handwritten adapter code plus 12 for packaging.
This is a different interface from the query builder. The direct path uses
the same official SDK and Zod 4.4.3. Both consumers installed 95 locked npm
dependencies. HuGR adds one preview package. The harness provided npm metadata,
installation and packaging to each author. This study measures implementation
after setup. It does not measure publishing, developer onboarding, third-party
adoption, or usage against real accounts. This preview only supports trusted
small HTTP responses and read-only stdio integrations.

## Evidence and replay

The [first results](blind.json) record the two submissions from 256f3a9.
The [acceptance suite](cases.mjs) and client were committed at 26ee809.
The [original SDK and brief](brief/task.md) were frozen at 675777a.
Each arm has 15 local checks, 29 delivery checks and two with missing operator
configuration, including three discovery checks. Cases exercise opaque cursors,
duplicate and conflicting records, delayed and orphan receipts, overflow,
429/503 retries, permanent failures, redirects, deadlines, and recovery.
Readers only contact a synthetic server on loopback. The [client](trial.mjs)
checks the first-run record including per-case GET counts on replay.

After the workspace install, run from this directory with Node 22 and npm.
Use a fresh directory. npm ci fetches locked dependencies. Each submission
is packed and installed offline into its own temporary consumer. All servers
launch using node and the installed files, with an unrelated working directory.

```sh
dest="$(mktemp -d)"
node install.mjs "$dest"
node trial.mjs "$dest"
```

The optional [size script](size.py) regenerates [measurements](sizes.json)
using Python tiktoken 0.13.0 and o200k_base. Source sizes exclude reasoning,
prompts, intermediate edits, tests and SDK internals.
