import { host } from "../completion/webhook_registration_check.js";
import type { Read } from "../replay.js";

export const id = "vercel/webhook_registration_check";
const args = { selectionAlias: host.selectionAlias };
const expected = "fixture:vercel/expected-events";
const observed = "fixture:vercel/observed-subscriptions";

function source(path: string, rows: unknown[], selectionState = "complete"): Read {
  return {
    path, query: { ...host, capturedAt: String(host.capturedAt) },
    result: { source: path, ...host, selectionState, rows },
  };
}

function subscription(alias: string, present: string[], absent: string[], unknown: string[] = []) {
  return {
    alias, state: "complete",
    events: [
      ...present.map(alias => ({ alias, status: "present" })),
      ...absent.map(alias => ({ alias, status: "confirmed_absent" })),
      ...unknown.map(alias => ({ alias, status: "unknown" })),
    ],
  };
}

export const cases: import("../operations/targets.js").Target["fixture"]["cases"] = [
  {
    name: "release_notifications", args,
    reads: [
      source(expected, [
        { alias: "chat", events: ["queued", "building", "ready", "failed"] },
        { alias: "audit", events: ["promoted", "rolled-back"] },
        { alias: "cleanup", events: ["deleted"] },
      ]),
      source(observed, [
        subscription("cleanup", ["deleted"], []),
        subscription("chat", ["ready", "failed", "cancelled"], ["building", "queued"]),
        subscription("audit", ["rolled-back", "promoted", "blocked"], ["restored"]),
      ]),
    ],
    expected: "complete selection, 3/3 comparable, 5 shared, 2 missing, 2 unexpected, 4/9 mismatched, supplied sets only",
  },
  {
    name: "preview_integrations", args,
    reads: [
      source(expected, [
        { alias: "reviews", events: ["comment", "resolved"] },
        { alias: "checks", events: ["started", "passed", "failed"] },
        { alias: "routing", events: ["assigned", "removed"] },
        { alias: "archive", events: ["expired"] },
      ], "partial"),
      source(observed, [
        subscription("routing", ["removed", "assigned", "redirected"], []),
        subscription("checks", ["passed", "skipped"], ["started", "failed"]),
        subscription("reviews", ["comment"], ["resolved"], ["edited"]),
      ]),
    ],
    expected: "partial selection, 2/4 comparable, 3 shared, 2 missing, 2 unexpected, 4/7 mismatched, supplied sets only",
  },
];

export const question = "How closely do our webhook subscriptions match the expected events? Join rows by alias. Selection is partial if either selectionState is partial, otherwise complete. Count all expected rows as selected. A row is comparable only if its subscription is complete, explicitly covers every expected event and contains no unknown status. Sum across comparable rows only. Shared events are expected and present, missing events are expected and confirmed_absent, unexpected events are present but outside expectations. Mismatches equal missing plus unexpected. Union equals shared plus mismatches. Return raw counts without reducing fractions. Reply exactly '<state> selection, <comparable>/<selected> comparable, <shared> shared, <missing> missing, <unexpected> unexpected, <mismatches>/<union> mismatched, supplied sets only'.";
