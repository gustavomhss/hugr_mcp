import { readFileSync } from "node:fs";
import { compareTrials } from "../compare-trials.ts";
import { setup, trials } from "./tasks.ts";

if (process.argv.length !== 3) throw Error("Supply one complete eight.jsonl receipt");
const lines = readFileSync(process.argv[2], "utf8").trim().split("\n").map(line => JSON.parse(line));
console.log(JSON.stringify(await compareTrials(lines, "eight", trials, setup), null, 2));
