// Synthetic alerts:read. One GET per selected alert in one organization, up to eight.
// Non-atomic configuration samples only. No trigger, delivery or noise measurements.
// https://docs.sentry.io/api/monitors/fetch-an-alert/
// https://docs.sentry.io/api/monitors/create-an-alert-for-an-organization/ (frequency values only)
import { type Read, ReadFailure } from "../replay.js";

export const host = { organizationId: "42", alertIds: ["101", "102", "103"] };
const args = { belowMinutes: 30 };
function alert(id: string, frequency: number | null, enabled = true, organizationId = "42"): Read {
  return {
    path: "/api/0/organizations/42/workflows/" + id + "/",
    result: { id, type: "alert", organizationId, enabled, config: { frequency }, name: "private-fixture" },
  };
}

export const cases: { name: string; args: Record<string, string | number | boolean>; reads: Read[]; expected: string }[] = [
  { name: "short_interval_excludes_disabled", args,
    reads: [alert("101", 5), alert("102", 30), alert("103", 0, false)],
    expected: "enabled_below_30m:1/2 ids:101 disabled:1 unknown:none config_only" },
  { name: "zero_and_boundary", args: { belowMinutes: 5 },
    reads: [alert("101", 5), alert("102", 0), alert("103", 60)],
    expected: "enabled_below_5m:1/3 ids:102 disabled:0 unknown:none config_only" },
  { name: "none_enabled", args,
    reads: [alert("101", 0, false), alert("102", 30, false), alert("103", 60, false)],
    expected: "enabled_below_30m:unavailable ids:none disabled:3 unknown:none config_only" },
  { name: "other_org", args, reads: [alert("101", 5, true, "43")],
    expected: "enabled_below_30m:unavailable ids:none disabled:0 unknown:101=scope_mismatch,102=skipped,103=skipped config_only" },
  { name: "one_timeout", args,
    reads: [alert("101", 10), { path: "/api/0/organizations/42/workflows/102/", result: new ReadFailure("timeout") }, alert("103", 5)],
    expected: "enabled_below_30m:2/2 ids:101,103 disabled:0 unknown:102=timeout config_only" },
  { name: "missing_frequency", args,
    reads: [alert("101", null), alert("102", 60), alert("103", 10, false)],
    expected: "enabled_below_30m:0/1 ids:none disabled:1 unknown:101=missing_frequency config_only" },
];
