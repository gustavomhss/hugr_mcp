// Synthetic one-operation-per-tool control. Only the SDK client sees a tool call.
// The catalog is local to each test and is never exposed on production stdio.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { CallToolResultSchema, ToolSchema } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { createLocalServer } from "../../src/server.js";
import { errorResult, type LocalTool } from "../../src/registry.js";
import { groupingReads, type GroupingScenario } from "./grouping.js";
import { ReadFailure, replay } from "./replay.js";

export function controlSource(scenario: GroupingScenario) {
  // The name lookup already returns the service ID. Don't charge the control
  // for the legacy service-detail read when all we need is grouping.
  return replay(groupingReads(scenario).filter(r => r.path !== "/services/s1"));
}

export function controls(source: ReturnType<typeof controlSource>) {
  function operation(name: string, field: string, read: (value: string) => Promise<unknown>): LocalTool {
    const input = z.strictObject({ [field]: z.string().min(1) });
    const schema = z.toJSONSchema(input);
    return {
      id: "fixture/" + name,
      descriptor: ToolSchema.parse({
        name, description: "Synthetic read for " + field,
        inputSchema: { type: "object", properties: schema.properties, required: [field], additionalProperties: false },
      }),
      async invoke(raw) {
        const parsed = input.safeParse(raw);
        if (!parsed.success) return errorResult("invalid_arguments");
        try {
          const value = await read(parsed.data[field]!);
          return { content: [{ type: "text", text: JSON.stringify(value) }] };
        } catch (e) {
          if (e instanceof ReadFailure) return errorResult(e.reason);
          throw e;
        }
      },
    };
  }

  return [
    operation("find_service", "name", query => source.get("/services", { query })),
    operation("list_settings", "serviceId", id =>
      source.get("/alert_grouping_settings", { "service_ids[]": id })),
    operation("setting_detail", "settingId", id => source.get("/alert_grouping_settings/" + id)),
  ];
}

type Call = (name: string, args: Record<string, unknown>) => Promise<unknown>;

export async function measure(tools: LocalTool[], workflow: (call: Call) => Promise<string>) {
  const server = createLocalServer(new Map(tools.map(t => [t.descriptor.name, t])));
  const client = new Client({ name: "utility-control", version: "1" });
  const [local, remote] = InMemoryTransport.createLinkedPair();
  const calls: string[] = [];
  let argumentBytes = 0, responseBytes = 0;
  try {
    await server.connect(remote);
    await client.connect(local);
    const discovery = await client.listTools();
    const answer = await workflow(async (name, args) => {
      calls.push(name);
      argumentBytes += Buffer.byteLength(JSON.stringify(args));
      const result = CallToolResultSchema.parse(await client.callTool({ name, arguments: args }));
      responseBytes += Buffer.byteLength(JSON.stringify(result));
      const first = result.content[0];
      if (first?.type !== "text") throw Error("Expected text result");
      const value = JSON.parse(first.text);
      if (result.isError) {
        if (value.error === "timeout" || value.error === "unavailable") throw new ReadFailure(value.error);
        throw Error("unexpected MCP error");
      }
      return value;
    });
    return { answer, calls, argumentBytes, responseBytes, discoveryBytes: Buffer.byteLength(JSON.stringify(discovery)) };
  } finally {
    await client.close();
    await server.close();
  }
}

// This control is scoped to the four synthetic cases. Derive every subsequent
// key from the previous observation and reject unexpected shapes.
export async function conventionalGrouping(call: Call) {
  const { services } = z.object({
    services: z.array(z.object({ id: z.string(), name: z.string() })).length(1),
  }).parse(await call("find_service", { name: "Checkout" }));
  const service = services[0]!;
  if (service.name !== "Checkout") throw Error("wrong service");
  let stage = "list";
  try {
    const { alert_grouping_settings: refs } = z.object({
      alert_grouping_settings: z.array(z.object({ id: z.string(), service: z.object({ id: z.string() }) })).max(1),
      more: z.literal(false),
    }).parse(await call("list_settings", { serviceId: service.id }));
    if (!refs.length) return "absent";
    const ref = refs[0]!;
    if (ref.service.id !== service.id) throw Error("mismatched reference");
    stage = "detail";
    const { alert_grouping_setting: detail } = z.object({
      alert_grouping_setting: z.object({
        id: z.literal(ref.id), service: z.object({ id: z.literal(service.id) }),
        type: z.string(), config: z.object({ time_window: z.number() }),
      }),
    }).parse(await call("setting_detail", { settingId: ref.id }));
    return detail.type + ":" + detail.config.time_window;
  } catch (e) {
    if (e instanceof ReadFailure) return stage + "_unavailable";
    throw e;
  }
}
