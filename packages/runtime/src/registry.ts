import { z } from "zod";
import { hugrEnvelopeSchema, prepareQualifiedEnvelope, QUALIFIED_PROTOCOL } from "@hugr-datadog/shared/protocol";
import { ToolSchema, type Tool, type CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { prepareUnscoredEvidence,unscoredEvidenceSchema,UNSCORED_PROTOCOL } from "./unscored-evidence.js";

const localName = /^[a-zA-Z0-9_.-]{1,128}$/;
const qualifiedId = /^[a-z0-9][a-z0-9_-]*\/[a-z0-9][a-z0-9_]*$/;

const connectedSchema = z.strictObject({
  status: z.enum(["candidate", "qualified"]),
  mcpName: z.string().regex(localName),
  qualificationScope: z.literal("provider_read_only"),
  contractVersion: z.literal(QUALIFIED_PROTOCOL),
  evidence: z.string().regex(/^evidence\/[a-zA-Z0-9_./-]+\.md$/).refine(p => !p.split("/").includes("..")),
});

export const catalogSchema = z.object({
  schemaVersion: z.literal(1),
  tools: z.array(z.object({
    id: z.string().regex(qualifiedId),
    status: z.enum(["imported_unverified","implemented_unverified","qualified"]),
    mcpName: z.string().optional(),
    contractVersion: z.string().optional(),
    qualificationScope: z.enum(["offline_snapshot"]).optional(),
    evidence: z.string().optional(),
    connected: connectedSchema.optional(),
  })),
  designs: z.array(z.object({ id: z.string(), status: z.enum(["designed","implemented_unverified","qualified"]) })),
  unresolvedRefactorNames: z.array(z.string()),
});
export type Catalog = z.infer<typeof catalogSchema>;

export function errorResult(code: string): CallToolResult {
  return { isError: true, content: [{ type: "text", text: JSON.stringify({ error: code }) }] };
}

// A narrow, safe failure classification for staged provider adapters. Never
// serialize arbitrary exception text or unvalidated provider payloads.
export class LocalToolFailure extends Error {
  constructor(readonly code:"not_configured"|"insufficient_evidence"){
    super(code);
  }
}

// Only reviewed offline adapters may attach their typed analytical findings.
// The runtime constructs the outer record; exception messages never enter it.
export class UnscoredSnapshotFailure extends LocalToolFailure {
  constructor(readonly findings:unknown){super("insufficient_evidence");}
}

export interface LocalTool {
  readonly id: string;
  readonly descriptor: Tool;
  invoke(raw: unknown, signal: AbortSignal): Promise<CallToolResult>;
}

/** Accept only explicit, typed local read-only handlers. No shell, dynamic
 * imports, remote discovery or automatic registration is provided here.
 * Provider-specific access controls and credential policies are outside this
 * transport foundation and must be reviewed before adding any real tool.
 */
export function defineLocalTool<I extends z.ZodType, F extends z.ZodType>(config: {
  id: string;
  name: string;
  description: string;
  input: I;
  findings: F;
  openWorld?: boolean;
  unscoredEvidence?: boolean;
  run: (input: z.output<I>, signal: AbortSignal) => Promise<unknown>;
}): LocalTool {
  if (!qualifiedId.test(config.id) || !localName.test(config.name) || !config.description.trim()
    || (config.unscoredEvidence === true && config.openWorld !== false)) {
    throw new Error("invalid local tool definition");
  }
  const input = z.toJSONSchema(config.input, { io: "input" });
  const scoredOutput = z.toJSONSchema(hugrEnvelopeSchema(config.findings), { io: "output" });
  // An error carrying structuredContent is also validated by MCP clients.
  // Keep successful hugr/1 unchanged and explicitly advertise the second shape.
  const output = config.unscoredEvidence === true
    ? { type: "object", anyOf: [scoredOutput,z.toJSONSchema(unscoredEvidenceSchema(config.findings),{io:"output"})] }
    : scoredOutput;
  if (input.type !== "object" || output.type !== "object") throw new Error("object schema required");
  // Zod's JSON Schema types also permit boolean property schemas; the MCP SDK
  // descriptor restricts top-level property values to objects. Validate the
  // actual wire representation with the SDK instead of coercing its types.
  const descriptor = ToolSchema.parse({
    name: config.name, description: config.description,
    inputSchema: JSON.parse(JSON.stringify(input)),
    outputSchema: JSON.parse(JSON.stringify(output)),
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: config.openWorld ?? true },
  });
  return {
    id: config.id, descriptor,
    async invoke(raw, signal) {
      if (signal.aborted) return errorResult("cancelled");
      const parsed = config.input.safeParse(raw);
      if (!parsed.success) return errorResult("invalid_arguments");
      try {
        const value = await config.run(parsed.data, signal);
        if (signal.aborted) return errorResult("cancelled");
        const result = prepareQualifiedEnvelope(config.name, value, config.findings);
        if (!result.ok) return errorResult(result.reason);
        return { content: [{ type: "text", text: result.json }], structuredContent: { ...result.envelope } };
      } catch (error) {
        if (signal.aborted) return errorResult("cancelled");
        if (config.unscoredEvidence === true && error instanceof UnscoredSnapshotFailure) {
          const result=prepareUnscoredEvidence(config.name,{
            protocol:UNSCORED_PROTOCOL,tool:config.name,error:"insufficient_evidence",findings:error.findings,
          },config.findings);
          if(!result.ok)return errorResult(result.reason);
          return {
            isError:true,
            content:[...errorResult("insufficient_evidence").content,{type:"text",text:result.json}],
            structuredContent:{...result.evidence},
          };
        }
        return errorResult(error instanceof LocalToolFailure ? error.code : "tool_failed");
      }
    },
  };
}

/** Exact set equality: a candidate cannot be listed or called by accident.
 * The production entries come only from a checked-in, explicitly reviewed
 * registry, never from a request, environment variable or directory scan.
 */
export function buildRegistry(
  catalog: Catalog,
  entries: readonly LocalTool[],
  // Only a host with an explicitly configured session can supply these.
  // The offline CLI never constructs or passes a provider client.
  connectedEntries: readonly LocalTool[] = [],
): ReadonlyMap<string, LocalTool> {
  const connected = new Map<string, { id: string; status: "candidate" | "qualified" }>();
  const knownIds = new Set<string>();
  const expected = new Map<string, string>();
  const offlineNames = new Set<string>();
  for (const row of catalog.tools) {
    if (knownIds.has(row.id)) throw new Error("duplicate catalog id");
    knownIds.add(row.id);
    if (row.connected !== undefined) {
      const variant = connectedSchema.parse(row.connected);
      if (variant.evidence === row.evidence || connected.has(variant.mcpName) || expected.has(variant.mcpName)) {
        throw Error("connected variant requires separate name and evidence");
      }
      connected.set(variant.mcpName, { id: row.id, status: variant.status });
    }
    if (row.status !== "qualified") continue;
    if (row.contractVersion !== QUALIFIED_PROTOCOL || !row.mcpName || !localName.test(row.mcpName)
      || !row.evidence || !/^evidence\/[a-zA-Z0-9_./-]+\.md$/.test(row.evidence)
      || row.evidence.split("/").includes("..")
      || connected.has(row.mcpName) || expected.has(row.mcpName)) throw new Error("invalid qualified catalog entry");
    expected.set(row.mcpName, row.id);
    if(row.qualificationScope === "offline_snapshot") offlineNames.add(row.mcpName);
  }
  const registry = new Map<string, LocalTool>();
  for (const entry of entries) {
    if (expected.get(entry.descriptor.name) !== entry.id || registry.has(entry.descriptor.name)) {
      throw new Error("registry differs from qualified catalog");
    }
    if(offlineNames.has(entry.descriptor.name) && (entry.descriptor.annotations?.openWorldHint !== false || entry.descriptor.annotations?.readOnlyHint !== true || entry.descriptor.annotations?.destructiveHint !== false)) {
      throw new Error("offline qualification requires explicit read-only local annotations");
    }
    registry.set(entry.descriptor.name, entry);
  }
  if (registry.size !== expected.size) throw new Error("qualified registry incomplete");
  for (const entry of connectedEntries) {
    const { name, annotations } = entry.descriptor;
    const variant = connected.get(name);
    if (variant?.status !== "qualified" || variant.id !== entry.id || registry.has(name)
      || annotations?.openWorldHint !== true || annotations.readOnlyHint !== true
      || annotations.destructiveHint !== false) {
      throw Error("invalid connected registration");
    }
    registry.set(name, entry);
  }
  return registry;
}
