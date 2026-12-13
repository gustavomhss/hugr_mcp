# Import existing JSON and JSON Lines exports

The host can refresh a question from a CI job, an application log or a reporting export. Configure the field mapping once. Each collection reads the selected files, checks the scope and export time, then validates the resulting options with the same schema as inline data. Use only trusted local files containing authorized observations. No producer process, command, directory search or network destination is selected by an export or MCP client.

## Reconcile a statement

A daily report contains observed balances. A separate stream contains payments. Both include the store, mode, currency and export time. Save the following selection outside the checkout, changing paths and scope values for your own exports. This example stays local.

```json
{
  "version": 1,
  "sources": [{
    "id": "stripe/balance_fund_flow_reconciliation",
    "options": { "live": false, "currency": "usd" },
    "artifacts": [
      {
        "file": "/absolute/private/balances.json",
        "match": { "/team": "store", "/mode": false, "/currency": "usd" },
        "observedAt": "/exported",
        "fields": { "opening": "/opening", "checkpoints": "/report/observations" }
      },
      {
        "file": "/absolute/private/payments.jsonl",
        "format": "jsonl",
        "match": { "/team": "store", "/mode": false, "/currency": "usd" },
        "observedAt": "/exported",
        "fields": {
          "entries": { "from": "", "columns": {
            "entry": "/txn", "at": "/posted", "netMinor": "/amount/net"
          } }
        }
      }
    ]
  }]
}
```

For illustration, the report and two payment rows below use Unix seconds. Old samples intentionally fail freshness checks. Use a current, trusted export time for the report and each row. Keep the original transaction and checkpoint times.

```json
{"team":"store","mode":false,"currency":"usd","exported":1700000000,"opening":{"at":1699999700,"balanceMinor":100},"report":{"observations":[{"at":1699999800,"balanceMinor":115},{"at":1700000000,"balanceMinor":150}]}}
```

```jsonl
{"team":"store","mode":false,"currency":"usd","exported":1700000000,"txn":"E1","posted":1699999800,"amount":{"net":20}}
{"team":"store","mode":false,"currency":"usd","exported":1700000000,"txn":"E2","posted":1700000000,"amount":{"net":30}}
```

Check the selection from the repository root with runtime dependencies installed.

```sh
node packages/runtime/bin/local-decisions.mjs --preflight /absolute/private/selection.json
node packages/runtime/bin/local-decisions.mjs --providers /absolute/private/selection.json
```

Call `stripe_balance_first_difference` with `{}` over MCP. The closing balance agrees while the first interval falls short by five cents. With authorized API access you can also [collect balances and transactions directly](tasks/stripe.md#repeated-observations).

## Mapping and limits

- Run `--provider-schemas`. Look for `supportsArtifacts` and select only keys listed under `evidenceFields`. Keep identifiers and options the operator controls in the selection. A destination field has one source. Choose either `artifacts` or a [scoped producer file](history.md#feed-independent-records-without-editing-the-selection) for each question.
- Choose up to four absolute paths under trusted parents. Each must be a regular file of at most 1 MiB with a non-symlink final component. Publish complete files atomically. The total projected data for each question is limited to 1 MiB. Files can change between reads. Include a shared batch ID in all scope checks when a decision needs a consistent snapshot.
- Select existing values with JSON Pointers such as `/report/items` or `/runs/0/start`. Escape a slash as `~1` and a tilde as `~0`. A projection with `from` selects an array of up to 4,096 rows. Each column pointer is relative to one row. For JSON Lines, use `"from":""` and provide at least one row. All rows are retained. Invalid rows abort collection. There is no type coercion, filtering, default fill or code execution.
- Set one or more `match` predicates. Each selected path must equal the stated string, integer or boolean in the JSON document or in every JSON Lines row. Bind the project, service, account and other relevant identifiers. These checks rely on a trusted producer and the scope you declare. They cannot attest authorship or completeness.
- `observedAt` points to the export timestamp in Unix seconds or UTC ISO 8601 with a trailing Z. Each export must be within `maxAgeSeconds` (default one day, 1–7,776,000 seconds). The oldest expiry limits the entire replay. A fresh export of historical rows does not make the observations current.
- For [history](history.md) use stable scope predicates and field maps across runs. Changing these or their order starts a different checkpoint series. Paths may rotate. Replay requires the same selection used at collection, including the exact paths, and never opens the files. Local comparisons need only the history key. A provider comparison additionally needs the usual credentials during collection.
