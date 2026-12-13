// Staged local transport for the existing grouping inspector. This module is
// not an MCP adapter and is not imported by the qualified offline registry.
import { GroupingRequest, restGroupingInspector } from "./collect.js";
import { id, restDetail, restSettings } from "./rest.js";
import { createHash } from "node:crypto";
import { z } from "zod";
import type { ObservationReader } from "@hugr/kernel/ports";

// Primary API references, reviewed 2026-12-12:
// https://docs.pagerduty.com/get-started/service-regions
// https://docs.pagerduty.com/developer/authentication
// https://github.com/PagerDuty/api-schema/blob/adc095352b94db9b3c6392733c9ac18e18c21186/reference/REST/openapiv3.json
// GET /alert_grouping_settings declares offset_total: total=true requests a
// numeric total. Missing/null total still cannot prove complete coverage.
const origins = { us: "https://api.pagerduty.com", eu: "https://api.eu.pagerduty.com" } as const;
const variables = [
  "HUGR_PAGERDUTY_API_TOKEN", "HUGR_PAGERDUTY_REGION",
  "HUGR_PAGERDUTY_SERVICE_ID", "HUGR_PAGERDUTY_SERVICE_NAME",
] as const;
export const GROUPING_HTTP_TIMEOUT_MS = 5_000;
export const GROUPING_HTTP_MAX_BYTES = 1_048_576;
// This candidate preserves observations and has no canonical MCP envelope.
// The future adapter must address its separate 20,000-byte canonical cap.
export const GROUPING_SESSION_MAX_BYTES = 6 * GROUPING_HTTP_MAX_BYTES;
const MAX_READS = 6; // service + at most four list pages + selected detail

type Env = Readonly<Record<string, string | undefined>>;
type Fetch = (request: Request) => Promise<Response>;
type Reason = "timeout" | "not_found" | "unavailable" | "access_denied" | "rate_limited";
const serviceBody = z.object({ service: z.object({ id, name: GroupingRequest.options[0].shape.serviceName }) });
type Captured<T> = { state: "observed"; value: T } | { state: Reason | "malformed" };
type Settings = z.output<typeof restSettings>;
type SettingsEvidence = Pick<Settings, "alert_grouping_settings" | "total"> & {
  afterFingerprint?: string | null;
  beforeFingerprint?: string | null;
};
export type PagerDutyGroupingObservation =
  | { resource: "service"; serviceId: string; outcome: Captured<z.output<typeof serviceBody>["service"]> }
  | { resource: "settings"; serviceId: string; page: number; requestedAfterFingerprint?: string;
      outcome: Captured<SettingsEvidence> }
  | { resource: "setting"; settingId: string; outcome: Captured<z.output<typeof restDetail>["alert_grouping_setting"]> };
export type PagerDutyGroupingAnswer = Awaited<ReturnType<ReturnType<typeof restGroupingInspector>>>;
export interface PagerDutyGroupingResult {
  answer: PagerDutyGroupingAnswer;
  observations: PagerDutyGroupingObservation[];
}
export interface PagerDutyGroupingSession {
  inspect(input: unknown, signal: AbortSignal): Promise<PagerDutyGroupingResult>;
  close(): void;
}

class SourceFailure extends Error {
  constructor(readonly reason: Reason) { super("pagerduty_source_" + reason); }
}
const unavailable = () => new SourceFailure("unavailable");
const cancelled = () => new Error("pagerduty_grouping_cancelled");
const fingerprint = (cursor: string) => createHash("sha256").update(cursor).digest("hex");
function containsSecret(value: unknown, token: string): boolean {
  if (typeof value === "string") return value.includes(token);
  if (Array.isArray(value)) return value.some(item => containsSecret(item, token));
  return value !== null && typeof value === "object"
    && Object.values(value).some(item => containsSecret(item, token));
}

function settingsEvidence(page: Settings): SettingsEvidence {
  return {
    alert_grouping_settings: page.alert_grouping_settings,
    ...(page.total === undefined ? {} : { total: page.total }),
    ...(page.after === undefined ? {} : { afterFingerprint: page.after === null ? null : fingerprint(page.after) }),
    ...(page.before === undefined ? {} : { beforeFingerprint: page.before === null ? null : fingerprint(page.before) }),
  };
}

function configuration(env: Env) {
  if (variables.every(name => env[name] === undefined)) return null;
  const token = env.HUGR_PAGERDUTY_API_TOKEN;
  const region = env.HUGR_PAGERDUTY_REGION;
  const serviceId = env.HUGR_PAGERDUTY_SERVICE_ID;
  const serviceName = env.HUGR_PAGERDUTY_SERVICE_NAME;
  if (typeof token !== "string" || !/^[\x21-\x7e]{10,512}$/.test(token)
      || (region !== "us" && region !== "eu") || !id.safeParse(serviceId).success
      || typeof serviceName !== "string" || !serviceName.length || serviceName.length > 256
      || serviceName.trim() !== serviceName || /[\x00-\x1f\x7f]/.test(serviceName)
      || serviceName.includes(token) || serviceId!.includes(token)) {
    throw new Error("invalid_pagerduty_local_configuration");
  }
  return { token, origin: origins[region], scope: { id: serviceId!, name: serviceName } };
}

// The timeout covers headers and the full body. No provider error body or
// arbitrary exception message is returned. Fetch has no retry or redirect path.
async function getJson(url: URL, token: string, signal: AbortSignal, fetcher: Fetch) {
  const controller = new AbortController();
  let timedOut = false;
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  let response: Response | undefined;
  const abort = () => controller.abort();
  if (signal.aborted) throw cancelled();
  signal.addEventListener("abort", abort, { once: true });
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, GROUPING_HTTP_TIMEOUT_MS);
  let rejectAbort: (error: Error) => void = () => {};
  const interruption = new Promise<never>((_, reject) => { rejectAbort = reject; });
  // A host fetcher can abort and then throw before returning its promise.
  // Observe this rejection now; the race below still propagates cancellation.
  void interruption.catch(() => {});
  const interrupted = () => {
    void reader?.cancel().catch(() => {});
    rejectAbort(timedOut ? new SourceFailure("timeout") : cancelled());
  };
  controller.signal.addEventListener("abort", interrupted, { once: true });
  try {
    const request = new Request(url, {
      method: "GET", redirect: "error", signal: controller.signal,
      headers: { Authorization: "Token token=" + token, Accept: "application/vnd.pagerduty+json;version=2",
        "Content-Type": "application/json" },
    });
    const pending = fetcher(request);
    // A custom host transport must still release a late response after abort.
    void pending.then(late => {
      if (controller.signal.aborted) void late.body?.cancel().catch(() => {});
    }, () => {});
    response = await Promise.race([pending, interruption]);
    if (response.redirected || (response.url && new URL(response.url).href !== url.href)) throw unavailable();
    if (!response.ok) {
      const reason: Reason = response.status === 401 || response.status === 403 ? "access_denied"
        : response.status === 404 ? "not_found" : response.status === 429 ? "rate_limited"
        : response.status === 408 || response.status === 504 ? "timeout" : "unavailable";
      throw new SourceFailure(reason);
    }
    if (response.status !== 200) throw unavailable();
    if (Number(response.headers.get("content-length")) > GROUPING_HTTP_MAX_BYTES || !response.body) throw unavailable();
    reader = response.body.getReader();
    const decoder = new TextDecoder("utf-8", { fatal: true });
    let bytes = 0, text = "";
    for (;;) {
      const chunk = await Promise.race([reader.read(), interruption]);
      if (chunk.done) break;
      bytes += chunk.value.byteLength;
      if (bytes > GROUPING_HTTP_MAX_BYTES) throw unavailable();
      text += decoder.decode(chunk.value, { stream: true });
    }
    return JSON.parse(text + decoder.decode()) as unknown;
  } catch (error) {
    if (signal.aborted) throw cancelled();
    if (timedOut) throw new SourceFailure("timeout");
    throw error instanceof SourceFailure ? error : unavailable();
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", abort);
    controller.signal.removeEventListener("abort", interrupted);
    if (reader) {
      void reader.cancel().catch(() => {});
      reader.releaseLock();
    } else {
      void response?.body?.cancel().catch(() => {});
    }
  }
}

export function createPagerDutyGroupingSession(
  env: Env, fetcher: Fetch = request => fetch(request),
): PagerDutyGroupingSession | null {
  const config = configuration(env);
  if (!config) return null;
  const { token, origin, scope } = config;
  const lifetime = new AbortController();
  return {
    async inspect(raw, callerSignal) {
      if (lifetime.signal.aborted) throw new Error("pagerduty_grouping_session_closed");
      const input = GroupingRequest.options[0].safeParse(raw);
      if (!input.success) throw new Error("invalid_pagerduty_grouping_request");
      if (callerSignal.aborted) throw cancelled();
      const signal = AbortSignal.any([callerSignal, lifetime.signal]);
      // Each inspection owns its reference set and call budget. An ID learned
      // by one invocation cannot authorize a detail lookup in another.
      const references = new Set<string>();
      let reads = 0;
      let pageNumber = 0;
      const observations: PagerDutyGroupingObservation[] = [];
      const source: ObservationReader = {
        async get(path, query, callSignal) {
          const keys = Object.keys(query).sort();
          const service = path === "/services/" + scope.id && keys.length === 0;
          const detail = path.startsWith("/alert_grouping_settings/") && keys.length === 0
            && references.has(path.slice("/alert_grouping_settings/".length));
          const list = path === "/alert_grouping_settings" && query["service_ids[]"] === scope.id
            && query.total === "true" && query.limit === "100"
            && keys.every(key => ["service_ids[]", "total", "limit", "after"].includes(key))
            && (query.after === undefined || (query.after.length > 0 && query.after.length <= 4096 && !/\s/.test(query.after)));
          if (!service && !list && !detail) throw unavailable();
          const target = service ? { resource: "service" as const, serviceId: scope.id }
            : list ? { resource: "settings" as const, serviceId: scope.id, page: ++pageNumber,
                ...(query.after === undefined ? {} : { requestedAfterFingerprint: fingerprint(query.after) }) }
            : { resource: "setting" as const, settingId: path.slice("/alert_grouping_settings/".length) };
          try {
            if (++reads > MAX_READS || path.includes(token)
                || Object.values(query).some(value => value.includes(token))) throw unavailable();
            const url = new URL(path, origin);
            for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
            const value = await getJson(url, token, callSignal, fetcher);
            // Validate before retaining evidence; provider metadata and error
            // bodies never enter the report. The inspector parses the original
            // value with these same schemas, so rejected payloads stay unknown.
            if (target.resource === "service") {
              const parsed = serviceBody.safeParse(value);
              if (!parsed.success) observations.push({ ...target, outcome: { state: "malformed" } });
              else {
                if (containsSecret(parsed.data, token)) throw unavailable();
                observations.push({ ...target, outcome: { state: "observed", value: parsed.data.service } });
              }
            } else if (target.resource === "settings") {
              const parsed = restSettings.safeParse(value);
              if (!parsed.success) observations.push({ ...target, outcome: { state: "malformed" } });
              else {
                const projected = settingsEvidence(parsed.data);
                if (containsSecret(projected, token)) throw unavailable();
                observations.push({ ...target, outcome: { state: "observed", value: projected } });
                if (parsed.data.alert_grouping_settings.every(row => row.services.includes(scope.id))) {
                  for (const row of parsed.data.alert_grouping_settings) references.add(row.id);
                }
              }
            } else {
              const parsed = restDetail.safeParse(value);
              if (!parsed.success) observations.push({ ...target, outcome: { state: "malformed" } });
              else {
                if (containsSecret(parsed.data, token)) throw unavailable();
                observations.push({ ...target, outcome: { state: "observed", value: parsed.data.alert_grouping_setting } });
              }
            }
            return value;
          } catch (error) {
            if (callSignal.aborted) throw cancelled();
            const reason = error instanceof SourceFailure ? error.reason : "unavailable";
            observations.push({ ...target, outcome: { state: reason } });
            throw new SourceFailure(reason);
          }
        },
      };
      try {
        const answer = await restGroupingInspector(source, scope)(input.data, signal);
        if (signal.aborted) throw cancelled();
        const result = { answer, observations };
        const serialized = JSON.stringify(result);
        if (containsSecret(result, token) || Buffer.byteLength(serialized) > GROUPING_SESSION_MAX_BYTES) throw unavailable();
        return result;
      } catch {
        throw signal.aborted ? cancelled() : new Error("pagerduty_grouping_failed");
      }
    },
    close() { lifetime.abort(); },
  };
}
