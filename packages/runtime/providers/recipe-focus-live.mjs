// Read one immutable, operator-scoped FOCUS export per provider. No accounts,
// buckets or objects are enumerated, and no export jobs are started.
import { z } from "zod";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { awsEnvironment, connectionSchema } from "./transport.mjs";
import { loadBytes } from "./files.mjs";
import { forEachCSVRow } from "./candidates/01-data/adapters.mjs";
import { MAX_BYTES, digest } from "./candidates/01-data/cohort.mjs";
import { need, fail } from "./candidates/01-data/composer.mjs";
const key = z
  .string()
  .min(1)
  .max(512)
  .regex(/^[a-zA-Z0-9_][a-zA-Z0-9_.=+/-]*\.csv$/)
  .refine((x) =>
    x.split("/").every((part) => part && part !== "." && part !== ".."),
  );
const bucket = z.string().regex(/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/);
export const objectSchemas = {
  aws: connectionSchema("aws").extend({
    bucket,
    key,
    versionId: z
      .string()
      .regex(/^[a-zA-Z0-9_.+/=-]{1,1024}$/)
      .refine((v) => v !== "null"),
  }),
  azure: z.strictObject({
    storageAccount: z.string().regex(/^[a-z0-9]{3,24}$/),
    container: bucket,
    key,
    etag: z.string().regex(/^0x[0-9A-Fa-f]{1,64}$/),
  }),
};

function sizeOf(length) {
  need(Number.isSafeInteger(length) && length > 0, "invalid_response");
  need(length <= MAX_BYTES, "response_too_large");
  return length;
}
function s3(c, { env = process.env, run = promisify(execFile) }) {
  const credentials = awsEnvironment(env);
  return async (signal) => {
    const dir = await mkdtemp(join(tmpdir(), "hugr-focus-"));
    const path = join(dir, "export.csv");
    try {
      const args = [
        "s3api",
        "get-object",
        "--region",
        c.region,
        "--bucket",
        c.bucket,
        "--expected-bucket-owner",
        c.accountId,
        "--key",
        c.key,
        "--version-id=" + c.versionId,
        "--range",
        "bytes=0-" + MAX_BYTES,
        "--output",
        "json",
        "--no-cli-pager",
        "--query",
        "{version:VersionId,length:ContentLength,range:ContentRange,encoding:ContentEncoding}",
        path,
      ];
      let stdout;
      try {
        ({ stdout } = await run("aws", args, {
          env: credentials,
          signal,
          maxBuffer: 16384,
          killSignal: "SIGKILL",
        }));
      } catch (e) {
        if (e.code === "ENOENT") fail("not_configured");
        if (/AccessDenied|InvalidClientTokenId|ExpiredToken/.test(e.stderr))
          fail("access_denied");
        if (/NoSuchVersion|NoSuchKey|NoSuchBucket/.test(e.stderr))
          fail("not_found");
        if (/SlowDown|Throttling/.test(e.stderr)) fail("rate_limited");
        fail("upstream_failed");
      }
      let meta;
      try {
        meta = JSON.parse(stdout);
      } catch {
        fail("invalid_response");
      }
      need(meta?.version === c.versionId, "scope_mismatch");
      const n = sizeOf(meta.length);
      need(
        !meta.encoding && meta.range === "bytes 0-" + (n - 1) + "/" + n,
        "incomplete_evidence",
      );
      const bytes = await loadBytes(path, MAX_BYTES);
      need(bytes.length === n, "incomplete_evidence");
      return bytes;
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  };
}
function blob(c, { env = process.env, fetchImpl = fetch }) {
  const token = env.AZURE_STORAGE_ACCESS_TOKEN;
  need(
    typeof token === "string" && /^[!-~]{1,16384}$/.test(token),
    "not_configured",
  );
  const url = new URL(
    "https://" +
      c.storageAccount +
      ".blob.core.windows.net/" +
      c.container +
      "/" +
      c.key,
  );
  const etag = '"' + c.etag + '"';
  return async (signal) => {
    const r = await fetchImpl(url, {
      method: "GET",
      credentials: "omit",
      redirect: "error",
      signal,
      headers: {
        authorization: "Bearer " + token,
        "if-match": etag,
        "x-ms-version": "2023-11-03",
        "x-ms-date": new Date().toUTCString(),
        "accept-encoding": "identity",
      },
    });
    if (
      r.status !== 200 ||
      r.headers.get("etag") !== etag ||
      r.headers.has("content-range") ||
      r.headers.has("content-encoding")
    ) {
      await r.body?.cancel();
      fail(
        {
          401: "access_denied",
          403: "access_denied",
          404: "not_found",
          412: "scope_mismatch",
          429: "rate_limited",
        }[r.status] ?? (r.ok ? "incomplete_evidence" : "upstream_failed"),
      );
    }
    const n = Number(r.headers.get("content-length"));
    if (!r.body || !Number.isSafeInteger(n) || n <= 0 || n > MAX_BYTES) {
      await r.body?.cancel();
      fail(n > MAX_BYTES ? "response_too_large" : "invalid_response");
    }
    let length = 0;
    const parts = [];
    for await (const part of r.body) {
      length += part.length;
      need(length <= n, "response_too_large");
      parts.push(part);
    }
    need(length === n, "incomplete_evidence");
    return Buffer.concat(parts);
  };
}

const fields = [
  "BillingAccountId",
  "ResourceId",
  "BillingCurrency",
  "ChargePeriodStart",
  "ChargePeriodEnd",
  "ChargeCategory",
  "ChargeClass",
  "BilledCost",
];
const timestamp = z.iso.datetime({ offset: true });
function seconds(s) {
  need(
    timestamp.safeParse(s).success && !/\.\d*[1-9]/.test(s),
    "invalid_response",
  );
  return Date.parse(s) / 1000;
}
function projectCSV(provider, host, bytes) {
  const { account, resource, coverage, api } = host.sources[provider];
  const exportId = digest({ provider, api });
  const periods = {};
  for (const [p, k] of Object.values(host.bindings)) {
    if (p === provider)
      periods[k] = { window: host[k], exportId, coverage, records: [] };
  }
  let header,
    index = 0;
  forEachCSVRow(bytes, (record) => {
    if (!header) {
      need(
        record.length <= 256 &&
          new Set(record).size === record.length &&
          fields.every((k) => record.includes(k)),
        "invalid_response",
      );
      header = record;
      return;
    }
    need(record.length === header.length, "malformed_row");
    const row = Object.fromEntries(
      fields.map((k) => [k, record[header.indexOf(k)]]),
    );
    need(
      row.BillingAccountId === account && row.ResourceId === resource,
      "scope_mismatch",
    );
    need(row.BillingCurrency === host.currency, "incompatible_currency");
    need(
      row.ChargeCategory === "Usage" && row.ChargeClass === "",
      "incompatible_basis",
    );
    row.ChargePeriodStart = seconds(row.ChargePeriodStart);
    row.ChargePeriodEnd = seconds(row.ChargePeriodEnd);
    const block =
      periods[row.ChargePeriodStart < host.after[0] ? "before" : "after"];
    need(
      block &&
        row.ChargePeriodStart >= block.window[0] &&
        row.ChargePeriodEnd <= block.window[1] &&
        row.ChargePeriodStart < row.ChargePeriodEnd,
      "window_mismatch",
    );
    need(block.records.length < 48, "read_limit");
    block.records.push({ ...row, recordId: exportId + "-" + ++index });
  });
  need(header, "invalid_response");
  return Buffer.from(
    JSON.stringify({
      account,
      resource,
      provider,
      currency: host.currency,
      focusVersion: "1.0",
      basis: "BilledCost",
      periods,
    }),
  );
}
export function prepareFocusRead(provider, host, deps, deadline) {
  const read = (provider === "aws" ? s3 : blob)(
    host.sources[provider].api,
    deps,
  );
  return async () => {
    const signal = AbortSignal.any([deadline, AbortSignal.timeout(15000)]);
    try {
      const bytes = await read(signal);
      signal.throwIfAborted();
      return projectCSV(provider, host, bytes);
    } catch (e) {
      if (signal.aborted) fail("timeout");
      if (e.code && e.code === e.message) throw e;
      fail("upstream_failed");
    }
  };
}
