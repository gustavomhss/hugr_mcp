# E1 candidate: reviewed versus selected Terraform plan

Historical design: `reviewed_vs_applied_plan_diff` (Terraform). This first bounded candidate answers whether two host-selected saved plan files have the same SHA-256 and which *listed resource action projections* differ. It does not establish that a file was approved, passed to Terraform, applied successfully or produced a particular infrastructure state. Those are separate trusted CI attestations. Same resource actions do not imply equal plans, because values, configuration, outputs, drift, checks, imports' IDs and other plan semantics are outside the action projection.

## Source contract and scope

The host selects a single workspace alias and four absolute local paths: the reviewed saved plan, its `terraform show -json` export, the plan selected for apply and its corresponding export. The host is responsible for matching each JSON export to the actual saved plan and for ensuring both belong to the same workspace/run comparison. Neither claim is independently authenticated here. Do not supply state JSON, speculative/remote-plan references or arbitrary provider output in place of local saved plans.

Official references: [Terraform JSON format](https://developer.hashicorp.com/terraform/internals/json-format), [show](https://developer.hashicorp.com/terraform/cli/commands/show), [saved-plan apply](https://developer.hashicorp.com/terraform/cli/commands/apply). The supported subset of format 1.x includes documented no-op/create/read/update/delete and the two ordered replacement sequences. Unknown actions or versions are not interpreted as no-op. `address` plus `deposed` distinguishes object instances. Prior addresses, mode and import presence are part of the projection. No attribute values or import identifiers leave the local host.

**Never commit or upload actual plan files or JSON exports:** these can contain plaintext secrets. Create and store the two exports securely in the authorized environment, using Terraform's documented `show -json` command. No Terraform process, provider call, credential lookup, network request or infrastructure mutation occurs in this candidate.

## Try the isolated checkout launcher

With the existing runtime dependencies installed, configure an MCP client to run Node with these arguments (replace the placeholders with absolute paths):

```json
{
  "command": "/absolute/path/to/node",
  "args": ["--import", "tsx", "/absolute/path/to/repo/packages/runtime/src/candidates/terraform-plan-diff-cli.ts", "checkout-prod", "/private/reviewed.tfplan", "/private/reviewed.json", "/private/selected.tfplan", "/private/selected.json"]
}
```

Run from the runtime workspace (or make `tsx` resolvable from the client's working directory). This is a checkout-only experimental entrypoint, not part of either existing archive. It advertises exactly `terraform_reviewed_plan_evidence_diff` with an empty caller input. Host paths and the alias cannot be overridden by tool arguments. Linux only is targeted. Each file is bounded to 16 MiB, regular files only, with final-component symlinks rejected and change-during-read checks. Host-owned directories and storage must be trusted; the launcher is not an arbitrary file-access sandbox. Empty binary files are invalid; missing/unreadable files are unavailable.

The resource key is HMAC-SHA256 over JSON `[scopeAlias,address,deposedOrNull]`, with a private 32-byte key; a previous-address key uses the same scope and a null deposed value. A random key is created per launcher process by default. A host may supply a securely generated 64-hex-character `HUGR_TF_PLAN_ALIAS_KEY` for repeatable local correlation; never send this key to a model or put it in a public config. An operator with that key can reproduce references locally from their retained exports. This is pseudonymization, not a guarantee of anonymity. No raw addresses, paths, values, errors or key are emitted.

## Findings

The unscored `hugr/observation/1` report includes independent file hashes/statuses, plan flags (nullable when absent), resource row counts and every differing projected row, joined by pseudonymous object identity. A missing side of a row means it was not observed in that supplied list, not that a resource is absent in reality. Matching unchanged rows are counted rather than repeated; the original files remain local. Empty explicit lists are valid; missing arrays are not treated as empty. Incomplete/errored or flag-unknown plans produce partial comparison, not a complete-list verdict. A complete-list difference under equal artifact hashes is flagged as inconsistent supplied evidence. Hash match remains a separate dimension even if JSON is unavailable or invalid. No score, causal claim or permission to apply is fabricated.

A source may contain at most 4,096 listed resource changes. The shared runtime's 20,000-byte canonical report gate is atomic; if all differences do not fit, the tool returns `payload_too_large`, never a truncated verdict. JSON and Summary modes must retain identical findings. Cancellation is checked before and during reads; runtime deadlines retain their normal precedence.

## Acceptance boundary

This candidate removes manual extraction of resource action sequences and manual joins from two already available exports; comparison to a conventional local script/operator workflow, including export generation, has **not been measured**. The test plan covers matching bytes, unequal bytes with equal actions, replacement ordering, moved/deposed/import rows, incomplete/missing/malformed exports, limits, symlinks, cancellation, secret exclusion and actual MCP stdio. Unit fixtures are synthetic. A separate Linux interoperability workflow generates three actual saved plans with pinned Terraform 1.13.5 and the built-in terraform_data resource, compares their JSON exports using the official MCP client, and checks a changed value with unchanged action types. No apply is executed and no external provider resource or credential is needed. This is not real apply attestation. The workflow publishes a status/coverage marker only, not plan files or exports.

The existing 108 qualified offline IDs, 108 experimental questions, catalog, default launcher and released archive stay unchanged. This bounded implementation lives outside the catalog as a candidate; the historical full design is not promoted or claimed to be fully implemented. Further qualification requires independent review, a green saved-plan interoperability receipt, a meaningful comparison to conventional workflows, and a separate lifecycle decision.
