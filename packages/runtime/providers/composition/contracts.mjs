// Inspect published types without materializing a sample, context or provider.
import { z } from "zod";
import { decisionContracts } from "../../src/candidates/operational-decisions.ts";
import { tasks } from "../tasks/index.mjs";

let contracts;
export function diagnosticContracts() {
  if (contracts) return contracts;
  const result = decisionContracts();
  for (const [id, entry] of tasks) {
    if (result.has(id)) throw Error("duplicate diagnostic");
    result.set(id, {
      name: entry.name,
      input: { type: "object", properties: {}, additionalProperties: false },
      answer: z.toJSONSchema(entry.answer, { io: "output" }),
    });
  }
  contracts = result;
  return result;
}

function flatten(root, args) {
  const fields = new Map();
  function add(path, type) {
    if (!path || path.length > 96) return;
    const prev = fields.get(path);
    fields.set(path, prev && prev !== type ? "mixed" : type);
  }
  function visit(schema, path = "", depth = 0) {
    if (!schema || depth > 5) return;
    for (const item of schema.oneOf ?? schema.anyOf ?? []) visit(item, path, depth);
    for (const [key, prop] of Object.entries(schema.properties ?? {})) {
      if (!/^[a-zA-Z][a-zA-Z0-9_]*$/.test(key) || (args && depth)) continue;
      visit(prop, path ? path + "." + key : key, depth + 1);
    }
    if (schema.type === "array") {
      if (args) {
        const t = schema.items?.type;
        if (["string", "integer", "number", "boolean"].includes(t))
          add(path, (t === "integer" ? "number" : t) + "[]");
      } else {
        add(path, "array");
        if (depth === 1) visit(schema.items, path + "[]", depth + 1);
      }
    }
    if (["string", "integer", "number", "boolean"].includes(schema.type) &&
        !path.endsWith("[]") && (!path.includes("[]") || depth === 3))
      add(path, schema.type === "integer" ? "number" : schema.type);
  }
  visit(root);
  return Object.fromEntries([...fields].filter(([, type]) => type !== "mixed"));
}

export function diagnosticFields(ids = diagnosticContracts().keys()) {
  const result = {};
  for (const id of ids) {
    const contract = diagnosticContracts().get(id);
    if (!contract) throw Error("invalid_config");
    result[id] = { fields: flatten(contract.answer, false), args: flatten(contract.input, true) };
  }
  return result;
}
