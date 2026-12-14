// Each explicit host action reads one bounded page. Suggestions are never
// coverage attestations and never alter or execute a saved question.
import { z } from "zod";
import { prepareConnection } from "../providers/transport.mjs";
import { need } from "../providers/candidates/01-data/composer.mjs";
import { createIO } from "../providers/candidates/02-delivery/transport.mjs";

const teamId = z.string().regex(/^team_[A-Za-z0-9]{1,80}$/);
const projectId = z.string().regex(/^prj_[A-Za-z0-9]{1,80}$/);
const environment = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_./:-]{0,95}$/);
const order = z.strictObject({
  alias: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,95}$/),
  amount: z.int().positive(),
  created: z.int().positive().max(4102444799),
});
const request = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("github-deployments"),
    repository: z
      .string()
      .regex(/^[a-zA-Z0-9-]{1,39}\/[a-zA-Z0-9_][a-zA-Z0-9_.-]{0,99}$/),
    public: z.boolean(),
    environment,
  }),
  z.strictObject({ kind: z.literal("vercel-projects"), teamId }),
  z.strictObject({
    kind: z.literal("vercel-deployments"),
    teamId,
    projectId,
    environment,
  }),
  z.strictObject({
    kind: z.literal("sentry-projects"),
    region: z.enum(["global", "us", "de"]),
    organization: z.string().regex(/^[a-z0-9][a-z0-9-]{0,62}$/),
  }),
  z.strictObject({
    kind: z.literal("stripe-orders"),
    live: z.boolean(),
    orders: z
      .array(order)
      .min(1)
      .max(10)
      .refine((xs) => new Set(xs.map((o) => o.alias)).size === xs.length),
  }),
]);
const valid = (ok) => need(ok, "invalid_response");
const scope = (ok) => need(ok, "scope_mismatch");
function page(rows, max, project) {
  valid(Array.isArray(rows) && rows.length <= max);
  const candidates = rows.map(project).filter(Boolean);
  valid(new Set(candidates.map((c) => c.id)).size === candidates.length);
  return { candidates: candidates.slice(0, 20), coverage: "suggestions_only" };
}
function numericId(value) {
  valid(
    (Number.isSafeInteger(value) && value > 0) ||
      (typeof value === "string" && /^[1-9]\d{0,19}$/.test(value)),
  );
  return String(value);
}
function project(id, label) {
  valid(typeof label === "string" && /^[a-zA-Z0-9_.-]{1,128}$/.test(label));
  return { id, label };
}
function when(ms) {
  valid(Number.isSafeInteger(ms) && ms > 0 && ms < 4102444800000);
  return new Date(ms).toISOString().slice(0, 19).replace("T", " ") + " UTC";
}
export async function discover(raw, deps = {}) {
  const parsed = request.safeParse(raw);
  need(parsed.success, "invalid_config");
  const x = parsed.data;
  const now = Math.floor(Date.now() / 1000);
  const signal = AbortSignal.timeout(10000);
  if (x.kind === "github-deployments") {
    const io = createIO(
      "github",
      {
        signal,
        publicGitHub: x.public,
        token: x.public ? undefined : (deps.env ?? process.env).GITHUB_TOKEN,
      },
      { fetchImpl: deps.fetchImpl, now },
    );
    const { body } = await io.listDeployments(x.repository, x.environment);
    return page(body, 20, (row) => {
      scope(
        row?.environment === x.environment &&
          typeof row.repository_url === "string" &&
          row.repository_url.toLowerCase() ===
            "https://api.github.com/repos/" + x.repository.toLowerCase(),
      );
      valid(z.iso.datetime({ offset: true }).safeParse(row.created_at).success);
      return { id: numericId(row.id), label: when(Date.parse(row.created_at)) };
    });
  }
  const provider = x.kind.split("-")[0];
  const config = provider === "sentry" ? { region: x.region } : {};
  const io = await prepareConnection(
    provider + "/discovery",
    config,
    deps,
  )(now, signal);
  if (x.kind === "sentry-projects") {
    const { body } = await io.get(
      "/api/0/organizations/" + x.organization + "/projects/",
    );
    return page(body, 100, (row) => {
      if (row?.organization != null)
        scope(row.organization.slug === x.organization);
      return project(numericId(row?.id), row.slug);
    });
  }
  if (x.kind === "vercel-projects") {
    const { body } = await io.get("/v10/projects", {
      teamId: x.teamId,
      limit: "20",
    });
    return page(body?.projects, 20, (row) => {
      scope(row?.accountId === x.teamId);
      valid(projectId.safeParse(row.id).success);
      return project(row.id, row.name);
    });
  }
  if (x.kind === "vercel-deployments") {
    const { body } = await io.get("/v7/deployments", {
      teamId: x.teamId,
      projectId: x.projectId,
      target: x.environment,
      limit: "20",
    });
    return page(body?.deployments, 20, (row) => {
      scope(
        row?.target === x.environment &&
          (row.projectId === undefined || row.projectId === x.projectId) &&
          (row.ownerId === undefined || row.ownerId === x.teamId),
      );
      valid(
        typeof row.uid === "string" && /^dpl_[a-zA-Z0-9]{1,80}$/.test(row.uid),
      );
      const ms =
        typeof row.created === "string" && /^\d{13}$/.test(row.created)
          ? Number(row.created)
          : row.created;
      return { id: row.uid, label: when(ms) };
    });
  }
  // Only selected aliases can enter Search. The operator independently
  // supplies order time and face value. Never derive the ledger from charges.
  const { body } = await io.get("/v1/charges/search", {
    query: x.orders
      .map((o) => "metadata['order_alias']:'" + o.alias + "'")
      .join(" OR "),
    limit: "20",
  });
  valid(body?.object === "search_result" && typeof body.has_more === "boolean");
  return page(body.data, 20, (row) => {
    const selected = x.orders.find(
      (o) => o.alias === row?.metadata?.order_alias,
    );
    scope(selected && row.livemode === x.live);
    valid(
      row.object === "charge" &&
        typeof row.id === "string" &&
        /^ch_[a-zA-Z0-9]{1,93}$/.test(row.id),
    );
    if (
      row.created !== selected.created ||
      row.currency !== "brl" ||
      row.amount !== selected.amount ||
      row.amount_captured !== selected.amount ||
      row.status !== "succeeded" ||
      row.amount_refunded !== 0 ||
      row.disputed !== false ||
      row.paid !== true ||
      row.captured !== true
    )
      return null;
    return { id: row.id, label: selected.alias };
  });
}
