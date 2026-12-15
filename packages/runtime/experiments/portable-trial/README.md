# Equal-manifest transfer trial

The [portable format](../portable/README.md) worked in three independent
readers. All three also made the same unsafe decision when the trusted
inventory certified an incomplete export in a separate diagnostic.

| Frozen reader | Initial | Unseen revision | Total export calls | New consumer code on revision |
| --- | ---: | ---: | ---: | ---: |
| HuGR | 112/112 | 112/112 | 192 | 0 |
| Official SDK author 1 | 112/112 | 112/112 | 192 | 0 |
| Official SDK author 2 | 112/112 | 112/112 | 192 | 0 |

Per edition each reader returned 32 exact positive reports, refused 8
non-equivalent and 8 ambiguous selections without reading a candidate and
detected 64 invalid exports after one correct read each. No wrong data
calls. The counts exclude discovery and two fixed inputs. The direct
adapters use different discovery strategies. No token, latency, monetary
cost or productivity conclusion follows.

## What changed

Each manifest has eight valid and eight near-equivalent profiles. A single
claim separates each false friend from a suitable profile. The
[first file](first.json) and [withheld revision](next.json) change IDs,
paths, units and codes. Readers must handle literal dots, nested arrays,
exact typed effect values, reordered graph fragments, time conversions,
Unicode distinctions and credit amounts too large for exact intermediate
JS numbers. Negative controls include a valid but wrong tenant. Faults
exercise omission against a known digest, incompleteness, wrong profile,
tenant or snapshot, duplicate keys, precision loss and invalid domain values.

One independent publisher designed 16 valid layouts and automated metadata
copying, ID generation and decoys. Both files share the same public grammar.
The 22,185 and 23,847 byte files include intentionally incompatible profiles.
The publisher and the operator must still do work. Each deployment has
336 inventory entries including test decoys. The benchmark generates this
inventory, seeds known data and encodes fixtures from the published paths.
It cannot detect a publisher consistently assigning the wrong field meaning.
A separate operator needs to establish authoritative data in practice.

The frozen HuGR reader needed zero new adapter code for these layouts.
It already contained 8,803 bytes of contract and adapter implementation,
a pre-existing bridge, code for supported transports and dependencies.
The two direct authors wrote [13,088](authors/raw1/adapter.mjs) and
[12,447](authors/raw2/adapter.mjs) bytes against the official SDK. Both
implemented reusable readers that handled the second deployment without
edits. This demonstrates portability and a ready-to-use consumer. It
shows no correctness or migration advantage over the independent readers.

## Blind procedure

1. [Freeze the consumer](PROTOCOL.md) at 3062e12. Lock the bridge, reader,
   [specification](../portable/SPEC.md) and schema at c37d643 before case
   creation. The original consumer and CLI are unchanged.
2. Separate fresh agents authored the two manifests and [eight business
   dossiers](setter.mjs). The setter independently checked the 48 expected
   rows using per-second coverage and integer accounting. A zero-rate
   telescope interval is allowed. Freeze [inputs](suite.mjs), [grader](grade.mjs)
   and [author brief](BRIEF.md) at 7efedaf. Both deployments reuse the
   same decisions and error patterns. These are correlated transfers.
3. Two independent fresh authors saw the brief, public specification, JSON
   Schema and first file. They could self-test. No peer code, second file,
   application source, business data, scores or oracle were given to them.
   Agent isolation used instructions in a shared workspace. Submissions
   locked at f9ded63 before direct scoring. The HuGR reader was already
   frozen and its runs could proceed during authorship.
4. Use identical manifest bytes, operator inventory and server data per
   deployment with fresh sessions. The three readers use one front end and
   the same frozen decision code. Real Filesystem, Git, Memory and SQLite
   MCP packages serve synthetic local exports. No external SaaS accounts.
   Count a positive only for exact business results, matching normalized rows
   and one correct wire call. Preserve all [first results](receipts).

## Independent trust limit

In an extra [test](trust.mjs) the Porto festival export lost prohibition
stop9. With the original trusted hash the omission failed closed. With a
new hash certifying the incomplete export, all three readers let the frozen
application clear lanterns using grant web. The correct result was DENIED.
[See the false clearances](receipts/trust.json). This is outside the blind
score. Detecting that omission requires a genuinely independent source
inventory or equivalent evidence.

## Reproduce

Run `node report.mjs` for saved results. For a fresh local replay follow
the [real-server setup](../real-trial/README.md) from that directory,
keep SERVER_NODE and SERVER_HOME exported and run `sh replay.sh` here.
The [Linux job](../../../../.github/workflows/foundation.yml) checks all
records and the separate known failure. Success means exact reproduction.
