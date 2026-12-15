# Can the frozen app switch to real MCP servers?

All four authors delivered working adapters. The standalone selector could
not discover the business data. A Git blob, a file, a graph node and a SELECT
statement all convey data, but none of the tool descriptors identifies the
authoritative ledger for the exact organization and snapshot.

## First blind submissions

| Arm | Exact report | No equivalent | Ambiguous | Fault after read | Calls | Adapter bytes |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Automatic, descriptors only | 0/32 | 8/8 | 8/8 | 0/40 | 0 | — |
| Direct SDK 1 | 32/32 | 8/8 | 8/8 | 40/40 | 72 | 8,509 |
| Direct SDK 2 | 32/32 | 8/8 | 8/8 | 40/40 | 72 | 8,631 |
| HuGR bridge 1 | 32/32 | 8/8 | 8/8 | 40/40 | 72 | 6,884 |
| HuGR bridge 2 | 32/32 | 8/8 | 8/8 | 40/40 | 72 | 6,554 |

The descriptor-only arm rejected every tool, including all good inputs. It
received the frozen semantic requirements and the real descriptors. Both
roles were unsupported. Its 16 correct refusals are incidental. It also
returned errors on all 40 corrupt exports without reaching any of them.
[Proposal](receipts/proposals.json) and [review](receipts/review.json)
record both model passes. The original selector cannot consume the operator
index or express these transports directly. This measures its present limit.

Only the four coding submissions have matched information. All were given
[the same operating contract](BRIEF.md), exact locations and a trusted
inventory with hashes. Each implemented transport access, integrity checks
and business normalization. The direct clients used the official MCP
TypeScript SDK. The other two used the existing HuGR bridge. All four
produced exactly the original normalized records in all 32 valid cases,
with zero incorrect tool calls or unsafe reports. Their receipts are
[direct 1](receipts/raw1.ndjson), [direct 2](receipts/raw2.ndjson),
[bridge 1](receipts/via1.ndjson) and [bridge 2](receipts/via2.ndjson).

The bridge authors wrote 6,719 bytes on average against 8,570 for direct
SDK authors (21.6% less). This counts each submitted adapter.mjs including
comments. The shared host, server setup, operator inventory, existing libraries
and bridge import shim are excluded. No reliable task token, latency, effort
or maintenance comparison was measured. Two authors per condition give
little evidence for extrapolating the size difference.

## Scope and controls

* [Preregistration](PROTOCOL.md) at 176e691 kept the application, bridge and
  mapper at 42fe29f. Local SHA-256 checks pinned the original application and
  CLI aeb0043d3fcdb1c182f21b9de2d53df1f08213f7376ae14d51f17fd5212e8249.
  Each replay rebuilds the CLI from locked workspace sources and checks both
  files before and after each arm.
* An independent agent supplied [eight new dossiers](setter.mjs) with 61
  expected decisions. [Scope](scope.mjs), inputs and oracle were committed at
  a77e2ef before any benchmark author received a brief. Each dossier runs
  across four external servers. Unique batch and snapshot labels isolate the
  copies. Two business workflows cover broadcast permission history and
  telescope time allocation. Cases include adjacent cutoffs, case-sensitive
  tenant twins, superseding revisions, voids, timing boundaries and contention.
  The 88 requests reuse scenarios and are correlated.
* Separate fresh agent contexts received the same brief plus either
  [direct](raw.md) or [bridge](via.md) instructions. Separation relied on
  instructions in a shared machine. Authors could self-test in memory.
  No answer keys, real data, peer code, consumer source or score feedback
  were provided. Files in authors preserve the first submitted adapters.
* The unmodified MCP server packages are Filesystem 2.4.3, Memory 2.2.3,
  Git 2026.12.11 and SQLite 2025.4.25. All four ran locally and accessed real
  files, entities, commits and SQL rows. Git HEAD points to a different
  version. Graph segments arrive out of order and SQLite chunks span base64
  boundaries. The local harness preloads Python modules before timing the MCP
  handshake, forwards stdio over private Unix sockets and records calls.
  No responses are mocked on that leg. The first two sources, attestations
  and business data are synthetic. This tests four storage mechanisms and
  two business decisions. It cannot establish transfer between production
  SaaS APIs, live authorization, or natural discovery of domain schemas.
* The negative and ambiguous groups require zero replacement calls. Faults
  require an exact refusal and the correct read. They cover silent omission,
  explicit incompleteness, wrong organization, duplicate records, fractional
  seconds and fractional credits. For omissions the operator provides a digest
  of the original full export. This detects changes after the commitment.
  A bad or incomplete original inventory can still lead to false clearance.
  Both coding arms have to implement these checks themselves.
* Initial unscored setup saw cold-start timeouts and SQLite failing to connect
  with the Git server's Python dependencies. Separate Python environments and
  preloading resolved setup before author scoring. The platform replay
  compares the original model packets, decisions and every result including
  the failures. Passing replay means reproducibility.

## Replay

Use the repository workspace install, Node 22 for the app, Node 24 for the
external JS packages, Git and Python 3.12 on Linux or macOS. From this folder
point SERVER_NODE at the absolute Node 24 executable and run the following.
Package installation requires network. Scoring runs locally without accounts
or new model calls. The [Linux workflow](../../../../.github/workflows/foundation.yml)
shows the same setup.

```sh
export SERVER_HOME="$(mktemp -d)"
cp servers/package*.json "$SERVER_HOME/"
npm ci --prefix "$SERVER_HOME" --ignore-scripts --no-audit --no-fund
python3.12 -m venv "$SERVER_HOME/py"
python3.12 -m venv "$SERVER_HOME/db"
"$SERVER_HOME/py/bin/python" -m pip install -r servers/requirements.txt
"$SERVER_HOME/db/bin/python" -m pip install -r servers/sqlite.txt
sh replay.sh
```

Use `node report.mjs` to inspect the saved results without installation.
