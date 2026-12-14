// Run under the checkout loader only at package build time.
import { bundle } from "./bundle.mjs";
process.stdout.write(await bundle({ local: true }));
