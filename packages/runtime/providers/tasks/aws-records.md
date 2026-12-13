# AWS operational reviews

These eight experimental decisions use the [checkout launcher](../README.md). Run a simulated case from the repository root to see the full host selection and answer.

```sh
node packages/runtime/test/provider-tasks.mjs aws_rds_category_change
node packages/runtime/test/provider-tasks.mjs aws_guardduty_review_changes
```

All [examples](aws-records.examples.mjs) use synthetic data. Replace identifiers, times and evidence before real use. The host configures scope and thresholds. MCP calls take `{}`. Times are Unix seconds except RDS `atMs` (milliseconds). Keep credentials outside JSON. Use non-sensitive aliases, stable across exports. The host is responsible for authorization, record accuracy, capture freshness, identity stability and coverage. The named evidence fields below can be supplied inline or via a [private producer file](../history.md). Imported evidence cannot redirect a read to another AWS target.

## Selected AWS records

Use the launcher's AWS CLI v2 environment and explicit account and region. The launcher verifies the account via STS. Grant only the listed read permissions for selected resources. Provider failures abort collection. No tools invoke functions, probe URLs, start scans or change tickets. Live compatibility is unverified.

| Experimental name | Permission and bounded read | Independent evidence |
| --- | --- | --- |
| `aws_lambda_allocation_followup` | [lambda:GetProvisionedConcurrencyConfig](https://docs.aws.amazon.com/cli/latest/reference/lambda/get-provisioned-concurrency-config.html) once for one numeric version | `deployment` with completion, request and one earlier allocation sample |
| `aws_lambda_url_declaration_review` | [lambda:GetFunctionUrlConfig](https://docs.aws.amazon.com/cli/latest/reference/lambda/get-function-url-config.html) once per unqualified function, up to eight | `policies` with up to 16 normalized statements per function |
| `aws_rds_category_change` | [rds:DescribeEvents](https://docs.aws.amazon.com/cli/latest/reference/rds/describe-events.html) for one DB instance, up to ten 100-row pages | Optional `records` with up to 500 keyed rows |
| `aws_macie_bucket_threshold_review` | [macie2:GetFindings](https://docs.aws.amazon.com/cli/latest/reference/macie2/get-findings.html) once for 1–24 existing alert IDs | Supply ID aliases, up to eight bucket names and aliases, thresholds, minimum severity and list coverage |
| `aws_guardduty_review_changes` | [guardduty:GetFindings](https://docs.aws.amazon.com/cli/latest/reference/guardduty/get-findings.html) once for 1–24 existing IDs on one detector | `previous` with up to 50 prior severity observations and coverage |

**Allocation.** Keep the requested amount constant. The grace period starts at deployment completion. At or past the deadline, a deficit at both samples is persistent across those observations. An intervening recovery cannot be ruled out. With 20 requested and 15 allocated at minute two, a ready allocation of 20 at minute six closes the gap. A failed status takes precedence.

**Function declarations.** Supply only statements applicable to the selected resource. Mark a wildcard declaration broad if it is unconditional or uses only the corresponding [Lambda URL condition](https://docs.aws.amazon.com/lambda/latest/dg/urls-auth.html). Use `url` for InvokeFunctionUrl, `function` for InvokeFunction and `both` for both actions. Use `restricted` for known narrower scope and `unknown` for unresolved semantics. The answer separates isolated broad allowances, paired declarations, broad denies, absence and incomplete evidence under NONE. AWS_IAM reports auth mode only. Statement aliases identify evidence. Policy changes since export, full authorization and reachability remain unevaluated.

**RDS.** Use two equal adjacent half-open intervals ending at `end`, each at most six days, starting within the last 13 days. Without an export the result counts provider rows. DescribeEvents has no occurrence key. For distinct totals, supply stable per-database event keys and exact timestamps. Repeated identical keys collapse. Conflicting keys fail. The collector compares the deduplicated timestamp/category frequencies to AWS. A partial or mismatched export retains observed export counts with null deltas. Matching frequencies cannot independently verify identity. Events with zero or several categories count once as `uncategorized` or `multiple`. In the example maintenance rises six, backup falls two and the net increase is four.

**Alert reviews.** Macie uses inclusive thresholds. The maximum assumes every unresolved eligible alert could belong to that bucket. These maxima are independent. An incomplete list has no known maximum. Missing records, severity or attribution are listed when they could affect a decision. GuardDuty compares selected IDs using one inclusive cutoff. A new entry means absent from a declared complete previous review. An update alone leaves its band unchanged. Missing prior severity or partial history cannot establish a crossing. Neither tool inventories other alerts.

## Local evidence only

Use an empty connection and no AWS credentials. Keep messages, resource names and personal identifiers out of these exports.

- `aws_lambda_work_boundary_review` accepts `sources` for up to 20 paired work ledgers. Each residual is opening plus admitted minus completed, other terminal and closing. Compare prior closing minus next opening only for contiguous complete windows with matching partition and unit. A difference of three warrants reconciliation and cannot establish loss.
- `aws_detective_reference_changes` compares `before` and `after` exports with matching scope and alias map. Include up to five investigations and six typed references each. Finding X and group X are distinct. A first overlap needs both previous reference lists complete to be labeled new. A shared reference alone cannot establish a common cause.
- `aws_inspector_ticket_handoff` joins up to 24 existing `alerts` and 48 `roster` entries by alias and common map. Each selected status, severity and availability criterion must match. A known exclusion takes precedence over missing fields. Matching alerts receive one queue state. Missing links in partial rosters stay unresolved. An assigned ticket is overdue strictly after its due time. Duplicate aliases fail. This reads only existing review records.
