import { type Read, ReadFailure } from "../replay.js";

// https://supabase.com/docs/reference/api/v1-get-a-function
// One synthetic edge_functions:read lookup per case. Pilot timestamps use epoch ms.
// Project binding comes from the scoped reader and URL. No build or runtime verification.
export const host = {
  allowedSlug: "receipt-sync",
  projectRef: "abcdefghijklmnopqrst",
  functionId: "edcba987-6543-4123-8123-123456789abc",
  asOfMs: 1_800_000_000_000,
};
const path = "/v1/projects/abcdefghijklmnopqrst/functions/receipt-sync";
const args = { slug: "receipt-sync", expectedVersion: 12 };
const row = {
  id: host.functionId, slug: "receipt-sync", name: "private-fixture", status: "ACTIVE",
  version: 12, created_at: 1_700_000_000_000, updated_at: 1_799_999_900_000,
};
export const cases: {
  name: string; args: Record<string, string | number | boolean>; reads: Read[]; expected: string;
}[] = [
  {
    name: "active-version-match", args,
    reads: [{ path, result: { ...row, verify_jwt: true, import_map: false } }],
    expected: "ACTIVE:v12:match:import_map=false:verify_jwt=true",
  },
  {
    name: "throttled-older-version", args,
    reads: [{ path, result: { ...row, status: "THROTTLED", version: 9, verify_jwt: false, import_map: true } }],
    expected: "THROTTLED:v9:below:import_map=true:verify_jwt=false",
  },
  {
    name: "removed-newer-version", args,
    reads: [{ path, result: { ...row, status: "REMOVED", version: 13, import_map: false } }],
    expected: "REMOVED:v13:above:import_map=false:verify_jwt=unknown",
  },
  {
    name: "flags-unreported", args, reads: [{ path, result: row }],
    expected: "ACTIVE:v12:match:import_map=unknown:verify_jwt=unknown",
  },
  {
    name: "wrong-function", args, reads: [{ path, result: { ...row, slug: "other" } }],
    expected: "unknown:identity_mismatch",
  },
  {
    name: "metadata-timeout", args, reads: [{ path, result: new ReadFailure("timeout") }],
    expected: "unknown:timeout",
  },
];
