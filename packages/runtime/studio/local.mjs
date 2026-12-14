import { bundle } from "./bundle.mjs";
import { launchStudio } from "./server.mjs";
await launchStudio(await bundle({ local: true }));
