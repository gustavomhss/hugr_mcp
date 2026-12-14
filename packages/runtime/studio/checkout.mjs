import { roles, signals } from "../providers/coincidence.mjs";
import { names, formatValue } from "./model.mjs";
import { mark } from "./diagram.mjs";

const labels = {
  revenue: "Revenue fell",
  deploy: "Deploy reported",
  latency: "p95 increased",
  failures: "Failure rate rose",
};
const clock = (t) => new Date(t * 1000).toISOString().slice(11, 19);
export function controls(config) {
  const selected = config.selected ?? roles;
  return (
    "<h3>Signals to check</h3>" +
    roles
      .map((k) => {
        const source = config.choices[k],
          active = selected.includes(k);
        return `<div class="pickSignal"><input type="checkbox" aria-label="Include ${signals[k].label}" data-key="${k}" ${active ? "checked" : ""} ${k === "revenue" || (active && selected.length === 2) ? "disabled" : ""}>
  <div class="picker">${mark(source)}<label for="source_${k}">${signals[k].label}</label>
  <select data-key="${k}" id="source_${k}" ${active ? "" : "disabled"}>${signals[k].providers.map((p) => `<option value="${p}" ${source === p ? "selected" : ""}>${names[p]}</option>`).join("")}</select></div></div>`;
      })
      .join("") +
    "<small>Keep revenue and at least one other signal. Each source covers both periods.</small>"
  );
}
function value(row, side) {
  const n = row[side];
  if (n === null) return "Unknown";
  if (row.key === "revenue") return formatValue(n, "minor", "BRL");
  if (row.key === "latency") return n + " ms";
  if (row.key === "failures")
    return Number(((100 * n) / row[side + "Count"]).toFixed(2)) + "%";
  return n + " " + (n === 1 ? "report" : "reports");
}
const gaps = {
  coverage: "Partial or absent source",
  unresolved: "Unresolved payments",
  missing_period: "Missing period",
  small_sample: "Fewer than 20 samples",
  unverified_orders: "Unverified paid orders",
};
const states = { met: "Yes", not_met: "No", unknown: "Unknown" };
export function checkoutView(result, recipe, view) {
  const { before, after, checks, status } = result;
  const time =
    clock(before[0]) +
    " → " +
    clock(after[0]) +
    " → " +
    clock(after[1]) +
    " UTC";
  const title = {
    coincided: "Signals coincided",
    not_coincident: "Signals did not all coincide",
    inconclusive: "Insufficient evidence",
  }[status];
  const window = (after[1] - after[0]) / 60;
  const lines = checks
    .map(
      (c) =>
        `<div class="signalRow ${c.state}"><span>${labels[c.key]}</span><b>${value(c, "before")}</b><b>${value(c, "after")}</b><strong>${states[c.state]}</strong></div>`,
    )
    .join("");
  const release = checks.find((c) => c.key === "deploy");
  const gap = checks.find((c) => c.gap);
  const note = gap
    ? gaps[gap.gap] +
      " for " +
      names[gap.provider] +
      ". Check the source before drawing a conclusion."
    : status === "not_coincident"
      ? "Review the conditions marked No. A change in one metric does not establish a shared incident."
      : (release
          ? "Deployment reported at " + clock(release.firstAt) + " UTC. "
          : "") + "Timing alone cannot establish cause.";
  if (view === "answer")
    return `<div class="cross"><div class="signalHead"><h3>${title}</h3><p>Two ${window}-minute windows · ${time}</p></div>
 <div class="signalRow headings"><span>Condition</span><span>Earlier</span><span>Later</span><span>Met</span></div>${lines}
 <p class="signalNote">${note} ${status === "coincided" ? result.nextCheck : ""}</p></div>`;
  return `<div class="proof"><h3>Checkout · ${time}</h3>
 ${checks
   .map(
     (
       c,
     ) => `<details><summary>${names[c.provider]} · ${signals[c.key].label} · ${states[c.state]}</summary>
 <small>${c.gap ? gaps[c.gap] : value(c, "before") + " → " + value(c, "after")}<br>
 ${c.key === "failures" && !c.gap ? c.before + "/" + c.beforeCount + " → " + c.after + "/" + c.afterCount + " failed attempts" : c.beforeCount + " → " + c.afterCount + " selected records"}
 ${c.firstAt ? "<br>First later report at " + clock(c.firstAt) + " UTC" : ""}<br>SHA-256 ${c.evidence}</small></details>`,
   )
   .join("")}
 <details><summary>Replay the default sample locally</summary><small>Place the exported recipe in packages/runtime and run</small>
 <pre>node --import tsx studio/replay.mjs ./${recipe.id}.json ${checks.map((c) => c.provider).join(" ")}</pre></details></div>`;
}
