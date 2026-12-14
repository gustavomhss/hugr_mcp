// Test-only transport and clock: no live network requests are possible.
import assert from "node:assert/strict";
import { mock, NOW, actions } from "./revenue-fixtures.mjs";
const candidate=process.env.HUGR_REVENUE_TEST_CANDIDATE;
assert(Object.hasOwn(actions,candidate));
Date.now=()=>NOW*1000;
const fixture=mock(candidate);
globalThis.fetch=fixture.fetchImpl;
