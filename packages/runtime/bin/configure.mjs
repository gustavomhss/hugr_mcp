// Local setup only. No provider credential, transport or MCP server is opened.
import { access, constants, lstat, realpath, writeFile } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, sep } from "node:path";
import { createInterface } from "node:readline";
import { preflight } from "../providers/session.mjs";
import { providerFor } from "../providers/transport.mjs";
import { archive, packageName } from "./release.mjs";
import { diagnostics as catalogEntries, search, selectDiagnostic, SetupHint, stripeLive } from "./configure-search.mjs";
import { investigation } from "./configure-investigations.mjs";
import { guidance, hostRequirement, requirements, variables } from "./configure-guidance.mjs";

// Validate through the same selection and adapter contracts as --preflight.
// Supply only inert placeholders to the credential presence checks.
const blocked = () => { throw Error(); };
const offline = {
  env: Object.fromEntries(Object.values(variables).flat().map(key => [key, "configuration-only"])),
  run: blocked, fetchImpl: blocked,
};
const menu = `
  shop        First run with synthetic records, six investigations, no credentials
  search      Find a diagnostic by question (try Stripe refunds or slow checkout)
              You can also type an exact tool name or ID at the preset prompt.
  investigate Build a separate case (choose this first, then demo or api)
  demo        Synthetic local queue balance (cf_queue_balance), no credentials

Provider shortcuts (direct reads at launch, read-only access required)
  stripe      Refund status for one charge on the key's account
  supabase    Recovery point for a project
  pagerduty   Dependency paths between selected services
  vercel      Production retries for one project in the last hour
  sentry      Latency by route over a fixed time window
  cloudflare  Account-wide audit records over the last ten minutes
  aws         Lambda reservation headroom (reads regional inventory)

Advanced
  catalog     Choose a diagnostic by provider and supply inline JSON

Direct uses provider records. Hybrid also needs independent evidence.
Local uses your records without provider access. Only select authorized scopes.
`;

async function catalog(ask, print) {
  const provider = await ask("Provider (" + Object.keys(variables).join("/") + ")");
  const entries = catalogEntries().filter(s => providerFor(s.id) === provider);
  if (!entries.length) throw new SetupHint("Choose catalog again and enter one of the listed providers.");
  print(hostRequirement(provider));
  for (const [i, s] of entries.entries()) {
    print(`${i + 1}. ${s.name}  ${s.id}\n   ${guidance(s)}\n`);
  }
  const choice = await ask("Tool number, name or ID");
  const entry = entries.find((s, i) => choice === String(i + 1) || choice === s.id || choice === (s.name));
  if (!entry) throw new SetupHint("Choose catalog again and use a listed number, tool name or ID.");
  print("Inline configuration schema (use manual configuration for external files or history)\n"
    + JSON.stringify({ options: entry.options, connection: entry.connection }, null, 2) + "\n");
  const options = JSON.parse(await ask("Options JSON (one line)"));
  const connection = JSON.parse(await ask("Connection JSON (scope only) [{}]", "{}"));
  return { id: entry.id, options, connection };
}

async function preset(key, ask, print) {
  if (Object.hasOwn(variables, key)) {
    print("Use only authorized resources. At launch, set " + requirements(key)
      + " in the host environment. Never enter credentials here.\n");
  }
  switch (key) {
    case "demo": {
      const queue = "demo", window = { start: 1699999940, end: 1700000000 };
      return { id: "cloudflare/platform_incident_triage", options: { queue, window, target: 100,
        ledger: { queue, window, opening: 0, arrivals: 120, completions: 60, discarded: 0, closing: 60 } } };
    }
    case "stripe": {
      const id = await ask("Charge ID (ch_… or py_…)");
      return { id: "stripe/ops_charge_refund_resolver", options: { mode: "refunds_only", id, live: await stripeLive(ask) } };
    }
    case "supabase":
      return { id: "supabase/pitr_restore_readiness", options: { ref: await ask("Project reference (20 lowercase letters)") } };
    case "pagerduty": {
      const region = await ask("Region (us/eu)");
      const services = (await ask("Authorized technical service IDs (up to 12, comma separated)")).split(",").map(s => s.trim());
      const focus = [await ask("Focus service ID from that list")];
      return { id: "pagerduty/service_topology_snapshot", options: { services, focus }, connection: { region } };
    }
    case "vercel":
      return { id: "vercel/deployment_failure_triage", options: {
        teamId: await ask("Team ID (team_…)"), projectId: await ask("Project ID (prj_…)"),
        project: await ask("Project alias [app]", "app"), lookbackSeconds: 3600,
      } };
    case "sentry":
      return { id: "sentry/latency_spike_investigation", connection: { region: await ask("Region (global/us/de)") },
        options: { organization: await ask("Organization slug"), projectId: await ask("Numeric project ID"),
          environment: await ask("Environment"), service: await ask("Service alias [api]", "api"),
          start: Number(await ask("Start (Unix seconds)")), end: Number(await ask("End (Unix seconds, within 14 days)")),
          split: "midpoint", routes: "observed", upperMs: "observed" } };
    case "cloudflare":
      return { id: "cloudflare/account_security_investigation", options: {
        accountId: await ask("Account ID (32 hex digits)"), account: await ask("Account alias [main]", "main"),
        lastSeconds: 600, history: "unavailable",
      } };
    case "aws":
      return { id: "aws-lambda/concurrency_capacity_planner",
        connection: { accountId: await ask("AWS account ID (12 digits)"), region: await ask("Region (e.g. us-east-1)") },
        options: { scopeAlias: await ask("Scope alias [region]", "region"),
          regionalTarget: { name: await ask("Target function name") } } };
    case "search": return search(ask, print);
    case "catalog": return catalog(ask, print);
    default: {
      const entry = catalogEntries().find(s => s.id === key || s.name === key);
      if (entry) {
        print(entry.question + "\n" + guidance(entry) + "\n");
        return selectDiagnostic(entry, ask, print);
      }
      throw new SetupHint("Invalid preset. Type search to find a question, demo for a local example or help for the menu.");
    }
  }
}

const occupied = "The selection file already exists. Choose another path.\n";
const inaccessible = "Could not create the selection file. Check the parent directory and permissions.\n";

// A checkout also contains bin/hugr-mcp.mjs, but that launches the offline registry.
// Reuse only the matching source launcher or the executable paired with the running bundle.
export async function clientCommand(launch, path, bundle = import.meta.filename, entry = process.argv[1]) {
  if (entry && bundle.endsWith(sep + join("bin", "configure.mjs"))) {
    const source = join(dirname(bundle), "local-decisions.mjs");
    if (await realpath(entry).catch(() => null) === source)
      return { command: process.execPath, args: [source, launch, path] };
  }
  if (bundle.endsWith(sep + join("lib", "local-decisions.mjs")) && entry) {
    const launcher = await realpath(entry).catch(() => null);
    const temporary = file => file.split(sep).some(part => ["_npx", "dlx"].includes(part));
    if (launcher === join(dirname(bundle), "..", "bin", packageName + ".mjs")
        && !temporary(launcher) && !temporary(process.execPath)) {
      return { command: process.execPath, args: [launcher, launch, path] };
    }
  }
  return { command: "npx", args: ["--yes", "--ignore-scripts", "--package=" + archive, packageName, launch, path] };
}

function duplicateHint(id, path) {
  const refund = id === "stripe/ops_charge_refund_resolver";
  const example = refund ? "charge-2.json" : "selection-2.json";
  const next = basename(path) === example ? "another.json" : example;
  return "That diagnostic is already selected. Only the first scope will be saved. Each file allows up to 38 distinct diagnostic IDs.\n"
    + "Save this selection, then run setup with a new private path, for example --init /absolute/private/" + next + ".\n"
    + (refund ? "For a second charge, choose search, type Stripe refunds and select stripe_refund_reconciliation. Enter the other charge ID, mode and authorized account.\n" : "")
    + "To use both, add the second client entry under a different server name such as hugr-2 and reconnect.\n";
}

export async function configure(path, { input = process.stdin, output = process.stdout, diagnostics = process.stderr } = {}) {
  const print = text => diagnostics.write(text);
  if (!isAbsolute(path) || path.endsWith(sep) || /[\x00-\x1f]/.test(path)) {
    print("Use --init with an absolute file path in a trusted directory.\n");
    return false;
  }
  // Catch occupied paths (including dangling symlinks) before consuming stdin.
  // The exclusive write below still guards against a race during setup.
  try {
    const existing = await lstat(path).catch(err => {
      if (err.code !== "ENOENT") throw err;
    });
    if (existing) {
      print(occupied);
      return false;
    }
    await access(dirname(path), constants.W_OK | constants.X_OK);
  } catch {
    print(inaccessible);
    return false;
  }
  const rl = createInterface({ input, terminal: false, crlfDelay: Infinity });
  const lines = rl[Symbol.asyncIterator]();
  const cancelled = Error();
  async function ask(label, fallback) {
    print(label + "> ");
    const { value, done } = await lines.next();
    if (done) throw cancelled;
    if (!value.trim() && fallback === undefined) throw new SetupHint("A required answer was empty. Start this choice again.");
    return value.trim() || fallback;
  }
  let launch = "--providers";
  let selection = { version: 1, bindScope: true, sources: [] };
  let providers = new Set();
  try {
    print("Use only authorized resources. Never enter credentials. Setup makes no provider requests.\n"
      + "Type a preset name below. At the preset prompt, type help to repeat this menu.\n" + menu);
    while (selection.sources.length < 38) {
      const next = providers.size ? "Add another preset or press Enter to save authorized startup reads"
        : "Add another preset or press Enter to save";
      const key = (await ask(selection.sources.length ? next : "Preset", "")).toLowerCase();
      if (!key && selection.sources.length) break;
      if (key === "help") {
        print(menu);
        continue;
      }
      try {
        if (key === "investigate" || key === "shop") {
          if (selection.sources.length) {
            print("Start a separate --init for investigations. Your diagnostic selection is unchanged.\n");
            continue;
          }
          ({ selection, providers } = await investigation(ask, print, offline, key === "shop"));
          launch = "--investigate";
          break;
        }
        const source = await preset(key, ask, print);
        if (selection.sources.some(s => s.id === source.id)) {
          print(duplicateHint(source.id, path));
          continue;
        }
        const { sources: [status] } = await preflight({ ...selection, sources: [source] }, offline);
        const { name } = catalogEntries().find(entry => entry.id === source.id);
        if (status.kind !== "local") providers.add(providerFor(source.id));
        selection.sources.push(source);
        const access = status.kind === "local" ? "Local inputs only." : "Reads provider data at launch.";
        print("Added " + name + " (" + source.id + "). " + access
          + (status.kind === "hybrid" ? " Requires independent evidence." : "") + "\n");
      } catch (err) {
        if (err === cancelled) throw err;
        if (err instanceof SetupHint) print(err.message + "\n");
        else if (key === "investigate") print("Check the case window, aliases and provider scope.\n");
        else if (err?.code === "history_required") print("This mode needs private history. Use manual setup or choose a different mode.\n");
        else if (key === "catalog" && err instanceof SyntaxError) print("Choose catalog again. Supply each JSON object on one line with double-quoted keys.\n");
        else print("Invalid preset, options or scope. Choose a preset again or use catalog for the schema.\n");
        if (key === "investigate" || key === "shop") {
          print("No case saved. Run --init again to start a new case.\n");
          return false;
        }
      }
    }
    const bytes = JSON.stringify(selection, null, 2) + "\n";
    if (Buffer.byteLength(bytes) > 1024 * 1024) {
      print("Selection exceeds 1 MiB. Split it into smaller files.\n");
      return false;
    }
    await writeFile(path, bytes, { flag: "wx", mode: 0o600 });
  } catch (err) {
    print(err === cancelled ? "Setup cancelled.\n" : err.code === "EEXIST" ? occupied : inaccessible);
    return false;
  } finally {
    rl.close();
  }
  if (providers.size) {
    print("Set read-only credentials through the MCP host environment before launch. Provider charges may apply.\n"
      + [...providers].flatMap(provider => variables[provider]).join(", ") + "\n");
    if (providers.has("aws")) print("Use AWS CLI v2 and include AWS_SESSION_TOKEN for temporary credentials.\n");
  }
  const check = launch === "--investigate" ? "--investigation-plan" : "--preflight";
  print("Saved. Review the file with " + check + " and its absolute path. This does not test provider access.\n"
    + "Merge the hugr entry into your MCP client configuration and reconnect.\n");
  const hugr = await clientCommand(launch, path);
  print(hugr.command === "npx"
    ? "This client uses npx and may download the pinned release. For offline setup, rerun --init with the installed or extracted launcher and a new path.\n"
    : "This client uses the local Node executable and launcher. Keep both at the printed paths.\n");
  if (launch === "--investigate") {
    const name = selection.questions?.[0] ?? "investigate_latency_spike";
    print('Ask your agent to call ' + name + ' with {"detail":"evidence"}. '
      + (name === "investigate_latency_spike" ? "Did a shift in traffic explain the slowdown?" : "What evidence is missing?") + "\n");
  } else {
    const first = selection.sources[0];
    const entry = catalogEntries().find(s => s.id === first.id);
    const empty = entry.kind || first.options.mode === "refunds_only";
    print("Ask your agent to call " + entry.name + (empty ? " with {}." : " using the arguments shown in tools/list.")
      + " " + entry.question.split(/(?<=[?.]) /)[0] + "\n");
  }
  output.write(JSON.stringify({ mcpServers: { hugr } }, null, 2) + "\n");
  return true;
}
