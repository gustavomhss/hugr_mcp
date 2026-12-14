// Run under the checkout loader only at package build time.
import { bundle } from "./bundle.mjs";
if (process.argv[2] === "--demo-reports") {
  const { demoReports } = await import("./reports.mjs");
  process.stdout.write(JSON.stringify(await demoReports()));
} else {
  process.stdout.write(await bundle({ local: true }));
}
