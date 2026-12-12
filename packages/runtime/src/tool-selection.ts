import type { LocalTool } from "./registry.js";

export type CliArgs = { mode: "catalog" } | { mode: "serve"; names?: readonly string[] };

/** Startup selection is explicit and exact; the catalog command stays global. */
export function parseCliArgs(args: readonly string[]): CliArgs {
  if (args.length === 0) return { mode: "serve" };
  if (args.length === 1 && args[0] === "--catalog") return { mode: "catalog" };

  const names: string[] = [];
  const seen = new Set<string>();
  for (let index = 0; index < args.length; index += 2) {
    const name = args[index + 1];
    if (args[index] !== "--tool" || !name || name.startsWith("--")
      || !/^[a-zA-Z0-9_.-]{1,128}$/.test(name) || seen.has(name)) {
      throw new Error("invalid CLI arguments");
    }
    seen.add(name);
    names.push(name);
  }
  return { mode: "serve", names };
}

/** Apply only after validating the complete qualified registry. Keep its order
 * and tool objects so discovery and invocation share the same exact subset. */
export function selectTools(
  registry: ReadonlyMap<string, LocalTool>,
  names?: readonly string[],
): ReadonlyMap<string, LocalTool> {
  if (names === undefined) return registry;
  if (names.length === 0) throw new Error("invalid tool selection");

  const selectedNames = new Set<string>();
  for (const name of names) {
    if (!registry.has(name) || selectedNames.has(name)) throw new Error("invalid tool selection");
    selectedNames.add(name);
  }

  const selected = new Map<string, LocalTool>();
  for (const [name, tool] of registry) {
    if (selectedNames.has(name)) selected.set(name, tool);
  }
  return selected;
}
