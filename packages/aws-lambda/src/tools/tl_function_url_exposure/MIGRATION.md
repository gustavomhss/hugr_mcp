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
- `no_public_allow_observed`: complete supplied policy evidence contains no matching unrestricted wildcard Allow.
- `indeterminate`: AuthType unknown.

## Explicit exclusions and limitations
- No live AWS SDK calls, account discovery, credentials, raw ARNs, function URLs, raw policy JSON or policy retrieval.
- No full AWS IAM evaluation: SCPs, permission boundaries, identity policies, VPC endpoint policies, organization controls, resource-policy condition semantics, aliases/versions, and external network reachability are outside this normalized snapshot.
- A negative result means only that no unrestricted wildcard Allow was observed in the complete supplied statements; it is not proof of private reachability or absence of all public paths.
- No exploitability, data sensitivity, business impact or remediation authorization is inferred.

## Validation
- Analyzer and synthetic boundary tests are being developed on an isolated branch.
- All typecheck, original regression, runtime registry, production install, scored/unscored stdio, byte-bound and independent review gates remain NOT_RUN until corresponding CI evidence is attached.
- Catalog remains `imported_unverified`; production registry must not expose this candidate before all gates pass.
