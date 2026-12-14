// Browser-only conveniences. The path is included solely in a copied command.
export function add(parent, tag, content, cls) {
  const el = document.createElement(tag);
  if (content) el.textContent = content;
  if (cls) el.className = cls;
  parent.append(el);
  return el;
}

export function agentCard(item, i, saved, local) {
  const { plan, title, description, id } = item;
  const providers = [
    ...new Set(plan.steps.map((step) => step.id.split("/")[0])),
  ];
  const card = document.createElement("article");
  const top = add(card, "div", "", "line");
  add(
    top,
    "small",
    saved
      ? "Saved · Agent"
      : plan.steps.length > 2
        ? "Multi-source"
        : "Agent query",
    "kind",
  );
  add(top, "small", plan.steps.length + " sources");
  add(card, "h2", saved ? id.replaceAll("_", " ") : title);
  add(card, "p", description);
  add(card, "small", providers.join("  ·  "), "providerLine");
  function action(parent, label, key, primary = false) {
    const button = add(parent, "button", label, primary ? "primary" : "");
    button.dataset[key] = i;
  }
  if (local && saved) action(card, "Copy MCP config", "config", true);
  const line = add(card, "div", "", "line");
  action(line, "Open in Studio →", "open");
  if (saved) action(line, "Remove", "remove");
  else action(line, "Copy request", "request");
  return card;
}

export function configureComposition(base, copy) {
  const body = document.getElementById("body");
  body.replaceChildren();
  document.getElementById("modalTitle").textContent = "Use this query in MCP";
  add(
    body,
    "p",
    "Enter the absolute path to your authorized selection. Studio only formats the command. The MCP client reads the selection when it connects.",
  );
  const label = add(body, "label", "Local selection file");
  const path = add(label, "input");
  path.id = "hostPath";
  path.autocomplete = "off";
  path.maxLength = 1024;
  path.placeholder = "/absolute/path/to/selection.json";
  const snippet = add(body, "textarea");
  snippet.id = "snippet";
  snippet.readOnly = true;
  snippet.setAttribute("aria-label", "MCP configuration");
  snippet.hidden = true;
  add(
    body,
    "p",
    "Review the selected sources before connecting. Provider reads may incur charges.",
  );
  const submit = document.getElementById("submit");
  submit.textContent = "Copy MCP config";
  const error = document.getElementById("error");
  error.textContent = "";
  path.oninput = () => {
    const value = path.value.trim();
    const ready = /^\/[^\u0000-\u001f]+$/.test(value);
    error.textContent =
      value && !ready ? "Enter a full path starting with /." : "";
    snippet.hidden = !ready;
    snippet.value = "";
    submit.textContent = "Copy MCP config";
    if (ready) {
      const result = structuredClone(base);
      Object.values(result.mcpServers)[0].args.push(value);
      snippet.value = JSON.stringify(result, null, 2);
    }
  };
  path.focus();
  return () => {
    if (snippet.hidden) {
      error.textContent = "Enter an absolute path first.";
      path.focus();
      return;
    }
    return copy();
  };
}
