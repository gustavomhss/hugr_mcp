// Local Studio only. Discovery is explicit and never asserts completeness.
const actions = {
  github: [
    ["deployments", "Repository and environment", ["repository", "public"]],
  ],
  vercel: [
    ["projects", "Team ID", ["teamId"]],
    [
      "deployments",
      "Team, project ID and environment",
      ["teamId", "projectId"],
    ],
  ],
  sentry: [["projects", "Organization and region", ["organization", "region"]]],
  stripe: [
    [
      "orders",
      "Send up to 10 order aliases to Stripe Search. Enter their times and amounts first",
      [],
    ],
  ],
};
const errors = {
  invalid_config: "Check the fields required for this lookup.",
  rate_limited: "Provider rate limit reached.",
  timeout: "Lookup timed out.",
  access_denied: "The provider denied read access.",
  not_configured: "Check the provider credentials in your terminal.",
  scope_mismatch: "Provider data did not match this selection.",
  busy: "Another read is in progress.",
};
function button(text) {
  const el = document.createElement("button");
  el.type = "button";
  el.textContent = text;
  return el;
}
export function mountDiscovery(form, entries, post, invalidate) {
  const field = (key) => form.elements.namedItem(key);
  const read = (key) => field(key).value.trim();
  for (const [role, provider] of entries) {
    if (role === "failures" || !Object.hasOwn(actions, provider)) continue;
    const prefix = role + "." + provider + ".";
    const coverage = field(prefix + "complete");
    const container = coverage.closest(".connection");
    for (const [what, hint, required] of actions[provider]) {
      const kind = provider + "-" + what;
      const lookup = button(
        what === "orders" ? "Find Stripe IDs" : "Find " + what,
      );
      const hintEl = document.createElement("small");
      hintEl.textContent = hint + " · One read on an authorized account";
      const line = document.createElement("div");
      line.className = "pair";
      line.append(lookup, hintEl);
      const note = document.createElement("small");
      note.setAttribute("role", "status");
      const results = document.createElement("div");
      container.append(line, note, results);
      function reset() {
        note.textContent = "";
        results.replaceChildren();
      }
      form.addEventListener("input", (event) => {
        const name = event.target.name;
        if (what === "deployments" && name === prefix + "deploymentIds") return;
        if (what === "orders" && name?.endsWith(".stripe")) return;
        reset();
      });
      form.querySelector("#orders")?.addEventListener("click", reset);
      form.querySelector("#add")?.addEventListener("click", reset);
      function request() {
        const data = { kind };
        for (const name of required) {
          const input = field(prefix + name);
          data[name] =
            input.type === "checkbox" ? input.checked : input.value.trim();
        }
        if (what === "deployments") data.environment = read("environment");
        if (what === "orders") {
          data.live = read("mode") === "live";
          data.orders = [...form.querySelectorAll('[name="row"]')].map(
            (input) => {
              const key = "order." + input.value + ".";
              return {
                alias: read(key + "alias"),
                amount: Number(read(key + "amount")),
                created: Date.parse(read(key + "created") + "Z") / 1000,
              };
            },
          );
        }
        return data;
      }
      function apply({ id, label }) {
        let target;
        if (what === "projects") {
          target = field(prefix + "projectId");
          if (provider === "vercel" && target.value !== id)
            field(prefix + "deploymentIds").value = "";
          target.value = id;
        } else if (what === "orders") {
          const row = [...form.querySelectorAll('[name="row"]')].find(
            (r) => read("order." + r.value + ".alias") === label,
          );
          if (!row) return reset();
          target = field("order." + row.value + ".stripe");
          target.value = id;
        } else {
          target = field(prefix + "deploymentIds");
          const ids = new Set(target.value.split(/[\s,]+/).filter(Boolean));
          ids.add(id);
          const cap = provider === "github" ? 6 : 8;
          if (ids.size > cap) {
            note.textContent = "Choose up to " + cap + " deployments.";
            return;
          }
          target.value = [...ids].join(", ");
        }
        coverage.checked = false;
        if (field("same")) field("same").checked = false;
        target.dispatchEvent(new Event("input", { bubbles: true }));
        if (what === "projects") target.focus();
        else
          note.textContent =
            "Selected " +
            id +
            ". Verify IDs, coverage and scope before running.";
      }
      lookup.onclick = async () => {
        invalidate();
        reset();
        form.inert = true;
        note.textContent = "Finding suggestions…";
        try {
          const { candidates } = await post(request());
          if (!form.isConnected) return;
          note.textContent =
            (candidates.length
              ? "Choose a suggestion. "
              : "No matching suggestions. ") +
            "First page only. Verify coverage separately or enter IDs manually.";
          for (const candidate of candidates) {
            const option = button(candidate.label + " · " + candidate.id);
            option.onclick = () => apply(candidate);
            option.style.maxWidth = "100%";
            option.style.whiteSpace = "normal";
            option.style.overflowWrap = "anywhere";
            results.append(option);
          }
        } catch (e) {
          note.textContent =
            (errors[e.message] ?? "Lookup unavailable.") +
            " You can enter IDs manually.";
        } finally {
          form.inert = false;
        }
      };
    }
  }
}
