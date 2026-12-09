import { readFile } from "node:fs/promises";
import { catalogSchema, type Catalog } from "./registry.js";

export async function loadCatalog(): Promise<Catalog> {
  const raw = JSON.parse(await readFile(new URL("../../../catalog/inventory.json", import.meta.url), "utf8"));
  return catalogSchema.parse(raw);
}
export function summarizeCatalog(catalog: Catalog) {
  return {
    schemaVersion: catalog.schemaVersion,
    importedCandidates: catalog.tools.filter(t => t.status !== "qualified").length,
    qualified: catalog.tools.filter(t => t.status === "qualified").map(t => ({ id: t.id, name: t.mcpName, ...(t.qualificationScope ? {scope:t.qualificationScope} : {}) })),
    pendingDesigns: catalog.designs.filter(d => d.status === "designed").length,
    unresolvedRefactors: catalog.unresolvedRefactorNames.length,
  };
}
