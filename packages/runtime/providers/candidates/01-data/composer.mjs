// Candidate-only declarative interpreter. No collection, dynamic evaluation or discovery.
export const fail = code => { throw Object.assign(new Error(code), {code}); };
export const need = (ok, code = "invalid_contract") => { if (!ok) fail(code); };
export const exact = (x, keys) => {
  need(x && typeof x === "object" && !Array.isArray(x) &&
    (Object.getPrototypeOf(x) === Object.prototype || Object.getPrototypeOf(x) === null));
  need(Object.keys(x).length === keys.length && keys.every(k => Object.hasOwn(x,k)));
};
const alias = x => typeof x === "string" && /^[A-Za-z0-9][A-Za-z0-9_.:/-]{0,95}$/.test(x);
const role = x => typeof x === "string" && /^[a-z][a-z0-9_]{0,31}$/.test(x) &&
  !["constructor","prototype"].includes(x);
const cap = x => alias(x) && /\.v[1-9]\d*$/.test(x);
const integer = x => Number.isSafeInteger(x) && x >= 0;
const axes = ["capability","unit","grain","timeBasis","aggregation","scope","currency"];
const costKeys = ["requests","bytes","millis","chargeMinor"];
export function cost(x) {
  exact(x,costKeys);
  need(costKeys.every(k => integer(x[k])) && x.requests > 0 && x.bytes > 0 && x.millis > 0,
    "unbounded_cost");
}
export function semantics(x) {
  exact(x,axes);
  need(cap(x.capability) && axes.slice(1,-1).every(k => alias(x[k])) &&
    (x.currency === null || (typeof x.currency === "string" && /^[A-Z]{3}$/.test(x.currency))), "invalid_semantics");
  need(x.unit !== "minor" || x.currency !== null,"invalid_semantics");
  return x;
}
const semanticOf = x => Object.fromEntries(axes.map(k => [k,x[k]]));
export const compatible = (a,b) => axes.every(k => a[k] === b[k]) && a.population === b.population;
const populationKeys = x => Object.hasOwn(x,"population") ? ["population"] : [];
export function windowOf(w) {
  need(Array.isArray(w) && w.length === 2 && w.every(integer) && w[1] > w[0] &&
    w[1]-w[0] <= 2678400, "invalid_window");
  return w;
}
function checkEntry(e) {
  exact(e,["id",...axes,...populationKeys(e),"cost"]);
  need(!Object.hasOwn(e,"population") || (typeof e.population === "string" && /^[a-f0-9]{64}$/.test(e.population)),"invalid_semantics");
  need(alias(e.id),"invalid_id");
  semantics(semanticOf(e)); cost(e.cost);
}
export function projectCatalog(descriptors,declarations) {
  need(Array.isArray(descriptors) && Array.isArray(declarations) &&
    descriptors.length <= 256 && declarations.length <= 64);
  const seen = new Set();
  for (const d of descriptors) {
    need(alias(d?.name) && !seen.has(d.name),"ambiguous_id"); seen.add(d.name);
  }
  const names = new Set(), ids = new Set(), out = [];
  for (const decl of declarations) {
    exact(decl,["name","id",...axes,...populationKeys(decl),"cost"]);
    const {name,...e} = decl; checkEntry(e);
    need(!names.has(name) && !ids.has(e.id),"ambiguous_id");
    names.add(name); ids.add(e.id);
    const d = descriptors.find(d => d.name === name);
    need(d && d.inputSchema?.type === "object" &&
      d.inputSchema.additionalProperties === false &&
      Object.keys(d.inputSchema.properties ?? {}).length === 0 &&
      d.outputSchema?.type === "object" &&
      d.annotations?.readOnlyHint === true, "unbound_descriptor");
    out.push(structuredClone(e));
  }
  return out;
}
export function compile(recipe, bindings, catalog, budget, windows, oncePerSource=false) {
  exact(recipe,["version","id","inputs","steps","output"]);
  need(recipe.version === 1 && role(recipe.id),"unsupported_recipe");
  const roles = Object.keys(recipe.inputs ?? {});
  need(roles.length >= 2 && roles.length <= 8 && roles.every(role),"invalid_roles");
  exact(recipe.inputs,roles); exact(bindings,roles);
  cost(budget);
  need(Array.isArray(catalog) && catalog.length <= 64);
  const byId = new Map();
  for (const e of catalog) {
    checkEntry(e); need(!byId.has(e.id),"ambiguous_id"); byId.set(e.id,e);
  }
  const selected = Object.create(null);
  const charged = new Set();
  const spent = Object.fromEntries(costKeys.map(k => [k,0]));
  for (const r of roles) {
    const e = byId.get(bindings[r]);
    need(e && cap(recipe.inputs[r]) && e.capability === recipe.inputs[r],"capability_mismatch");
    selected[r] = structuredClone(e);
    // A host that materializes one immutable report per source may project
    // several roles from it. The default still charges every role.
    if (oncePerSource && charged.has(e.id)) continue;
    charged.add(e.id);
    for (const k of costKeys) {
      spent[k] += e.cost[k]; need(integer(spent[k]) && spent[k] <= budget[k],"budget_exceeded");
    }
  }
  // Steps return a typed difference, never a source scalar. Referencing another
  // step as a scalar (including any cycle) is deliberately unsupported.
  need(Array.isArray(recipe.steps) && recipe.steps.length >= 1 && recipe.steps.length <= 8);
  const used = new Set(), outputs = new Set();
  for (const s of recipe.steps) {
    exact(s,["op","left","right","as"]);
    need(["compare","reconcile"].includes(s.op) && role(s.as) &&
      !roles.includes(s.as) && !outputs.has(s.as),"invalid_step");
    need(role(s.left) && role(s.right) && Object.hasOwn(selected,s.left) && Object.hasOwn(selected,s.right) &&
      s.left !== s.right,"invalid_reference");
    need(compatible(selected[s.left],selected[s.right]),"semantic_mismatch");
    used.add(s.left); used.add(s.right); outputs.add(s.as);
  }
  need(outputs.has(recipe.output) && used.size === roles.length,"invalid_output");
  if (windows !== undefined) {
    exact(windows,roles);
    for (const w of Object.values(windows)) windowOf(w);
    for (const s of recipe.steps) checkWindows(s.op,windows[s.left],windows[s.right]);
  }
  return {recipe:structuredClone(recipe), selected, spent};
}
function checkWindows(op,a,b) {
  const [a0,a1]=a,[b0,b1]=b;
  need(op==="compare" ? a1===b0 && a1-a0===b1-b0 : a0===b0 && a1===b1,"window_mismatch");
}
function observation(o,semantic) {
  exact(o,["window","value","coverage","evidence"]);
  windowOf(o.window);
  need(["complete","partial","absent"].includes(o.coverage) &&
    (o.value === null || Number.isSafeInteger(o.value)) &&
    Array.isArray(o.evidence) && o.evidence.length <= 8 &&
    o.evidence.every(e => typeof e === "string" && /^[a-f0-9]{64}$/.test(e)),
    "invalid_observation");
  need(o.coverage !== "absent" || o.value === null,"invalid_observation");
  need(semantic.unit !== "count" || o.value === null || o.value >= 0,"invalid_observation");
}
export function evaluate(recipe,bindings,catalog,budget,observations,oncePerSource=false) {
  const p = compile(recipe,bindings,catalog,budget,undefined,oncePerSource);
  exact(observations,Object.keys(p.selected));
  for (const [r,o] of Object.entries(observations)) observation(o,p.selected[r]);
  const results = Object.create(null);
  for (const s of p.recipe.steps) {
    const a = observations[s.left], b = observations[s.right];
    checkWindows(s.op,a.window,b.window);
    const complete = [a,b].every(o => o.coverage === "complete" &&
      o.value !== null && o.evidence.length > 0);
    const delta = complete ? b.value-a.value : null;
    need(delta === null || Number.isSafeInteger(delta),"numeric_overflow");
    results[s.as] = {op:s.op,status:!complete ? "inconclusive" :
      delta === 0 ? "equal" : "different",delta,
      semantic:{...semanticOf(p.selected[s.left]),...(Object.hasOwn(p.selected[s.left],"population") ?
        {population:p.selected[s.left].population} : {})},
      origins:[s.left,s.right].map(r => ({role:r,id:p.selected[r].id,
        ...structuredClone(observations[r])})),
      limitations:complete ? [] : ["incomplete_or_missing_evidence"]};
  }
  return {recipe:p.recipe.id,output:p.recipe.output,result:results[p.recipe.output],
    steps:results,budgetUsed:p.spent};
}
