# Portable semantic manifests

Suppose your app needs all permission revisions that existed at a snapshot.
One Git repository contains a full export. Another only contains active
permissions. Both expose git_show. The manifest can describe both formats
and declare the coverage difference. Your operator decides which files,
commits and independent checksums to trust. The reader rejects the active
view and any ambiguous selection before requesting data.

This preview implements two read contracts. See the [wire format](SPEC.md),
[JSON Schema](manifest.schema.json), [publisher example](../portable-trial/first.json)
and [changed layouts](../portable-trial/next.json). The JSON can be consumed
independently. The [blind comparison](../portable-trial/README.md) includes
two independent SDK implementations.

After installing the workspace, inspect a manifest without launching MCPs.

```sh
node inspect.mjs ../portable-trial/first.json
```

The result shows the file digest and which profiles declare the required
semantics. Inspection checks structure and declared claims only. Obtain
the trusted digest through an independent channel. Keep the operator index
and commands private. A profile contains no deployment path or credentials.

```js
import {readFileSync} from 'node:fs'
import {connect} from './adapter.mjs'

const raw = readFileSync('publisher.json', 'utf8')
const index = JSON.parse(readFileSync('operator.json', 'utf8'))
const servers = JSON.parse(readFileSync('read-only-servers.json', 'utf8'))
const session = await connect(servers, raw, index)
try {
  const rows = await session.read('rights', 'radio-east', 'close-008')
  console.log(rows.length)
} finally {
  await session.close()
}
```

Use explicit allow lists for trusted read-only MCP servers. For example
the server alias archive may expose git_show. Its operator entry uses
locator {repo, commit, path} pointing to a full immutable export. See
[the trial seeder](../real-trial/backend.mjs) for local examples. Never
derive operator digests from the data being checked in production. The
benchmark seeds its controlled fixtures from known source records.

The reader supports fixed export codecs and literal paths. It cannot infer
business semantics independently, generate arbitrary API requests, confirm
publisher honesty or ingest unbounded streams. It validates the manifest
digest and public descriptor pin, selects by exact claims and scope, then
reads and verifies a single export. No changes to the production registry.
