import { compositionCatalog } from "../providers/composition/catalog.mjs";

function append(parent, tag, text, className) {
  const child = document.createElement(tag);
  if (text) child.textContent = text;
  if (className) child.className = className;
  parent.append(child);
  return child;
}

function copy(line, label, getText) {
  const button = append(line, "button", label);
  const fallback = append(line.parentNode, "pre");
  fallback.hidden = true;
  button.onclick = async () => {
    const text = getText();
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      button.textContent = "Copied";
    } catch {
      fallback.textContent = text;
      fallback.hidden = false;
    }
  };
}

let selection = "";
export function agentQueries(element, search) {
  element.onclick = null;
  element.replaceChildren();
  let input;
  if (HUGR_LOCAL) {
    const setup = append(element, "article");
    setup.style.gridColumn = "1 / -1";
    const label = append(setup, "label", "Private selection file for MCP configuration");
    input = append(label, "input");
    input.autocomplete = "off";
    input.placeholder = "/absolute/path/to/selection.json";
    input.maxLength = 1024;
    input.value = selection;
    input.oninput = () => {
      selection = input.value;
      input.setCustomValidity("");
    };
    append(setup, "p", "Use an existing selection with the required sources. Studio only formats the path. Your client needs hugr-mcp on PATH. The fixed server exposes one query.");
  }
  let count = 0;
  for (const item of compositionCatalog()) {
    const { id, question, scope, plan } = item;
    const ids = plan.steps.map((step) => step.id);
    if (![id, question, scope, ...ids].join(" ").toLowerCase().includes(search)) continue;
    count++;
    const card = append(element, "article");
    const providers = [...new Set(ids.map((key) => key.split("/")[0]))];
    append(card, "small", providers.join(" + ") + " · " + id);
    append(card, "h2", question);
    append(card, "p", scope);
    const details = append(card, "details");
    append(details, "summary", "Required sources and plan");
    for (const key of ids) append(details, "small", key);
    append(details, "p", "For agent composition, start hugr-mcp --compose with only the selection path. Send the template request or edit this plan for smart_query_validate and smart_query_run.");
    append(details, "pre", JSON.stringify({ plan }, null, 2));
    const line = append(card, "div", "", "line");
    line.style.flexWrap = "wrap";
    copy(line, "Copy request", () => JSON.stringify({ template: id }));
    if (HUGR_LOCAL) copy(line, "Copy MCP config", () => {
      const path = input.value.trim();
      if (!/^(?:\/|[a-zA-Z]:[\\/])[^\u0000-\u001f]+$/.test(path)) {
        input.setCustomValidity("Enter an absolute path to the selection first.");
        input.reportValidity();
        return;
      }
      input.setCustomValidity("");
      return JSON.stringify({ mcpServers: { [id]: { command: "hugr-mcp", args: ["--compose", path, id] } } }, null, 2);
    });
  }
  if (!count) append(element, "p", "No matching agent queries. Try another search.");
}
