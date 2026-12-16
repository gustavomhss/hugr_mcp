import { z } from "zod";
import * as pool from "@hugr/supabase/decision/connection_pool_diagnostics";
import example from "../examples/investigation.json" with { type: "json" };
import { identifiers as id } from "../providers/investigation-signals.mjs";
import { investigationPlan } from "../providers/investigations.mjs";
import { collectors as pagerduty } from "../providers/pagerduty.mjs";
import { collectors as sentry } from "../providers/sentry.mjs";
import { preflight } from "../providers/session.mjs";
import { tasks } from "../providers/tasks/index.mjs";
import { connectionSchema, providerFor } from "../providers/transport.mjs";
import { projectScope, SetupHint, stripeLive } from "./configure-search.mjs";

// Validate a single answer against the collector's own schema. Never print user input or parser errors.
function fields(ask, print) {
  return async (label, schema) => {
    for (;;) {
      const value = await ask(label, "");
      if (schema.safeParse(value).success) return value;
      print("Invalid " + label + ". Try again.\n");
    }
  };
}

const aws = async field => ({
  accountId: await field("AWS account ID (12 digits)", connectionSchema("aws").shape.accountId),
  region: await field("AWS region (e.g. us-east-1)", connectionSchema("aws").shape.region),
});

async function billing(topic, ask, field) {
  if (topic === "revenue") return { stripe: {
    customer: await ask("Stripe customer ID for gross captures (cus_…)"),
    live: await stripeLive(ask), currency: await ask("Three-letter currency (lowercase)"),
  } };
  const selected = (await ask("Billing providers (aws,vercel,supabase, comma separated). Supabase shows current add-on prices only"))
    .split(",").map(s => s.trim());
  const result = {};
  for (const name of selected) {
    if (Object.hasOwn(result, name)) throw Error();
    if (name === "aws") {
      const scope = await aws(field);
      if (await ask("Accept Cost Explorer charges for this account and region? (yes/no) [no]", "no") !== "yes")
        throw new SetupHint("Cost Explorer charges were not accepted. Omit aws to use other billing sources.");
      result.aws = { ...scope, acceptCostExplorerCharges: true };
    } else if (name === "vercel") {
      result.vercel = { teamId: await ask("Team ID for team-wide Vercel billing (team_…)") };
    } else if (name === "supabase") {
      result.supabase = { ref: await ask("Project reference (20 lowercase letters)") };
    } else throw Error();
  }
  return result;
}

// Only these two inline shapes may extend a guided case. In particular, no
// connections, files, evidence selectors or remote collection modes are accepted.
const poolSource = z.strictObject({ id: z.literal(id.pool), data: pool.source, query: pool.input });
const monitorSource = z.strictObject({ id: z.literal(id.interruptions), options: tasks.get(id.interruptions).config });

async function latencyContext(c, ask, print) {
  async function add(label, schema, matches) {
    for (;;) {
      const raw = await ask(label + " (one JSON line, Enter to skip)", "");
      if (!raw) return;
      let parsed;
      try { parsed = JSON.parse(raw); }
      catch {
        print("Invalid JSON. Enter one source object on one line.\n");
        continue;
      }
      const source = schema.safeParse(parsed);
      if (source.success && matches(source.data)) {
        c.sources.push(source.data);
        return;
      }
      print("Invalid inline source. Check the fields, aliases and time bounds. Try again.\n");
    }
  }
  print("Enter your own observations as source objects. See the format in a saved demo case. No files or credentials.\n"
    + "Match the pool project and include only readings from the selected 1–10 minutes within the case.\n");
  await add(id.pool + " {id,data,query}", poolSource, ({ data, query }) => {
    const end = query.start + query.minutes * 60;
    return data.project === query.project && query.start >= c.start && end <= c.end
      && [...data.utilization.rows, ...data.queues.rows].every(r => r.minute >= query.start && r.minute < end);
  });
  print("Match the monitor and use the exact case window with observations inside it.\n");
  await add(id.interruptions + " {id,options}", monitorSource, ({ options: { monitor, window, observations } }) => {
    if (monitor !== observations.monitor || window.start !== c.start || window.end !== c.end) return false;
    const spans = observations.buckets
      ? observations.buckets.map(r => ({ start: r.at, end: r.at + r.seconds })).sort((a, b) => a.start - b.start)
      : [...observations.coverage, ...observations.interruptions];
    return spans.every(({ start, end }, i) => c.start <= start && start < end && end <= c.end
      && (!observations.buckets || !i || spans[i - 1].end <= start));
  });
}

function checkIncidentEnd(end) {
  if (end <= Math.floor(Date.now() / 1000)) throw new SetupHint(
    "PagerDuty observes current impacts at launch. Choose an exclusive end after launch, or use local historical records for a closed case.");
}

async function apiCase(topic, question, ask, print, includeContext) {
  const field = fields(ask, print);
  const alias = z.string().regex(/^[a-zA-Z0-9_.-]{1,64}$/);
  const latency = topic === "latency" ? sentry[id.latency].config.in.shape : null;
  const service = await field("Service alias", latency?.service ?? alias);
  const environment = await field("Environment (e.g. test, production)", latency?.environment ?? alias);
  const money = topic === "cost" || topic === "revenue";
  if (money) print("Billing compares the preceding equal period. Choose closed dates. AWS and Vercel require UTC midnights, up to 182 days.\n");
  if (topic === "deployment") print("Center the interval on the deployment, up to 12 hours each side. Vercel reads from start through collection.\n");
  if (topic === "latency") print("Choose 2–48 complete minutes (even count) within the last 14 days. Use minute boundaries.\n");
  if (topic === "payment") print("Include PaymentIntent creation through the upcoming collection. Set case end after expected launch.\n");
  if (topic === "incident") print("PagerDuty reports current impacts at launch only. Choose an exclusive end after expected launch. "
    + "Sentry ends at setup. Use local records for historical impact or recovery.\n");
  const start = Number(await ask("Start (Unix seconds)")), end = Number(await ask("End (Unix seconds)"));
  const c = { version: 1, service, environment, start, end, questions: [question.name] };
  const now = Math.floor(Date.now() / 1000);
  const current = topic === "payment" || topic === "incident";
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || start >= end || start >= now
    || end > 253402300799 || (!current && end > now))
    throw new SetupHint(current
      ? "Use Unix seconds with a start in the past and an end after launch."
      : "Use Unix seconds for a closed window with the start before the end.");
  if (topic === "incident") checkIncidentEnd(end);
  if (topic === "payment" && end <= now) throw new SetupHint("Use an end after launch.");
  if (current && now - start > 14 * 86400)
    throw new SetupHint("Choose a Sentry issue start within the last 14 days.");
  if (topic === "latency") {
    const periods = (end - start) / 60;
    if (periods % 2 || periods > 48 || start % 60 || start < now - 14 * 86400)
      throw new SetupHint("Align both times to whole minutes. Choose 2–48 minutes in even steps within the last 14 days.");
  }
  if (money) return { ...c, billing: await billing(topic, ask, field) };
  if (topic === "deployment") {
    c.target = await ask("Deployment target (API supports production only, use a local export for preview)");
    if (c.target !== "production") throw Error();
    c.sources = [
      { id: id.errors, connection: await aws(field), options: {
        scopeAlias: "region", service, logGroupName: await ask("CloudWatch log group"),
        changeAt: (start + end) / 2, secondsPerWindow: (end - start) / 2,
      } },
      { id: id.deployment, options: { ...await projectScope(ask), project: service, from: start } },
    ];
    return c;
  }
  const connection = { region: await field("Sentry region (global/us/de)", connectionSchema("sentry").shape.region) };
  const schema = latency ?? tasks.get(id.event).config.shape;
  const project = {
    organization: await field("Sentry organization slug (lowercase letters, digits and hyphens)", schema.organization),
    projectId: await field("Sentry project ID (1–20 digits, no leading zero)", schema.projectId),
  };
  if (topic === "latency") {
    const periods = (end - start) / 60;
    const scope = await aws(field);
    const shape = tasks.get(id.metric).config.shape.metric.shape;
    const metric = { Namespace: await field("CloudWatch namespace", shape.Namespace),
      MetricName: await field("Millisecond metric name", shape.MetricName), Dimensions: [] };
    const dimension = shape.Dimensions.element.shape;
    while (metric.Dimensions.length < 16) {
      const Name = await field("Dimension name (unique, Enter to finish)",
        dimension.Name.refine(v => !metric.Dimensions.some(d => d.Name === v)).or(z.literal("")));
      if (!Name) break;
      metric.Dimensions.push({ Name, Value: await field("Exact dimension value", dimension.Value) });
    }
    c.sources = [
      { id: id.latency, connection, options: { ...project, service, environment, start, end,
        routes: "observed", upperMs: "observed", split: "midpoint" } },
      { id: id.metric, connection: scope, options: { source: "aws", metric, start, period: 60, periods } },
    ];
    if (includeContext) await latencyContext(c, ask, print);
  } else {
    print("Sentry events may span environments. Timestamp tolerance is 5 seconds.\n");
    const issueId = await field("Sentry issue ID (1–20 digits, no leading zero)", schema.issueId);
    const event = { id: id.event, connection, options: { ...project, issueId, start, end: now, toleranceSeconds: 5 } };
    const primary = topic === "payment"
      ? { id: id.payments, options: { paymentIntent: await ask("Stripe PaymentIntent ID (pi_…)"), live: await stripeLive(ask) } }
      : { id: id.impacts, connection: { region: await field("PagerDuty region (us/eu)", connectionSchema("pagerduty").shape.region) }, options: {
        mode: "current_impacts", incidentId: "case1", incident: await field("Incident ID (authorizes its service lookup and current impacts)",
          pagerduty[id.impacts].config.shape.incident),
        serviceId: { fromIncident: true },
      } };
    c.sources = [primary, event];
  }
  return c;
}

const scope = {
  revenue: "Stripe customer, mode and currency for gross captures",
  cost: "AWS account and region (Cost Explorer charges), Vercel team or Supabase project prices",
  deployment: "CloudWatch log group and Vercel production project",
  latency: "Sentry project and CloudWatch metric with exact dimensions",
  incident: "PagerDuty incident, service and current impacts plus a Sentry issue",
  payment: "Stripe PaymentIntent and Sentry issue",
};

export async function investigation(ask, print, offline, shop = false) {
  const mode = shop ? "demo" : await ask("Investigation data (demo/api)");
  if (!["demo", "api"].includes(mode)) throw new SetupHint("Choose demo for synthetic records or api for your resources.");
  const { questions } = await investigationPlan(example);
  if (!shop) for (const q of questions) {
    const topic = q.name.split("_")[1];
    print(topic + "  " + q.question + "\n" + (mode === "api" ? "  Direct reads for " + scope[topic] + ".\n" : ""));
  }
  if (mode === "api") print("latency reads Sentry and CloudWatch only. It omits the demo's Supabase queue and Cloudflare monitor overlaps.\n"
    + "Choose latency+context to add either or both as inline local observations, without extra API reads.\n");
  const choice = shop ? "all" : await ask(mode === "demo" ? "Question or all [all]" : "One question (first word or latency+context)", mode === "demo" ? "all" : undefined);
  const includeContext = mode === "api" && choice === "latency+context";
  const topic = includeContext ? "latency" : choice;
  const question = questions.find(q => q.name.split("_")[1] === topic);
  if (!question && !(mode === "demo" && topic === "all"))
    throw new SetupHint("Enter the first word of one listed question. Only demo accepts all.");
  let selection;
  const providers = new Set();
  const local = new Set();
  if (mode === "demo") {
    selection = structuredClone(example);
    if (topic !== "all") {
      selection.questions = [question.name];
      selection.sources = selection.sources.filter(s => question.sources.includes(s.id));
      selection.finance.statements = selection.finance.statements.filter(s => question.sources.includes(s.provider + "/statement"));
      if (!selection.finance.statements.length) delete selection.finance;
    }
  } else {
    selection = await apiCase(topic, question, ask, print, includeContext);
    if (selection.sources) {
      const sources = selection.sources.filter(s => !s.data);
      const checked = await preflight({ version: 1, bindScope: true, sources }, offline);
      for (const s of checked.sources) {
        if (s.kind === "local") local.add(s.id);
        else providers.add(providerFor(s.id));
      }
      for (const s of selection.sources) if (s.data) local.add(s.id);
    }
    for (const name of Object.keys(selection.billing ?? {})) providers.add(name);
  }
  const plan = await investigationPlan(selection);
  if (mode === "demo" && plan.collection.length) {
    // The synthetic monitor uses a local-only collector with inline observations.
    const sources = selection.sources.filter(s => !s.data);
    const checked = await preflight({ version: 1, bindScope: true, sources }, offline);
    if (checked.sources.length !== plan.collection.length || checked.sources.some(s => s.kind !== "local")) throw Error();
  }
  print("Questions: " + plan.questions.map(q => q.name).join(", ") + "\n");
  if (mode === "api") {
    if (topic === "incident") print("PagerDuty observation at launch must precede " + selection.end
      + " (exclusive Unix end). Sentry issue window ends at " + selection.sources.find(s => s.id === id.event).options.end + ".\n");
    if (local.size) print("Inline local observations: " + [...local].join(", ") + ". No provider reads for these sources.\n");
    if (topic === "latency" && plan.questions[0].missing.length) print("Missing context: " + plan.questions[0].missing.join(", ") + ".\n");
    print("Startup reads: " + plan.collection.filter(s => !local.has(s)).join(", ") + ". Provider charges may apply.\n");
    if (await ask("Authorize these reads at launch and save? (yes/no) [no]", "no") !== "yes")
      throw new SetupHint("Startup reads were not authorized.");
    if (topic === "incident") checkIncidentEnd(selection.end);
  }
  return { selection, providers };
}
