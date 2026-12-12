import { type Read, ReadFailure } from "../replay.js";

// Synthetic ListProvisionedConcurrencyConfigs maps to GET
// /2019-09-30/functions/{FunctionName}/provisioned-concurrency?List=ALL&MaxItems=32
// https://docs.aws.amazon.com/lambda/latest/api/API_ListProvisionedConcurrencyConfigs.html
// https://docs.aws.amazon.com/lambda/latest/api/API_ProvisionedConcurrencyConfigListItem.html
// First page only for one function. Compare each alias/version independently.
// LastModified dates configuration edits. Neither freshness nor availability is known.
export const host = { functionArn: "arn:aws:lambda:us-east-1:123456789012:function:invoice-import" };
const path = "ListProvisionedConcurrencyConfigs";
const query = { FunctionName: host.functionArn, MaxItems: "32" };
const args = { functionName: "invoice-import" };
const blue = {
  FunctionArn: host.functionArn + ":blue", Status: "READY",
  RequestedProvisionedConcurrentExecutions: 8, AllocatedProvisionedConcurrentExecutions: 8,
  AvailableProvisionedConcurrentExecutions: 0, LastModified: "2026-01-01T10:00:00Z",
};
const green = {
  FunctionArn: host.functionArn + ":green", Status: "FAILED", StatusReason: "private-fixture",
  RequestedProvisionedConcurrentExecutions: 5, AllocatedProvisionedConcurrentExecutions: 0,
};
const version = {
  FunctionArn: host.functionArn + ":42", Status: "IN_PROGRESS",
  RequestedProvisionedConcurrentExecutions: 3, AllocatedProvisionedConcurrentExecutions: 8,
};

export const cases: {
  name: string; args: Record<string, string | number | boolean>; reads: Read[]; expected: string;
}[] = [
  {
    name: "offsetting-allocation-gaps", args,
    reads: [{ path, query, result: { ProvisionedConcurrencyConfigs: [blue, green, version] } }],
    expected: "Listed allocations: 1 matched, 1 below, 1 above, 0 unknown",
  },
  {
    name: "missing-allocation", args,
    reads: [{ path, query, result: { ProvisionedConcurrencyConfigs: [
      blue, { FunctionArn: green.FunctionArn, RequestedProvisionedConcurrentExecutions: 5 },
    ] } }],
    expected: "Listed allocations: 1 matched, 0 below, 0 above, 1 unknown",
  },
  {
    name: "more-configurations", args,
    reads: [{ path, query, result: { ProvisionedConcurrencyConfigs: [version], NextMarker: "private-fixture" } }],
    expected: "First page only: 0 matched, 0 below, 1 above, 0 unknown",
  },
  {
    name: "empty-list", args,
    reads: [{ path, query, result: { ProvisionedConcurrencyConfigs: [] } }],
    expected: "No allocation configurations listed",
  },
  {
    name: "foreign-function", args,
    reads: [{ path, query, result: { ProvisionedConcurrencyConfigs: [
      blue, { ...green, FunctionArn: host.functionArn + "-other:green" },
    ] } }],
    expected: "Allocation comparison unavailable (scope_mismatch)",
  },
  {
    name: "list-timeout", args,
    reads: [{ path, query, result: new ReadFailure("timeout") }],
    expected: "Allocation comparison unavailable (timeout)",
  },
];
