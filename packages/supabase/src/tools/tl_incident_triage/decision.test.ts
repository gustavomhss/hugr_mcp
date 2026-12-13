import { expect, it } from "vitest";
import { analyze, source } from "./decision.js";

const query = { project: "p", release: "r" };
const fixture = () => source.parse({"project":"p","releases":[{"id":"r","at":100}],"start":90,"end":110,"coverage":"complete","buckets":[{"fn":"A","version":"v1","start":90,"end":100,"executions":100,"errors":1},{"fn":"A","version":"v2","start":100,"end":110,"executions":200,"errors":2},{"fn":"B","version":"v1","start":90,"end":100,"executions":100,"errors":1},{"fn":"B","version":"v2","start":100,"end":110,"executions":100,"errors":5}]});
it("separates traffic growth from four excess errors", () => {
  const d = fixture();
  d.buckets.reverse();
  expect(analyze(query, d)).toMatchObject({ decision: "increase", leaders: ["B"], rows: [
    { fn: "A", volumeChange: 100, rateChangePoints: 0, excessErrors: 0 },
    { fn: "B", volumeChange: 0, rateChangePoints: 4, excessErrors: 4 },
  ] });
  d.coverage = "partial";
  expect(analyze(query, d).decision).toBe("unknown");
});
it("withholds ranking for duplicate windows, gaps or zero denominators", () => {
  const d = fixture();
  d.buckets.push(d.buckets[0]!);
  expect(analyze(query, d)).toMatchObject({ decision: "unknown", leaders: [] });
  d.buckets.pop();
  d.buckets[0]!.start++;
  expect(analyze(query, d).rows[0]!.issue).toBe("gap");
  d.buckets[0]!.start--;
  d.buckets[0]!.errors = d.buckets[0]!.executions = 0;
  expect(analyze(query, d).rows[0]!.issue).toBe("no_baseline");
});
it("requires a unique publication and valid equal windows", () => {
  const d = fixture();
  d.end++;
  expect(analyze(query, d).issue).toBe("windows");
  d.releases.push(d.releases[0]!);
  expect(analyze(query, d).issue).toBe("release");
  d.buckets[0]!.errors = 101;
  expect(source.safeParse(d).success).toBe(false);
});
