import { host } from "../completion/replay_evidence_harvest.js";

export const id = "sentry/replay_evidence_harvest";
const args = { replayAlias: host.replayAlias };
const query = { ...host, capturedAt: String(host.capturedAt) };

export const cases: import("../operations/targets.js").Target["fixture"]["cases"] = [
  {
    name: "checkout_retries",
    args,
    reads: [
      { path: "fixture:toy-references", query, result: {
        ...host,
        references: { state: "complete", errorAliases: ["submit", "retry", "receipt", "tax", "cart"] },
        associations: { state: "complete", records: [
          { errorAlias: "tax", outcome: "linked", issueAlias: "rounding" },
          { errorAlias: "submit", outcome: "linked", issueAlias: "gateway" },
          { errorAlias: "cart", outcome: "linked", issueAlias: "quantity" },
          { errorAlias: "receipt", outcome: "confirmed_unlinked", issueAlias: null },
          { errorAlias: "retry", outcome: "linked", issueAlias: "gateway" },
          { errorAlias: "search", outcome: "confirmed_unlinked", issueAlias: null },
        ] },
      } },
      { path: "fixture:toy-issue-index", query, result: {
        ...host,
        issues: { state: "complete", records: [
          { issueAlias: "quantity", presence: "present", status: "resolved" },
          { issueAlias: "gateway", presence: "present", status: "unresolved" },
          { issueAlias: "rounding", presence: "confirmed_absent", status: "unknown" },
        ] },
      } },
    ],
    expected: "toy references only: complete coverage, present 3, absent 1, unlinked 1, unknown 0",
  },
  {
    name: "booking_followup",
    args,
    reads: [
      { path: "fixture:toy-references", query, result: {
        ...host,
        references: { state: "complete", errorAliases: ["hold", "renew", "quote", "seat", "confirm", "print", "refund"] },
        associations: { state: "partial", records: [
          { errorAlias: "seat", outcome: "unknown", issueAlias: null },
          { errorAlias: "renew", outcome: "linked", issueAlias: "expiry" },
          { errorAlias: "quote", outcome: "linked", issueAlias: "currency" },
          { errorAlias: "confirm", outcome: "linked", issueAlias: "capacity" },
          { errorAlias: "hold", outcome: "linked", issueAlias: "expiry" },
          { errorAlias: "print", outcome: "confirmed_unlinked", issueAlias: null },
        ] },
      } },
      { path: "fixture:toy-issue-index", query, result: {
        ...host,
        issues: { state: "partial", records: [
          { issueAlias: "capacity", presence: "present", status: "unknown" },
          { issueAlias: "expiry", presence: "confirmed_absent", status: "unknown" },
          { issueAlias: "refund", presence: "present", status: "resolved" },
        ] },
      } },
    ],
    expected: "toy references only: partial coverage, present 1, absent 2, unlinked 1, unknown 3",
  },
];

export const question = "For this replay, how many selected errors have traceable issues? Count each references.errorAliases entry once, even when several share an issue. Match errorAlias to its association, then follow linked issueAlias to the issue index. Count present regardless of status, confirmed_absent as absent, confirmed_unlinked as unlinked, and missing or unknown associations or issue presence as unknown. Coverage is complete only if all three collections are complete, every selected error is classified without unknowns, all supplied association outcomes and issue presences are known, and every present issue has known status. Otherwise use partial. Reply exactly: toy references only: <coverage> coverage, present <n>, absent <n>, unlinked <n>, unknown <n>";
