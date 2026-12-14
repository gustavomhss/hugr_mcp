import { readQuestion } from "./questions.mjs";
import { parseUniqueJSON } from "../providers/candidates/01-data/json.mjs";
import { add } from "./agent-queries.mjs";
const diagnostics = HUGR_DIAGNOSTICS;
const ids = Object.keys(diagnostics).sort();
const labels = {
  eq: "equals",
  gt: "greater than",
  lt: "less than",
  count_gt: "more items than",
  count: "Row count",
  max: "Maximum",
  min: "Minimum",
  avg: "Average",
  sum: "Sum",
};
const human = (id) => id.split("/").at(-1).replaceAll("_", " ");
const desc = (id) => id.split("/")[0] + " · " + human(id);
const keys = (o) => Object.keys(o);
const fields = (id) =>
  Object.hasOwn(diagnostics, id) ? diagnostics[id].fields : {};
const scalarFields = (id) =>
  keys(fields(id)).filter(
    (k) => !k.includes("[]") && fields(id)[k] !== "array",
  );
function group(id, rows) {
  return Object.fromEntries(
    Object.entries(fields(id))
      .filter(([key, t]) => key.startsWith(rows + "[].") && t !== "array")
      .map(([key, t]) => [key.slice(rows.length + 3), t]),
  );
}
const tables = (id) =>
  keys(fields(id)).filter(
    (k) => fields(id)[k] === "array" && keys(group(id, k)).length,
  );
const numeric = (o) => keys(o).filter((k) => o[k] === "number");
const rule = (o, k = numeric(o)[0] ?? keys(o)[0]) => ({
  field: k,
  op: o[k] === "array" ? "count_gt" : o[k] === "number" ? "gt" : "eq",
  value: o[k] === "boolean" ? true : o[k] === "string" ? "" : 0,
});
function button(parent, text, fn, cls) {
  const el = add(parent, "button", text, cls);
  el.type = "button";
  el.onclick = fn;
  return el;
}
function select(parent, label, values, current, fn, format = (v) => v) {
  const field = add(parent, "label", label);
  const el = add(field, "select");
  for (const v of [...new Set([...values, current])])
    el.add(new Option(format(v), v));
  el.value = current;
  el.onchange = () => fn(el.value);
  return el;
}
function toggle(parent, text, checked, fn) {
  const field = add(parent, "label", "", "toggle");
  const box = add(field, "input");
  box.type = "checkbox";
  box.checked = !!checked;
  box.onchange = () => fn(box.checked);
  add(field, "span", text);
}
function target(parent, title, type, value, set, changed) {
  if (type === "boolean")
    return select(parent, title, ["true", "false"], String(value), (v) => {
      set(v === "true");
      changed();
    });
  const input = add(add(parent, "label", title), "input");
  input.required = true;
  input.type = type === "number" ? "number" : "text";
  input.step = "any";
  input.autocomplete = "off";
  input.maxLength = type.endsWith("[]") ? 2048 : 160;
  input.value = Array.isArray(value) ? value.join(", ") : (value ?? "");
  input.oninput = () => {
    const v = input.value;
    input.setCustomValidity("");
    if (type.endsWith("[]")) {
      const list = v.split(",").map((x) => x.trim());
      if (
        list.length > 64 ||
        list.some(
          (x) =>
            !x ||
            (type === "number[]" && !Number.isFinite(Number(x))) ||
            (type === "boolean[]" && !["true", "false"].includes(x)),
        )
      ) {
        input.setCustomValidity(
          "Use comma-separated " + type.slice(0, -2) + " values.",
        );
      } else
        set(
          list.map((x) =>
            type === "number[]"
              ? Number(x)
              : type === "boolean[]"
                ? x === "true"
                : x,
          ),
        );
    } else set(type === "number" ? Number(v) : v);
    changed();
  };
  return input;
}

// The browser knows published field types. The host additionally checks enum
// values, arguments and the selected providers before accepting a saved plan.
export function validateFields({ plan }) {
  const requireField = (ok) => {
    if (!ok) throw Error("invalid_field");
  };
  for (const step of plan.steps) {
    if (!Object.hasOwn(diagnostics, step.id)) throw Error("unknown_source");
    const columns = fields(step.id);
    function predicate(rule, types) {
      const t = types[rule.field];
      if (rule.than)
        requireField(t === "number" && types[rule.than] === "number");
      else if (rule.op === "count_gt") requireField(t === "array");
      else requireField(t === typeof rule.value);
    }
    for (const rule of step.checks) {
      if (!rule.rows) predicate(rule, columns);
      else {
        requireField(columns[rule.rows] === "array");
        const row = group(step.id, rule.rows);
        for (const f of rule.where) predicate(f, row);
        if (rule.aggregate !== "count")
          requireField(row[rule.field] === "number");
      }
    }
  }
  for (const op of plan.sets ?? []) {
    let kind;
    for (const side of [op.left,op.right].filter(Boolean)) {
      const columns = group(side.id,side.rows);
      requireField(["string","number"].includes(columns[side.key]) && (!kind || columns[side.key] === kind));
      kind = columns[side.key];
      for (const f of side.where ?? []) requireField(typeof f.value === columns[f.field]);
    }
  }
  for (const match of plan.align ?? []) {
    const legacy = typeof match === "string";
    const refs = legacy
      ? plan.steps.map((s) => ({ id: s.id, field: match }))
      : match.fields;
    let previous;
    for (const { id, field, check } of refs) {
      const source = plan.steps.find((s) => s.id === id);
      const options =
        check === undefined ? fields(id) : group(id, source.checks[check].rows);
      const type = options[field];
      requireField(
        type === "number" ||
          type === "string" ||
          (type === "boolean" && match.kind !== "time"),
      );
      requireField(!previous || previous === type);
      previous = type;
    }
  }
}
export function renderComposer(pane, question) {
  const plan = question.plan,
    steps = plan.steps;

  const numbered = (id) =>
    String(steps.findIndex((s) => s.id === id) + 1).padStart(2, "0") +
    " · " +
    human(id);
  function render() {
    pane.replaceChildren();
    const panel = add(pane, "aside", "", "outline");
    const stack = add(pane, "div", "", "steps");
    const outline = add(panel, "div", "", "planSummary");
    add(outline, "small", "SMART QUERY  /  V" + plan.version, "eyebrow");
    add(outline, "h2", question.title);
    add(outline, "p", question.description);
    const stats = add(outline, "div", "", "stats");
    const paths = add(outline, "ol");
    for (const [i, step] of steps.entries()) {
      button(add(paths, "li"), numbered(step.id), () =>
        document.getElementById("step-" + i).focus(),
      );
    }
    const refreshed = () => {
      stats.textContent =
        steps.length +
        " sources · " +
        steps.reduce((n, s) => n + s.checks.length, 0) +
        " checks";
      code.textContent = JSON.stringify({ plan }, null, 2);
    };
    select(
      outline,
      "Report observed when",
      ["all", "any"],
      plan.match,
      (v) => {
        plan.match = v;
        refreshed();
      },
      (v) => (v === "all" ? "All checks pass" : "Any check passes"),
    );
    add(
      outline,
      "small",
      "Missing evidence, failed requirements or a mismatch can make the result inconclusive.",
    );
    const details = add(panel, "details");
    add(details, "summary", "Inspect MCP request");
    const code = add(details, "pre");
    add(
      panel,
      "small",
      "Edit locally. Your MCP host checks permissions and the selected diagnostics before execution.",
    );
    if (plan.version === 1) {
      const note = add(stack, "section", "", "versionNote");
      add(
        note,
        "p",
        "In version 1, two array checks can match different records. Use a filtered aggregate for same-row comparisons in version 2.",
      );
      button(note, "Edit as version 2", () => {
        plan.version = 2;
        render();
      });
    }
    if (plan.linked) add(stack, "p", "Linked query · The host must match each source to the same reviewed case and population. Preview the required anchors with --query-plan.", "versionNote");
    const refsFor = id => [
      ...steps.map(s => s.when).filter(ref => ref?.id === id),
      ...(plan.hypotheses ?? []).flatMap(h => [...h.support,...(h.against ?? [])]).filter(ref => ref.id === id)
    ];
    for (const [i, step] of steps.entries()) {
      const id = step.id;
      const card = add(stack, "section", "", "sourceCard");
      card.id = "step-" + i;
      card.tabIndex = -1;
      const line = add(card, "div", "", "line");
      add(line, "h3", "Source " + String(i + 1).padStart(2, "0"));
      const blocked =
        refsFor(id).length || plan.sets?.some(s => s.left.id === id || s.right?.id === id) ||
        steps.some((s) => s.dependsOn?.includes(id)) ||
        (plan.align ?? []).some(
          (a) => typeof a === "string" || a.fields.some((f) => f.id === id),
        );
      if (steps.length > 2)
        button(line, "Remove source", () => {
          steps.splice(i, 1);
          render();
        }).disabled = blocked;
      const choices = ids.filter(
        (v) => v === id || !steps.some((s) => s.id === v),
      );
      const src = select(
        card,
        "Diagnostic",
        choices,
        id,
        (v) => {
          steps[i] = { id: v, checks: [rule(fields(v))] };
          render();
        },
        desc,
      );
      src.disabled = blocked;
      if (blocked)
        add(
          card,
          "small",
          "Remove this source’s alignment or dependent checks to replace it.",
        );
      const args = diagnostics[id].args;
      if (keys(args).length) {
        const area = add(card, "details");
        area.open = !!step.args;
        add(area, "summary", "Diagnostic arguments");
        add(
          area,
          "small",
          "Choose only arguments requested by the selected diagnostic. Omit host-bound fields. Never enter credentials. Arrays use commas.",
        );
        for (const [k, t] of Object.entries(args)) {
          const row = add(area, "div", "", "argLine");
          const active = Object.hasOwn(step.args ?? {}, k);
          toggle(row, k, active, (on) => {
            if (on)
              (step.args ??= {})[k] =
                t === "boolean"
                  ? true
                  : t === "number"
                    ? 0
                    : t.endsWith("[]")
                      ? []
                      : "";
            else {
              delete step.args[k];
              if (!keys(step.args).length) delete step.args;
            }
            render();
          });
          if (active)
            target(
              row,
              t,
              t,
              step.args[k],
              (v) => (step.args[k] = v),
              refreshed,
            );
        }
      }
      if (plan.version === 2 && (i || step.dependsOn?.length)) {
        const deps = add(card, "details");
        deps.open = !!step.dependsOn?.length;
        add(deps, "summary", "Require these sources to pass");
        for (const other of steps.filter(
          (s, n) => (n < i || step.dependsOn?.includes(s.id)) && s.id !== step.when?.id,
        ))
          toggle(
            deps,
            numbered(other.id),
            step.dependsOn?.includes(other.id),
            (on) => {
              if (on) (step.dependsOn ??= []).push(other.id);
              else {
                step.dependsOn = step.dependsOn.filter((x) => x !== other.id);
                if (!step.dependsOn.length) delete step.dependsOn;
              }
              render();
            },
          );
      }
      function comparison(parent, def, o, replace, isFilter = false) {
        const row = add(parent, "div", "", "clause");
        const kind = def.aggregate
          ? "number"
          : (o[def.field] ?? typeof def.value);
        if (!def.aggregate)
          select(row, isFilter ? "Where" : "Field", keys(o), def.field, (v) => {
            replace(rule(o, v));
            render();
          });
        const ops = def.than
          ? ["gt", "lt"]
          : kind === "number"
            ? ["gt", "lt", "eq"]
            : kind === "array"
              ? ["count_gt"]
              : ["eq"];
        select(
          row,
          "Condition",
          ops,
          def.op,
          (v) => {
            def.op = v;
            render();
          },
          (v) => labels[v],
        );
        if (def.than) {
          select(
            row,
            "Compare with",
            numeric(o).filter(
              (k) =>
                k !== def.field &&
                k.split(".").at(-1) === def.field.split(".").at(-1),
            ),
            def.than,
            (v) => {
              def.than = v;
              refreshed();
            },
          );
          button(parent, "Use a constant", () => {
            delete def.than;
            def.value = 0;
            render();
          });
        } else {
          target(
            row,
            "Value",
            kind === "array" ? "number" : kind,
            def.value,
            (v) => (def.value = v),
            refreshed,
          );
          if (
            !isFilter &&
            !def.aggregate &&
            kind === "number" &&
            def.op !== "eq"
          ) {
            const other = numeric(o).find(
              (k) =>
                k !== def.field &&
                !k.includes("[]") &&
                k.split(".").at(-1) === def.field.split(".").at(-1),
            );
            if (other)
              button(parent, "Compare to another period", () => {
                delete def.value;
                def.than = other;
                render();
              });
          }
        }
      }
      for (const [j, c] of step.checks.entries()) {
        const check = add(card, "div", "", "checkCard");
        const heading = add(check, "div", "", "line");
        add(
          heading,
          "b",
          c.aggregate ? "Same-row aggregate" : "Check " + (j + 1),
        );
        const refs = (plan.align ?? [])
          .flatMap((a) => a.fields ?? [])
          .filter((f) => f.id === id && f.check !== undefined).concat(refsFor(id));
        const used = refs.some((f) => f.check === j);
        if (used)
          add(
            check,
            "small",
            "Another rule uses this check. Remove the reference before replacing the table or deleting the check.",
          );
        if (step.checks.length > 1)
          button(heading, "Remove", () => {
            step.checks.splice(j, 1);
            for (const ref of refs) if (ref.check > j) ref.check--;
            render();
          }).disabled = used;
        if (c.aggregate) {
          const fieldsIn = group(id, c.rows);
          select(check, "Rows", tables(id), c.rows, (v) => {
            c.rows = v;
            c.where = [];
            c.aggregate = "count";
            delete c.field;
            render();
          }).disabled = used;
          for (const [k, filter] of c.where.entries()) {
            comparison(check, filter, fieldsIn, (v) => (c.where[k] = v), true);
            button(check, "Remove filter", () => {
              c.where.splice(k, 1);
              render();
            });
          }
          if (c.where.length < 4)
            button(check, "+ Row filter", () => {
              c.where.push(rule(fieldsIn, keys(fieldsIn)[0]));
              render();
            });
          const line = add(check, "div", "", "aggregateLine");
          const fieldsAvailable = numeric(fieldsIn);
          select(
            line,
            "Aggregate",
            fieldsAvailable.length
              ? ["count", "sum", "min", "max", "avg"]
              : ["count"],
            c.aggregate,
            (v) => {
              c.aggregate = v;
              if (v === "count") delete c.field;
              else c.field ??= fieldsAvailable[0];
              render();
            },
            (v) => labels[v],
          );
          if (c.aggregate !== "count")
            select(line, "Measure", fieldsAvailable, c.field, (v) => {
              c.field = v;
              refreshed();
            });
        }
        comparison(
          check,
          c,
          fields(id),
          (v) => (step.checks[j] = c.guard ? { ...v, guard: true } : v),
        );
        if (c.field?.includes("[]"))
          add(
            check,
            "small",
            "Any row may match. Use one aggregate to filter and measure the same rows.",
          );
        toggle(
          check,
          "Require this check for a conclusive answer",
          c.guard,
          (on) => {
            if (on) c.guard = true;
            else delete c.guard;
            refreshed();
          },
        );
      }
      if (step.checks.length < 4) {
        const controls = add(card, "div", "", "addChecks");
        button(controls, "+ Check", () => {
          step.checks.push(rule(fields(id)));
          render();
        });
        const rows =
          tables(id).find((k) =>
            step.checks.some((c) => c.field?.startsWith(k + "[].")),
          ) ?? tables(id)[0];
        if (plan.version === 2 && rows)
          button(controls, "+ Filter & aggregate", () => {
            step.checks.push({
              rows,
              where: [],
              aggregate: "count",
              op: "gt",
              value: 0,
            });
            render();
          });
      }
    }
    if (steps.length < (plan.version === 2 ? 6 : 4)) {
      button(
        stack,
        "＋ Add diagnostic",
        () => {
          const id = ids.find((k) => !steps.some((s) => s.id === k));
          steps.push({ id, checks: [rule(fields(id))] });
          render();
          document.getElementById("step-" + (steps.length - 1)).focus();
        },
        "addSource",
      );
    }
    const compatible = steps.filter(
      (s) => scalarFields(s.id).length || s.checks.some((c) => c.aggregate),
    );
    function reference(step) {
      const scalar = scalarFields(step.id)[0];
      if (scalar) return { id: step.id, field: scalar };
      const check = step.checks.findIndex((c) => c.aggregate);
      return {
        id: step.id,
        check,
        field: keys(group(step.id, step.checks[check].rows))[0],
      };
    }
    const alignment = add(stack, "section", "", "sourceCard");
    add(alignment, "h3", "Match evidence across sources");
    add(
      alignment,
      "small",
      "Require the same identity or timestamp. Verify units and scope separately.",
    );
    const align = plan.align ?? [];
    for (const [i, a] of align.entries()) {
      const zone = add(alignment, "div", "", "checkCard");
      if (typeof a === "string")
        add(zone, "b", "Same " + a + " across all sources");
      else {
        select(zone, "Compare", ["identity", "time"], a.kind, (v) => {
          a.kind = v;
          refreshed();
        });
        for (const field of a.fields) {
          const row = add(zone, "div", "", "aggregateLine");
          select(
            row,
            "Source",
            compatible
              .map((s) => s.id)
              .filter(
                (id) => field.id === id || !a.fields.some((x) => x.id === id),
              ),
            field.id,
            (v) => {
              delete field.check;
              Object.assign(field, reference(steps.find((s) => s.id === v)));
              render();
            },
            numbered,
          );
          const checks = steps.find((s) => s.id === field.id).checks;
          const rows = checks.flatMap((c, j) =>
            c.aggregate ? [String(j)] : [],
          );
          const options = () =>
            field.check === undefined
              ? scalarFields(field.id)
              : keys(group(field.id, checks[field.check].rows));
          if (rows.length)
            select(
              row,
              "Value from",
              scalarFields(field.id).length ? ["source", ...rows] : rows,
              String(field.check ?? "source"),
              (v) => {
                if (v === "source") delete field.check;
                else field.check = Number(v);
                field.field = options()[0];
                render();
              },
              (v) =>
                v === "source"
                  ? "Diagnostic"
                  : "Single row · " + (Number(v) + 1),
            );
          select(row, "Field", options(), field.field, (v) => {
            field.field = v;
            refreshed();
          });
        }
      }
      button(zone, "Remove match", () => {
        align.splice(i, 1);
        render();
      });
    }
    if (plan.version === 2 && align.length < 4 && compatible.length >= 2)
      button(alignment, "+ Match two sources", () => {
        const pair = compatible.slice(0, 2);
        const common = scalarFields(pair[0].id).find((k) =>
          scalarFields(pair[1].id).includes(k),
        );
        (plan.align ??= []).push({
          kind: "identity",
          fields: pair.map((s) =>
            common ? { id: s.id, field: common } : reference(s),
          ),
        });
        render();
      });
    if (plan.version === 2) advanced(stack, plan, render, numbered);
    refreshed();
  }
  render();
}

// Keep advanced references explicit. Atomically apply edits so a malformed
// condition cannot silently drop the preceding reviewed plan.
function advanced(stack, plan, render, numbered) {
  const area = add(stack, "details", "", "sourceCard");
  add(area, "summary", "Population checks, conditions and hypotheses");
  area.open = !!(plan.hypotheses || plan.sets || plan.steps.some(s => s.when));
  add(area, "small", "Choose a prerequisite for a source or compare evidence below. Uncertain inputs withhold rankings.");
  const usable = (s) => s.checks.flatMap((c,i) => c.guard ? [] : [String(i)]);
  for (const [i, step] of plan.steps.entries()) {
    const options = plan.steps.filter((s,n) => (n < i || s.id === step.when?.id) &&
      !step.dependsOn?.includes(s.id) && usable(s).length);
    if (!options.length && !step.when) continue;
    const row = add(area, "div", "", "checkCard");
    select(row,"Run " + numbered(step.id) + " when",["",...options.map(s=>s.id)],step.when?.id ?? "", id => {
      if (!id) delete step.when;
      else step.when = {id, check: Number(usable(options.find(s=>s.id===id))[0]), outcome:"observed"};
      render();
    },v=>v ? numbered(v) : "No additional condition");
    if (step.when) {
      const origin = plan.steps.find(s=>s.id===step.when.id);
      select(row,"Check",usable(origin),String(step.when.check),v=>{step.when.check=Number(v);render();},
        v=>"Check "+(Number(v)+1));
      select(row,"Required result",["observed","not_observed"],step.when.outcome,v=>{step.when.outcome=v;render();});
    }
  }
  add(area,"small","Refer to checks by zero-based index. Use named sets for join, intersection, difference, dedup or group_by. Each hypothesis can reference checks and sets as support or evidence against.");
  const editor=add(area,"textarea");
  editor.setAttribute("aria-label","Sets and hypotheses JSON");
  editor.rows=10;
  editor.value=JSON.stringify({sets:plan.sets??[], hypotheses:plan.hypotheses??[]},null,2);
  const actions=add(area,"div","","line");
  button(actions,"Insert hypothesis example",()=>{
    const refs=plan.steps.flatMap(s=>usable(s).map(i=>({id:s.id, check:Number(i)})));
    const preview={sets:plan.sets??[], hypotheses:[{name:"signal",support:refs.slice(0,1),against:refs.slice(1,2)}]};
    editor.value=JSON.stringify(preview,null,2);
  });
  const feedback=add(area,"small");
  button(actions,"Apply rules",()=>{
    try {
      const changes=parseUniqueJSON(editor.value);
      if (Object.keys(changes).length!==2 || !Array.isArray(changes.sets) || !Array.isArray(changes.hypotheses)) throw Error();
      const next=structuredClone(plan);
      for (const key of ["sets","hypotheses"]) {
        if (changes[key].length) next[key]=changes[key];
        else delete next[key];
      }
      const shape={version:1,id:"draft",kind:"composition",plan:next};
      readQuestion(JSON.stringify(shape),{privateArgs:true});
      validateFields(shape);
      delete plan.sets;
      delete plan.hypotheses;
      Object.assign(plan,next);
      render();
    } catch {
      feedback.textContent="Could not apply these rules. Check references, field types and identity matches.";
    }
  });
}
