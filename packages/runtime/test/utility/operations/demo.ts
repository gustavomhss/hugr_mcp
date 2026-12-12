import { compare } from "./runner.js";
import { targets } from "./targets.js";

for (const [index] of targets[0]!.fixture.cases.entries()) {
  const result = await compare(index);
  console.log(JSON.stringify({ source: "synthetic", round: index + 1, ...result }));
}
