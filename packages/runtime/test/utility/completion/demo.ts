import { compareAcquisition } from "../acquisition/comparison.js";
import { targets } from "./targets.js";

for (const [index] of targets[0]!.fixture.cases.entries()) {
  const result = await compareAcquisition(index, targets);
  console.log(JSON.stringify({ source: "synthetic", round: index + 1, ...result }));
}
