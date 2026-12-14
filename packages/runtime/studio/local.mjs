import { bundle } from "./bundle.mjs";
import { startStudio } from "./server.mjs";
const { url } = await startStudio(await bundle({ local: true }));
console.log(
  "Open this private Studio link locally. Keep it private while the server is running.\n" +
    url +
    "\nStop with Ctrl+C.",
);
