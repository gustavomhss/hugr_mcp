// Test-only logical provider boundary. No credentials, SDK client or network.
import { strict as assert } from "node:assert";

type Query = Record<string, string | string[]>;
export type Read = { path: string; query?: Query; result: unknown };
export type Failure = "timeout" | "unavailable" | "not_found";

export class ReadFailure extends Error {
  constructor(readonly reason: Failure) {
    super(reason);
  }
}

export function replay(script: Read[]) {
  const calls: { path: string; query: Query }[] = [];
  const get = async (path: string, query: Query = {}) => {
    const step = script[calls.length];
    calls.push({ path, query });
    assert.ok(step, "unexpected read");
    assert.equal(path, step.path);
    assert.deepEqual(query, step.query ?? {});
    if (step.result instanceof ReadFailure) throw step.result;
    return structuredClone(step.result);
  };

  return {
    get,
    // Check outside handler control. Legacy catch blocks can swallow failed reads.
    verify() {
      assert.deepEqual(calls, script.map(({ path, query = {} }) => ({ path, query })));
      return calls.length;
    },
  };
}

// Keep the historical projection separate from the operator's required answer.
// These observations characterize the frozen imports, never approve a candidate.
export function record(
  scenario: string, observed: string, legacy: string, required: string, reads: number,
) {
  assert.equal(observed, legacy);
  console.log("HUGR_LEGACY_REPLAY", JSON.stringify({
    scenario, observed, required, matches: observed === required, logicalReads: reads,
  }));
}
