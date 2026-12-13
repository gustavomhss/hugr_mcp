import { compareTrials } from "./compare-trials.js";
import { sentryFixture, sentryTrials } from "./sentry-tasks.js";

export async function compareSentry(lines: unknown[]) {
  return compareTrials(lines, "sentry", sentryTrials, sentryFixture);
}
