import { assessPreventRepositoryContext, PreventRepositoryContextInput, PreventRepositoryContextFindings, TOOL as TOOL_0 } from "@hugr/sentry/prevent-repository-context-snapshot";
import { assessAuthIdentityChronology, AuthIdentityChronologyInput, AuthIdentityChronologyFindings, TOOL as TOOL_1 } from "@hugr/supabase/auth-identity-chronology-snapshot";
import { assessRouteConfigurationComparison, RouteConfigurationComparisonInput, RouteConfigurationComparisonFindings, TOOL as TOOL_2 } from "@hugr/vercel/route-configuration-comparison-snapshot";
import { defineLocalTool, UnscoredSnapshotFailure } from "../registry.js";

export function createContextSessionRouteCandidates(now: () => Date = () => new Date()) {
  return [
    defineLocalTool({
      id: "sentry/prevent_security_context",
      name: TOOL_0,
      description: "Offline: reconcile supplied repository finding scope, resolution and severity observations with explicit repository and VCS integration context. Retain unknown and mismatched evidence without inferring blast radius, secret exposure or scanning readiness.",
      input: PreventRepositoryContextInput,
      findings: PreventRepositoryContextFindings,
      openWorld: false,
      unscoredEvidence: true,
      async run(input) {
        const report = assessPreventRepositoryContext(input, now);
        if (report.kind === "not_scored") throw new UnscoredSnapshotFailure(report.findings);
        return report.envelope;
      },
    }),
    defineLocalTool({
      id: "supabase/session_compromise_assessment",
      name: TOOL_1,
      description: "Offline: compare supplied identity sign-in timestamps with an identity-checked user profile, preserving ownership mismatches, provider groups, signed deltas and unknown observations. No compromise, session validity or authorization conclusion.",
      input: AuthIdentityChronologyInput,
      findings: AuthIdentityChronologyFindings,
      openWorld: false,
      unscoredEvidence: true,
      async run(input) {
        const report = assessAuthIdentityChronology(input, now);
        if (report.kind === "not_scored") throw new UnscoredSnapshotFailure(report.findings);
        return report.envelope;
      },
    }),
    defineLocalTool({
      id: "vercel/route_exposure_audit",
      name: TOOL_2,
      description: "Offline: compare supplied route expectations with identity-checked configuration lookups, preserving exact method differences, explicit absence, unknowns and unused observations. Header names remain context; no authentication or public-exposure inference.",
      input: RouteConfigurationComparisonInput,
      findings: RouteConfigurationComparisonFindings,
      openWorld: false,
      unscoredEvidence: true,
      async run(input) {
        const report = assessRouteConfigurationComparison(input, now);
        if (report.kind === "not_scored") throw new UnscoredSnapshotFailure(report.findings);
        return report.envelope;
      },
    }),
  ];
}
