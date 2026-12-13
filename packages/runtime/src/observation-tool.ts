import { z } from "zod";
import { ToolSchema } from "@modelcontextprotocol/sdk/types.js";
import {
  OBSERVATION_PROTOCOL, observationEnvelopeSchema, prepareObservationEnvelope,
} from "@hugr-datadog/shared/protocol/observation";
import { errorResult, LocalToolFailure, type LocalTool } from "./registry.js";

const localName = /^[a-zA-Z0-9_.-]{1,128}$/;
const qualifiedId = /^[a-z0-9][a-z0-9_-]*\/[a-z0-9][a-z0-9_]*$/;

/** Explicit read-only observation adapter. The host supplies an already
 * configured handler; this factory loads no credentials and registers nothing.
 * A completed report may retain typed source gaps without becoming a failed
 * scored decision. Only the reviewed findings schema gives those gaps meaning.
 */
export function defineObservationTool<I extends z.ZodType, F extends z.ZodType>(config: {
  id: string;
  name: string;
  description: string;
  input: I;
  findings: F;
  queryIssue?: (input: z.output<I>) => { field: string; hint: string } | undefined;
  run: (input: z.output<I>, signal: AbortSignal) => Promise<unknown>;
}): LocalTool {
  if (!qualifiedId.test(config.id) || !localName.test(config.name) || !config.description.trim()) {
    throw new Error("invalid observation tool definition");
  }
  const input = z.toJSONSchema(config.input, { io: "input" });
  const output = z.toJSONSchema(observationEnvelopeSchema(config.findings), { io: "output" });
  if (input.type !== "object" || output.type !== "object") throw new Error("object schema required");
  const descriptor = ToolSchema.parse({
    name: config.name,
    description: config.description,
    inputSchema: JSON.parse(JSON.stringify(input)),
    outputSchema: JSON.parse(JSON.stringify(output)),
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
  });
  return {
    id: config.id,
    descriptor,
    async invoke(raw, signal) {
      if (signal.aborted) return errorResult("cancelled");
      let parsed;
      try {
        parsed = config.input.safeParse(raw);
      } catch {
        return errorResult("invalid_arguments");
      }
      if (!parsed.success) return errorResult("invalid_arguments");
      try {
        // Only reviewed, static instructions may accompany an out-of-scope query.
        const issue = config.queryIssue?.(parsed.data);
        if (issue) return { isError: true, content: [{ type: "text",
          text: JSON.stringify({ error: "tool_failed", field: issue.field, hint: issue.hint }) }] };
        const findings = await config.run(parsed.data, signal);
        if (signal.aborted) return errorResult("cancelled");
        const result = prepareObservationEnvelope(config.name, {
          protocol: OBSERVATION_PROTOCOL, tool: config.name, findings,
        }, config.findings);
        if (!result.ok) return errorResult(result.reason);
        return {
          content: [{ type: "text", text: result.json }],
          structuredContent: { ...result.envelope },
        };
      } catch (error) {
        if (signal.aborted) return errorResult("cancelled");
        return errorResult(error instanceof LocalToolFailure && error.code === "not_configured"
          ? "not_configured" : "tool_failed");
      }
    },
  };
}
