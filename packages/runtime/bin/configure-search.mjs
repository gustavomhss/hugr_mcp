// Render only trusted provider schemas. The adapter preflight remains authoritative.
import { isAbsolute } from "node:path";
import { loadFile } from "../providers/files.mjs";
import { guidance, hostRequirement } from "./configure-guidance.mjs";
import { providerFor } from "../providers/transport.mjs";
import { providerSchemas } from "../providers/session.mjs";
import { sourceDescriptions, sourceSchemas } from "../src/candidates/operational-decisions.ts";

// Only fixed wizard messages may reach stderr. Never print parser errors or answers.
export class SetupHint extends Error {}

let entries;
export function diagnostics() {
  if (!entries) {
    const names = new Map(sourceSchemas().map(s => [s.id, s.name]));
    const descriptions = sourceDescriptions();
    entries = providerSchemas().map(s => ({
      ...s, name: s.name ?? names.get(s.id), question: s.question ?? descriptions.get(s.id),
    }));
  }
  return entries;
}

const words = s => s.toLowerCase().match(/[a-z0-9]+/g) ?? [];
const stop = new Set(words("a an the do did does are is for to how what when which of and in was were my i can about "
  + "or on at by through from with would could should why where has have had this that our we still need same get s"));
const aliases = new Map([
  ...words("slow slower slowed slowing slowdown slowness").map(w => [w, "latency"]),
  ...words("depend depends dependent dependencies").map(w => [w, "dependency"]),
  ...words("refunded refunding").map(w => [w, "refund"]),
]);
function keywords(text) {
  return words(text.replace(/\bresponse times?\b/gi, "latency")).filter(w => !stop.has(w)).map(w => {
    if (aliases.has(w)) return aliases.get(w);
    // Fold simple plurals while preserving short identifiers and words like status or alias.
    return w.length > 4 && /[^siua]s$/.test(w) ? w.slice(0, -1) : w;
  });
}

function phrases(tokens) {
  return tokens.slice(1).map((word, i) => tokens[i] + " " + word);
}

export function matches(query, examples) {
  const exact = query.trim().toLowerCase();
  const found = diagnostics().find(s => s.name === exact || s.id === exact);
  if (found) return [found];
  const tokens = keywords(query);
  const terms = [...new Set(tokens)];
  if (!terms.length || terms.length > 24) return [];
  const pairs = new Set(phrases(tokens));
  // Prefer catalog identifiers and adjacent keywords over incidental mentions in the description.
  return diagnostics().map(entry => {
    const { name, id, question } = entry;
    const fields = [name, id, question + " " + (examples?.get(name)?.question ?? "")].map(keywords);
    const [title, identifier, description] = fields;
    let score = 0;
    for (const term of terms) {
      if (title.includes(term) || identifier.includes(term)) score += description.includes(term) ? 4 : 3;
      else if (description.includes(term)) score += 2;
      else if (term.length > 3 && fields.some(field => field.some(w => w.startsWith(term)))) score++;
    }
    for (const pair of new Set(fields.flatMap(phrases))) if (pairs.has(pair)) score += 2;
    return { entry, score };
  }).filter(row => row.score).sort((a, b) => b.score - a.score).map(row => row.entry);
}

function label(s) {
  if (Object.hasOwn(s, "const")) return String(s.const);
  if (s.enum) return s.enum.join("/");
  if (s.type === "object") return !s.properties ? "named fields" : Object.entries(s.properties).map(([name, field]) =>
    name + (Object.hasOwn(field, "const") ? "=" + field.const : "")).join(", ") || "no fields";
  if (s.type === "array") return s.items ? "list of " + label(s.items) : "tuple";
  if (s.anyOf || s.oneOf) return (s.anyOf ?? s.oneOf).map(label).join(" or ");
  return s.pattern ?? s.type;
}

async function fields(s, path, ask, print) {
  const choices = s.anyOf ?? s.oneOf;
  if (choices) {
    for (const [i, variant] of choices.entries()) print(`${i + 1}. ${label(variant)}\n`);
    const i = await ask(path + " choice number");
    const variant = choices.find((_, n) => String(n + 1) === i);
    if (!variant) throw Error();
    return fields(variant, path, ask, print);
  }
  if (s.type === "object") {
    const value = Object.create(null);
    if (!s.properties && s.additionalProperties) {
      for (;;) {
        const key = await ask(path + " field name (Enter to finish)", "");
        if (!key) return value;
        if (Object.hasOwn(value, key)) throw Error();
        value[key] = await fields(s.additionalProperties, path + " value", ask, print);
      }
    }
    for (const [name, field] of Object.entries(s.properties)) {
      const key = path + "." + name;
      if (!s.required?.includes(name)) {
        const add = await ask("Include optional " + key + "? (yes/no) [no]", "no");
        if (add === "no") continue;
        if (add !== "yes") throw Error();
      }
      value[name] = await fields(field, key, ask, print);
    }
    return value;
  }
  if (s.type === "array") {
    if (s.prefixItems) {
      const tuple = [];
      for (const field of s.prefixItems) tuple.push(await fields(field, path + "[" + (tuple.length + 1) + "]", ask, print));
      return tuple;
    }
    const min = s.minItems ?? 0, max = s.maxItems ?? 10000;
    const input = await ask(path + " item count (" + min + "–" + max + ")"
      + ", paste a one-line JSON array or import @/absolute/path.json (items: " + label(s.items) + ")");
    if (input.startsWith("[") || input.startsWith("@")) {
      let rows;
      try {
        if (input.startsWith("@")) {
          const file = input.slice(1);
          if (!isAbsolute(file) || /[\x00-\x1f]/.test(file)) throw Error();
          rows = await loadFile(file);
        } else {
          if (Buffer.byteLength(input) > 1024 * 1024) throw Error();
          rows = JSON.parse(input);
        }
      } catch {
        throw new SetupHint("Could not read the list. Use a one-line JSON array or @ followed by an absolute path to a regular UTF-8 JSON file up to 1 MiB.");
      }
      if (!Array.isArray(rows) || rows.length < min || rows.length > max)
        throw new SetupHint("Supply a JSON array with " + min + "–" + max + " items.");
      print("Read " + rows.length + " items. Setup will validate and save a copy of the list.\n");
      return rows;
    }
    const count = Number(input);
    if (!Number.isSafeInteger(count) || count < min || count > max)
      throw new SetupHint("Enter a valid item count, a one-line JSON array or @/absolute/path.json.");
    const rows = [];
    for (let i = 1; i <= count; i++) rows.push(await fields(s.items, path + "[" + i + "]", ask, print));
    return rows;
  }
  if (s.type === "null") return null;
  if (Object.hasOwn(s, "const")) {
    print(path + " = " + s.const + "\n");
    return s.const;
  }
  if (s.description) print(s.description + "\n");
  const value = await ask(path + " (" + (s.type === "boolean" ? "yes/no" : label(s)) + ")");
  if (s.type === "boolean") {
    if (!["yes", "no"].includes(value)) throw Error();
    return value === "yes";
  }
  if (s.type === "number" || s.type === "integer") return Number(value);
  return value;
}

export async function projectScope(ask) {
  const teamId = await ask("Authorized team ID (team_…)");
  const type = await ask("Project lookup (id/name). A name authorizes resolution at startup and may be reassigned");
  if (!["id", "name"].includes(type)) throw new SetupHint("Choose id or name before entering the project.");
  return { teamId, ...(type === "name" ? { projectName: await ask("Exact project name") }
    : { projectId: await ask("Project ID (prj_…)") }) };
}

export async function stripeLive(ask) {
  const mode = await ask("Stripe mode (test/live) [test]", "test");
  if (!["test", "live"].includes(mode)) throw new SetupHint("Choose test or live to match the Stripe resource and key.");
  return mode === "live";
}

export async function search(ask, print) {
  const rows = matches(await ask("Question or keywords (e.g. Stripe refunds)"));
  if (!rows.length) throw new SetupHint("No matching diagnostic. Choose search again with fewer keywords or use catalog to browse a provider.");
  const shown = new Set();
  const show = (start, end) => {
    for (let i = start; i < end; i++) {
      const s = rows[i];
      print(`${i + 1}. ${s.name}  ${s.id}\n   ${s.question.split(/(?<=[?.]) /)[0]}\n   ${guidance(s)}\n`);
    }
    for (const s of rows.slice(start, end)) {
      const provider = providerFor(s.id);
      if (!shown.has(provider)) print(hostRequirement(provider));
      shown.add(provider);
    }
  };
  const first = Math.min(5, rows.length);
  show(0, first);
  if (["sentry_latency_mix", "aws_cloudwatch_window_latency"].includes(rows[0].name))
    print("For investigate_latency_spike across providers, start a separate --init and choose investigate, then demo or api, then latency.\n");
  let choice = await ask("Tool number, name or ID" + (first < rows.length ? " (more to see all " + rows.length + ")" : ""));
  if (choice === "more" && first < rows.length) {
    show(first, rows.length);
    choice = await ask("Tool number, name or ID");
  }
  const entry = rows.find((s, i) => choice === String(i + 1) || choice === s.id || choice === s.name);
  if (!entry) throw new SetupHint("Choose search again and use a listed number, tool name or ID.");
  return selectDiagnostic(entry, ask, print, shown.has(providerFor(entry.id)));
}

export async function selectDiagnostic(entry, ask, print, announced = false) {
  if (!announced) print(hostRequirement(providerFor(entry.id)));
  const { id } = entry;
  if (id === "stripe/ops_charge_refund_resolver") {
    const key = await ask("Charge ID or PaymentIntent ID (pi_… authorizes lookup of its single captured charge)");
    const live = await stripeLive(ask);
    const account = await ask("Connected account ID (Enter for the key's own account)", "");
    return { id, options: { mode: "refunds_only", live, ...(key.startsWith("pi_") ? { paymentIntent: key } : { id: key }) },
      connection: account ? { connectedAccount: account } : {} };
  }
  if (id === "vercel/deployment_failure_triage") {
    return { id, options: { ...await projectScope(ask), project: await ask("Project alias [app]", "app"),
      lookbackSeconds: Number(await ask("Lookback seconds [3600]", "3600")) } };
  }
  print("Choose only authorized scopes. Automatic lookups run at startup. Use manual setup for history or linked evidence files.\n");
  const options = await fields(entry.options, "options", ask, print);
  const connection = await fields(entry.connection, "connection", ask, print);
  if (await ask("Save these options and scope? (yes/no) [no]", "no") !== "yes")
    throw new SetupHint("Diagnostic skipped. The selection is unchanged.");
  return { id, options, connection };
}
