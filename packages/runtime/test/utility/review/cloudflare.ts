// https://www.cloudflarestatus.com/api and https://www.cloudflarestatus.com/openapi/v2.yaml
// Synthetic public status page, one most-recent-50 feed. Only closed incident
// lifetimes are timed. Neither historical completeness nor user impact is known.
import { type Read, ReadFailure } from "../replay.js";

export const host = { pageId: "simulated001", since: "2026-10-02T10:00:00Z", until: "2026-10-02T11:00:00Z" };
const args = { pageId: host.pageId };
const path = "/api/v2/incidents.json";
const page = { id: host.pageId, updated_at: "2026-10-02T12:00:00Z" };
function closed(id: string, start: string, end: string) {
  return { id, page_id: page.id, status: "resolved", name: "private-fixture",
    started_at: "2026-10-02T" + start + ":00Z", resolved_at: "2026-10-02T" + end + ":00Z" };
}
const feed = (...incidents: object[]): Read => ({ path, result: { page, incidents } });
const open = { ...closed("third", "10:40", "10:45"), status: "monitoring", resolved_at: null };

export const cases: { name: string; args: Record<string, string | number | boolean>; reads: Read[]; expected: string }[] = [
  { name: "clipped-overlapping-reports", args, reads: [feed(
    closed("last", "10:50", "11:15"), closed("middle", "10:10", "10:35"),
    closed("first", "09:40", "10:20"), closed("prior", "09:10", "10:00"),
  )], expected: "3 closed incidents overlap in 2 spans totaling 2700s, 0 unknown ends before cutoff. Recent feed only, downtime unknown." },
  { name: "open-and-missing-resolution", args, reads: [feed(
    open, { ...closed("second", "10:25", "10:30"), resolved_at: null }, closed("first", "10:00", "10:03"),
  )], expected: "1 closed incident overlaps in 1 span totaling 180s, 2 unknown ends before cutoff. Recent feed only, downtime unknown." },
  { name: "only-open", args, reads: [feed(open)],
    expected: "No timed overlap, 1 unknown end before cutoff. Recent feed only, downtime unknown." },
  { name: "empty-feed", args, reads: [feed()],
    expected: "Empty recent feed, downtime unknown." },
  { name: "foreign-page", args, reads: [feed({ ...open, page_id: "simulated002" })],
    expected: "Incident timing unavailable (page_mismatch)." },
  { name: "timeout", args, reads: [{ path, result: new ReadFailure("timeout") }],
    expected: "Incident timing unavailable (timeout)." },
];
