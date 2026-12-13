import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";
import { resolve, join } from "node:path";
import { fileURLToPath } from "node:url";

const required = ["handler.ts", "handler.test.ts", "schema.ts", "meta.ts", "index.ts", "types.ts"];
const safeId = /^[a-z0-9][a-z0-9_-]*\/[a-z0-9][a-z0-9_]*$/;
const designId = /^[a-z0-9][a-z0-9_]*$/;

export function validateInventory(inv, actual, exists) {
  const errors = [];
  if (inv.schemaVersion !== 1) errors.push("unsupported inventory schema");
  const seenIds = new Set(), seenPaths = new Set(), exposed = new Set();
  const tools = new Map();
  for (const t of inv.tools) {
    if (!safeId.test(t.id)) errors.push("invalid tool id: " + t.id);
    if (seenIds.has(t.id)) errors.push("duplicate tool id: " + t.id);
    if (seenPaths.has(t.path)) errors.push("duplicate tool path: " + t.path);
    seenIds.add(t.id); seenPaths.add(t.path); tools.set(t.id, t);
    const [provider, name] = t.id.split("/");
    if (t.path !== "packages/" + provider + "/src/tools/tl_" + name) errors.push("tool path/id mismatch: " + t.id);
    if (!actual.has(t.path)) errors.push("missing tool directory: " + t.path);
    for (const f of required) if (!exists(t.path + "/" + f)) errors.push("missing artifact: " + t.path + "/" + f);
    if (!["imported_unverified", "implemented_unverified", "qualified"].includes(t.status)) errors.push("invalid tool status: " + t.id);
    if (t.qualificationScope !== undefined && (t.status !== "qualified" || t.qualificationScope !== "offline_snapshot")) errors.push("invalid qualification scope: " + t.id);
    if (t.connected !== undefined) {
      const v = t.connected;
      if (!v || typeof v !== "object" || Array.isArray(v)
        || Object.keys(v).some(k => !["status","mcpName","contractVersion","qualificationScope","evidence"].includes(k))
        || !["candidate","qualified"].includes(v.status) || v.contractVersion !== "hugr/1"
        || v.qualificationScope !== "provider_read_only"
        || typeof v.mcpName !== "string" || !/^[a-zA-Z0-9_.-]{1,128}$/.test(v.mcpName)
        || typeof v.evidence !== "string" || !/^evidence\/[a-zA-Z0-9_./-]+\.md$/.test(v.evidence)
        || v.evidence.split("/").includes("..") || v.evidence === t.evidence || !exists(v.evidence)) {
        errors.push("invalid connected variant: " + t.id);
      } else if (exposed.has(v.mcpName)) {
        errors.push("duplicate MCP name: " + v.mcpName);
      } else exposed.add(v.mcpName);
    }
    if (t.status === "qualified") {
      if (t.contractVersion !== "hugr/1") errors.push("missing/unsupported qualified contract: " + t.id);
      if (typeof t.mcpName !== "string" || !/^[a-zA-Z0-9_.-]+$/.test(t.mcpName)) errors.push("missing/invalid MCP name: " + t.id);
      else if (exposed.has(t.mcpName)) errors.push("duplicate MCP name: " + t.mcpName);
      else exposed.add(t.mcpName);
      if (typeof t.evidence !== "string" || !/^evidence\/[a-zA-Z0-9_.\/-]+\.md$/.test(t.evidence) || t.evidence.split("/").includes("..") || !exists(t.evidence)) errors.push("missing qualification evidence: " + t.id);
    }
  }
  for (const p of actual) if (!seenPaths.has(p)) errors.push("uncataloged tool directory: " + p);
  const seenDesigns = new Set();
  for (const d of inv.designs) {
    if (!designId.test(d.id)) errors.push("invalid design id: " + d.id);
    if (seenDesigns.has(d.id)) errors.push("duplicate design: " + d.id);
    seenDesigns.add(d.id);
    if (typeof d.group !== "string" || !d.group.trim()) errors.push("missing design group: " + d.id);
    if (!["designed", "implemented_unverified", "qualified"].includes(d.status)) errors.push("invalid design status: " + d.id);
    if (d.status === "designed" && d.toolId !== undefined) errors.push("unbuilt design links a tool: " + d.id);
    if (d.status !== "designed" && !tools.has(d.toolId)) errors.push("implemented design missing tool: " + d.id);
    if (d.status === "qualified" && tools.get(d.toolId)?.status !== "qualified") errors.push("design qualified before its tool: " + d.id);
  }
  const seenUnresolved = new Set();
  for (const id of inv.unresolvedRefactorNames) {
    if (!designId.test(id) || seenUnresolved.has(id)) errors.push("invalid/duplicate unresolved refactor: " + id);
    seenUnresolved.add(id);
  }
  // Optional for older catalog fixtures. A resolved historical identity does
  // not imply qualification of the successor's original operational scope.
  if (inv.resolvedRefactorNames !== undefined) {
    if (!Array.isArray(inv.resolvedRefactorNames)) errors.push("resolved refactors must be an array");
    else {
      const seenResolved = new Set();
      for (const record of inv.resolvedRefactorNames) {
        if (!record || typeof record !== "object" || Array.isArray(record)) {
          errors.push("invalid resolved refactor record");
          continue;
        }
        if (typeof record.name !== "string" || !designId.test(record.name)) errors.push("invalid resolved refactor name");
        if (seenResolved.has(record.name)) errors.push("duplicate resolved refactor name: " + record.name);
        if (seenUnresolved.has(record.name)) errors.push("resolved refactor remains unresolved: " + record.name);
        seenResolved.add(record.name);
        if (record.resolution !== "renamed") errors.push("invalid refactor resolution: " + record.name);
        if (typeof record.toolId !== "string" || !tools.has(record.toolId)) errors.push("unknown resolved refactor target: " + record.name);
        if (typeof record.evidence !== "string" || !/^evidence\/[a-zA-Z0-9_.\/-]+\.md$/.test(record.evidence)
          || record.evidence.split("/").includes("..") || !exists(record.evidence)) errors.push("missing/invalid refactor resolution evidence: " + record.name);
      }
    }
  }
  return errors;
}

export function inventoryPaths(root) {
  const found = new Set();
  const packages = join(root, "packages");
  for (const pkg of readdirSync(packages, { withFileTypes: true })) {
    if (!pkg.isDirectory()) continue;
    const dir = join(packages, pkg.name, "src", "tools");
    if (!existsSync(dir)) continue;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory() && entry.name.startsWith("tl_")) found.add("packages/" + pkg.name + "/src/tools/" + entry.name);
    }
  }
  return found;
}
export function validateProviderWorkspaces(inv, readManifest, exists) {
  const errors = [];
  const providers = new Set(inv.tools.map(t => t.id.split("/")[0]));
  for (const provider of providers) {
    const dir = "packages/" + provider;
    const manifest = readManifest(dir + "/package.json");
    if (!manifest) {
      errors.push("missing provider workspace: " + provider);
      continue;
    }
    if (manifest.name !== "@hugr/" + provider) errors.push("invalid provider package name: " + provider);
    if (manifest.license !== "MIT") errors.push("invalid provider license: " + provider);
    for (const script of ["typecheck", "test"]) {
      if (typeof manifest.scripts?.[script] !== "string" || !manifest.scripts[script].trim()) errors.push("missing provider script: " + provider + "/" + script);
    }
    for (const file of ["tsconfig.json", "vitest.config.ts"]) {
      if (!exists(dir + "/" + file)) errors.push("missing provider config: " + provider + "/" + file);
    }
  }
  return errors;
}

export function check(root) {
  const inv = JSON.parse(readFileSync(join(root, "catalog", "inventory.json"), "utf8"));
  const exists = (p) => { const f = join(root, p); return existsSync(f) && statSync(f).isFile(); };
  const readManifest = p => exists(p) ? JSON.parse(readFileSync(join(root, p), "utf8")) : null;
  const errors = [
    ...validateInventory(inv, inventoryPaths(root), exists),
    ...validateProviderWorkspaces(inv, readManifest, exists),
  ];
  if (errors.length) throw new Error(errors.join("\n"));
  return { tools: inv.tools.length, qualified: inv.tools.filter(t => t.status === "qualified").length, pendingDesigns: inv.designs.filter(d => d.status === "designed").length, designs: inv.designs.length, unresolvedRefactors: inv.unresolvedRefactorNames.length };
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { console.log(JSON.stringify(check(resolve(fileURLToPath(new URL("..", import.meta.url)))), null, 2)); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
