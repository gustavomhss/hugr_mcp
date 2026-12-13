import { deliver } from "./operator.ts";
import { operatorCases } from "./operator-cases.ts";
import { cases } from "./paired.ts";

const verified = process.argv[2] === "--verified";
for (const task of verified ? [...cases, ...operatorCases] : cases) {
  console.log(JSON.stringify({ scenario: task.id, ...await deliver(task, verified) }));
}
