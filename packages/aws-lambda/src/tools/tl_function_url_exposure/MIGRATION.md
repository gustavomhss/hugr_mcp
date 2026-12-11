# Lambda Function URL posture snapshot — candidate scope

## Identity
- Existing catalog ID: `aws-lambda/function_url_exposure`
- Candidate MCP name: `aws_lambda_function_url_posture_snapshot`
- Qualification scope: offline snapshot only; this file records scope, not approval.

## Operator question
Given operator-supplied normalized Function URL authentication and resource-policy observations, which selected functions have explicit evidence supporting wildcard public invocation, which use AWS IAM authentication, and which remain unverified?

## Supported evidence
- Synthetic function aliases and capture timestamp.
- Function URL AuthType: `NONE`, `AWS_IAM`, or unknown.
- Policy evidence state: complete, partial, or unavailable.
- Normalized statements with synthetic aliases, principal class, action class, recognized condition class, and effect.

## Classification rules
- `public_invoke_supported`: AuthType NONE plus unrestricted wildcard Allows for both `lambda:InvokeFunctionUrl` and `lambda:InvokeFunction`, using only the recognized URL-auth condition (`FunctionUrlAuthType=NONE`) and URL-invocation condition (`InvokedViaFunctionUrl=true`) or no condition, with no matching wildcard Deny for either action.
- `iam_authenticated`: AuthType AWS_IAM. This describes the configured auth mode, not the correctness of the caller's IAM policy.
- `public_auth_mode_policy_unverified`: AuthType NONE but policy is unavailable/partial or contains unknown fields.
- `public_allow_overridden_by_deny`: a supplied wildcard Allow for either required action is paired with an unrestricted wildcard Deny for a required action.
- `no_public_allow_observed`: complete supplied policy evidence does not establish the full pair of required unrestricted wildcard Allows.
- `indeterminate`: AuthType unknown.

## Explicit exclusions and limitations
- No live AWS SDK calls, account discovery, credentials, raw ARNs, function URLs, raw policy JSON or policy retrieval.
- No full AWS IAM evaluation: SCPs, permission boundaries, identity policies, VPC endpoint policies, organization controls, resource-policy condition semantics, aliases/versions, and external network reachability are outside this normalized snapshot.
- A negative result means only that a complete public permission pair was not established in the supplied statements; it is not proof of private reachability or absence of all public paths.
- No exploitability, data sensitivity, business impact or remediation authorization is inferred.

## Validation
- AWS requires both `lambda:InvokeFunctionUrl` and `lambda:InvokeFunction` permissions for Function URL invocation; new Function URLs have required both since October 2025. See [AWS access-control documentation](https://docs.aws.amazon.com/lambda/latest/dg/urls-auth.html).
- Candidate analyzer, boundary tests and isolated actual-MCP stdio fixture passed [Foundation run 48835559248](https://github.com/gustavomhss/hugr_mcp/actions/runs/48835559248), 18/18 jobs, 134 runtime tests and 49 Lambda workspace tests.
- - Final promotion [Foundation run 48837861245](https://github.com/gustavomhss/hugr_mcp/actions/runs/48837861245): 18/18 jobs PASS.
- Runtime suite: 134 tests PASS, including production CLI invocation, actual MCP stdio parity and complete unscored evidence.
- Clean production-only install: 65 scored + 65 unscored + three distinction fixtures PASS in JSON and Summary, with all 11 SDK exclusion checks retained.
- Final tested merge tree exactly matches promotion tree; no dependency or lockfile changes. Original live handler and regressions remain unchanged.
- Production registry and catalog promotion are qualified for this offline snapshot only. Live AWS provider collection and full IAM authorization evaluation remain outside scope.
