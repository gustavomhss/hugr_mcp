import { type Read, ReadFailure } from "../replay.js";

// Synthetic AWS Query mapping: GET path = Action, string parameters, XML
// instanceStatusSet/item flattened into an array. One ID, no MaxResults.
// Only the two status summaries at read time, no uptime, storage or cause.
// https://docs.aws.amazon.com/AWSEC2/latest/APIReference/API_DescribeInstanceStatus.html
// https://docs.aws.amazon.com/AWSEC2/latest/APIReference/API_InstanceStatusSummary.html
// https://docs.aws.amazon.com/AWSEC2/latest/APIReference/API_InstanceState.html
export const host = {
  accountAlias: "example", region: "us-east-1", allowedInstanceId: "i-1234567890abcdef0",
};
const args = { instanceId: "i-1234567890abcdef0" };
const query = { "InstanceId.1": "i-1234567890abcdef0", IncludeAllInstances: "true" };
const path = "DescribeInstanceStatus";
const running = {
  ...args, instanceState: { name: "running", code: 16 }, availabilityZone: "us-east-1a",
  eventsSet: [{ description: "private-fixture" }],
};
const ok = { status: "ok" };
const impaired = { status: "impaired" };
const statusRead = (row: object): Read[] => [{ path, query, result: { instanceStatusSet: [row] } }];

export const cases: {
  name: string; args: Record<string, string | number | boolean>; reads: Read[]; expected: string;
}[] = [
  { name: "system-impaired", args, expected: "SYSTEM_IMPAIRED",
    reads: statusRead({ ...running, systemStatus: impaired, instanceStatus: ok }) },
  { name: "instance-impaired-system-pending", args, expected: "INSTANCE_IMPAIRED",
    reads: statusRead({ ...running, systemStatus: { status: "initializing" }, instanceStatus: impaired }) },
  { name: "both-ok", args, expected: "BOTH_OK",
    reads: statusRead({ ...running, systemStatus: ok, instanceStatus: ok }) },
  { name: "missing-instance-check", args, expected: "INCOMPLETE",
    reads: statusRead({ ...running, systemStatus: ok }) },
  { name: "stopped", args, expected: "NOT_RUNNING",
    reads: statusRead({ ...args, instanceState: { name: "stopped", code: 80 } }) },
  { name: "timeout", args, expected: "UNKNOWN/timeout",
    reads: [{ path, query, result: new ReadFailure("timeout") }] },
];
