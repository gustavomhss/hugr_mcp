import { projection } from "../../offline/collection-projection.js";
import { SandboxCommandAgeInput, assessSandboxCommandAge } from "./snapshot.js";

export const { request, policy, read, review } = projection(
  "fixture:vercel/creation-ages", SandboxCommandAgeInput, assessSandboxCommandAge, "creation age only",
  ({ counts, coverage, ageThresholdSeconds }) => {
    const ratio = counts.determinate ? `${counts.exceeds}/${counts.determinate} determinate` : "unknown";
    return `${coverage.state} coverage, running above ${ageThresholdSeconds}s ${ratio}, ` +
      `${counts.unknown} unknown, ${counts.identityMatchedCommands} identity matches`;
  },
  input => `age-${input.ageThresholdSeconds}`, input => input.capturedAt,
);
