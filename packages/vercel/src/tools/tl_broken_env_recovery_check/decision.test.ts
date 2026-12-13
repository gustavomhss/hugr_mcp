import { expect, it } from "vitest";
import { analyze, source } from "./decision.js";

const query = { project: "p", baseline: "d1", revised: "d2" };
const fixture = () => source.parse({"project":"p","deployments":[{"id":"d1","target":"prod","buildAt":10},{"id":"d2","target":"prod","buildAt":20}],"policy":{"target":"prod","from":1,"through":20,"coverage":"complete","rules":[{"key":"A","required":true}]},"manifests":[{"deployment":"d1","target":"prod","at":10,"coverage":"complete","keys":[]},{"deployment":"d2","target":"prod","at":20,"coverage":"complete","keys":[]}],"later":{"target":"prod","at":30,"coverage":"complete","keys":["A"]}});
it("does not backdate a later key into either build", () => {
  const d = fixture();
  expect(analyze(query, d)).toMatchObject({ decision: "build_deviations",
    rows: [{ baseline: "absent", revised: "absent", later: "present", transition: "persistent" }] });
  d.manifests[1]!.coverage = "partial";
  expect(analyze(query, d)).toMatchObject({ decision: "unknown", rows: [{ revised: "unknown" }] });
  d.manifests[1]!.coverage = "complete";
  d.manifests[1]!.keys.push("A");
  expect(analyze(query, d).rows[0]!.transition).toBe("corrected");
  d.policy.rules[0]!.required = false;
  expect(analyze(query, d).rows[0]!.transition).toBe("new");
});
it("rejects ambiguous builds, mismatched policies and non-later captures", () => {
  const d = fixture();
  d.later!.at = 20;
  expect(analyze(query, d).rows[0]!.later).toBe("unknown");
  d.manifests.push(d.manifests[1]!);
  expect(analyze(query, d).decision).toBe("unknown");
  d.policy.target = "preview";
  expect(analyze(query, d).issues).toEqual(["policy"]);
  d.deployments.push(d.deployments[0]!);
  expect(analyze(query, d).issues).toEqual(["deployment"]);
  expect(source.safeParse({ ...d, later: { ...d.later, value: "x" } }).success).toBe(false);
});
