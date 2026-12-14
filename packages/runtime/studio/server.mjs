// This private loopback page can review, save and run scoped Studio recipes.
// No file reads from client paths, arbitrary endpoints or MCP network transport.
import { createServer } from "node:http";
import { randomBytes, createHash } from "node:crypto";
import { once } from "node:events";
import { resolve, basename } from "node:path";
import { discover } from "./discovery.mjs";
import {
  fingerprint,
  listProfiles,
  loadProfile,
  removeProfile,
  saveProfile,
} from "./profiles.mjs";
import { planRecipe, snapshot } from "../providers/recipes.mjs";
import { prepareLive } from "../providers/checkout-live.mjs";
import { prepareSources } from "../providers/recipe-sources.mjs";
import { readRecipe } from "./model.mjs";
import { parseUniqueJSON } from "../providers/candidates/01-data/json.mjs";
import { exact, need } from "../providers/candidates/01-data/composer.mjs";

const nonce = () => randomBytes(32).toString("hex");
const digest = (data) => createHash("sha256").update(data).digest("hex");
const known = new Set([
  "duplicate",
  "full",
  "storage",
  "invalid_id",
  "invalid_host",
  "invalid_config",
  "same_source",
  "scope_mismatch",
  "invalid_window",
  "window_mismatch",
  "not_configured",
  "invalid_response",
  "access_denied",
  "rate_limited",
  "not_found",
  "timeout",
  "busy",
  "read_limit",
  "incomplete_evidence",
  "review_required",
  "too_large",
]);

function mcpConfig(profile) {
  const id = profile.recipe.id;
  const launcher = resolve(process.argv[1]);
  const entry =
    basename(launcher) === "local.mjs"
      ? resolve(launcher, "../../bin/local-decisions.mjs")
      : launcher;
  return {
    mcpServers: {
      [id]: {
        command: process.execPath,
        args: [entry, "--query-serve", id, fingerprint(profile)],
      },
    },
  };
}

async function profiles(input, checkReview) {
  const { action } = input;
  if (action === "list") {
    exact(input, ["action"]);
    return { items: await listProfiles() };
  }
  if (action === "save") {
    exact(input, ["action", "recipe", "host"]);
    const profile = { recipe: input.recipe, host: input.host };
    if (profile.host !== null) checkReview(JSON.stringify(profile));
    await saveProfile(profile);
    return { config: mcpConfig(profile) };
  }
  exact(input, ["action", "id"]);
  if (action === "remove") {
    await removeProfile(input.id);
    return { removed: true };
  }
  need(action === "open" || action === "config", "invalid_config");
  const profile = await loadProfile(input.id);
  return action === "open"
    ? profile
    : { config: mcpConfig(profile), live: profile.host !== null };
}
async function read(req) {
  const chunks = [];
  let n = 0;
  for await (const chunk of req) {
    n += chunk.length;
    need(n <= 65536, "too_large");
    chunks.push(chunk);
  }
  return new TextDecoder("utf-8", { fatal: true }).decode(
    Buffer.concat(chunks),
  );
}

export async function startStudio(html, deps = {}) {
  const key = nonce();
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]
    .map(
      ([, code]) =>
        "'sha256-" +
        createHash("sha256")
          .update(code.replace(/\r\n?/g, "\n"))
          .digest("base64") +
        "'",
    )
    .join(" ");
  let review,
    running = false;
  const server = createServer(
    { requestTimeout: 10000, headersTimeout: 5000 },
    async (req, res) => {
      const send = (status, value) => {
        res.writeHead(status, {
          "Content-Type":
            typeof value === "string"
              ? "text/html; charset=utf-8"
              : "application/json",
          "Cache-Control": "no-store",
          "Referrer-Policy": "no-referrer",
          "X-Content-Type-Options": "nosniff",
          "Cross-Origin-Resource-Policy": "same-origin",
          "Content-Security-Policy": `default-src 'none'; script-src ${scripts || "'none'"}; style-src 'unsafe-inline'; img-src data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`,
        });
        res.end(typeof value === "string" ? value : JSON.stringify(value));
      };
      const denied = () => send(403, { error: "reconnect" });
      if (req.headers.host !== authority) return denied();
      if (req.method === "GET" && req.url === "/") return send(200, html);
      if (
        req.method !== "POST" ||
        !["/review", "/run", "/profiles", "/discover"].includes(req.url) ||
        req.headers.origin !== origin ||
        req.headers["content-type"] !== "application/json" ||
        req.headers["x-studio-key"] !== key
      )
        return denied();
      try {
        const body = await read(req);
        need(!running, "busy");
        const input = parseUniqueJSON(body);
        const checkReview = (content) => {
          const previous = review;
          review = undefined;
          need(
            previous &&
              previous.id === req.headers["x-studio-review"] &&
              previous.hash === digest(content) &&
              previous.expires > Date.now(),
            "review_required",
          );
        };
        if (req.url === "/profiles" || req.url === "/discover") {
          running = true;
          try {
            if (req.url === "/profiles")
              return send(200, await profiles(input, checkReview));
            review = undefined;
            return send(200, await discover(input, deps));
          } finally {
            running = false;
          }
        }
        if (req.url === "/run") checkReview(body);
        else review = undefined;
        exact(input, ["recipe", "host"]);
        const { recipe, host } = input;
        readRecipe(JSON.stringify(recipe));
        need(
          host?.asOf === "now" &&
            host.synthetic === false &&
            host.before &&
            host.after,
          "invalid_host",
        );
        const plan = planRecipe(recipe, host);
        need(plan.online, "invalid_host");
        if (req.url === "/review") {
          // Prepare connections without opening them. Keep only the fingerprint.
          if (recipe.version === 2) prepareLive(plan, deps);
          else prepareSources(plan.host, plan.sources, deps);
          review = {
            id: nonce(),
            hash: digest(body),
            expires: Date.now() + 300000,
          };
          return send(200, {
            id: review.id,
            requests: plan.summary.budgetUpperBound.requests,
          });
        }
        running = true;
        try {
          const tool = await snapshot(recipe, host, undefined, deps);
          const result = await tool.invoke({}, new AbortController().signal);
          need(!result.isError);
          return send(200, { findings: result.structuredContent.findings });
        } finally {
          running = false;
        }
      } catch (error) {
        const reason = [error?.code, error?.message].find((v) => known.has(v));
        send(400, { error: reason ?? "query_failed" });
      }
    },
  );
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const authority = "127.0.0.1:" + server.address().port;
  const origin = "http://" + authority;
  return { server, url: origin + "/#connect=" + key };
}

export async function launchStudio(html) {
  const { url } = await startStudio(html);
  console.log(
    "Open this private Studio link locally. Keep it private while the server is running.\n" +
      url +
      "\nStop with Ctrl+C.",
  );
}
