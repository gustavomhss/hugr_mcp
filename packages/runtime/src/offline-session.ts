import { summarizeCatalog } from "./catalog.js";
import { buildRegistry, type Catalog, type LocalTool } from "./registry.js";

/** Select only from the exact offline registry. A partial name match, a
 * connected name, or a miss in a mixed list must fail the entire request. */
export function offlineSession(catalog: Catalog, tools: readonly LocalTool[], args: readonly string[]) {
  const all = buildRegistry(catalog, tools);
  if (!args.length) return { registry: all, preview: () => summarizeCatalog(catalog) };
  const [flag, value] = args;
  if (args.length !== 2 || !value || (flag !== "--provider" && flag !== "--tools")) {
    throw Error("invalid offline selection");
  }

  const names = flag === "--tools" ? value.split(",") : [];
  const requested = new Set(names);
  if (requested.size !== names.length || names.some(name => !all.has(name))) {
    throw Error("invalid offline name list");
  }
  const registry = new Map([...all].filter(([name, tool]) =>
    flag === "--tools" ? requested.has(name) : tool.id.split("/")[0] === value));
  if (!registry.size) throw Error("empty selection");
  const selection = flag === "--tools" ? { tools: names } : { provider: value };
  return {
    registry,
    preview: () => ({
      ...selection,
      qualified: summarizeCatalog(catalog).qualified.filter(t => t.name !== undefined && registry.has(t.name)),
    }),
  };
}
