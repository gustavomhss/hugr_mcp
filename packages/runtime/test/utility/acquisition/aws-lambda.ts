import { type Read, ReadFailure } from "../replay.js";

// Synthetic GetFunctionConcurrency maps to GET /2019-09-30/functions/{FunctionName}/concurrency.
// https://docs.aws.amazon.com/lambda/latest/api/API_GetFunctionConcurrency.html
// https://docs.aws.amazon.com/lambda/latest/dg/configuration-concurrency.html
// One fixed ARN per host. AWS returns no resource identity or sample time, so binding
// relies on the scoped reader. Demand is supplied concurrent executions, not telemetry.
export const host = { functionArn: "arn:aws:lambda:us-east-1:123456789012:function:invoice-import" };
const args = { functionName: "invoice-import", demand: 25 };
const path = "GetFunctionConcurrency";
const query = { FunctionName: host.functionArn };

export const cases: {
  name: string; args: Record<string, string | number | boolean>; reads: Read[]; expected: string;
}[] = [
  { name: "reservation-below-demand", args,
    reads: [{ path, query, result: { ReservedConcurrentExecutions: 18, note: "private-fixture" } }],
    expected: "Reserved concurrency 18 is 7 below supplied demand 25. Live usage unknown." },
  { name: "reservation-above-demand", args: { ...args, demand: 12 },
    reads: [{ path, query, result: { ReservedConcurrentExecutions: 18 } }],
    expected: "Reserved concurrency 18 is 6 above supplied demand 12. Live usage unknown." },
  { name: "exact-reservation", args,
    reads: [{ path, query, result: { ReservedConcurrentExecutions: 25 } }],
    expected: "Reserved concurrency 25 matches supplied demand 25. Live usage unknown." },
  { name: "explicit-zero", args,
    reads: [{ path, query, result: { ReservedConcurrentExecutions: 0 } }],
    expected: "Reserved concurrency 0 is 25 below supplied demand 25. Live usage unknown." },
  { name: "reservation-omitted", args,
    reads: [{ path, query, result: {} }],
    expected: "Reservation unknown (value omitted). Live usage unknown." },
  { name: "timeout", args,
    reads: [{ path, query, result: new ReadFailure("timeout") }],
    expected: "Reservation unavailable (timeout). Live usage unknown." },
];
