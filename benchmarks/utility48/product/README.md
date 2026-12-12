# Frozen product for the utility48 study

`hugr-mcp-0.1.0.tgz` is the immutable product input used by the seven paired
utility48 tasks. Its accepted source baseline is main commit
`613e82816b7db87e6eec9dc2fb06b137d07539e0`, merged through
[PR #56](https://github.com/gustavomhss/hugr_mcp/pull/56). Its distribution
acceptance is recorded in
[Foundation run 49019979152](https://github.com/gustavomhss/hugr_mcp/actions/runs/49019979152).

| Identity | Frozen value |
| --- | --- |
| Archive | `hugr-mcp-0.1.0.tgz` |
| Bytes | `387197` |
| SHA-256 | `78bb0e558550a700f9304001f1461d43c42ee16829c9a9cb3e40c40faa00b744` |

The archive contains the MIT license and complete bundled dependency notices
in `package/LICENSE` and `package/THIRD_PARTY_LICENSES.md`. The study's
[`freeze.json`](../freeze.json) also fixes the hashes and sizes of its seven
extracted files. The checker requires exact archive and extracted-file identity.

## Meaning of the CI result

The `utility48` lane verifies this historical study's frozen inputs, recorded
answers, independent review and orchestration receipts, then replays its
recorded calls against this exact archive. It checks that the evidence remains
reproducible. It does not regenerate model decisions or establish utility for a
changed implementation, newly added tool, live integration or different task.

The `distribution` lane separately builds and validates the **current** product.
Both lanes are required by the Foundation acceptance job and can run in
parallel. A legitimate product change therefore does not require changing this
archive or rerunning the historical consumers. Any new utility claim needs
evidence applicable to that change; unfavorable historical results remain part
of this study.

Keeping the 387,197-byte archive here avoids a dependency on expiring CI
artifacts or rebuilding an old checkout during every run. It is an archived
benchmark input. Current installation and packaging instructions remain in the
repository's [distribution documentation](../../../docs/distribution.md).
