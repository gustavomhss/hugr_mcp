// Synthetic, offline MCP catalogs for the opt-in model evaluation only.
import { isDeepStrictEqual } from "node:util";
import { ToolSchema } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { inspectGrouping } from "@hugr/pagerduty/grouping-read-pilot";
import { inspectChecks } from "@hugr/vercel/checks-read-pilot";
import { errorResult, type LocalTool } from "../../src/registry.js";
import { checkReads, target } from "./check-cases.js";
import { groupingCases, groupingReads } from "./grouping.js";
import { ReadFailure, type Read } from "./replay.js";

export type Mode = "single" | "batch" | "composite";
export interface Trial {
  id: string;
  mode: Mode;
  question: string;
  expected: string;
  reads: Read[];
}

const grouping = "How are alerts grouped for the PagerDuty service named Checkout? Check the grouping settings, including the detail if present. Reply with just time:<seconds> for a time window, absent for a complete empty list, list_unavailable if the list failed, or detail_unavailable if the detail failed.";
const checks = "Can production deployment d1 for project p1 on branch main pass the required tests check, and does shop.invalid route to it? Verify the deployment, checks and alias. A missing check is UNKNOWN, a failed check is BLOCK and a successful check is PASS. Reply only VERDICT/ROUTE where ROUTE is selected or other.";

export const trials: Trial[] = [];
// Alternate which route goes first. Never put the condition or the key in the prompt.
for (const [i, [id, , expected]] of groupingCases.entries()) {
  const reads = groupingReads(id).filter(r => r.path !== "/services/s1");
  const modes: Mode[] = ["single", "composite"];
  for (const mode of i % 2 ? modes.reverse() : modes) {
    trials.push({ id, mode, expected, question: grouping, reads });
  }
}
for (const [i, [id, verdict]] of Object.entries({ succeeded: "PASS", failed: "BLOCK", missing: "UNKNOWN" }).entries()) {
  const modes: Mode[] = ["single", "batch", "composite"];
  for (const mode of [...modes.slice(i), ...modes.slice(0, i)]) {
    trials.push({ id, mode, expected: verdict + "/other", question: checks, reads: checkReads(id) });
  }
}

function tool<T extends z.ZodRawShape>(name: string, description: string, fields: T,
  run: (args: z.output<z.ZodObject<T>>, signal: AbortSignal) => Promise<unknown>): LocalTool {
  const input = z.strictObject(fields);
  const schema = z.toJSONSchema(input);
  return {
    id: "fixture/" + name,
    descriptor: ToolSchema.parse({ name, description,
      inputSchema: { type: "object", properties: schema.properties, required: schema.required, additionalProperties: false } }),
    async invoke(raw, signal) {
      const parsed = input.safeParse(raw);
      if (!parsed.success) return errorResult("invalid_arguments");
      try {
        const result = await run(parsed.data, signal);
        return { content: [{ type: "text", text: JSON.stringify(result) }] };
      } catch (error) {
        if (error instanceof ReadFailure) return errorResult(error.reason);
        throw error;
      }
    },
  };
}

export function fixture(t: Trial) {
  const seen = new Set<number>();
  let reads = 0;
  const isGrouping = t.reads[0]?.path === "/services";
  const get = async (path: string, query: Record<string, string> = {}) => {
    reads++;
    const i = t.reads.findIndex(r => r.path === path && isDeepStrictEqual(r.query ?? {}, query));
    // Dependent IDs must be learned first. Independent Vercel reads can arrive in any order.
    if (i < 0 || (isGrouping && i > 0 && !seen.has(i - 1))) throw new ReadFailure("not_found");
    const value = t.reads[i]!.result;
    seen.add(i);
    if (value instanceof ReadFailure) throw value;
    return structuredClone(value);
  };
  const key = z.string().min(1).max(256);
  const tools: LocalTool[] = [];
  if (isGrouping) {
    if (t.mode === "composite") {
      tools.push(tool("inspect_grouping", "Inspect PagerDuty alert grouping settings and window for a service name.",
        { serviceName: key }, (args, signal) => inspectGrouping({ get }, args, signal)));
    } else {
      tools.push(
        tool("find_service", "Find a PagerDuty service ID by exact name. Grouping settings are separate.",
          { name: key }, a => get("/services", { query: a.name })),
        tool("list_settings", "List alert grouping settings for a service ID.", { serviceId: key },
          a => get("/alert_grouping_settings", { "service_ids[]": a.serviceId })),
        tool("setting_detail", "Get the alert grouping window for a setting ID.", { settingId: key },
          a => get("/alert_grouping_settings/" + a.settingId)));
    }
  } else {
    const deployment = (id: string) => get("/v13/deployments/" + id);
    const results = (id: string) => get("/v1/deployments/" + id + "/checks");
    const alias = (domain: string) => get("/v4/aliases/" + domain);
    if (t.mode === "single") {
      tools.push(
        tool("get_deployment", "Read deployment identity, branch and state.", { deploymentId: key }, a => deployment(a.deploymentId)),
        tool("get_checks", "List all checks for a deployment.", { deploymentId: key }, a => results(a.deploymentId)),
        tool("get_alias", "Read the deployment serving an alias.", { alias: key }, a => alias(a.alias)));
    } else if (t.mode === "batch") {
      tools.push(tool("read_deployment_bundle", "Read the deployment, checks and alias together.",
        { deploymentId: key, alias: key }, async a => ({
          deployment: await deployment(a.deploymentId), checks: await results(a.deploymentId), alias: await alias(a.alias),
        })));
    } else {
      tools.push(tool("inspect_checks", "Assess a production deployment, required check names and alias routing.",
        { projectId: key, deploymentId: key, branch: key, required: z.array(key).min(1), alias: key },
        async (args, signal) => {
          if (!isDeepStrictEqual(args, target)) throw new ReadFailure("not_found");
          return inspectChecks({ get }, args, signal);
        }));
    }
  }
  // One unrelated alternative in every arm, with no access to provider APIs.
  tools.push(tool("lookup_invoice", "Get invoice status by invoice ID.", { invoiceId: key },
    async () => ({ status: "unavailable" })));
  return { tools, reader: { get }, coverage: () => ({ reads, distinct: seen.size, required: t.reads.length }) };
}
