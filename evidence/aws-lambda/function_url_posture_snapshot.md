# Lambda Function URL posture snapshot

## Identity and scope
- Catalog ID: `aws-lambda/function_url_exposure`
- MCP name: `aws_lambda_function_url_posture_snapshot`
- Exact candidate commit reviewed: `ce335da0e1da518886e7e4d0903fc07a221d4922`
- Candidate CI: [Foundation run 48835559248](https://github.com/gustavomhss/hugr_mcp/actions/runs/48835559248), 18/18 jobs PASS.
- Operator question: from supplied normalized Function URL authentication and resource-policy observations, which selected URLs have evidence supporting unauthenticated wildcard invocation, which use AWS IAM authentication, and which are incomplete or indeterminate?
- Scope: offline, operator-supplied evidence only. No AWS discovery, SDK calls, credentials, raw ARNs, URLs, raw policy JSON, remediation or configuration changes.

## Supported evidence and decision semantics
- The input carries synthetic function and statement aliases, capture time, selection completeness, AuthType, policy completeness, principal class, action class, normalized condition class and effect.
- A public-invocation classification requires AuthType `NONE`, a complete and fully known policy, an unrestricted wildcard Allow for both `lambda:InvokeFunctionUrl` and `lambda:InvokeFunction`, recognized URL-auth conditions or no conditions, and no matching unrestricted wildcard Deny for either action.
- `public_allow_overridden_by_deny` is distinct from a missing permission pair.
- `AWS_IAM` is reported as an IAM-authenticated mode, not as a proof that caller policies are correctly configured.
- Partial, unavailable or unknown policy facts are unverified, never treated as safe. AuthType unknown is indeterminate and can produce a valid `hugr/unscored/1` result.
- The score is the share of classifiable selected functions whose supplied evidence supports public invocation. It is not exploitability, impact, internet reachability, or a complete authorization evaluation.

## AWS permission requirement
AWS documentation states that Function URL invocation requires both `lambda:InvokeFunctionUrl` and `lambda:InvokeFunction`; new Function URLs have required both permissions since October 2025. The analyzer enforces both rather than treating the first permission alone as sufficient.
- [AWS — Control access to Lambda function URLs](https://docs.aws.amazon.com/lambda/latest/dg/urls-auth.html)
- [AWS — Invoking Lambda function URLs](https://docs.aws.amazon.com/lambda/latest/dg/urls-invocation.html)

The normalized conditions accepted for the two actions are `FunctionUrlAuthType=NONE` for `InvokeFunctionUrl` and `InvokedViaFunctionUrl=true` for `InvokeFunction`, or no condition. Other condition semantics are not evaluated and must not be inferred.

## Candidate validation
| Gate | Result | Evidence |
| --- | --- | --- |
| AWS Lambda workspace typecheck and original regressions | PASS | Foundation run 48835559248; workspace job succeeded |
| Candidate analytical boundary tests | PASS | Same run; 49 tests in `@hugr/aws-lambda`, including both permission actions, explicit deny, unknown/partial policy, deterministic maximum fixture |
| Actual MCP stdio fixture in JSON and Summary | PASS | Same run; runtime tests passed. Maximum scored envelope 9,638 bytes; Summary 4,970 bytes; structured evidence 4,588 bytes |
| Candidate absent from production CLI before promotion | PASS | Runtime test explicitly verifies both candidate and legacy names return `unknown_tool` |
| Runtime typecheck and regression suite | PASS | Same run; 134 runtime tests passed |
| Standalone production install | PASS | Same run; existing 64 scored + 64 unscored + three distinction fixtures and 11 SDK exclusion checks retained |
| Complete Foundation matrix | PASS | [Run 48835559248](https://github.com/gustavomhss/hugr_mcp/actions/runs/48835559248), 18/18 jobs |
| Production promotion and post-promotion install parity | NOT_RUN at candidate stage | Must be recorded in the separate promotion commit/run before final merge |

## Limitations
- Does not evaluate full AWS IAM policy semantics, identity policies, service control policies, permission boundaries, VPC endpoint policies, organization controls, policy variables, all condition operators, or network reachability.
- A negative result means no complete public permission pair was established from the supplied normalized evidence; it is not proof that the function is private or has no other public path.
- No live provider collection or authorized sandbox integration was performed.
- No exploitability, data sensitivity, business impact, remediation safety or cost savings is claimed.

## Decision
Candidate qualification: PASS for the bounded offline analyzer and isolated MCP invocation. ## Final promotion validation

- Promotion commit: `a25c7d2804f1d06aef5540bd6106db9f2dad0f8e`.
- [Final Foundation run 48837861245](https://github.com/gustavomhss/hugr_mcp/actions/runs/48837861245): **18/18 jobs PASS**.
- Tested merge commit: `777264e7ce4dc53cc90da13f78e4f2eca3f6aeb5`; tested merge tree `eacef102895637555a3920c6b11f763b7eba02e7) equals the promotion branch tree exactly.
- Runtime workspace: **134 tests PASS**. This includes the candidate's four actual MCP stdio tests and production invocation from the existing Lambda test group.
- Lambda provider workspace: **50 tests PASS**, including original live-handler regressions and ten new snapshot tests.
- Standalone production-only installation: **65 scored + 65 unscored fixtures + three distinction cases PASS**, in JSON and Summary modes, from an unrelated working directory; all **11 live SDK exclusion checks** remain green.
- Candidate actual-MCP fixture: full text **9,638 bytes**, Summary **4,970 bytes**, structured evidence **4,588 bytes**; no provider calls.
- Maximum 24-function fixture: **14,799-byte canonical envelope**, below the unchanged 20,000-byte cap.
- Final catalog/runtime registry diff is limited to this existing catalog ID and explicit offline candidate. No lockfile/dependency changes; original live handler and its tests remain intact.

The promotion is qualified for the bounded offline snapshot only. Live AWS provider collection, account authorization, complete IAM policy evaluation, distribution packaging and public release remain unqualified.
