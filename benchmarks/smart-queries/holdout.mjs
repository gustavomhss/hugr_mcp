// New questions outside the published template catalog. Each baseline control
// reads ordinary diagnostic answers and never sees the evaluation label.
const files = "vercel/artifact_storage_audit", config = "vercel/edge_config_investigation";
const build = "vercel/build_cache_health";
const predicate = (field, op, value) => ({ field, op, value });
const whole = { ...predicate("complete", "eq", true), guard: true };
const count = (...where) => ({ rows: "rows", where, aggregate: "count", op: "gt", value: 0 });
const step = (id, ...checks) => ({ id, checks });
const manifest = step(files, whole, predicate("knownGrowth", "gt", 24), predicate("netBytes", "eq", 0));
const configuration = step(config, whole, predicate("netKeys", "eq", 0),
  count(predicate("state", "eq", "removed")));
const status = value => value ? "observed" : "not_observed";
const aligned = (a,c) => a.complete && c.complete && a.project === c.project &&
  a.before === c.before && a.after === c.after;
const changed = (a,c) => a.knownGrowth > 24 && a.netBytes === 0 && c.netKeys === 0 &&
  c.rows.some(r => r.state === "removed");
const base = "Require complete manifests for the same project and identical before and after releases. Total bytes and configuration key count stay flat, known artifact growth exceeds 24 bytes and a configuration key disappeared.";
const stage = step(build, count(predicate("stage","eq","install"), predicate("deltaSeconds","gt",10)));

export const holdout = [
  {
    template: "manifest_turnover",
    question: "Do these two releases conceal both material artifact growth and a removed configuration key behind unchanged totals?",
    criteria: base,
    plan: { version: 2, match: "all", steps: [manifest, configuration], align: ["project","before","after"] },
    control(a) {
      return aligned(a[files],a[config]) ? status(changed(a[files],a[config])) : "inconclusive";
    },
    variants: [
      ["threshold", "not_observed", (id, o) => {
        if (id === files) { o.baseline.rows[1].bytes = 24; o.revised.rows[0].bytes = 124; }
      }],
      ["different-start", "inconclusive", (id, o) => { if (id === config) o.baseline.release = "other"; }],
    ],
  },
  {
    template: "install_turnover",
    question: "Did installation regress by more than ten seconds on the same project that had hidden artifact and configuration churn?",
    criteria: base + " Also match the build project. Only the install row can establish the slowdown. A slower compile stage alone is insufficient.",
    plan: { version: 2, match: "all", steps: [manifest, configuration, stage],
      align: ["project", ...["before","after"].map(field => ({
        kind:"identity", fields:[{id:files,field},{id:config,field}],
      }))] },
    control(a) {
      if (!aligned(a[files],a[config]) || a[files].project !== a[build].project) return "inconclusive";
      return status(changed(a[files],a[config]) && a[build].rows.some(r => r.stage === "install" && r.deltaSeconds > 10));
    },
    standard: (id, o) => { if (id === build) o.records.at(-1).stages[0].seconds = 31; },
    variants: [
      ["other-stage", "not_observed", () => {}],
      ["different-project", "inconclusive", (id, o) => {
        if (id === build) {
          o.records.at(-1).stages[0].seconds = 31;
          o.project = "other";
          for (const row of o.records) row.project = o.project;
        }
      }],
    ],
  },
];
