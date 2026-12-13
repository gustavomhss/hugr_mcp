import { createHash } from "node:crypto";
import { z } from "zod";
import { hugrEnvelopeSchema } from "@hugr-datadog/shared/protocol";
import { unscoredEvidenceSchema } from "./unscored-evidence.js";

// A successful response and an unscored error require the same findings.
// Keep the key declared and required inside both closed objects. Constrain its
// value once in the enclosing properties, which applies alongside anyOf.
// The registry serializes each descriptor before exposing it to a caller.
const branches = [
  z.toJSONSchema(hugrEnvelopeSchema(z.unknown()), { io: "output" }),
  z.toJSONSchema(unscoredEvidenceSchema(z.unknown()), { io: "output" }),
];

export function outputSchema(findings: z.ZodType, unscored: boolean) {
  if (!unscored) return z.toJSONSchema(hugrEnvelopeSchema(findings), { io: "output" });
  if (findings instanceof z.ZodObject) {
    const { $schema: dialect, ...value } = z.toJSONSchema(findings, { io: "output" });
    // Changing the position of schema resources or pointers could change
    // their meaning. Only factor plain, self-contained object schemas.
    if (value.type === "object" && dialect === branches[0]!.$schema &&
        !/"\$[^"]*"\s*:/.test(JSON.stringify(value))) {
      const schema = { type: "object", properties: { findings: value }, anyOf: branches };
      // The pinned SDK reuses a compiled validator on repeated discovery by
      // absolute schema ID. Hash the complete constraint set, never a tool name.
      const digest = createHash("sha256").update(JSON.stringify(schema)).digest("hex");
      return { ...schema, $id: "urn:hugr:output:sha256:" + digest };
    }
  }
  return {
    type: "object",
    anyOf: [
      z.toJSONSchema(hugrEnvelopeSchema(findings), { io: "output" }),
      z.toJSONSchema(unscoredEvidenceSchema(findings), { io: "output" }),
    ],
  };
}
