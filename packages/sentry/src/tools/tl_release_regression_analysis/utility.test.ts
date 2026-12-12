import { it } from "vitest";
import { ReadFailure, record, replay } from "../../../../runtime/test/utility/replay.js";
import { releaseRegressionAnalysisHandler } from "./handler.js";

const cases = [
  ["timeout", "no_data", "timeout"],
  ["not_found", "no_data", "no_data"],
  ["unavailable", "no_data", "unavailable"],
] as const;

it.each(cases)("legacy release / %s", async (reason, legacy, required) => {
  const source = replay([{
    path: "/organizations/demo/releases/1.0/", result: new ReadFailure(reason),
  }]);
  const ctx = { provider: source } as unknown as Parameters<typeof releaseRegressionAnalysisHandler>[1];
  const result = await releaseRegressionAnalysisHandler(
    { organization_slug: "demo", version: "1.0" }, ctx,
  ).then(() => "unexpected_success", (err: unknown) =>
    err instanceof Error && "code" in err ? String(err.code) : "unexpected_error");
  record("release/" + reason, result, legacy, required, source.verify());
});
