import { semanticQuestion } from "../providers/composition/semantic.mjs";
import { roles, signals } from "../providers/coincidence.mjs";
import { checkoutView, controls } from "./checkout.mjs";
import {
  metrics,
  exampleFromHash,
  exampleHash,
  formatValue,
  names,
  library,
  checkout,
  simulate,
  readRecipe,
  recipeFor,
} from "./model.mjs";
import { mark, diagram } from "./diagram.mjs";
import { localStudio } from "./live.mjs";
import { liveName, restoreSelection, selection } from "./selection.mjs";
import { agentCard, configureComposition } from "./agent-queries.mjs";
import { questionCatalog, questionFor, readQuestion } from "./questions.mjs";
import { renderComposer, validateFields } from "./composer.mjs";
const $ = (id) => document.getElementById(id);
const local = HUGR_LOCAL ? localStudio() : null;
let live = false,
  restored,
  profiles = [];
$("filter").add(new Option("Agent queries", "agent"));
$("filter").add(new Option("Three or more sources", "deep"));
let composition, copyComposition;
$("composerPane").onsubmit = (e) => e.preventDefault();
if (local) {
  document
    .querySelector(".settings")
    .insertAdjacentHTML(
      "afterbegin",
      '<div class="segment" id="dataMode" role="group" aria-label="Data source"><button id="demoMode">Sample data</button><button id="liveMode">Live data</button></div>',
    );
  document.querySelector("footer span").textContent =
    "Local Studio · Read-only provider access";
  for (const id of ["liveMode", "demoMode"])
    $(id).onclick = () => {
      if (live === (id === "liveMode")) return;
      live = id === "liveMode";
      render();
    };
}
const samples = HUGR_SAMPLES;
const key = "hugr.studio.v1";
let config,
  view = "answer",
  timer,
  saveReview,
  mode;
const json = (x) => JSON.stringify(x, null, 2);
const icon = (path) =>
  `<svg aria-hidden="true" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>`;
const download = icon("M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5");
const save = icon("M6 4h12v17l-6-4-6 4Z");
const swap = icon("M3 8h17l-4-4M21 16H4l4 4");
const open = icon("M4 12h16m-6-6 6 6-6 6");
const esc = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const options = (items, selected) =>
  items
    .map(
      ([k, v]) =>
        `<option value="${k}" ${k === selected ? "selected" : ""}>${v}</option>`,
    )
    .join("");
function notify(t) {
  clearTimeout(timer);
  $("notice").textContent = t;
  timer = setTimeout(() => ($("notice").textContent = ""), 3200);
}
function asItem(q) {
  if (q.kind === "recipe" || q.kind === "semantic")
    return { ...readRecipe(json(q.recipe)), semantic: q.kind === "semantic" };
  validateFields(q);
  return {
    ...q,
    title: q.id.replaceAll("_", " "),
    description: "Review this plan and the selected sources before connecting.",
  };
}
function payload(item) {
  return item.kind === "composition"
    ? { version: 1, kind: "composition", id: item.id, plan: item.plan }
    : recipeFor(item);
}
const catalog = questionCatalog().map(({ question, title, description }) => ({
  ...asItem(question),
  title,
  description,
}));
function presets() {
  if (local) return profiles;
  try {
    return JSON.parse(localStorage.getItem(key) || "[]")
      .slice(0, 50)
      .map((r) => asItem(readQuestion(json(r))));
  } catch {
    return [];
  }
}
function store(items) {
  try {
    localStorage.setItem(key, JSON.stringify(items.map(payload)));
    return true;
  } catch {
    return false;
  }
}
function use(entry) {
  composition = undefined;
  live = false;
  const [first, second] = metrics[entry.metric].sources;
  config = { ...entry, first, second, scenario: 0 };
  if (entry.metric === "checkout")
    config.choices = Object.fromEntries(
      roles.map((k) => [k, signals[k].providers[0]]),
    );
  view = "answer";
}
function openRecipe(entry, host) {
  composition =
    entry.kind === "composition" ? structuredClone(entry) : undefined;
  if (!composition) use(entry);
  live = !!host;
  restored = host ? restoreSelection(config, host) : undefined;
  if (location.hash !== "#studio") {
    if (local) history.pushState(null, "", "#studio");
    else location.hash = "studio";
  }
  render();
  window.scrollTo(0, 0);
}
function selectTemplate() {
  const entry = library.find(
    (x) =>
      x.metric === config.metric &&
      x.op === config.op &&
      x.verify === config.verify,
  );
  config = { ...config, ...entry };
  view = "answer";
}
function render() {
  const exchange = location.hash === "#exchange";
  $("studioPane").hidden = exchange || !!composition;
  $("composerPane").hidden = exchange || !composition;
  $("exchangePane").hidden = !exchange;
  for (const [id, active] of [
    ["studioTab", !exchange],
    ["exchangeTab", exchange],
  ]) {
    if (active) $(id).setAttribute("aria-current", "page");
    else $(id).removeAttribute("aria-current");
  }
  $("intro").textContent = exchange
    ? "Explore all questions or combine selected diagnostics."
    : composition
      ? "Build a read-only decision from diagnostic evidence."
      : live
        ? "Choose providers and run a read-only query on this host."
        : "Build a reusable question and test it with sample data.";
  $("actions").innerHTML = exchange
    ? `<button data-action="import">${icon("M12 16V4M7 9l5-5 5 5M4 15v5h16v-5")}Import</button><button data-action="new">New recipe</button><button class="primary" data-action="compose">＋ Compose</button>`
    : composition
      ? `<button data-action="new">Recipes</button><button data-action="export">${download}Export</button><button class="primary" data-action="save">${save}Save</button>`
      : `<button data-action="compose">Compose</button><button data-action="save">${save}Save</button><button class="primary" data-action="export">${download}Export recipe</button>`;
  if (exchange) {
    local?.render(null);
    if (local) refreshProfiles();
    return cards();
  }
  if (composition) {
    local?.render(null);
    return renderComposer($("composerPane"), composition);
  }
  $("composerPane").replaceChildren();
  update();
}
function update() {
  const { metric, op, first, second, verify, scenario } = config;
  const m = metrics[metric],
    comparing = op === "compare";
  $("metric").value = metric;
  if (local) {
    $("liveMode").setAttribute("aria-pressed", live);
    $("demoMode").setAttribute("aria-pressed", !live);
    $("previewPane").hidden = live;
    $("livePane").hidden = !live;
    $("metric").querySelector('[value="cloud"]').textContent = live
      ? "Cloud usage cost"
      : "Cloud usage cost · USD";
    local.render(live ? config : null, restored);
    restored = undefined;
  }
  const displayName = (k) => (live ? liveName(k) : k);
  const isCheckout = metric === "checkout";
  for (const id of ["operation", "ops", "sourceTitle", "sources"])
    $(id).hidden = isCheckout;
  $("mix").hidden = !isCheckout;
  if (isCheckout) {
    $("checkRow").hidden = $("only").hidden = true;
    $("mix").innerHTML = controls(config);
    $("sample").innerHTML = options(
      m.cases.map((v, i) => [i, v]),
      scenario,
    );
    return preview();
  }
  for (const name of ["compare", "reconcile"])
    $(name).setAttribute("aria-pressed", op === name);
  $("swap").innerHTML = swap + "Swap";
  $("swap").disabled = first === second;
  $("sources").innerHTML = [first, second]
    .map(
      (s, i) => `<div class="picker">${mark(displayName(s))}
 <div><label for="pick${i}">${(comparing ? ["Earlier period", "Later period"] : ["First record", "Second record"])[i]}</label>
 <select id="pick${i}">${options(
   m.sources.map((k) => [k, names[displayName(k)]]),
   s,
 )}</select></div></div>`,
    )
    .join("");
  const cloud = metric === "cloud";
  $("reconcile").disabled = cloud;
  $("checkRow").hidden = !comparing || cloud;
  $("only").hidden = comparing && !cloud;
  $("only").textContent = cloud
    ? "Compare adjacent periods for the same mapped workload. Different cloud bills cannot verify each other."
    : metric === "orders"
      ? "Check both sources against the same set of orders."
      : live
        ? "Compare the same recent interval in both APIs."
        : "Compare the same recent interval in both exports.";
  $("verify").checked = verify;
  $("sample").innerHTML = options(
    m.cases.map((v, i) => [i, v]),
    scenario,
  );
  preview();
}
function preview() {
  if (live) return;
  const { metric, first, second, op, scenario } = config;
  const compare = op === "compare",
    financial = metric === "orders";
  const { result, recipe, observations, refs, analysis } = simulate(
    config,
    samples,
  );
  if (metric === "checkout") {
    for (const b of document.querySelectorAll("[data-view]"))
      b.setAttribute("aria-pressed", b.dataset.view === view);
    $("display").innerHTML =
      view === "json"
        ? `<div class="code"><button data-action="copy">Copy JSON</button><pre>${esc(json(recipe))}</pre></div>`
        : checkoutView(result, recipe, view);
    return;
  }
  const { currency, delta, status } = result;
  const step = result.steps.find((s) => s.as === recipe.output);
  const a = observations[step.left],
    b = observations[step.right];
  const blocked = delta === null;
  for (const b of document.querySelectorAll("[data-view]"))
    b.setAttribute("aria-pressed", b.dataset.view === view);
  const v = (x) => formatValue(x, result.unit, currency);
  let outcome = blocked
    ? status === "conflict"
      ? "Records disagree"
      : "Insufficient evidence"
    : delta === 0
      ? compare
        ? "No change"
        : "Totals match"
      : (compare ? (delta > 0 ? "+" : "−") : "") +
        v(Math.abs(delta)) +
        (compare
          ? financial
            ? " in paid orders"
            : metric === "cloud"
              ? " in usage charges"
              : " completions"
          : " difference");
  let note;
  if (metric === "cloud") {
    note = blocked
      ? scenario === 1
        ? "The later export is partial. A subtotal cannot establish the change."
        : "The later export has no usage rows. Zero cost has not been confirmed."
      : "Billed usage for one mapped resource each day. A change in workload or rates could explain the difference.";
  } else if (blocked) {
    note =
      status === "conflict"
        ? "The exports report different totals. Check the later period before drawing a conclusion."
        : financial
          ? scenario === 1
            ? "A checkout is still pending. Only fully paid orders can enter this comparison."
            : "A charge was only partly captured. Its face value cannot be counted as fully paid."
          : "A cohort is missing from the JSON export. Its count is unknown.";
  } else if (financial) {
    note = compare
      ? "Fully paid, one-time orders in BRL, grouped by creation time. This does not measure settlement."
      : "Both snapshots confirm the same selected orders at the same cutoff.";
  } else if (compare) {
    note =
      first === second || scenario === 0 || config.verify
        ? "Completion fell from 50% to " +
          (analysis[0].afterRate * 100).toFixed(1).replace(/\.0$/, "") +
          "%. At the original group mix, it would be " +
          (analysis[0].fixedMixAfterRate * 100).toFixed(1).replace(/\.0$/, "") +
          "%."
        : "The two periods use different exports. Cross-check both before treating this as a trend.";
  } else
    note =
      delta === 0
        ? "The latest totals agree. This check does not establish that individual rows match."
        : "The latest counts differ. Inspect the source rows before using either total.";
  if (metric !== "cloud" && !blocked && scenario && !config.verify && compare) {
    const affected = financial
      ? scenario === 1
        ? second === "abacatepay"
        : first === "stripe"
      : second === "json";
    if (!affected)
      note =
        "This selection skips the affected record. Cross-check both periods to include the other source.";
  }
  const resultText = `<div class="outcome ${blocked ? "blocked" : ""}"><h2>${outcome}</h2><p>${note}</p></div>`;
  if (view === "answer")
    $("display").innerHTML =
      `<div class="answer"><div class="visual">${diagram(first, second, op, blocked)}
 <div class="values"><strong>${v(a.value)}</strong><strong>${v(b.value)}</strong></div></div>${resultText}</div>`;
  if (view === "evidence")
    $("display").innerHTML = `<div class="proof"><h3>${config.title}</h3>
 ${result.steps.map((s) => `<div class="proofline"><span>${s.op === "compare" ? "Compare periods" : s.left === "baseline" ? "Check earlier period" : s.left === "recent" ? "Check later period" : "Reconcile sources"}</span><b>${s.status}</b></div>`).join("")}
 ${Object.entries(refs)
   .map(([role, [src, period]]) => {
     const o = observations[role];
     return `<details><summary>${names[src]} · ${period} · ${v(o.value)}</summary><small>${o.coverage} · UTC [${o.window.join(", ")})<br>SHA-256 ${o.evidence[0]}</small></details>`;
   })
   .join("")}
 <details><summary>Replay the default sample locally</summary><small>Place the exported recipe in packages/runtime. From that directory, run</small><pre>node --import tsx studio/replay.mjs ./${recipe.id}.json ${first} ${second}</pre></details>
 </div>`;
  if (view === "json")
    $("display").innerHTML =
      `<div class="code"><button data-action="copy">Copy JSON</button><pre>${esc(json(recipe))}</pre></div>`;
}
async function refreshProfiles() {
  try {
    const { items } = await local.profile("list");
    profiles = items.map(({ recipe, live }) => ({
      ...asItem(readQuestion(json(recipe), { privateArgs: true })),
      connected: live,
    }));
    if (location.hash === "#exchange") cards();
  } catch {
    notify(
      "Could not read saved profiles. Check the private Studio link and directory permissions.",
    );
  }
}
function showComposition(snippet) {
  mode = "compositionConfig";
  $("shareExample").hidden = true;
  if (!$("modal").open) $("modal").showModal();
  copyComposition = configureComposition(snippet, copyConfig);
}
async function showConfig(snippet, connected) {
  mode = "config";
  $("modalTitle").textContent = connected
    ? "Use live data in MCP"
    : "Use sample data in MCP";
  $("body").innerHTML =
    "<p>Paste this server entry into your MCP client on this computer, then reconnect.</p>" +
    '<textarea readonly id="snippet" aria-label="MCP configuration" spellcheck="false"></textarea>' +
    (connected
      ? "<p>Starting the server reads the saved selection. Use the same authorized account and credentials in the client environment. Provider charges may apply.</p>"
      : "<p>Synthetic example with default sample sources. No provider reads.</p>");
  $("shareExample").hidden = true;
  $("snippet").value = json(snippet);
  $("submit").textContent = "Copy MCP config";
  $("error").textContent = "";
  if (!$("modal").open) $("modal").showModal();
  await copyConfig();
}
async function copyConfig() {
  const field = $("snippet");
  try {
    await navigator.clipboard.writeText(field.value);
    if (field.isConnected) {
      $("submit").textContent = "Copied · Copy again";
      $("error").textContent = "";
    }
  } catch {
    if (!field.isConnected) return;
    field.select();
    $("error").textContent = "Copy the selected configuration manually.";
  }
}
function cards() {
  const search = $("search").value.toLowerCase().trim(),
    filter = $("filter").value;
  const saved = presets();
  const items = [...saved, ...catalog];
  $("cards").innerHTML =
    items
      .map((c, i) => {
        const isSaved = i < saved.length,
          m = metrics[c.metric];
        if (c.kind === "composition") {
          if (
            filter !== "all" &&
            filter !== "agent" &&
            !(filter === "saved" && isSaved) &&
            !(filter === "deep" && c.plan.steps.length >= 3)
          )
            return "";
          if (
            ![c.id, c.title, c.description, ...c.plan.steps.map((s) => s.id)]
              .join(" ")
              .toLowerCase()
              .includes(search)
          )
            return "";
          return agentCard(c, i, isSaved, local).outerHTML;
        }
        if (
          filter !== "all" &&
          filter !== c.metric &&
          !(filter === "saved" && isSaved)
        )
          return "";
        if (
          ![
            c.title,
            c.id,
            m.name,
            c.description,
            ...m.sources,
            ...(c.metric === "checkout"
              ? roles.flatMap((k) => signals[k].providers.map((p) => names[p]))
              : []),
          ]
            .join(" ")
            .toLowerCase()
            .includes(search)
        )
          return "";
        return `<article><div class="line"><div class="marks">${m.sources.map(mark).join("")}</div><small>${isSaved ? (local ? (c.connected ? "Saved · Live" : "Saved · Sample") : "Saved here") : c.metric === "checkout" ? "HuGR · v2" : "HuGR · v1"}</small></div>
  <h2>${isSaved ? esc(c.id.replaceAll("_", " ")) : c.title}</h2><p>${c.description}</p>
  ${local && isSaved ? `<button class="primary" data-config="${i}">Copy MCP config</button>` : ""}
  <div class="line"><button data-open="${i}">Open in Studio ${open}</button>${isSaved ? `<button data-remove="${i}">Remove</button>` : ""}</div></article>`;
      })
      .join("") ||
    "<p>No matching questions. Try another search or filter.</p>";
  $("cardCount").textContent =
    $("cards").querySelectorAll("article").length +
    " questions · " +
    Object.keys(HUGR_DIAGNOSTICS).length +
    " available diagnostics";
  $("cards").onclick = async (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.request !== undefined) {
      try {
        await navigator.clipboard.writeText(
          json({ template: items[b.dataset.request].id }),
        );
        return notify("MCP request copied");
      } catch {
        return notify("Open in Studio to inspect and copy the plan.");
      }
    }
    const item = saved[b.dataset.open ?? b.dataset.remove ?? b.dataset.config];
    if (local && item) {
      const { id } = item;
      try {
        if (b.dataset.remove !== undefined) {
          if (
            !window.confirm(
              "Remove " +
                id +
                " and its local settings? Connected clients will need a new profile.",
            )
          )
            return;
          await local.profile("remove", { id });
          await refreshProfiles();
          return notify("Removed " + id);
        }
        if (b.dataset.config !== undefined) {
          const result = await local.profile("config", { id });
          if (item.kind === "composition")
            return showComposition(result.config);
          return showConfig(result.config, result.live);
        }
        const { recipe, host } = await local.profile("open", { id });
        openRecipe(
          asItem(readQuestion(json(recipe), { privateArgs: true })),
          host,
        );
      } catch {
        notify("Could not open this profile. Check Studio and try again.");
      }
      return;
    }
    if (b.dataset.open !== undefined) openRecipe(items[b.dataset.open]);
    if (b.dataset.remove !== undefined) {
      const removed = saved.splice(Number(b.dataset.remove), 1);
      if (store(saved)) {
        cards();
        notify("Removed " + removed[0].id);
      }
    }
  };
}
function resetSaveReview() {
  saveReview = undefined;
  $("saveReview")?.remove();
  $("submit").textContent = "Review selection";
}
function show(action) {
  mode = action;
  const importing = mode === "import",
    saving = mode === "save";
  if (composition && !importing && !$("composerPane").reportValidity()) return;
  if (saving && live) {
    const form = $("selection");
    if (!form) return notify("Reopen the private link to save a live profile.");
    if (!form.reportValidity()) return;
  }
  $("error").textContent = "";
  $("modalTitle").textContent = importing
    ? "Import a question"
    : saving
      ? "Save on this device"
      : "Export recipe";
  $("body").innerHTML = importing
    ? '<p>Choose a Smart Query or paste its JSON. A legacy recipe also works. Importing never reads providers.</p><input type="file" id="file" accept=".json,application/json" aria-label="Recipe file"><textarea id="paste" spellcheck="false" aria-label="Question or recipe JSON" placeholder="Paste question or recipe JSON" required></textarea>'
    : `<p>${saving ? "Save this question to your local Exchange. It will reopen with sample sources." : "The file includes your ID, question and checks. Leave private details out of the ID. Source bindings and records stay local."}</p><label for="name">Question ID</label><input id="name" value="${esc(composition?.id ?? config.id)}" maxlength="32" required spellcheck="false"><small>Start with a lowercase letter. Use a–z, digits and underscores.</small>`;
  if (saving && local) {
    $("modalTitle").textContent = live
      ? "Save private selection"
      : "Save sample query";
    $("body").querySelector("p").textContent = live
      ? "Save the provider IDs, periods, checks and any order or posting data in a private file on this computer. Credentials stay in the environment. No provider reads until you run or connect."
      : "Save the recipe on this computer. MCP and Studio will use the default synthetic example.";
  }
  if (!composition && action === "export") {
    const label = document.createElement("label");
    label.className = "toggle";
    label.innerHTML =
      '<input id="legacy" type="checkbox"> Download the original recipe format for older clients';
    $("body").append(label);
    const contract = document.createElement("label");
    contract.className = "toggle";
    contract.innerHTML = '<input id="semanticExport" type="checkbox"> Include provider-independent contracts';
    try {
      semanticQuestion(recipeFor(config));
      $("body").append(contract);
      const check = $("semanticExport");
      check.checked = !!config.semantic;
      check.onchange = () => { if (check.checked) $("legacy").checked = false; };
      $("legacy").onchange = () => { if ($("legacy").checked) check.checked = false; };
      const note = document.createElement("small");
      note.textContent = "The host checks compatible providers, units and scope when running this question.";
      $("body").append(note);
    } catch { /* Only offer reviewed capability contracts. */ }
  }
  if (composition && !importing) {
    $("modalTitle").textContent = saving
      ? "Save this query"
      : "Export a question";
    $("body").querySelector("p").textContent = saving
      ? "Save your checks on this device. Never enter credentials. Private arguments are supported only by local Studio. Supply the selection path separately when connecting MCP."
      : "Your export includes the ID, filters and check values. Use non-sensitive aliases. Private diagnostic arguments cannot be exported.";
    if (!saving) {
      const label = document.createElement("label");
      label.className = "toggle";
      label.innerHTML =
        '<input type="checkbox" required> I reviewed the ID and conditions for private values.';
      $("body").append(label);
    }
  }
  $("shareExample").hidden =
    !!composition ||
    action !== "export" ||
    !["https:", "http:"].includes(location.protocol);
  if (!$("shareExample").hidden) {
    const note = document.createElement("p");
    note.textContent =
      "The link opens the full default example on this host. Use JSON to share your chosen conditions.";
    $("body").append(note);
  }
  $("submit").textContent = importing
    ? "Open in Studio"
    : saving
      ? local
        ? "Save & copy MCP config"
        : "Save recipe"
      : "Download JSON";
  if (saving && composition)
    $("submit").textContent = local ? "Save & set up MCP" : "Save query";
  if (saving && live) {
    resetSaveReview();
    $("name").oninput = resetSaveReview;
  }
  if (importing)
    $("file").onchange = async (e) => {
      const paste = $("paste");
      paste.value = "";
      $("error").textContent = "";
      const f = $("file").files[0];
      if (!f) return;
      if (f.size > 32768) {
        $("paste").value = "";
        $("error").textContent = "Choose a recipe under 32 KiB.";
        return;
      }
      try {
        const content = new TextDecoder("utf-8", { fatal: true }).decode(
          await f.arrayBuffer(),
        );
        if (f === e.target.files[0]) paste.value = content;
      } catch {
        if (paste.isConnected)
          $("error").textContent = "Choose a readable UTF-8 JSON file.";
      }
    };
  $("modal").showModal();
}
$("prompt").onsubmit = async (e) => {
  e.preventDefault();
  try {
    if (mode === "compositionConfig") return copyComposition();
    if (mode === "config") return copyConfig();
    if (mode === "import") {
      const entry = asItem(readQuestion($("paste").value));
      if (entry.semantic) notify("Contract imported for editing. Use the CLI to verify a host selection.");
      openRecipe(entry);
      $("modal").close();
      return;
    }
    const item = { ...(composition ?? config), id: $("name").value };
    const recipe = payload(item);
    const documentText = json(mode === "export" && !composition && $("semanticExport")?.checked
      ? semanticQuestion(recipe) : questionFor(recipe));
    readQuestion(documentText, { privateArgs: mode === "save" && !!local });
    if (composition) validateFields(recipe);
    if (mode === "save") {
      if (local) {
        const host = live
          ? selection(item, new FormData($("selection")))
          : null;
        $("error").textContent = "";
        $("submit").disabled = $("close").disabled = $("name").disabled = true;
        if (host && !saveReview) {
          saveReview = await local.reviewProfile({ recipe, host });
          const summary = document.createElement("p");
          summary.id = "saveReview";
          summary.textContent =
            host.scope +
            " · Up to " +
            saveReview.requests +
            " provider requests per server start. Confirm that the selected accounts are authorized for this client.";
          $("body").append(summary);
          $("submit").textContent = "Save & copy MCP config";
          return;
        }
        const result = await local.profile(
          "save",
          { recipe, host },
          saveReview?.id,
        );
        saveReview = undefined;
        if (composition) {
          composition.id = item.id;
          return showComposition(result.config);
        }
        config.id = item.id;
        if (!live) preview();
        return showConfig(result.config, live);
      }
      const saved = presets();
      if (saved.some((r) => r.id === item.id)) throw Error("duplicate");
      if (saved.length >= 50) throw Error("full");
      if (!store([item, ...saved])) throw Error("storage");
      notify("Saved to Exchange on this device");
    } else {
      const url = URL.createObjectURL(
        new Blob([$("legacy")?.checked ? json(recipe) : documentText], {
          type: "application/json",
        }),
      );
      const a = document.createElement("a");
      a.href = url;
      a.download = item.id + ".json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    }
    if (composition) composition.id = item.id;
    else {
      config.id = item.id;
      if (!live) preview();
    }
    $("modal").close();
  } catch (err) {
    if (mode === "save" && live) resetSaveReview();
    $("error").textContent =
      {
        invalid_id:
          mode === "import"
            ? "Expected a Studio recipe with a valid ID. Leave out host settings and records."
            : "Use a valid recipe ID.",
        private_arguments:
          "Remove private arguments before exporting or saving offline.",
        unknown_source: "Choose a diagnostic from this catalog.",
        invalid_contract:
          "Check all fields, alignments and conditions. Each source needs a check that is not a requirement.",
        invalid_field:
          "Choose a published field and match the value type for each check.",
        invalid_dependency:
          "Each dependency must point to a different source and cannot form a cycle.",
        ambiguous_rows:
          "Use a filtered aggregate to check more than one field in the same table.",
        invalid_config:
          "The plan failed validation. Check data types, scope and dependencies.",
        duplicate: "That ID is saved. Choose a new one.",
        storage: "Storage unavailable. Export a file instead.",
        full: "Local library full. Remove a saved recipe first.",
      }[err.message] ||
      local?.errors[err.message] ||
      (mode === "save"
        ? "Could not save. Check the private directory permissions and provider settings."
        : "Choose an exported Studio recipe without host settings or records.");
  } finally {
    $("submit").disabled = $("close").disabled = false;
    if ($("name")) $("name").disabled = false;
  }
};
$("modal").oncancel = (e) => {
  if ($("submit").disabled) e.preventDefault();
};
$("shareExample").onclick = async () => {
  const url = new URL(location.origin + location.pathname);
  url.hash = exampleHash(config);
  try {
    await navigator.clipboard.writeText(url.href);
    $("error").textContent = "Example link copied.";
  } catch {
    $("error").textContent = url.href;
  }
};
$("close").onclick = () => $("modal").close();
document.onclick = async (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  const action = b.dataset.action;
  if (["save", "export", "import"].includes(action)) show(action);
  if (action === "new") openRecipe(library[0]);
  if (action === "compose") {
    const demo = catalog.find((q) => q.id === "build_growth");
    openRecipe({
      ...demo,
      id: "my_query",
      title: "Custom decision",
      description:
        "Start with this build example or choose your own diagnostic sources.",
      plan: { ...demo.plan, version: 2, align: [] },
    });
  }
  if (action === "copy")
    try {
      await navigator.clipboard.writeText(json(recipeFor(config)));
      notify("Recipe copied");
    } catch {
      notify("Use Export recipe to save a file");
    }
  if (b.dataset.view) {
    view = b.dataset.view;
    preview();
  }
};
$("mix").onchange = (e) => {
  const k = e.target.dataset.key;
  if (e.target.type === "checkbox") {
    const current = config.selected ?? roles;
    config.selected = roles.filter((r) =>
      r === k ? e.target.checked : current.includes(r),
    );
  } else config.choices[k] = e.target.value;
  update();
  $("mix")
    .querySelector(
      e.target.type === "checkbox"
        ? 'input[data-key="' + k + '"]'
        : "#source_" + k,
    )
    ?.focus();
};
$("metric").onchange = (e) => {
  const wasLive = live;
  if (e.target.value === "checkout") {
    use(checkout);
    live = wasLive;
    return update();
  }
  if (config.metric === "checkout") use(library[0]);
  live = wasLive;
  config.metric = e.target.value;
  if (config.metric === "cloud") {
    config.op = "compare";
    config.verify = false;
  }
  config.scenario = 0;
  [config.first, config.second] = metrics[config.metric].sources;
  selectTemplate();
  update();
};
for (const op of ["compare", "reconcile"])
  $(op).onclick = () => {
    if (op === config.op) return;
    config.op = op;
    config.verify = false;
    if (op === "reconcile" && config.first === config.second)
      config.second = metrics[config.metric].sources.find(
        (k) => k !== config.first,
      );
    selectTemplate();
    update();
  };
$("swap").onclick = () => {
  [config.first, config.second] = [config.second, config.first];
  update();
};
$("sources").onchange = (e) => {
  const first = e.target.id === "pick0",
    field = first ? "first" : "second",
    other = first ? "second" : "first";
  if (config.op === "reconcile" && e.target.value === config[other])
    config[other] = config[field];
  config[field] = e.target.value;
  update();
  $(e.target.id).focus();
};
$("sample").onchange = (e) => {
  config.scenario = Number(e.target.value);
  view = "answer";
  preview();
};
$("verify").onchange = (e) => {
  config.verify = e.target.checked;
  selectTemplate();
  update();
};
$("search").oninput = $("filter").onchange = cards;
function route() {
  const item = exampleFromHash(location.hash);
  if (location.hash === "#exchange") live = false;
  if (item) use(item);
  $("alert").hidden = !location.hash.startsWith("#recipe=") || !!item;
  $("alert").textContent = $("alert").hidden
    ? ""
    : "Unknown recipe. Choose an example in Exchange.";
  render();
  window.scrollTo(0, 0);
}
window.onhashchange = route;
use(library[0]);
route();
