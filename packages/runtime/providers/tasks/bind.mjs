import { z } from "zod";
import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { prepareObservationEnvelope, OBSERVATION_PROTOCOL } from "@hugr-datadog/shared/protocol/observation";
import { defineObservationTool } from "../../src/observation-tool.ts";
import { canonical } from "../history.mjs";
import { CollectionFailure } from "../transport.mjs";

const input = z.strictObject({});
const sources = {
  direct: "Provider records in the host selection.",
  hybrid: "Provider records plus independent host evidence.",
  local: "Local evidence only. No provider request.",
};

// Fingerprint the normalized evidence and scope. Exclude credentials, transport
// headers and raw response bodies. Only the bounded report goes into replay.
export async function collectTask({ id, entry, kind, options, connection }, io) {
  const answer = await entry.collect(options, io);
  const source = canonical({ id, connection, options, collectedAt: io.now, answer });
  return {
    query: {}, kind, answer,
    sourceSha256: createHash("sha256").update(JSON.stringify(source)).digest("hex"),
  };
}

export function taskKinds(entry) {
  return entry.kinds ?? (entry.kindFor ? [entry.kind, "local"] : [entry.kind]);
}

export function bindTask(id, entry, data) {
  const kind = data.kind;
  if (!Object.hasOwn(sources, kind) || !taskKinds(entry).includes(kind)) {
    throw new CollectionFailure("invalid_observation");
  }
  const findings = z.strictObject({
    query: input, sourceSha256: z.string().regex(/^[a-f0-9]{64}$/),
    kind: z.literal(kind), answer: entry.answer.nonoptional(),
  });
  const { name } = entry;
  // Reject malformed, lossy or oversized reports before committing a batch.
  const checked = prepareObservationEnvelope(name, {
    protocol: OBSERVATION_PROTOCOL, tool: name, findings: data,
  }, findings);
  if (!checked.ok && checked.reason === "payload_too_large" && entry.reportSizeFailure === true) {
    throw new CollectionFailure("response_too_large");
  }
  if (!checked.ok || !isDeepStrictEqual(data, checked.envelope.findings)) {
    throw new CollectionFailure("invalid_observation");
  }
  return defineObservationTool({
    id, name, input, findings,
    description: sources[kind] + " " + entry.description,
    run: async () => checked.envelope.findings,
  });
}
