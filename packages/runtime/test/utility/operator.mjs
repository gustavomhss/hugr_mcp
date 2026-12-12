import { deliver } from "./operator.ts";
import { cases } from "./paired.ts";

for (const task of cases) console.log(JSON.stringify({ scenario: task.id, ...await deliver(task) }));
