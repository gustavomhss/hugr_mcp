"""Check the pinned public Linux job timings using read-only gh requests."""
import json
import subprocess
from pathlib import Path

names = ["mcp-runtime", "aws-cloudwatch", "sentry", "stripe", "vercel"]


def select(jobs):
    selected = []
    for name in names:
        job, = [j for j in jobs if j["name"] == "Workspace / @hugr/" + name]
        if job["conclusion"] != "success":
            raise ValueError("Incomplete job")
        selected.append([job[k] for k in ("id", "started_at", "completed_at")])
    return selected


if __name__ == "__main__":
    frozen = json.loads(Path(__file__).with_name("jobs.json").read_text())
    if frozen["jobs"] != names:
        raise ValueError("Job list changed")
    for run, attempt, created, *jobs in frozen["runs"]:
        path = f"repos/gustavomhss/hugr_mcp/actions/runs/{int(run)}/attempts/{int(attempt)}"
        record = json.loads(subprocess.check_output(["gh", "api", path]))
        actual = json.loads(subprocess.check_output(["gh", "api", path + "/jobs?per_page=100"]))
        if record["created_at"] != created or record["conclusion"] != "success" or select(actual["jobs"]) != jobs:
            raise ValueError(f"Run {run} differs from frozen cohort")
    print("Matched all pinned job timestamps")
