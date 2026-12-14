import assert from "node:assert/strict";

globalThis.fetch = async (url, init) => {
  assert.equal(url.origin, "https://studio.invalid");
  assert.equal(url.pathname, "/work");
  assert.equal(init.method, "GET");
  assert.equal(init.headers.authorization, "Bearer synthetic");
  assert.equal(url.searchParams.get("scope"), "studio");
  return Response.json({
    rows: [59, 42].map((numerator, i) => ({
      id: "row" + i,
      scope: "studio",
      cohort: "demo",
      at: i * 60 + 1,
      numerator,
      denominator: 100,
    })),
    nextCursor: null,
  });
};
