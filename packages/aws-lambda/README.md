# aws-lambda provider workspace

Imported diagnostic implementations remain unqualified unless explicitly recorded in the canonical catalog. Four bounded offline snapshots are currently qualified and exposed through the standalone MCP runtime:

- Reserved-only capacity accounting: `aws_lambda_reserved_capacity_snapshot`.
- Supplied event-source work-count reconciliation: `aws_lambda_work_count_reconciliation_snapshot`.
- Requested versus allocated provisioned units: `aws_lambda_provisioned_allocation_snapshot`.
- Function URL authentication and normalized resource-policy posture: `aws_lambda_function_url_posture_snapshot`.

The Function URL snapshot requires evidence for both `lambda:InvokeFunctionUrl` and `lambda:InvokeFunction` before it classifies wildcard public invocation. It is not a complete AWS IAM authorization evaluator; see [its qualification record](../../evidence/aws-lambda/function_url_posture_snapshot.md).

Run `pnpm --filter @hugr/aws-lambda typecheck` and `pnpm --filter @hugr/aws-lambda test`. Provider integration and live account collection remain outside offline qualification.
