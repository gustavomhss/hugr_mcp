// Offline regression guard. Only the example harness reads the audit files.
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

export const reviews = ["aws", "billing", "deploy", "edge"].flatMap(group =>
  JSON.parse(readFileSync(new URL("../providers/contracts/" + group + ".json", import.meta.url), "utf8")));
const byId = new Map(reviews.map(row => [row.id, row]));

export const metadataReads = new Map([
  ["vercel/artifact_storage_audit", "HEAD /v8/artifacts/{hash}"],
  ["supabase/storage_compliance_snapshot", "POST /v1/projects/{ref}/database/query/read-only"],
  ["supabase/session_compromise_assessment", "POST /v1/projects/{ref}/database/query/read-only"],
]);

export function matches(template, operation) {
  if (template === operation) return true;
  if (!template.startsWith("GET /") && ![...metadataReads.values()].includes(template)) return false;
  const path = operation.split("/");
  const parts = template.split("/");
  return parts.length === path.length && parts.every((part, i) =>
    /^\{[^/{}]+\}$/.test(part) ? path[i].length > 0 : part === path[i]);
}

export function checkRequest(id, url, init) {
  const row = byId.get(id);
  const operation = init.method + " " + url.pathname;
  if (init.method !== "GET") {
    assert(metadataReads.has(id) && matches(metadataReads.get(id), operation), id + " unexpected method");
  }
  assert(row.operations.some(pattern => matches(pattern, operation)), id + " unreviewed request");
  if (id.startsWith("pagerduty/")) {
    assert.equal(init.headers.accept, "application/vnd.pagerduty+json;version=2");
    assert.equal(init.headers["content-type"], "application/json");
  }
}

export function checkCommand(id, service, operation) {
  assert(byId.get(id).operations.includes("aws " + service + " " + operation), id + " unreviewed AWS operation");
}

// STS returns all three values. Only Account binds the subsequent mock reads.
export function caller(accountId) {
  return { UserId: "AIDAEXAMPLE1234567890", Account: accountId, Arn: "arn:aws:iam::" + accountId + ":user/example" };
}
