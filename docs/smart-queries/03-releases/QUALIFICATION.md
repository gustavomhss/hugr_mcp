# REL — opt-in integration and qualification

PR #86 implemented the four REL decisions as a separate checkout launcher. This follow-up integrates that exact engine into the main operational CLI and its reproducibly built archive. It does not modify the original 108 offline identities or six original investigation contracts, replace the published v1.1.0 bytes, or publish a release.

## Product interface

The authoritative **additional** discovery manifest is [catalog/release-intelligence.json](../../../catalog/release-intelligence.json). The manifest distinguishes opt-in candidates with synthetic/mock evidence from live-account-qualified tools. The released archive remains immutable until a separate versioned publication.

| Command | Result |
| --- | --- |
| `hugr-mcp --release-catalog` | Four names, question, source requirements, lifecycle, qualification scope. No provider reads. |
| `hugr-mcp --release-schema` | Strict host plan schema. No provider reads. |
| `hugr-mcp --release-plan /absolute/private/plan.json` | Validate scope and selection, list planned providers. Provider access explicitly not checked. |
| `hugr-mcp --release-demo C01` | One fixed synthetic question, marked synthetic. No provider reads. Also R01, E01, G01. |
| `hugr-mcp --investigate-release /absolute/private/plan.json` | Collect one selected scoped snapshot and expose one read-only MCP tool. |

These are commands of the **next archive candidate**, not claims about the already published v1.1.0 archive. In a source checkout, replace `hugr-mcp` with `node packages/runtime/bin/local-decisions.mjs`. The old separate launcher remains a compatibility alias for its three commands.

The installed package must contain only the reviewed source modules and the four synthetic inputs, not the 75-case oracle file, tests or model credentials. The acceptance gate validates the package's catalog, schema, discovery, typed observation, JSON/summary structured parity, credential-free plan preview, missing-credential abstention and invalid arguments. Existing package acceptance, inventory and contract gates remain mandatory.

## REL-06 optional corroboration

The base CloudWatch count source and explicit population mapping remain mandatory. A host may now select either `independentSentry` (read-only structured final-request logs, two exact versions, explicit census-equivalence and ingestion-completeness attestations) or the existing `independentCensus` receipt. No simultaneous selection. Sentry's audited scoped read/pagination path is reused; duplicates across the entire closed window, unknown versions, wrong scope or incomplete metadata invalidate that corroboration. An empty log result is not automatically a complete population: the plan's completeness attestation is required. The comparison preserves the AWS bound if the optional source is unavailable; an observed contradiction between purportedly equivalent populations withholds the combined conclusion. A host receipt has host provenance, not Sentry API provenance.

Optional `control` reads the exact approved Vercel deployment identities, the alias and rolling-release stage twice. The plan supplies an independent effective interval and target percentage. Only a consistent, correctly scoped bracket permits a current configuration comparison. It is **not** evidence that the control stayed in effect throughout an earlier traffic window. Optional unavailability does not erase the mandatory traffic finding.

Both additions use the existing read-only transport, fixed endpoints, per-read deadlines, a total read cap, and the existing global deadline. They do not promote, rerun, roll back or alter releases.

## Evidence and limits

- The original 75 frozen synthetic cases remain unchanged.
- Added mock tests exercise both optional API paths, compatible and contradictory censuses, scope/permission/duplicate failure and unstable/mismatched controls.
- A paired deterministic benchmark compares 16 predeclared cases via official SDK in-memory MCP. The raw arm receives the same normalized source records in one call and uses an independently written bounded reference algorithm, including integer assignment enumeration for exposure. Both arms are scored against the literal frozen expectations. It reports serialized descriptor/response bytes, MCP calls, abstentions and measured elapsed time. No real model tokens, human timings, provider acquisition or live account performance are measured. Do not generalize this sample to all releases.
- The official SDK package smoke is part of the existing experimental artifact acceptance gate.
- Live accounts: **NOT_RUN** until an authorized operator supplies a private plan and credentials. Never treat simulated tests as this evidence.

## Operator-only live collection

After reviewing the plan with the preview command, an authorized operator can run:

```sh
node packages/runtime/test/release-live-acceptance.mjs --accept-live-reads /absolute/private/plan.json
```

An optional third argument selects the absolute installed launcher. This performs actual read-only provider requests for the chosen plan. It emits a redacted collection-compatibility receipt, not raw data or a blanket live decision-accuracy claim. A missing or incomplete required source cannot produce an observed compatibility receipt. REL-02 needs a comparable retry and both check histories. Use a known fixture in an authorized sandbox and record expected observations before a separate decision-accuracy comparison. Do not run on production without scope authorization. No credentials are stored in source or requested via MCP.

Published release, live compatibility/decision accuracy, and model/human comparative utility are separate gates. No claim of stable public availability or model token savings is made by this integration.
