# HuGR MCP experimental decisions

Run the existing experimental diagnostics for all 108 inventory IDs from an extracted package, using Node.js 22.12 or newer. You do not need the repository checkout, pnpm, a TypeScript loader or `node_modules` to run it. AWS collection additionally needs AWS CLI v2 on a trusted `PATH`.

This is a separate experimental package. The qualified offline preview remains `hugr-mcp` v0.1.0 with 108 tools. The experimental launcher reuses those IDs for 38 original analyses and 70 fixed questions with different, unqualified collection and decision contracts. These are overlapping routes, not 108 additional qualified tools. Linux is the validation platform. Provider tests use simulated responses, and live compatibility and comparative operator utility remain unverified.

HuGR MCP is MIT, free and self-hosted. No Orchestra installation, HuGR account, hosted gateway, billing service or telemetry enrollment is required. For provider reads, use your own authorized credentials; third-party API or infrastructure charges remain your responsibility.

## Obtain and verify the package

Open a successful **main** run of the [Foundation workflow](https://github.com/gustavomhss/hugr_mcp/actions/workflows/foundation.yml?query=branch%3Amain). Download its `hugr-mcp-experimental-<commit>` artifact. Keep the archive, checksums, build receipt and experimental acceptance receipt from that same run together. This artifact is separate from the public `v0.1.0` release and its publisher.

In the downloaded artifact directory on Linux:

```sh
sha256sum --check SHA256SUMS
mkdir -p /absolute/path/to/hugr-experimental
tar -xzf hugr-mcp-experimental-0.1.0.tgz -C /absolute/path/to/hugr-experimental
node /absolute/path/to/hugr-experimental/package/bin/hugr-mcp-experimental.mjs --schemas
```

The checksums detect mismatches against the supplied files; they are unsigned. The Foundation run identifies the reviewed source and the build receipt identifies its inputs and the exact archive. A versioned filename alone does not identify a build. Check the successful run and corresponding receipts before using an artifact obtained elsewhere.

The extracted `package/` directory contains the launcher, its JavaScript bundle, this guide, an explicit synthetic example, a manifest and complete license notices. No installation command is needed. Keep the whole directory together when moving it.

## Try the local example without credentials

Configure an MCP client to launch Node with the packaged source file. Replace the absolute paths below with your installed paths:

```json
{
  "mcpServers": {
    "hugr-experimental-demo": {
      "command": "/absolute/path/to/node",
      "args": [
        "/absolute/path/to/hugr-experimental/package/bin/hugr-mcp-experimental.mjs",
        "/absolute/path/to/hugr-experimental/package/examples/refunds.source.json"
      ]
    }
  }
}
```

List tools, then call `stripe_refund_reconciliation` with:

```json
{ "chargeId": "demo_charge", "asOf": 1700000100 }
```

The supplied records are **synthetic local data**. No Stripe connection or token is involved. The complete response reports:

| Observation | Value in USD minor units |
| --- | ---: |
| Captured | 1000 |
| Confirmed refunds | 350 |
| Pending refunds | 200 |
| Failed refund, retained as its own row | 450 |

Coverage is `complete`; all three rows remain in `findings.answer.rows`. Failed refunds are not added to confirmed or pending totals. There is no approval ledger in this mode, so the answer does not invent an approved amount or assert settlement. The returned `findings` also contain the complete query and the digest of the supplied source. Changing the query's charge or observation time cannot turn this fixed record into a different observation.

The process speaks MCP over stdio and waits for a client. A terminal invocation is not an interactive CLI conversation. Use `--schemas` for an immediate JSON description of local source formats.

## Use your own local records

Prepare a trusted JSON file outside the installation, with `version: 1` and one or more distinct `sources`, each containing an existing inventory `id` and `data`. The `--schemas` output lists the 38 supported IDs, tool names and strict data schemas. Only the selected tools appear in discovery. Supply independent observations with truthful scope, times, coverage and provenance; the launcher does not collect missing data for a local source.

Pass the absolute source path as the sole launcher argument, as in the demonstration. The file must be regular and at most 1 MiB. Calls query the startup snapshot. Restart with new records to refresh it. JSON and Summary text modes preserve the complete canonical observation; the 20,000-byte limit applies to that object, not the duplicated MCP transport.

For a migration directory, the existing local mode is also available:

```sh
node /absolute/path/to/hugr-experimental/package/bin/hugr-mcp-experimental.mjs \
  --migrations /absolute/path/to/sql revision-alias /absolute/private/history.json
```

It hashes the current files and compares them with independently supplied migration history. Current file hashes cannot establish which bytes were previously applied. See the [migration input rules](https://github.com/gustavomhss/hugr_mcp/blob/main/evidence/operational-decisions/README.md#compare-a-real-migration-directory).

## Collect authorized provider observations

Use `--provider-schemas` to inspect the 108 host-configured questions without contacting providers. Select up to 38 sources per process. Prepare a private selection file outside the installation, follow the [provider guides](https://github.com/gustavomhss/hugr_mcp/blob/main/packages/runtime/providers/README.md), and supply any required credentials through the host environment. The 70 fixed questions take `{}` after the host selects their scope and evidence; some collect only local records. Do not put tokens in JSON or MCP arguments.

For example, a current-refund selection for an authorized Stripe test-mode charge is:

```json
{
  "version": 1,
  "bindScope": true,
  "sources": [{
    "id": "stripe/ops_charge_refund_resolver",
    "options": { "mode": "refunds_only", "id": "ch_REPLACE_WITH_AUTHORIZED_ID", "live": false }
  }]
}
```

Supply `STRIPE_SECRET_KEY` only in the collector environment. This is a configuration template, not the credential-free example above. Then check local configuration and start the scoped MCP session:

```sh
node /absolute/path/to/hugr-experimental/package/bin/hugr-mcp-experimental.mjs \
  --preflight /absolute/private/selection.json
node /absolute/path/to/hugr-experimental/package/bin/hugr-mcp-experimental.mjs \
  --providers /absolute/private/selection.json
```

Preflight performs local checks only. `providerAccess: "not_checked"` does not prove identity, permission, connectivity or API compatibility. Collection occurs when `--providers` starts, before MCP discovery. With `bindScope: true`, this refund tool takes `{}`; the host supplies the fixed query fields and rejects client overrides. Other tools may retain threshold or incident-time arguments. Their discovery schemas state what remains editable.

Every client connected to a process can query all selected sources. Use a separate selection and process for each authorized audience. Clients cannot provide credentials, destination URLs, commands, files, SQL or a wider collection scope. Collection has bounded reads, response sizes, time and concurrency, with no automatic retries. Results preserve incomplete evidence explicitly; check coverage before using totals. Consult the provider-specific guide for required permissions, independent evidence and known limitations.

## Retain and replay a batch

Retention is optional. Follow the [history and replay guide](https://github.com/gustavomhss/hugr_mcp/blob/main/packages/runtime/providers/history.md) to select a private directory and a locally generated 32-byte key, supplied as `HUGR_MCP_HISTORY_KEY`. Add `snapshotTtlSeconds` to the history configuration to retain a batch, then run:

```sh
node /absolute/path/to/hugr-experimental/package/bin/hugr-mcp-experimental.mjs \
  --collect-once /absolute/private/selection.json
node /absolute/path/to/hugr-experimental/package/bin/hugr-mcp-experimental.mjs \
  --replay /absolute/private/selection.json
```

Collection needs the selected provider credentials. Replay uses the same selection, private store and key, without provider credentials or fallback requests. It checks selection identity and expiry, and does not advance history. A replay key grants access to retained observations even if provider credentials later change; separate stores and keys by audience. Expiration prevents use but does not erase the file. No scheduler or background service is installed.

The same launcher preserves `--evidence-templates`. Within the original 38 analyses, 21 support independent evidence imports and 13 support comparison histories. The 70 fixed questions add their own source requirements and automation options, including [mapped JSON and JSON Lines exports](https://github.com/gustavomhss/hugr_mcp/blob/main/packages/runtime/providers/artifacts.md) for the 60 examples that need independent evidence. These sets overlap; they are not additional tools. The package accepts the resulting records and mapped exports. Optional producer scripts mentioned in source guides remain separate repository utilities.

Provider guide commands that name `packages/runtime/bin/local-decisions.mjs` can use the absolute packaged launcher path instead. Follow each question's guide for evidence fields, checkpoint behavior and provider-only modes; an available mode may answer a narrower question and does not establish missing business records.

## Updates and source

Stop the MCP client, extract a newly verified artifact into a new directory, and update its absolute launcher path. Retain the previous directory until you accept the replacement. There is no automatic updater. Reuse or migration of optional history follows the history format contract; keep an appropriate backup before changing the launcher used with an existing store.

Source, acceptance criteria and current status: [experimental distribution](https://github.com/gustavomhss/hugr_mcp/blob/main/docs/experimental-distribution.md). Package portability does not promote these candidates, establish live provider acceptance or reverse the retained negative utility measurements.
