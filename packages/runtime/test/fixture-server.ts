// Child process used by the stdio conformance test; not a production entrypoint.
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createLocalServer } from "../src/server.js";
import { fixtureRegistry } from "./fixture.js";
await createLocalServer(fixtureRegistry()).connect(new StdioServerTransport());
