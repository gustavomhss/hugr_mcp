// Portable Smart Query format. This module is shared by Studio and the host.
// A selection file, an endpoint, and a stored profile are never importable.
import { exact, need } from "../providers/candidates/01-data/composer.mjs";
import { parseUniqueJSON } from "../providers/candidates/01-data/json.mjs";
import { compositionCatalog } from "../providers/composition/catalog.mjs";
import { expandedCatalog } from "../providers/composition/expanded.mjs";
import { readSemantic } from "../providers/composition/semantic.mjs";
import { deepCatalog } from "../providers/composition/deep.mjs";
import { templates, recipeFor, readRecipe } from "./model.mjs";

const alias = /^[a-z][a-z0-9_]{0,31}$/;
const source = /^[a-z][a-z0-9_-]*\/[a-z][a-z0-9_]*$/;
const field =
  /^(?=.{1,96}$)[a-zA-Z][a-zA-Z0-9_]*(?:\.[a-zA-Z][a-zA-Z0-9_]*){0,4}$/;
const rowField =
  /^(?=.{1,96}$)[a-zA-Z][a-zA-Z0-9_]*\[\]\.[a-zA-Z][a-zA-Z0-9_]*$/;
const word = (x, pattern) =>
  typeof x === "string" && x.length <= 100 && pattern.test(x);
function list(xs, low, high) {
  need(Array.isArray(xs) && xs.length >= low && xs.length <= high);
  return xs;
}
function keys(x, required, extra = []) {
  exact(x, [...required, ...extra.filter((k) => Object.hasOwn(x, k))]);
}
function scalar(x) {
  return (
    typeof x === "boolean" ||
    Number.isFinite(x) ||
    (typeof x === "string" && x.length <= 160)
  );
}
function comparison(rule, version, filter = false) {
  const aggregate =
    !filter && version === 2 && Object.hasOwn(rule, "aggregate");
  const optional = filter ? [] : ["guard"];
  if (aggregate) {
    keys(
      rule,
      ["rows", "aggregate", "where", "op", "value"],
      [...optional, "field"],
    );
    need(
      word(rule.rows, field) &&
        ["count", "min", "max", "sum", "avg"].includes(rule.aggregate),
    );
    need(
      rule.aggregate === "count"
        ? rule.field === undefined
        : word(rule.field, field),
    );
    for (const item of list(rule.where, 0, 4)) comparison(item, version, true);
    need(Number.isFinite(rule.value));
  } else {
    keys(rule, ["field", "op"], [...optional, "value", "than"]);
    need(
      (word(rule.field, field) || (!filter && word(rule.field, rowField))) &&
        (scalar(rule.value)
          ? rule.than === undefined
          : !filter &&
            rule.value === undefined &&
            word(rule.than, field) &&
            rule.than !== rule.field &&
            rule.than.split(".").at(-1) === rule.field.split(".").at(-1) &&
            ["gt", "lt"].includes(rule.op)),
    );
    if (rule.op !== "eq" && !rule.than) need(Number.isFinite(rule.value));
  }
  need(
    ["eq", "lt", "gt"].includes(rule.op) ||
      (!aggregate && !filter && rule.op === "count_gt"),
  );
  if (rule.aggregate === "count" || rule.op === "count_gt")
    need(Number.isSafeInteger(rule.value) && rule.value >= 0);
  need(rule.guard === undefined || typeof rule.guard === "boolean");
}

function extensions(plan, steps, ids) {
  const names = new Set();
  const check = ref => {
    const entry = steps.find(s => s.id === ref.id)?.checks[ref.check];
    need(Number.isInteger(ref.check) && entry && !entry.guard, "invalid_dependency");
  };
  if (plan.linked !== undefined) need(plan.linked === true);
  for (const step of steps) {
    if (step.when === undefined) continue;
    const gate = step.when;
    exact(gate, ["id","check","outcome"]);
    check(gate);
    need(["observed","not_observed"].includes(gate.outcome) &&
      gate.id !== step.id && !step.dependsOn?.includes(gate.id), "invalid_dependency");
  }
  for (const rule of plan.sets === undefined ? [] : list(plan.sets,1,4)) {
    const binary = ["join","intersection","difference"].includes(rule.operation);
    need(binary || ["dedup","group_by"].includes(rule.operation));
    exact(rule, ["name","operation","left","op","value",...(binary ? ["right"] : [])]);
    need(word(rule.name,alias) && !names.has(rule.name));
    names.add(rule.name);
    need(["eq","gt","lt"].includes(rule.op) && Number.isSafeInteger(rule.value) && rule.value >= 0);
    for (const side of binary ? [rule.left,rule.right] : [rule.left]) {
      keys(side,["id","rows","key"],["where"]);
      need(ids.has(side.id) && word(side.rows,field) && word(side.key,field));
      if (side.where !== undefined) for (const pred of list(side.where,0,4)) comparison(pred,2,true);
    }
    if (binary) {
      need(rule.left.key.split(".").at(-1) === rule.right.key.split(".").at(-1));
      if (rule.left.id !== rule.right.id)
        need(plan.align?.some(a => typeof a === "string" || a.kind === "identity" &&
          [rule.left,rule.right].every(side => a.fields.some(f => f.id === side.id))), "invalid_alignment");
    }
  }
  const labels = new Set();
  for (const item of plan.hypotheses === undefined ? [] : list(plan.hypotheses,1,6)) {
    keys(item,["name","support"],["against"]);
    need(word(item.name,alias) && !labels.has(item.name));
    labels.add(item.name);
    const used = new Set();
    for (const ref of [...list(item.support,1,4), ...(item.against === undefined ? [] : list(item.against,1,4))]) {
      if (ref.set !== undefined) {
        exact(ref,["set"]);
        need(names.has(ref.set));
      } else {
        exact(ref,["id","check"]);
        check(ref);
      }
      const key = ref.set ?? ref.id + "#" + ref.check;
      need(!used.has(key));
      used.add(key);
    }
  }
}

function checkPlan(plan, privateArgs) {
  keys(plan, ["version", "match", "steps"], plan.version === 2 ? ["align","linked","sets","hypotheses"] : ["align"]);
  const v = plan.version;
  need([1, 2].includes(v) && ["all", "any"].includes(plan.match));
  const steps = list(plan.steps, 2, v === 2 ? 6 : 4);
  const ids = new Set(steps.map((s) => s.id));
  need(ids.size === steps.length);
  for (const step of steps) {
    keys(step, ["id", "checks"], v === 2 ? ["dependsOn", "args", "when"] : ["args"]);
    need(word(step.id, source));
    if (step.args !== undefined) {
      need(
        privateArgs &&
          step.args &&
          typeof step.args === "object" &&
          !Array.isArray(step.args),
        "private_arguments",
      );
      for (const [k, val] of Object.entries(step.args)) {
        need(
          /^[a-zA-Z][a-zA-Z0-9_]{0,63}$/.test(k) &&
            !["constructor", "prototype"].includes(k),
        );
        need(scalar(val) || list(val, 0, 64).every(scalar));
      }
    }
    if (step.dependsOn !== undefined) {
      const deps = list(step.dependsOn, 1, 5);
      need(
        new Set(deps).size === deps.length &&
          deps.every((dep) => ids.has(dep) && dep !== step.id),
        "invalid_dependency",
      );
    }
    const arrays = new Set();
    for (const rule of list(step.checks, 1, 4)) {
      comparison(rule, v);
      if (v === 2 && rule.field?.includes("[]")) {
        const table = rule.field.split("[]")[0];
        need(!arrays.has(table), "ambiguous_rows");
        arrays.add(table);
      }
    }
    need(step.checks.some((rule) => !rule.guard));
  }
  if (v === 2) extensions(plan,steps,ids);
  const pending = new Set(ids);
  while (pending.size) {
    const ready = steps.find(
      (s) => pending.has(s.id) && !pending.has(s.when?.id) && !s.dependsOn?.some((id) => pending.has(id)),
    );
    need(ready, "invalid_dependency");
    pending.delete(ready.id);
  }
  if (plan.align === undefined) return;
  for (const match of list(plan.align, 0, 4)) {
    if (word(match, field)) continue;
    exact(match, ["kind", "fields"]);
    need(v === 2 && ["identity", "time"].includes(match.kind));
    const matched = new Set();
    for (const item of list(match.fields, 2, 6)) {
      keys(item, ["id", "field"], ["check"]);
      need(
        item.check === undefined ||
          (Number.isInteger(item.check) &&
            item.check >= 0 &&
            steps.find((s) => s.id === item.id)?.checks[item.check]?.aggregate),
      );
      need(
        ids.has(item.id) && word(item.field, field) && !matched.has(item.id),
      );
      matched.add(item.id);
    }
  }
}

export function questionFor(recipe) {
  if (recipe.kind === "composition") return recipe;
  return { version: 1, kind: "recipe", id: recipe.id, recipe };
}
export function readQuestion(text, { privateArgs = false } = {}) {
  need(
    typeof text === "string" && new TextEncoder().encode(text).length <= 32768,
    "too_large",
  );
  const q = parseUniqueJSON(text);
  if (!q?.kind) {
    readRecipe(text);
    return questionFor(q);
  }
  need(
    q.version === 1 &&
      word(q.id, alias) &&
      !["constructor", "prototype"].includes(q.id),
    "invalid_id",
  );
  if (q.kind === "semantic") return readSemantic(q);
  if (q.kind === "recipe") {
    exact(q, ["version", "kind", "id", "recipe"]);
    need(q.id === q.recipe.id);
    readRecipe(JSON.stringify(q.recipe));
  } else {
    exact(q, ["version", "kind", "id", "plan"]);
    need(q.kind === "composition");
    checkPlan(q.plan, privateArgs);
  }
  return q;
}

export function questionCatalog() {
  return [
    ...templates.map((item) => ({
      id: item.id,
      kind: "recipe",
      title: item.title,
      description: item.description,
      question: questionFor(recipeFor(item)),
    })),
    ...[...compositionCatalog(), ...deepCatalog(), ...expandedCatalog()].map(
      ({ id, question: title, scope: description, plan }) => ({
        id,
        kind: "composition",
        title,
        description,
        question: { version: 1, kind: "composition", id, plan },
      }),
    ),
  ];
}
