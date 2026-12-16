# HuGR MCP v2.0.1

**Stable release.** Start with `node bin/hugr-mcp.mjs --help` in the extracted package. Use `--init` there for a local launcher.

Did checkout slow down even after accounting for a change in traffic? Which payments still need review? Use the [six synthetic investigations](https://github.com/gustavomhss/hugr_mcp/blob/v2.0.1/docs/showcase.md) to work through one incident, or start with the single refund below.

Run 108 read-only diagnostics from an MCP client with **Node.js 22.12+**. Use `npx` to fetch the release from GitHub or run the extracted package with Node alone. AWS collection also requires AWS CLI v2 on a trusted `PATH`.

This release covers 38 parameterized analyses and 70 questions configured by the host. All 108 offer a provider-backed option, including hybrid modes. Existing local selections stay offline. Some API modes need independent records too. Linux is the validation platform. Tests use simulated responses [reviewed against provider documentation](https://github.com/gustavomhss/hugr_mcp/tree/v2.0.1/packages/runtime/providers/contracts). See [Release notes](https://github.com/gustavomhss/hugr_mcp/blob/v2.0.1/docs/releases/v2.0.1.md) for the scope of the tests. Live account compatibility remains unverified.

This standalone MIT package uses no HuGR account, paid tier, hosted gateway or mandatory telemetry. Keep your provider credentials local and limit permissions to authorized read access. Provider charges may apply. The [v0.1.0 offline preview](https://github.com/gustavomhss/hugr_mcp/releases/tag/v0.1.0) remains separate and unchanged.

## Search all 108 diagnostics

In an MCP client, use command `npx` and arguments `["--yes","--ignore-scripts","hugr-mcp@2.0.1","--discover"]`. Ask the agent to search for Stripe refunds with `hugr_search`, inspect the inputs with `hugr_describe` and run the example with `hugr_run`. All examples and the six investigations use synthetic data.

Append an absolute path to a [reviewed selection](https://github.com/gustavomhss/hugr_mcp/blob/v2.0.1/docs/clients.md#dynamic-discovery) to run only selected diagnostics against your own records. This replaces the demo and may make provider requests at startup.

## Start the guided setup

```sh
mkdir -p -m 700 "$HOME/.hugr-mcp"
npx --yes --ignore-scripts --package=https://github.com/gustavomhss/hugr_mcp/releases/download/v2.0.1/hugr-mcp-2.0.1.tgz hugr-mcp --init "$HOME/.hugr-mcp/shop.json"
```

Use a fresh filename. Choose `shop` for all six synthetic questions. No credentials are needed. A durable installation or extracted package prints absolute paths to Node and the installed launcher. Keep both paths available. A temporary npx or dlx installation or a source checkout prints a pinned GitHub download command that may need network access. See the [client guide](https://github.com/gustavomhss/hugr_mcp/blob/v2.0.1/docs/clients.md) to adapt them. If you use the offline preview, keep it pinned to its own archive in a separate directory.

## Try the local example without credentials

Add this server to an MCP client that supports stdio, then reconnect. Provide an absolute path to `npx` if your client cannot find it.

```json
{
  "mcpServers": {
    "hugr": {
      "command": "npx",
      "args": [
        "--yes",
        "--ignore-scripts",
        "--package=https://github.com/gustavomhss/hugr_mcp/releases/download/v2.0.1/hugr-mcp-2.0.1.tgz",
        "hugr-mcp",
        "--demo"
      ]
    }
  }
}
```

Ask your agent to call `stripe_refund_reconciliation` with the following arguments.

```json
{ "chargeId": "demo_charge", "asOf": 1700000100 }
```

The supplied records are **synthetic local data**. No Stripe connection or token is involved. Check these values in `findings.answer`.

| Observation | Value in USD minor units |
| --- | ---: |
| Captured | 1000 |
| Confirmed refunds | 350 |
| Pending refunds | 200 |
| Failed refund, retained as its own row | 450 |

Coverage is `complete` and all three rows remain in `findings.answer.rows`. Failed refunds are not added to confirmed or pending totals. There is no approval ledger in this mode, so the answer does not invent an approved amount or assert settlement. The returned `findings` also contain the complete query and the digest of the supplied source. Changing the query's charge or observation time cannot turn this fixed record into a different observation.

The process speaks MCP over stdio and waits for a client. A terminal invocation is not an interactive CLI conversation. Use `--schemas` for an immediate JSON description of local source formats.

## Configure a selection

Run the setup wizard in a terminal. Choose an unused path inside an existing private directory.

```sh
mkdir -p -m 700 "$HOME/.hugr-mcp"
npx --yes --ignore-scripts --package=https://github.com/gustavomhss/hugr_mcp/releases/download/v2.0.1/hugr-mcp-2.0.1.tgz hugr-mcp --init "$HOME/.hugr-mcp/selection.json"
```

Use [guided setup](https://github.com/gustavomhss/hugr_mcp/blob/v2.0.1/docs/setup.md) to find a question by keyword with `search`, or choose a preset and supply the requested resource identifiers. For example, choose `stripe`, enter an authorized charge ID and keep test mode for a test charge. Press Enter at the next preset prompt to finish. Choose `demo` to configure a separate local queue example without credentials. Choose `catalog` for advanced inline options. The wizard writes a private selection file without overwriting an existing file. It prints a client configuration for `--providers` and lists the required environment variable names. It never needs the secret values.

For a long list, enter `@/absolute/path.json` at the item count prompt. The file should contain a JSON array. You can also paste a one-line array. The wizard copies the list into your private selection.

Set the listed variables in your host's secret manager and replace the demo server configuration with the printed configuration. Restart the client to collect data. Use [the provider guides](https://github.com/gustavomhss/hugr_mcp/blob/v2.0.1/packages/runtime/providers/README.md) to check resource scope, permissions and data requirements. For manual setup, use the examples below.

## Investigate across providers

For a local walkthrough, select `shop` in the wizard and use the printed `--investigate` configuration in your client. You can also open the [desktop extension](https://github.com/gustavomhss/hugr_mcp/blob/v2.0.1/distribution/README.md) with an empty case field.

Ask your agent to call `investigate_latency_spike` with `{}` for a decision, uncertainty and next check. Then ask for `{"detail":"evidence"}` in the same session. The summary’s `findings.evidenceSha256` identifies the full JSON observation. At the original route mix, p95 moved from **at most 100 ms** to **over 100 ms and at most 900 ms**. The histogram cannot tell a 1 ms increase from a much larger one. The 35 seconds of monitor interruption in `findings.overlaps` establish timing only.

Alternatively, download the [synthetic incident](https://github.com/gustavomhss/hugr_mcp/releases/download/v2.0.1/investigation.json) into your current directory. Preview the six questions without credentials.

```sh
npx --yes --ignore-scripts --package=https://github.com/gustavomhss/hugr_mcp/releases/download/v2.0.1/hugr-mcp-2.0.1.tgz hugr-mcp --investigation-plan "$PWD/investigation.json"
```

Follow the [investigation guide](https://github.com/gustavomhss/hugr_mcp/blob/v2.0.1/docs/investigations.md) to start a fixed snapshot with `--investigate` or select direct API reads. Billing data is opt-in. Statements are optional.

## Obtain and verify the package

To verify the bytes before running the package, download `hugr-mcp-2.0.1.tgz`, `SHA256SUMS`, `build-receipt.json` and `acceptance-receipt.json` from [the same release](https://github.com/gustavomhss/hugr_mcp/releases/tag/v2.0.1). On Linux, run these steps in the download directory, replacing the destination with a new absolute path.

```sh
sha256sum --check SHA256SUMS &&
  mkdir /absolute/path/to/hugr-v2 &&
  tar -xzf hugr-mcp-2.0.1.tgz -C /absolute/path/to/hugr-v2 &&
  node /absolute/path/to/hugr-v2/package/bin/hugr-mcp.mjs --provider-schemas
```

The unsigned checksum file covers the archive and build receipt. Keep the acceptance receipt with them for the results of the Linux package checks. Keep the extracted `package/` directory intact. In your client, replace `npx` with the absolute Node executable path and the arguments through `hugr-mcp` with the absolute launcher path. The demo arguments then look like this.

```json
["/absolute/path/to/hugr-v2/package/bin/hugr-mcp.mjs", "--demo"]
```

The remaining commands use the extracted package. You can run the same options through the `npx` command above by replacing `--init` and its path.

## Use your own local records

Prepare a trusted JSON file outside the installation, with `version: 1` and one or more distinct `sources`, each containing an existing inventory `id` and `data`. The `--schemas` output lists the 38 supported IDs, tool names and strict data schemas. Only the selected tools appear in discovery. Supply independent observations with truthful scope, times, coverage and provenance. The launcher does not collect missing data for a local source.

Pass the absolute source path as the sole launcher argument in place of `--demo`. The bundled `package/examples/refunds.source.json` shows the expected format. The file must be regular and at most 1 MiB. Calls query the startup snapshot. Restart with new records to refresh it. JSON and Summary text modes preserve the complete canonical observation. The 20,000-byte limit applies to that canonical object.

You can also compare a migration directory against an independent history file.

```sh
node /absolute/path/to/hugr-v2/package/bin/hugr-mcp.mjs \
  --migrations /absolute/path/to/sql revision-alias /absolute/private/history.json
```

It hashes the current files and compares them with independently supplied migration history. Current file hashes cannot establish which bytes were previously applied. See the [migration input rules](https://github.com/gustavomhss/hugr_mcp/blob/v2.0.1/evidence/operational-decisions/README.md#compare-a-real-migration-directory).

## Collect authorized provider observations

Use `--provider-schemas` to inspect the 108 host-configured questions without contacting providers. Select up to 38 sources per process. Prepare a private selection file outside the installation, follow the [provider guides](https://github.com/gustavomhss/hugr_mcp/blob/v2.0.1/packages/runtime/providers/README.md), and supply any required credentials through the host environment. The 70 fixed questions take `{}` after the host selects their scope and evidence. Some collect only local records. Do not put tokens in JSON or MCP arguments.

For example, replace the placeholder in this selection with your authorized Stripe test-mode charge ID.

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

Supply `STRIPE_SECRET_KEY` only in the collector environment. Check local configuration before starting the scoped MCP session.

```sh
node /absolute/path/to/hugr-v2/package/bin/hugr-mcp.mjs \
  --preflight /absolute/private/selection.json
node /absolute/path/to/hugr-v2/package/bin/hugr-mcp.mjs \
  --providers /absolute/private/selection.json
```

Preflight performs local checks only. `providerAccess: "not_checked"` does not prove identity, permission, connectivity or API compatibility. Collection occurs when `--providers` starts, before MCP discovery. With `bindScope: true`, this refund tool takes `{}`. The host supplies the fixed query fields and rejects client overrides. Other tools may retain threshold or incident-time arguments. Their discovery schemas state what remains editable.

Every client connected to a process can query all selected sources. Use a separate selection and process for each authorized audience. Clients cannot provide credentials, destination URLs, commands, files, SQL or a wider collection scope. Collection has bounded reads, response sizes, time and concurrency, with no automatic retries. Results preserve incomplete evidence explicitly. Check coverage before using totals. Consult the provider-specific guide for required permissions, independent evidence and known limitations.

## Refresh and provider isolation

By default, collection runs once at startup. A collection error stops startup. Use either or both optional settings below at the top level of a selection, alongside `version` and `sources`. The example uses the same Stripe test-mode selection.

```json
{
  "version": 1,
  "bindScope": true,
  "refreshSeconds": 300,
  "isolateProviders": true,
  "sources": [{
    "id": "stripe/ops_charge_refund_resolver",
    "options": { "mode": "refunds_only", "id": "ch_REPLACE_WITH_AUTHORIZED_ID", "live": false }
  }]
}
```

- **`refreshSeconds`** takes an integer from 30 to 86400 and requires `bindScope: true`. The first call after expiry refreshes the selection. The interval starts when collection begins and may end earlier if evidence expires. Idle sessions make no background requests. Concurrent calls share a refresh. The selected resources and absolute time ranges stay fixed until restart. If a refresh fails, the affected tool returns `snapshot_refresh_failed` and withholds the expired answer. A subsequent call can retry after 30 seconds. Allow for additional provider latency and charges.
- **`isolateProviders`** groups sources by provider. All AWS API sources share a group. Local-only sources are grouped separately by provider. Sources with multiple modes and imported files can share the provider’s API group. If one group fails at startup, the host receives a warning on stderr and only available tools appear in discovery. If all groups fail, startup fails. To restore an omitted tool, fix the underlying issue and restart. Invalid global configuration still fails validation.

Use these options with `--providers` and check the file with `--preflight`. Omit both when using `history`, `--collect-once` or `--replay`. Use distinct selections and processes if you need both an automatically refreshing session and a retained batch.

## Retain and replay a batch

Retention is optional. Follow the [history and replay guide](https://github.com/gustavomhss/hugr_mcp/blob/v2.0.1/packages/runtime/providers/history.md) to select a private directory and a locally generated 32-byte key, supplied as `HUGR_MCP_HISTORY_KEY`. Add `snapshotTtlSeconds` to the history configuration to retain a batch, then run these commands.

```sh
node /absolute/path/to/hugr-v2/package/bin/hugr-mcp.mjs \
  --collect-once /absolute/private/selection.json
node /absolute/path/to/hugr-v2/package/bin/hugr-mcp.mjs \
  --replay /absolute/private/selection.json
```

Collection needs the selected provider credentials. Replay uses the same selection, private store and key, without provider credentials or fallback requests. It checks selection identity and expiry, and does not advance history. A replay key grants access to retained observations even if provider credentials later change. Separate stores and keys by audience. Expiration prevents use but does not erase the file. No scheduler or background service is installed.

The same launcher preserves `--evidence-templates`. Within the original 38 analyses, 22 support independent evidence imports and 13 support comparison histories. The 70 fixed questions add their own source requirements and automation options, including [mapped JSON and JSON Lines exports](https://github.com/gustavomhss/hugr_mcp/blob/v2.0.1/packages/runtime/providers/artifacts.md) for the 60 examples that need independent evidence. These sets overlap. They are not additional tools. The package accepts the resulting records and mapped exports. Optional producer scripts mentioned in source guides remain separate repository utilities.

Provider guide commands that name `packages/runtime/bin/local-decisions.mjs` can use the absolute packaged launcher path instead. Follow each question's guide for evidence fields, checkpoint behavior and provider-only modes. An available mode may answer a narrower question and does not establish missing business records.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| The terminal waits after startup | A server started with `--demo` or `--providers` waits for an MCP client. Use `--help` to check the launcher in a terminal. |
| The client cannot start `npx` | Set `command` to the absolute path reported by `command -v npx` or use the extracted launcher. Check the Node version in the client environment. |
| Setup refuses to save | Use a new absolute filename in an existing writable directory. |
| A tool is missing | Check the selected IDs, the MCP host's environment and stderr. Restart after correcting a provider failure. |
| A refresh fails | Confirm the credential scope and the validity of any imported evidence. Check for changed resource identities. Retry after 30 seconds or restart with a revised selection. |

## Updates and source

Version 2 retires Studio, composition commands and optional query packs. Keep a separate 1.4.0 installation if you rely on them. Read the [upgrade guide](https://github.com/gustavomhss/hugr_mcp/blob/v2.0.1/docs/upgrade.md) and [public contract](https://github.com/gustavomhss/hugr_mcp/blob/v2.0.1/docs/public-contract.md) before switching versions. Stop the previous server, back up any retained history and keep the previous launcher and configuration. For a selection with saved answers, inspect it offline with the original history key in the environment.

```sh
node /absolute/path/to/hugr-v2/package/bin/hugr-mcp.mjs \
  --upgrade-plan /absolute/private/selection.json
```

Follow the plan before collecting again. Update the pinned archive URL or point the client at a separate verified installation. Check `--version` for `2.0.1` and restart. There is no automatic updater.

See the [distribution guide](https://github.com/gustavomhss/hugr_mcp/blob/v2.0.1/docs/experimental-distribution.md) for build steps and acceptance criteria.
