// Only the operator selects connections. No URL, credentials, headers or CLI flags from MCP.
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { z } from "zod";
import { supabaseQueries } from "./tasks/supabase-queries.mjs";

const exec = promisify(execFile);
const byteLimit = 2 * 1024 * 1024;
const token = z.string().regex(/^[!-~]{1,4096}$/);
const endpoints = {
  stripe: ["STRIPE_SECRET_KEY", "api.stripe.com"],
  pagerduty: ["PAGERDUTY_API_TOKEN", "api.pagerduty.com"],
  sentry: ["SENTRY_AUTH_TOKEN", "sentry.io"],
  supabase: ["SUPABASE_ACCESS_TOKEN", "api.supabase.com"],
  vercel: ["VERCEL_TOKEN", "api.vercel.com"],
  cloudflare: ["CLOUDFLARE_API_TOKEN", "api.cloudflare.com"],
};
const connections = {
  stripe: z.strictObject({ connectedAccount: z.string().regex(/^acct_[A-Za-z0-9]{1,90}$/).optional() }),
  pagerduty: z.strictObject({ region: z.enum(["us", "eu"]) }),
  sentry: z.strictObject({ region: z.enum(["global", "us", "de"]) }),
  aws: z.strictObject({
    accountId: z.string().regex(/^\d{12}$/),
    region: z.string().regex(/^(us|eu|ap|af|il|mx|ca|me|sa)-(north|south|east|west|central|northeast|northwest|southeast|southwest)-[1-9]$/),
  }),
};
const simple = z.strictObject({});
const reads = new Set([
  "sts/get-caller-identity", "cloudwatch/get-metric-statistics", "cloudwatch/describe-alarms",
  "cloudwatch/describe-alarm-history", "logs/filter-log-events", "lambda/get-account-settings",
  "ec2/describe-instances", "lambda/list-functions", "lambda/get-function-concurrency", "rds/describe-db-instances",
  "cloudwatch/get-metric-data", "ec2/describe-addresses", "ec2/describe-network-interfaces",
  "ec2/describe-security-groups", "iam/get-policy-version", "lambda/get-provisioned-concurrency-config",
  "lambda/get-function-url-config", "lambda/get-policy", "rds/describe-events", "macie2/get-findings", "guardduty/get-findings",
  "ssm/get-ops-item", "ce/get-cost-and-usage", "iam/get-role", "iam/get-role-policy", "secretsmanager/describe-secret",
]);

// No upstream text, URLs, tokens or CLI stderr in user-visible errors.
export class CollectionFailure extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}
const fail = code => { throw new CollectionFailure(code); };

export function providerFor(id) {
  const prefix = id.split("/")[0];
  if (prefix.startsWith("aws-")) return "aws";
  if (!Object.hasOwn(endpoints, prefix)) fail("invalid_config");
  return prefix;
}

export const connectionSchema = provider => connections[provider] ?? simple;

function httpConnection(provider, connection, env) {
  const [variable, host] = endpoints[provider];
  const secret = env[variable];
  if (!token.safeParse(secret).success) fail("not_configured");
  let origin = "https://" + host;
  const headers = { authorization: "Bearer " + secret, accept: "application/json" };
  if (provider === "stripe") {
    headers.authorization = "Basic " + Buffer.from(secret + ":").toString("base64");
    if (connection.connectedAccount) headers["stripe-account"] = connection.connectedAccount;
  } else if (provider === "pagerduty") {
    if (connection.region === "eu") origin = "https://api.eu.pagerduty.com";
    headers.authorization = "Token token=" + secret;
    headers.accept = "application/vnd.pagerduty+json;version=2";
    headers["content-type"] = "application/json";
  } else if (provider === "sentry" && connection.region !== "global") {
    origin = "https://" + connection.region + ".sentry.io";
  }
  return { origin, headers };
}

function requestUrl(origin, path, query) {
  if (typeof path !== "string" || !path.startsWith("/") || path.includes("//")
    || /[?#\\\s\x00-\x1f]|%(?:2e|2f|5c|25|00)/i.test(path)) fail("invalid_request");
  const url = new URL(path, origin);
  if (url.origin !== origin || url.pathname !== path) fail("invalid_request");
  for (const [key, param] of Object.entries(query)) {
    for (const value of Array.isArray(param) ? param : [param]) {
      if (typeof value !== "string") fail("invalid_request");
      url.searchParams.append(key, value);
    }
  }
  if (url.href.length > 16384) fail("invalid_request");
  return url;
}

async function jsonBody(response, jsonLines = false) {
  if (!response.ok || Number(response.headers.get("content-length")) > byteLimit) {
    await response.body?.cancel();
    if (response.ok) fail("response_too_large");
    if ([401, 403].includes(response.status)) fail("access_denied");
    if (response.status === 404) fail("not_found");
    if (response.status === 429) fail("rate_limited");
    fail("upstream_failed");
  }
  if (!response.body) fail("invalid_response");
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > byteLimit) fail("response_too_large");
    chunks.push(chunk);
  }
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks));
    if (!jsonLines) return JSON.parse(text);
    const lines = text.trim().split(/\r?\n/);
    if (lines.length > 10000) fail("read_limit");
    return text.trim() ? lines.map(line => JSON.parse(line)) : [];
  } catch (error) {
    if (error instanceof CollectionFailure) throw error;
    fail("invalid_response");
  }
}

function awsEnvironment(env) {
  // No profiles, endpoint overrides, instance metadata, plugins or inherited secrets.
  const selected = {
    PATH: env.PATH, AWS_CONFIG_FILE: "/dev/null", AWS_SHARED_CREDENTIALS_FILE: "/dev/null",
    AWS_EC2_METADATA_DISABLED: "true", AWS_MAX_ATTEMPTS: "1", AWS_PAGER: "",
    AWS_CLI_AUTO_PROMPT: "off", AWS_IGNORE_CONFIGURED_ENDPOINT_URLS: "true",
  };
  for (const name of ["AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY", "AWS_SESSION_TOKEN"]) {
    if (name === "AWS_SESSION_TOKEN" && env[name] === undefined) continue;
    if (!token.safeParse(env[name]).success) fail("not_configured");
    selected[name] = env[name];
  }
  return selected;
}

async function awsRead(run, env, region, service, operation, input, signal) {
  if (typeof service !== "string" || !/^[a-z][a-z0-9-]*$/.test(service)
    || typeof operation !== "string" || !/^[a-z-]+$/.test(operation)
    || !reads.has(service + "/" + operation)) fail("invalid_request");
  const payload = JSON.stringify(input);
  if (!payload.startsWith("{") || Buffer.byteLength(payload) > 65536) fail("invalid_request");
  const args = [service, operation, "--region", service === "ce" ? "us-east-1" : region,
    "--output", "json", "--no-paginate", "--no-cli-pager", "--cli-input-json", payload];
  let stdout;
  try {
    ({ stdout } = await run("aws", args, { env, signal, maxBuffer: byteLimit, killSignal: "SIGKILL" }));
  } catch (err) {
    if (err.code === "ENOENT") fail("not_configured");
    if (err.code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER") fail("response_too_large");
    if (/AccessDenied|InvalidClientTokenId|UnauthorizedOperation|ExpiredToken/.test(err.stderr)) fail("access_denied");
    if (/Throttl|TooManyRequests/.test(err.stderr)) fail("rate_limited");
    if (/ResourceNotFound|NoSuchEntity/.test(err.stderr)) fail("not_found");
    throw err;
  }
  if (!stdout.trim() && operation === "get-function-concurrency") return {};
  try { return JSON.parse(stdout); } catch { fail("invalid_response"); }
}

// Only these two collectors can use the Management API read-only query.
// Neither the host selection nor MCP can supply a statement or endpoint.
const projections = new Map([
  ["supabase/storage_compliance_snapshot", ["storage", z.string().regex(/^[A-Za-z0-9_-]{1,100}$/)]],
  ["supabase/session_compromise_assessment", ["login", z.uuid().lowercase()]],
]);

// Dependency injection is private to the host and tests. JSON configuration
// never supplies an executable, a transport or an endpoint.
export function prepareConnection(id, raw, { env = process.env, fetchImpl = fetch, run = exec } = {}) {
  const provider = providerFor(id);
  const connection = connectionSchema(provider).parse(raw);
  const aws = provider === "aws";
  const credentials = aws ? awsEnvironment(env) : httpConnection(provider, connection, env);
  return async (now, sessionSignal) => {
    const deadline = AbortSignal.any([sessionSignal, AbortSignal.timeout(60000)]);
    let count = 0;
    async function request(read) {
      if (++count > 32) fail("read_limit");
      const signal = AbortSignal.any([deadline, AbortSignal.timeout(15000)]);
      try {
        signal.throwIfAborted();
        const result = await read(signal);
        signal.throwIfAborted();
        return result;
      } catch (error) {
        if (signal.aborted) fail("timeout");
        if (error instanceof CollectionFailure) throw error;
        fail("upstream_failed");
      }
    }
    if (aws) {
      const { region, accountId } = connection;
      const call = (service, operation, input = {}) =>
        request(signal => awsRead(run, credentials, region, service, operation, input, signal));
      const identity = await call("sts", "get-caller-identity");
      if (identity?.Account !== accountId) fail("scope_mismatch");
      return { now, region, accountId, aws: call };
    }
    const projection = projections.get(id);
    return {
      now,
      ...(provider === "stripe" && connection.connectedAccount && { connectedAccount: connection.connectedAccount }),
      ...(projection && {
        supabaseRead: (ref, name, parameters) => request(async signal => {
          const [key, parameter] = projection;
          const values = z.tuple([parameter]).safeParse(parameters);
          if (name !== key || !values.success || typeof ref !== "string" || !/^[a-z]{20}$/.test(ref))
            fail("invalid_request");
          const url = requestUrl(credentials.origin, "/v1/projects/" + ref + "/database/query/read-only", {});
          const response = await fetchImpl(url, {
            method: "POST", headers: { ...credentials.headers, "content-type": "application/json" },
            body: JSON.stringify({ query: supabaseQueries[key], parameters: values.data, disable_statement_timeout: false }),
            redirect: "error", signal, credentials: "omit",
          });
          return { body: await jsonBody(response), headers: response.headers };
        }),
      }),
      ...(id === "vercel/artifact_storage_audit" && {
        head: (path, query) => request(async signal => {
          if (typeof path !== "string" || !/^\/v8\/artifacts\/[A-Za-z0-9_-]{1,128}$/.test(path)
            || !z.strictObject({ teamId: z.string().regex(/^team_[A-Za-z0-9_-]{1,123}$/) }).safeParse(query).success)
            fail("invalid_request");
          const url = requestUrl(credentials.origin, path, query);
          const response = await fetchImpl(url, {
            method: "HEAD", headers: { ...credentials.headers, "accept-encoding": "identity" },
            redirect: "error", signal, credentials: "omit",
          });
          // A HEAD length refers to the artifact, not the bytes read by this client.
          if (!response.ok) await jsonBody(response);
          await response.body?.cancel();
          if (response.status !== 200) fail("invalid_response");
          return { headers: response.headers };
        }),
      }),
      get: (path, query = {}) => request(async signal => {
        const url = requestUrl(credentials.origin, path, query);
        const jsonLines = provider === "vercel" && path === "/v1/billing/charges";
        const response = await fetchImpl(url, {
          method: "GET", headers: jsonLines ? { ...credentials.headers, accept: "application/jsonl" } : credentials.headers,
          redirect: "error", signal, credentials: "omit",
        });
        return { body: await jsonBody(response, jsonLines), headers: response.headers };
      }),
    };
  };
}

// Used only as input to a keyed digest. AWS checks the configured account via
// STS on every read session, including after temporary credentials rotate.
export function credentialIdentity(id, env) {
  const provider = providerFor(id);
  return provider === "aws" ? env.AWS_ACCESS_KEY_ID : env[endpoints[provider][0]];
}
