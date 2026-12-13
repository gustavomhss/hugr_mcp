import { type Read, ReadFailure } from "../replay.js";

// Single local fixture port for two synthetic ledgers at one revision.
// Only red, blue and gold are in scope. Omitted or null entries are unknown.
// No external contract or inference beyond these supplied membership flags.
export const host = { book: "toy-sample", revision: 7 };
const args = { book: "toy-sample" };
const path = "fixture:ledger-pair";
const declared = { red: true, blue: true, gold: false };
const recorded = { red: true, blue: false, gold: true };
function pair(left: object, right: object, revision = 7): Read[] {
  return [{ path, result: {
    declared: { ...host, flags: left, note: "private-fixture" },
    recorded: { ...host, revision, flags: right },
  } }];
}

export const cases: {
  name: string; args: Record<string, string | number | boolean>; reads: Read[]; expected: string;
}[] = [
  { name: "opposite-discrepancies", args, reads: pair(declared, recorded),
    expected: "1 in both, 1 declared only, 1 recorded only, 0 in neither, 0 unknown. Toy ledgers only." },
  { name: "known-absence", args, reads: pair(declared, declared),
    expected: "2 in both, 0 declared only, 0 recorded only, 1 in neither, 0 unknown. Toy ledgers only." },
  { name: "missing-and-null", args, reads: pair({ red: null, gold: false }, recorded),
    expected: "0 in both, 0 declared only, 1 recorded only, 0 in neither, 2 unknown. Toy ledgers only." },
  { name: "no-recorded-flags", args, reads: pair(declared, {}),
    expected: "0 in both, 0 declared only, 0 recorded only, 0 in neither, 3 unknown. Toy ledgers only." },
  { name: "different-revisions", args, reads: pair(declared, recorded, 6),
    expected: "Comparison unavailable (scope_mismatch). Toy ledgers only." },
  { name: "timeout", args, reads: [{ path, result: new ReadFailure("timeout") }],
    expected: "Comparison unavailable (timeout). Toy ledgers only." },
];
