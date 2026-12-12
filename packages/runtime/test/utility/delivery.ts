// Offline pilot only. Neither the question nor the evaluator's expected answer is an input.
import { ToolSchema } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { GroupingRequest, inspectGrouping, restGroupingInspector } from "@hugr/pagerduty/grouping-read-pilot";
import { bundleScope, inspectChecks, readDeploymentBundle, selection } from "@hugr/vercel/checks-read-pilot";
import { restDeploymentReader, reviewRuns, runPolicy, runRequest } from "@hugr/vercel/checks-rest-pilot";
import { healthPolicy, healthRequest, releaseReader, reviewHealth, type ReleaseReader } from "@hugr/sentry/release-rest-pilot";
import type { LocalTool } from "../../src/registry.js";

type Reader = Parameters<typeof inspectChecks>[0];
type Report = { answer: string | null; evidence: object };

export function pilot<T extends z.ZodObject>(name: string, description: string, input: T,
  run: (args: z.output<T>, signal: AbortSignal) => Promise<Report>): LocalTool {
  const schema = z.toJSONSchema(input, { io: "input" });
  const allowed = Object.keys(input.shape);
  return {
    id: "pilot/" + name,
    descriptor: ToolSchema.parse({ name, description,
      inputSchema: { type: "object", properties: schema.properties, required: schema.required, additionalProperties: false },
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false } }),
    async invoke(raw, signal) {
      const parsed = input.safeParse(raw);
      if (!parsed.success) {
        const fields = parsed.error.issues.map(issue => {
          const key = issue.path[0];
          const field = typeof key === "string" && allowed.includes(key) ? key : null;
          const missing = field && raw && typeof raw === "object" && !Object.hasOwn(raw, field);
          const problem = missing ? "missing" : issue.code === "unrecognized_keys" ? "unexpected_field"
            : issue.code === "invalid_type" ? "wrong_type" : "invalid_format";
          return { field, problem };
        });
        return { isError: true, content: [{ type: "text", text: JSON.stringify({ error: "invalid_arguments", fields }) }] };
      }
      const report = await run(parsed.data, signal);
      return { structuredContent: report, content: [{ type: "text", text: JSON.stringify(report) }] };
    },
  };
}

export function groupingPilot(reader: Reader) {
  return groupingTool((input, signal) => inspectGrouping(reader, input, signal));
}

export function restGroupingPilot(reader: Reader, scope: unknown) {
  return groupingTool(restGroupingInspector(reader, scope));
}

function groupingTool(inspect: (input: unknown, signal: AbortSignal) =>
  ReturnType<typeof inspectGrouping> | ReturnType<ReturnType<typeof restGroupingInspector>>) {
  return pilot("inspect_grouping", "Inspect PagerDuty alert grouping settings and window for a service name.",
    GroupingRequest.options[0], async (input, signal) => {
      const evidence = await inspect(input, signal);
      let answer: string | null = null;
      if (evidence.state === "configured" && evidence.strategy === "time" && evidence.windowSeconds !== null) {
        answer = "time:" + evidence.windowSeconds;
      } else if (["absent", "until_resolved", "list_unavailable", "detail_unavailable"].includes(evidence.state)) {
        answer = evidence.state;
      }
      return { answer, evidence };
    });
}

const policy = selection.pick({ projectId: true, branch: true, required: true });
const request = bundleScope.pick({ deploymentId: true, alias: true }).extend({
  alias: bundleScope.shape.alias.refine(s => s.split(".").every(label =>
    /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))),
});

export function deploymentPilot(reader: Reader, hostPolicy: unknown, mode: "composite" | "batch") {
  // Zod validates and copies the operator policy once. The caller cannot override it.
  const { projectId, branch, required } = policy.parse(hostPolicy);
  const scope = "production project " + projectId + ", branch " + branch + ". Supply alias as a hostname.";
  if (mode === "batch") {
    return pilot("read_deployment_bundle", "Read deployment, checks and alias separately for " + scope,
      request, async (args, signal) => ({
        answer: null, evidence: await readDeploymentBundle(reader, { projectId, branch, ...args }, signal),
      }));
  }
  return pilot("inspect_checks", "Assess required checks " + JSON.stringify(required) + " and alias routing for " + scope,
    request, async (args, signal) => {
      const evidence = await inspectChecks(reader, { projectId, branch, required, ...args }, signal);
      const answer = "routing" in evidence && (evidence.routing === "selected" || evidence.routing === "other")
        ? evidence.verdict + "/" + evidence.routing : null;
      return { answer, evidence };
    });
}

export function restDeploymentPilot(reader: Reader, hostPolicy: unknown, mode: "composite" | "batch") {
  const policy = runPolicy.parse(hostPolicy);
  const read = restDeploymentReader(reader, policy);
  const composite = mode === "composite";
  return pilot(composite ? "inspect_deployment_runs" : "read_deployment_runs",
    (composite ? "Assess" : "Read") + " production check runs and alias assignment for a deployment ID. Read only.",
    runRequest, async (args, signal) => {
      const evidence = await read(args, signal);
      const answer = composite ? reviewRuns(policy, args, evidence)?.answer ?? null : null;
      return { answer, evidence };
    });
}

export function releaseHealthPilot(reader: ReleaseReader, hostPolicy: unknown, mode: "composite" | "batch") {
  const policy = healthPolicy.parse(hostPolicy);
  const read = releaseReader(reader, policy);
  const composite = mode === "composite";
  return pilot(composite ? "compare_release_health" : "read_release_health",
    (composite ? "Compare" : "Read") + " concurrent Sentry session crash rates for baseline and version. " +
    "New groups and resolution links are separate release context. No attribution of cause.",
    healthRequest, async (args, signal) => {
      const evidence = await read(args, signal);
      const answer = composite ? reviewHealth(policy, args, evidence)?.answer ?? null : null;
      return { answer, evidence };
    });
}
