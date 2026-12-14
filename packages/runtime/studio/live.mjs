import { recipeFor, formatValue, names } from "./model.mjs";
import { signals } from "../providers/coincidence.mjs";
import { checkoutView } from "./checkout.mjs";
import { mark, diagram } from "./diagram.mjs";
import { fields, sourcesFor, selection, liveName } from "./selection.mjs";
import { mountDiscovery } from "./discovery-ui.mjs";

const env = {
  stripe: "STRIPE_SECRET_KEY",
  abacatepay: "ABACATEPAY_API_KEY",
  github: "GITHUB_TOKEN for private reads",
  vercel: "VERCEL_TOKEN",
  sentry: "SENTRY_AUTH_TOKEN",
  mercadopago: "MERCADOPAGO_ACCESS_TOKEN",
  azure: "AZURE_STORAGE_ACCESS_TOKEN",
  rest: "HUGR_WORK_REST_URL and HUGR_WORK_REST_TOKEN",
  graphql: "HUGR_WORK_GRAPHQL_URL and HUGR_WORK_GRAPHQL_TOKEN",
  aws: "AWS CLI with AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY",
  cloudwatch: "AWS CLI with AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY",
};
const labels = {
  account: "Billing account",
  resource: "Resource ID",
  accountId: "AWS account ID",
  region: "Region",
  namespace: "Namespace",
  metric: "Metric",
  bucket: "S3 bucket",
  key: "CSV object key",
  versionId: "Version ID",
  storageAccount: "Storage account",
  container: "Container",
  etag: "ETag without quotes",
  collectorId: "Collector ID",
  organization: "Organization",
  projectId: "Project ID",
  transaction: "Transaction",
  repository: "Repository",
  teamId: "Team ID",
  deploymentIds: "Deployment IDs",
};
const hint = {
  repository: "owner/repository",
  deploymentIds: "Separate with commas",
  region: "us-east-1",
  etag: "0x…",
  transaction: "POST /checkout",
  key: "usage.csv",
};
const input = (key, label, placeholder = "", attrs = "") =>
  `<label>${label}<input required name="${key}" placeholder="${placeholder}" ${attrs}></label>`;
const box = (key, label, required = false) =>
  `<label class="tick"><input type="checkbox" name="${key}" ${required ? "required" : ""}>${label}</label>`;
const choose = (key, label, values) =>
  `<label>${label}<select name="${key}">${values.map(([k, t]) => `<option value="${k}">${t}</option>`).join("")}</select></label>`;
const date = (key, label) =>
  input(key, label, "", 'type="datetime-local" step="1"');
const number = (key, label) =>
  input(key, label, "", 'type="number" min="1" step="1"');
const grid = (...items) => '<div class="pair">' + items.join("") + "</div>";
const iso = (n) => new Date(n * 1000).toISOString().slice(0, 19);
function source(k, p) {
  const prefix = k + "." + p + ".";
  const keys = [
    ...(p === "azure" || p === "aws" ? ["account", "resource"] : []),
    ...(fields[p] ?? []),
  ];
  const controls = keys.map((f) => {
    const key = prefix + f;
    if (f === "public") return box(key, "Public repository · send no token");
    if (f === "region" && p === "sentry")
      return choose(key, "Region", [
        ["global", "Global"],
        ["us", "US"],
        ["de", "Germany"],
      ]);
    return input(key, labels[f], hint[f]);
  });
  return `<section class="connection"><h3>${mark(p)}${names[p]}${signals[k] ? " · " + signals[k].label : ""}</h3>
    <small>Host environment · ${env[p]}</small>
    ${controls.length ? grid(...controls) : ""}
    ${k === "failures" ? box(prefix + "dedicated", "This account is dedicated to the selected checkout.", true) : ""}
    ${box(prefix + "complete", "Complete coverage for the selected population")}
    </section>`;
}
function order(index, providers, posted) {
  const prefix = "order." + index + ".";
  return `<div class="order"><input type="hidden" name="row" value="${index}">
  <div class="line"><b>Paid order</b><button type="button" data-delete>Remove</button></div>
  ${grid(input(prefix + "alias", "Order alias"), number(prefix + "amount", "Amount · centavos"), date(prefix + "created", "Created · UTC"), ...providers.map((p) => input(prefix + p, names[p] + " ID", p === "stripe" ? "ch_…" : "bill_…")), ...(posted ? [date(prefix + "at", "Posted · UTC"), number(prefix + "posted", "Posted · centavos")] : []))}
  </div>`;
}
function formHTML(c) {
  const entries = sourcesFor(c),
    checkout = c.metric === "checkout";
  const hasRevenue = entries.some(([k]) => k === "revenue");
  const paid = c.metric === "orders" || hasRevenue;
  return `<div class="liveHead"><h2>Connect your data</h2><small>Set credentials in the terminal. Save to keep this selection on your computer and connect your MCP client.</small></div>
  <form id="selection" autocomplete="off" spellcheck="false">
  <section>${grid(
    input("scope", "Scope alias", "store"),
    paid || entries.some(([k]) => k === "failures")
      ? choose("mode", "Payment records", [
          ["test", "Test mode"],
          ["live", "Production"],
        ])
      : c.metric === "cloud"
        ? input("currency", "Billing currency", "USD", 'pattern="[A-Z]{3}"')
        : checkout
          ? ""
          : input("cohorts", "Cohorts", "fast, slow"),
  )}
  ${grid(date("end", "End of later period · UTC"), number("minutes", "Minutes per period"))}
  <small id="interval"></small>
  ${checkout ? grid(input("environment", "Environment", "production"), input("route", "Route", "checkout")) + box("same", "All selected signals cover the same checkout.", true) : ""}
  ${c.metric === "cloud" ? box("equivalent", "Both FOCUS exports cover the same workload.", true) : ""}
  </section>
  ${entries.map(([k, p]) => source(k, p)).join("")}
  ${
    paid
      ? `<section><h3>${hasRevenue ? "Posted revenue" : "Selected paid orders"}</h3><small>Link each paid order to its matching provider ID. Up to 32 orders.</small>
  <div id="orders"></div><button type="button" id="add">＋ Add order</button>
  ${box("brl", "All amounts are in BRL.", true) + box("oneTime", "These are one-time orders.", true) + box("unadjusted", "No adjustments apply.", true)}</section>`
      : ""
  }
  <section class="review"><div id="feedback" role="status">Review validates your setup without calling providers.</div>
  <div class="line"><button type="button" id="clear">Clear form</button><button class="primary" id="check" type="submit">Review query →</button><button class="primary" type="button" id="run" hidden>Run query →</button></div></section>
  </form>
  <div id="report" hidden></div>`;
}
const errors = {
  reconnect: "Reopen the private link printed in your terminal.",
  review_required: "The review expired or the selection changed. Review again.",
  not_configured:
    "Check the environment variables shown for each source and restart Studio.",
  invalid_host: "Check your aliases, provider IDs, region and order mappings.",
  invalid_config:
    "Check your account settings, order times, IDs and period lengths.",
  invalid_window:
    "Use supported periods. CloudWatch needs a recent minute-aligned start and at most 12 minutes per period.",
  window_mismatch:
    "Choose two completed periods inside the provider retention window.",
  scope_mismatch:
    "The selected account, time or records did not match the requested scope.",
  access_denied:
    "The provider denied read access. Verify permissions on the host.",
  same_source: "Choose two independent sources.",
  rate_limited: "Provider rate limit reached. Try later.",
  busy: "A collection is still running. Wait for it to finish.",
  timeout: "The provider did not respond in time.",
  too_large: "Reduce the size of this selection.",
};
function showReport(root, r, c) {
  const when = iso(r.collection.asOf).replace("T", " ") + " UTC";
  const periods = r.checks
    ? [r.before, r.after]
    : r.inputs.map((i) => i.window);
  const range = [...new Set(periods.flat())]
    .sort((a, b) => a - b)
    .map((t) => iso(t).replace("T", " "))
    .join(" → ");
  root.innerHTML = `<div class="liveHead"><h2>API result</h2><small>Collected ${when}</small><small>${range} UTC</small></div>`;
  if (r.checks)
    root.insertAdjacentHTML("beforeend", checkoutView(r, null, "answer"));
  else {
    const fmt = (n) => formatValue(n, r.unit, r.currency);
    const outcome =
      r.delta === null
        ? r.status === "conflict"
          ? "Sources disagree"
          : "Insufficient evidence"
        : (c.op === "compare" ? "Change · " : "Difference · ") +
          (r.delta > 0 ? "+" : "") +
          fmt(r.delta);
    const step = r.steps.find((s) => s.as === r.output);
    const value = (role) => fmt(r.inputs.find((i) => i.role === role).value);
    const note =
      r.delta === null
        ? "Review coverage and cross-checks before interpreting the values."
        : c.op === "reconcile"
          ? "Second source minus first. Equal totals alone cannot establish a row-by-row match."
          : c.metric === "orders"
            ? "Later minus earlier, by order creation time. This measures fully paid orders only."
            : c.metric === "shop"
              ? "Later minus earlier, across the selected cohorts."
              : "Later minus earlier, using billed usage for the mapped workload.";
    root.insertAdjacentHTML(
      "beforeend",
      `<div class="answer"><div class="visual">${diagram(liveName(c.first), liveName(c.second), c.op, r.delta === null)}
      <div class="values"><strong>${value(step.left)}</strong><strong>${value(step.right)}</strong></div></div>
      <div class="outcome ${r.delta === null ? "blocked" : ""}"><h2>${outcome}</h2><p>${note}</p></div></div>`,
    );
    const summary = document.createElement("section");
    for (const input of r.inputs) {
      const item = document.createElement("div");
      item.className = "proofline";
      item.textContent =
        input.role.replaceAll("_", " ") +
        " · " +
        input.tool.split("/").pop().split("_")[0] +
        " · " +
        fmt(input.value) +
        " (" +
        input.coverage +
        ")";
      summary.append(item);
    }
    root.append(summary);
  }
  root.insertAdjacentHTML(
    "beforeend",
    '<section><details><summary>Evidence and checks</summary><pre></pre></details><button type="button" id="edit">Edit selection</button></section>',
  );
  root.querySelector("pre").textContent = JSON.stringify(r, null, 2);
}

// The launch capability lives only in this tab's memory, never in a recipe.
export function localStudio() {
  const key = location.hash.match(/^#connect=([0-9a-f]{64})$/)?.[1];
  if (key) history.replaceState(null, "", "/");
  const pane = document.getElementById("livePane");
  let previous,
    sequence = 0,
    invalidateForm;
  async function post(path, body, ticket) {
    if (!key) throw Error("reconnect");
    const response = await fetch(path, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Studio-Key": key,
        ...(ticket ? { "X-Studio-Review": ticket } : {}),
      },
      credentials: "omit",
      redirect: "error",
      body: JSON.stringify(body),
    });
    const data = await response.json();
    if (!response.ok) throw Error(data.error);
    return data;
  }
  function reviewProfile(args) {
    invalidateForm();
    return post("/review", args);
  }
  function profile(action, args = {}, ticket) {
    return post("/profiles", { action, ...args }, ticket);
  }
  function render(c, restored) {
    const generation = ++sequence;
    if (!c) {
      pane.replaceChildren();
      previous = undefined;
      invalidateForm = undefined;
      return;
    }
    if (!key) {
      pane.innerHTML =
        "<section>Reopen the private Studio link from your terminal to use live data.</section>";
      return;
    }
    const find = (id) => pane.querySelector("#" + id);
    const saved =
      restored ??
      (previous === c.metric && find("selection")
        ? new FormData(find("selection"))
        : null);
    previous = c.metric;
    pane.innerHTML = formHTML(c);
    const form = find("selection"),
      report = find("report"),
      feedback = find("feedback"),
      review = find("check"),
      run = find("run");
    const elements = form.elements;
    const entries = sourcesFor(c);
    const posted = c.metric === "checkout";
    const providers = posted ? [c.choices.revenue] : entries.map(([, p]) => p);
    const cloudwatch = entries.some(([, p]) => p === "cloudwatch");
    const now = Math.floor(Date.now() / 1000);
    elements.end.value = iso(
      posted
        ? Math.floor(now / 60) * 60 - 120
        : Math.floor(now / 86400) * 86400,
    );
    elements.minutes.value = posted ? 5 : 1440;
    if (c.metric === "cloud") elements.currency.value = "USD";
    let row = 0,
      ticket;
    const invalidate = () => {
      ticket = null;
      review.hidden = false;
      run.hidden = true;
      feedback.textContent =
        "Review validates your setup without calling providers.";
      feedback.className = "";
      const t = Date.parse(elements.end.value + "Z") / 1000,
        w = Number(elements.minutes.value) * 60;
      const fmt = (n) => iso(n).replace("T", " ");
      find("interval").textContent =
        Number.isFinite(t) && w > 0 && w <= 525600
          ? fmt(t - 2 * w) +
            " → " +
            fmt(t - w) +
            " → " +
            fmt(t) +
            " UTC" +
            (cloudwatch
              ? " · CloudWatch supports up to 12 minutes per period."
              : "")
          : "Choose two adjacent periods.";
    };
    if (find("orders")) {
      const rows = find("orders");
      function add(i) {
        row = Math.max(row, i);
        rows.insertAdjacentHTML("beforeend", order(i, providers, posted));
        find("add").disabled = rows.children.length >= 32;
        for (const b of rows.querySelectorAll("button"))
          b.disabled = rows.children.length === 1;
        invalidate();
      }
      const ids = saved?.getAll("row");
      if (ids?.length) ids.forEach((i) => add(Number(i)));
      else add(++row);
      find("add").onclick = () => add(++row);
      rows.onclick = (e) => {
        if (e.target.hasAttribute("data-delete")) {
          e.target.closest(".order").remove();
          find("add").disabled = false;
          if (rows.children.length === 1)
            rows.querySelector("button").disabled = true;
          invalidate();
        }
      };
    }
    if (saved)
      for (const field of elements) {
        if (field.type === "hidden" || !field.name || !saved.has(field.name))
          continue;
        if (field.type === "checkbox") {
          // Confirm scope and coverage again after switching a binding.
          if (restored || field.name.endsWith(".public")) field.checked = true;
        } else field.value = saved.get(field.name);
      }
    invalidate();
    invalidateForm = invalidate;
    mountDiscovery(
      form,
      entries,
      (body) => post("/discover", body),
      invalidate,
    );
    form.oninput = invalidate;
    find("clear").onclick = () => {
      previous = undefined;
      render(c);
    };
    async function send(execute) {
      const body = {
        recipe: recipeFor(c),
        host: selection(c, new FormData(form)),
      };
      const id = ticket;
      invalidate();
      form.inert = true;
      feedback.textContent = execute
        ? "Collecting the selected signals…"
        : "Checking configuration…";
      try {
        const data = await post(execute ? "/run" : "/review", body, id);
        if (generation !== sequence) return;
        if (!execute) {
          ticket = data.id;
          review.hidden = true;
          run.hidden = false;
          feedback.textContent =
            "Up to " +
            data.requests +
            " requests · " +
            entries.map(([, p]) => names[p]).join(" + ") +
            ". Only run on accounts you may read. Provider charges may apply.";
          return;
        }
        showReport(report, data.findings, c);
        form.hidden = true;
        pane.firstElementChild.hidden = true;
        report.hidden = false;
        find("edit").onclick = () => {
          report.hidden = true;
          report.replaceChildren();
          form.hidden = false;
          pane.firstElementChild.hidden = false;
          invalidate();
        };
        pane.scrollIntoView({ block: "start" });
      } catch (err) {
        feedback.className = "problem";
        feedback.textContent =
          errors[err.message] ??
          "No result received. Check the local Studio process before trying again.";
      } finally {
        form.inert = false;
      }
    }
    form.onsubmit = (e) => {
      e.preventDefault();
      if (!ticket) send(false);
    };
    run.onclick = () => {
      if (ticket && form.reportValidity()) send(true);
    };
  }
  return { render, profile, reviewProfile, errors };
}
