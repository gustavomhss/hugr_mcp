import { z } from "zod";
import { observationId, epochSeconds, pct, compare, snapshotReport, type SnapshotReport } from "@hugr-datadog/shared/protocol/snapshot";

export const TOOL = "aws_lambda_function_url_posture_snapshot";
const authType = z.enum(["NONE", "AWS_IAM", "unknown"]);
const policyState = z.enum(["complete", "partial", "unavailable"]);
const principalKind = z.enum(["wildcard", "account", "service", "unknown"]);
const actionKind = z.enum(["invoke_function_url", "invoke_function", "other", "unknown"]);
const conditionKind = z.enum(["none", "function_url_auth_type_none", "invoked_via_function_url", "restricting", "unknown"]);
const statement = z.strictObject({
  alias: observationId,
  principal: principalKind,
  action: actionKind,
  conditionKind,
  effect: z.enum(["allow", "deny", "unknown"]),
});
const row = z.strictObject({
  functionAlias: observationId,
  authType,
  policyState,
  statements: z.array(statement).max(32),
});
const status = z.enum(["public_invoke_supported", "public_allow_overridden_by_deny", "iam_authenticated", "public_auth_mode_policy_unverified", "no_public_allow_observed", "indeterminate"]);
const count = z.number().int().min(0).max(24);

export const FunctionUrlPostureInput = z.strictObject({
  scopeAlias: observationId,
  capturedAt: epochSeconds,
  selectionState: z.enum(["complete", "partial"]),
  functions: z.array(row).min(1).max(24),
}).superRefine((v, ctx) => {
  const seen = new Set<string>();
  v.functions.forEach((f, i) => {
    if (seen.has(f.functionAlias)) ctx.addIssue({code:"custom",path:["functions",i,"functionAlias"],message:"Duplicate function alias"});
    seen.add(f.functionAlias);
    const aliases = new Set<string>();
    f.statements.forEach((s,j) => {
      if (aliases.has(s.alias)) ctx.addIssue({code:"custom",path:["functions",i,"statements",j,"alias"],message:"Duplicate statement alias"});
      aliases.add(s.alias);
    });
  });
});
type Input = z.infer<typeof FunctionUrlPostureInput>;
type Statement = z.infer<typeof statement>;
type Status = z.infer<typeof status>;
function classify(f: Input["functions"][number]): Status {
  if (f.authType === "AWS_IAM") return "iam_authenticated";
  if (f.authType === "unknown") return "indeterminate";
  const hasUnknownPolicyFact = f.policyState !== "complete" || f.statements.some((s: Statement) =>
    s.effect === "unknown" || s.principal === "unknown" || s.action === "unknown" || s.conditionKind === "unknown",
  );
  if (hasUnknownPolicyFact) return "public_auth_mode_policy_unverified";
  const matchesPublicAction = (s: Statement) => s.principal === "wildcard" &&
    ((s.action === "invoke_function_url" && (s.conditionKind === "none" || s.conditionKind === "function_url_auth_type_none")) ||
     (s.action === "invoke_function" && (s.conditionKind === "none" || s.conditionKind === "invoked_via_function_url")));
  const publicUrlAllow = f.statements.some((s: Statement) => s.effect === "allow" && s.action === "invoke_function_url" && matchesPublicAction(s));
  const publicInvokeAllow = f.statements.some((s: Statement) => s.effect === "allow" && s.action === "invoke_function" && matchesPublicAction(s));
  const publicDeny = f.statements.some((s: Statement) => s.effect === "deny" && matchesPublicAction(s));
  if (publicUrlAllow && publicInvokeAllow && !publicDeny) return "public_invoke_supported";
  if (publicDeny && (publicUrlAllow || publicInvokeAllow)) return "public_allow_overridden_by_deny";
  return "no_public_allow_observed";
}

export const FunctionUrlPostureFindings = z.strictObject({
  functions: z.array(row.extend({status})).min(1).max(24),
  counts: z.strictObject({selected:count,publicInvokeSupported:count,publicAllowOverriddenByDeny:count,iamAuthenticated:count,policyUnverified:count,noPublicAllowObserved:count,indeterminate:count}),
  publicInvokeSharePercent: z.number().min(0).max(100).nullable(),
});
type Findings = z.infer<typeof FunctionUrlPostureFindings>;

export function assessFunctionUrlPosture(raw: unknown, now:()=>Date=()=>new Date()): SnapshotReport<Findings> {
  const input = FunctionUrlPostureInput.parse(raw);
  const functions = input.functions.map(f=>({...f,status:classify(f)})).sort((a,b)=>compare(a.functionAlias,b.functionAlias));
  const countStatus=(s:Status)=>functions.filter(f=>f.status===s).length;
  const selected=functions.length;
  const publicInvokeSupported=countStatus("public_invoke_supported");
  const publicAllowOverriddenByDeny=countStatus("public_allow_overridden_by_deny");
  const iamAuthenticated=countStatus("iam_authenticated");
  const policyUnverified=countStatus("public_auth_mode_policy_unverified");
  const noPublicAllowObserved=countStatus("no_public_allow_observed");
  const indeterminate=countStatus("indeterminate");
  const known=selected-indeterminate-policyUnverified;
  const findings=FunctionUrlPostureFindings.parse({functions,counts:{selected,publicInvokeSupported,publicAllowOverriddenByDeny,iamAuthenticated,policyUnverified,noPublicAllowObserved,indeterminate},publicInvokeSharePercent:known?pct(publicInvokeSupported,known):null});
  if(findings.publicInvokeSharePercent===null)return {kind:"not_scored",reason:"insufficient_evidence",findings};
  const partial=input.selectionState==="partial"||policyUnverified>0||indeterminate>0;
  const affected=functions.filter(f=>f.status==="public_invoke_supported"||f.status==="public_auth_mode_policy_unverified"||f.status==="indeterminate").map(f=>f.functionAlias);
  return snapshotReport({
    tool:TOOL,
    scope:{scope:input.scopeAlias,captured_at:input.capturedAt,source:"operator-supplied Lambda Function URL authentication and resource-policy observations"},
    decision:{
      verdict:partial?"partial_function_url_posture":publicInvokeSupported>0?"public_function_url_invocation_supported":"no_public_function_url_invocation_observed",
      headline:publicInvokeSupported+" / "+known+" functions have supplied evidence supporting wildcard public invocation.",
      score:findings.publicInvokeSharePercent,
      score_semantics:"Functions with AuthType NONE and unrestricted wildcard Allows for both InvokeFunctionUrl and InvokeFunction / functions with classifiable authentication and policy evidence (%); not exploitability or impact.",
      confidence:known/selected,counts:findings.counts,
      rationale:["AuthType NONE alone is not proof of public invocation. The supplied complete policy must include unrestricted wildcard Allows for both InvokeFunctionUrl and InvokeFunction; the recognized FunctionUrlAuthType=NONE and InvokedViaFunctionUrl=true conditions are retained.","A policy that is unavailable, partial or contains unknown fields remains unverified, not safe.","This snapshot does not evaluate AWS policy conditions, SCPs, permissions boundaries, endpoint policies, organization controls or network reachability beyond the supplied normalized facts."]
    },
    sources:[{source:"supplied_function_url_auth_and_policy_observations",status:partial?"degraded":"ok",records:selected}],
    degraded:partial?[{source:"supplied_function_url_auth_and_policy_observations",code:"partial_data",reason:"Selection or policy evidence is incomplete or indeterminate.",impact:"No conclusion is made for unverified functions or omitted controls.",confidence_penalty:1-known/selected}]:[],
    affected,
    impact:"Only the supplied Function URL authentication and normalized policy statements are assessed. Runtime behavior, data sensitivity, exploitability and business impact are unknown.",
    skillPath:"packages/aws-lambda/src/tools/tl_function_url_exposure/MIGRATION.md",
    rules:["Use synthetic aliases; do not include account IDs, function ARNs, URLs, principals or raw policy documents.","A public-invoke finding is limited to the supplied normalized statements and does not replace full AWS authorization evaluation.","No provider calls, credentials, account discovery, remediation or configuration changes."],
    findings,
    nextAction:affected.length?{action:"Review the supplied Function URL policy and all omitted AWS authorization controls.",why:"The normalized evidence identifies posture requiring verification; it is not a complete authorization proof."}:undefined
  },now);
}
