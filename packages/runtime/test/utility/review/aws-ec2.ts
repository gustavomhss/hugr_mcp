import { type Read, ReadFailure } from "../replay.js";

// Simulated AWS Query GET: path = Action, addressesSet/item flattened into an array.
// Only three fixed test aliases. Omitted associationId does not prove spare capacity.
// https://docs.aws.amazon.com/AWSEC2/latest/APIReference/API_DescribeAddresses.html
// https://docs.aws.amazon.com/AWSEC2/latest/APIReference/API_Address.html
export const host = {
  accountAlias: "test-account", region: "us-east-1", selection: "test-capacity",
  allocations: ["test-alpha", "test-beta", "test-gamma"],
};
const args = { selection: "test-capacity" };
const path = "DescribeAddresses";
const query = { "AllocationId.1": "test-alpha", "AllocationId.2": "test-beta", "AllocationId.3": "test-gamma" };
const a = { allocationId: "test-alpha", associationId: "test-binding-a" };
const b = { allocationId: "test-beta" };
const c = { allocationId: "test-gamma", associationId: "test-binding-c" };
function sample(...addressesSet: object[]): Read[] {
  return [{ path, query, result: { addressesSet, requestId: "private-fixture" } }];
}

export const cases: {
  name: string; args: Record<string, string | number | boolean>; reads: Read[]; expected: string;
}[] = [
  { name: "mixed-binding-reports", args, reads: sample(c, b, a),
    expected: "3 selected, 2 with binding ID, 1 without ID, 0 missing, 0 ambiguous. Spare capacity unknown." },
  { name: "missing-and-duplicate", args, reads: sample(a, b, { ...b, associationId: "test-binding-b" }),
    expected: "3 selected, 1 with binding ID, 0 without ID, 1 missing, 1 ambiguous. Spare capacity unknown." },
  { name: "unclear-binding", args, reads: sample({ ...a, associationId: null }, b, c),
    expected: "3 selected, 1 with binding ID, 1 without ID, 0 missing, 1 ambiguous. Spare capacity unknown." },
  { name: "empty-response", args, reads: sample(),
    expected: "3 selected, 0 with binding ID, 0 without ID, 3 missing, 0 ambiguous. Spare capacity unknown." },
  { name: "outside-selection", args, reads: sample(a, { allocationId: "test-other" }),
    expected: "Counts unavailable (identity_mismatch). Spare capacity unknown." },
  { name: "timeout", args, reads: [{ path, query, result: new ReadFailure("timeout") }],
    expected: "Counts unavailable (timeout). Spare capacity unknown." },
];
