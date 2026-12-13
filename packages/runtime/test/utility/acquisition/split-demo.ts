import { targets as completion } from "../completion/targets.js";
import { targets as acquisition } from "./targets.js";
import { compareSplit } from "./split.js";

for (const [group, targets] of Object.entries({ acquisition, completion })) {
  for (const [index] of targets[0]!.fixture.cases.entries()) {
    const result = await compareSplit(index, targets);
    console.log(JSON.stringify({ source: "synthetic", group, round: index + 1, ...result }));
  }
}
