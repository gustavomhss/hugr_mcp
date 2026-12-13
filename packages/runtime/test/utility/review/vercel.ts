import { type Read, ReadFailure } from "../replay.js";

// https://vercel.com/docs/rest-api/artifacts/query-information-about-an-artifact
// https://openapi.vercel.sh/ (artifactQuery, 200 hash map, nullable metadata or error)
// A logical read models POST /v8/artifacts?teamId=... with body { hashes: JSON.parse(hashes) }.
// One host-selected sample (1–50 hashes). No cache contents, physical storage or billing data.
export const host = {
  teamId: "team_store", hashes: ["aaaaaaaa11111111", "bbbbbbbb22222222", "cccccccc33333333", "dddddddd44444444"],
};
const args = { largeThresholdBytes: 1024 };
const sample = (result: unknown): Read[] => [{
  path: "artifactQuery", query: { teamId: "team_store", hashes: '["aaaaaaaa11111111","bbbbbbbb22222222","cccccccc33333333","dddddddd44444444"]' },
  result,
}];
const entry = (size: number) => ({ size, taskDurationMs: 81, tag: "private-fixture" });
const failed = { error: { message: "private-fixture" } };
export const cases: {
  name: string; args: Record<string, string | number | boolean>; reads: Read[]; expected: string;
}[] = [
  { name: "selected-artifact-sizes", args, reads: sample({
    dddddddd44444444: entry(2048), aaaaaaaa11111111: entry(0),
    cccccccc33333333: entry(1025), bbbbbbbb22222222: entry(1024),
  }), expected: "SAMPLE ONLY measured=4/4 bytes=4097 above=2 null=0 errors=0 omitted=0" },
  { name: "incomplete-artifact-map", args, reads: sample({
    bbbbbbbb22222222: null, aaaaaaaa11111111: failed, dddddddd44444444: entry(2048),
  }), expected: "SAMPLE ONLY measured=1/4 bytes=2048 above=1 null=1 errors=1 omitted=1" },
  { name: "no-measured-artifacts", args, reads: sample({ aaaaaaaa11111111: failed, bbbbbbbb22222222: null }),
    expected: "SAMPLE ONLY measured=0/4 bytes=unknown above=unknown null=1 errors=1 omitted=2" },
  { name: "zero-sized-artifact", args, reads: sample({ cccccccc33333333: entry(0) }),
    expected: "SAMPLE ONLY measured=1/4 bytes=0 above=0 null=0 errors=0 omitted=3" },
  { name: "unselected-hash", args, reads: sample({ aaaaaaaa11111111: entry(100), eeeeeeee55555555: entry(200) }),
    expected: "UNKNOWN/scope_mismatch" },
  { name: "query-timeout", args, reads: sample(new ReadFailure("timeout")), expected: "UNKNOWN/timeout" },
];
