# E1 candidate: selected GitHub Actions artifact evidence

Historical design: `edge_bundle_no_green_artifact`. This bounded, checkout-only candidate answers: does the ZIP archive selected by the operator agree with one reported successful first-attempt GitHub Actions push run and its listed artifact? It implements the GitHub evidence component, not the full Cloudflare/Datadog design. No Cloudflare or Datadog query, workflow dispatch, upload, release, deployment or remediation is performed.

## Source contract

Bind four absolute local files to one trusted host session:

1. A private selection receipt (schema below), independently recorded by the operator or deployment pipeline.
2. JSON from [Get a workflow run](https://docs.github.com/en/rest/actions/workflow-runs#get-a-workflow-run).
3. One JSON page from [List workflow run artifacts](https://docs.github.com/en/rest/actions/artifacts#list-workflow-run-artifacts), preferably `per_page=100`.
4. The exact GitHub Actions artifact ZIP bytes (the archived transport, not a file extracted from it).

An example selection receipt with fictional identifiers:

```json
{
  "version": 1,
  "repositoryId": 123,
  "workflowId": 456,
  "runId": 789,
  "runAttempt": 1,
  "headSha": "1111111111111111111111111111111111111111",
  "branch": "main",
  "artifactId": 101,
  "archiveDigest": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
}
```

For an authorized repository, the host can save the run and artifact-page JSON with `gh api repos/OWNER/REPO/actions/runs/RUN_ID` and `gh api 'repos/OWNER/REPO/actions/runs/RUN_ID/artifacts?per_page=100'`. Keep private responses local. Download the selected artifact ZIP through an authorized GitHub artifact download, without extraction. The receipt's expected digest must come from an independent selection record if the goal is to check a previous selection; copying the just-observed API digest into the expected field tests only self-consistency. The tool does not load credentials, call GitHub or authenticate a locally supplied record. It does not download a missing archive.

## Interpretation

A positive `consistent_first_attempt_archive` means the supplied run is a completed successful push, its repository/workflow/branch/SHA/run/attempt match the receipt, the selected artifact row links to that exact run/repository/SHA/branch, and the local ZIP's byte count and computed digest match the reported artifact and receipt. A positive conclusion does not establish that every job ran, that branch-protection requirements passed, or that any edge deployment took place. The API artifact row does not expose the attempt number, so reruns are not promoted to a positive verdict. Artifact expiry is retained separately; an expired artifact with a retained local ZIP can still be consistent. Missing IDs in incomplete pages are unknown, not proof of absence. Even a complete page describes only its reported run; it cannot establish that no other green artifact exists. The operator must ensure the supplied page really came from the bound endpoint.

A mismatch in identity or bytes is evidence of inconsistency; a non-successful run, missing required sources, an absent selected artifact row or absent digest prevents a positive result. A partial page containing the exact selected row can establish that row's consistency when all identity and byte checks pass; it cannot establish list completeness. Provider strings, URLs, tokens, raw response fields and file paths are excluded; the receipt's branch, numeric IDs, hashes and explicit host alias are intentionally exposed. Use nonsensitive branch/alias names. Unknown GitHub status/conclusion values are classified conservatively. Every accepted selected-row projection is retained. The source ZIP is never parsed or executed, and matching its bytes does not establish the identity of a deployed bundle inside it.

Each file is limited to 16 MiB, regular files only, with final-component symlink refusal and checks for changes during reads. This is a trusted local host path boundary, not a filesystem sandbox. The artifact page is capped at 100 rows. The existing canonical 20,000-byte admission, cancellation and runtime deadline apply. The raw files remain local; no score or causal claim is invented.

## Checkout MCP configuration

With runtime dependencies installed, execute from the runtime workspace or ensure `tsx` resolves in the client's working directory:

```json
{
  "command": "/absolute/path/to/node",
  "args": ["--import", "tsx", "/absolute/repo/packages/runtime/src/candidates/ci-artifact-evidence-cli.ts", "deployment-audit", "/private/selection.json", "/private/run.json", "/private/artifacts.json", "/private/artifact.zip"]
}
```

The server advertises exactly `github_actions_selected_artifact_evidence` with empty caller arguments. Both text modes preserve the same full report. This candidate is outside the 108 offline tools and the 108 beta questions.

## Validation boundaries

Tests use synthetic ZIP bytes and literal independent expected outcomes, plus a minimized real public GitHub Actions response captured for HuGR MCP's previous merged Foundation run. The retained response projection checks actual REST field names and scope associations; the selected local ZIP in that historical fixture is unavailable, so no positive archive/deployment claim is made for it. This is not live Cloudflare deployment verification, signed provenance, or a comparative utility measurement. The original historical design remains pending complete implementation and qualification. No production registration or public release change is authorized by these tests.
