import example from "../examples/investigation.json" with { type: "json" };
import { identifiers as id } from "../providers/investigation-signals.mjs";
import { investigationPlan } from "../providers/investigations.mjs";
import { preflight } from "../providers/session.mjs";
import { providerFor } from "../providers/transport.mjs";
import { projectScope, SetupHint, stripeLive } from "./configure-search.mjs";

const aws = async ask => ({
  accountId: await ask("AWS account ID (12 digits)"), region: await ask("AWS region"),
});

async function billing(topic, ask) {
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
      const scope = await aws(ask);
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

async function apiCase(topic, question, ask, print) {
  const service = await ask("Service alias"), environment = await ask("Environment (e.g. test, production)");
  const money = topic === "cost" || topic === "revenue";
  if (money) print("Billing compares the preceding equal period. Choose closed dates. AWS and Vercel require UTC midnights, up to 182 days.\n");
  if (topic === "deployment") print("Center the interval on the deployment, up to 12 hours each side. Vercel reads from start through collection.\n");
  if (topic === "latency") print("Choose 2–48 complete minutes (even count) within the last 14 days. Use minute boundaries.\n");
  if (topic === "payment") print("Include PaymentIntent creation through the upcoming collection. Set case end after expected launch.\n");
  const start = Number(await ask("Start (Unix seconds)")), end = Number(await ask("End (Unix seconds)"));
  const c = { version: 1, service, environment, start, end, questions: [question.name] };
  const now = Math.floor(Date.now() / 1000);
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start >= end || start >= now
    || (topic === "payment" ? end <= now : end > now))
    throw new SetupHint(topic === "payment"
      ? "Use Unix seconds with a start in the past and an end after launch."
      : "Use Unix seconds for a closed window with the start before the end.");
  if (topic === "latency") {
    const periods = (end - start) / 60;
    if (periods % 2 || periods > 48 || start % 60 || start < now - 14 * 86400)
      throw new SetupHint("Align both times to whole minutes. Choose 2–48 minutes in even steps within the last 14 days.");
  }
  if (money) return { ...c, billing: await billing(topic, ask) };
  if (topic === "deployment") {
    c.target = await ask("Deployment target (API supports production only, use a local export for preview)");
    if (c.target !== "production") throw Error();
    c.sources = [
      { id: id.errors, connection: await aws(ask), options: {
        scopeAlias: "region", service, logGroupName: await ask("CloudWatch log group"),
        changeAt: (start + end) / 2, secondsPerWindow: (end - start) / 2,
      } },
      { id: id.deployment, options: { ...await projectScope(ask), project: service, from: start } },
    ];
    return c;
  }
  const connection = { region: await ask("Sentry region (global/us/de)") };
  const project = { organization: await ask("Organization slug"), projectId: await ask("Numeric project ID") };
  if (topic === "latency") {
    const periods = (end - start) / 60;
    const scope = await aws(ask);
    const metric = { Namespace: await ask("CloudWatch namespace"), MetricName: await ask("Millisecond metric name"), Dimensions: [] };
    while (metric.Dimensions.length < 16) {
      const Name = await ask("Dimension name (Enter to finish)", "");
      if (!Name) break;
      metric.Dimensions.push({ Name, Value: await ask("Exact dimension value") });
    }
    c.sources = [
      { id: id.latency, connection, options: { ...project, service, environment, start, end,
        routes: "observed", upperMs: "observed", split: "midpoint" } },
      { id: id.metric, connection: scope, options: { source: "aws", metric, start, period: 60, periods } },
    ];
  } else {
    const issueId = await ask("Sentry issue ID (events may span environments, 5 second timestamp tolerance)");
    const event = { id: id.event, connection, options: { ...project, issueId, start, end: Math.min(end, now), toleranceSeconds: 5 } };
    const primary = topic === "payment"
      ? { id: id.payments, options: { paymentIntent: await ask("Stripe PaymentIntent ID (pi_…)"), live: await stripeLive(ask) } }
      : { id: id.impacts, connection: { region: await ask("PagerDuty region (us/eu)") }, options: {
        mode: "current_impacts", incidentId: "case1", incident: await ask("Incident ID (authorizes its service lookup and current impacts)"),
        serviceId: { fromIncident: true },
      } };
    c.sources = [primary, event];
  }
  return c;
}

export async function investigation(ask, print, offline) {
  const mode = await ask("Investigation data (demo/api)");
  if (!["demo", "api"].includes(mode)) throw new SetupHint("Choose demo for synthetic records or api for your resources.");
  const { questions } = await investigationPlan(example);
  for (const q of questions) print(q.name.split("_")[1] + "  " + q.question + "\n");
  const topic = await ask(mode === "demo" ? "Question or all [all]" : "One question (first word)", mode === "demo" ? "all" : undefined);
  const question = questions.find(q => q.name.split("_")[1] === topic);
  if (!question && !(mode === "demo" && topic === "all"))
    throw new SetupHint("Enter the first word of one listed question. Only demo accepts all.");
  let selection;
  const providers = new Set();
  if (mode === "demo") {
    selection = structuredClone(example);
    if (topic !== "all") {
      selection.questions = [question.name];
      selection.sources = selection.sources.filter(s => question.sources.includes(s.id));
      selection.finance.statements = selection.finance.statements.filter(s => question.sources.includes(s.provider + "/statement"));
      if (!selection.finance.statements.length) delete selection.finance;
    }
  } else {
    selection = await apiCase(topic, question, ask, print);
    if (selection.sources) {
      await preflight({ version: 1, bindScope: true, sources: selection.sources }, offline);
      for (const s of selection.sources) providers.add(providerFor(s.id));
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
    print("Startup reads: " + plan.collection.join(", ") + ". Provider charges may apply.\n");
    if (await ask("Authorize these reads at launch and save? (yes/no) [no]", "no") !== "yes")
      throw new SetupHint("Startup reads were not authorized.");
  }
  return { selection, providers };
}
