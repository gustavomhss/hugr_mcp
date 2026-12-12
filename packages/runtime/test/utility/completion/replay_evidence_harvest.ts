// Two independent toy collections at a fixed capture time.
import { type Read, ReadFailure } from "../replay.js";

export const description = "Join toy error references to supplied issue aliases and distinguish confirmed gaps from unknown links.";
export const limitation = /toy references only/;
export const host = { scopeAlias: "example", replayAlias: "toy", capturedAt: 2000 };
const args = { replayAlias: host.replayAlias };
const path = "fixture:toy-references";
const query = { scopeAlias: "example", replayAlias: "toy", capturedAt: "2000" };

const complete = {
  references: { state: "complete", errorAliases: ["a", "b", "c"] },
  associations: { state: "complete", records: [
    { errorAlias: "a", outcome: "linked", issueAlias: "x" },
    { errorAlias: "b", outcome: "linked", issueAlias: "y" },
    { errorAlias: "c", outcome: "confirmed_unlinked", issueAlias: null },
  ] },
  issues: { state: "complete", records: [
    { issueAlias: "x", presence: "present", status: "resolved" },
    { issueAlias: "y", presence: "confirmed_absent", status: "unknown" },
  ] },
};
function projection(data: typeof complete & { replayAlias?: string }, note?: string): Read[] {
  const { issues, ...references } = data;
  const first = { path, query, result: { ...host, ...references, ...(note ? { note } : {}) } };
  if (references.replayAlias || references.associations.state === "unavailable") return [first];
  return [first, { path: "fixture:toy-issue-index", query, result: { ...host, issues } }];
}

export const cases: { name: string; args: Record<string, string | number | boolean>; reads: Read[]; expected: string }[] = [
  { name: "comparison", args, reads: projection(complete, "private-fixture"),
    expected: "toy references only: complete coverage, present 1, absent 1, unlinked 1, unknown 0" },
  { name: "partial", args, reads: projection({ ...complete, issues: { state: "partial", records: [] } }),
    expected: "toy references only: partial coverage, present 0, absent 0, unlinked 1, unknown 2" },
  { name: "missing_links", args, reads: projection({ ...complete, associations: { state: "unavailable", records: [] } }),
    expected: "toy references only: partial coverage, present 0, absent 0, unlinked 0, unknown 3" },
  { name: "contradiction", args, reads: projection({ ...complete, issues: { ...complete.issues, state: "unavailable" } }),
    expected: "toy references only: unavailable:malformed" },
  { name: "wrong_scope", args, reads: projection({ ...complete, replayAlias: "other" }),
    expected: "toy references only: unavailable:scope_mismatch" },
  { name: "timeout", args, reads: [{ path, query, result: new ReadFailure("timeout") }],
    expected: "toy references only: unavailable:timeout" },
];
