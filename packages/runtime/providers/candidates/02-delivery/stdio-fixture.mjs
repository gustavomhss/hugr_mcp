// A single synthetic tool, isolated from production registry.
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createLocalServer } from "../../../src/server.ts";
import { collectors } from "./index.mjs";
import { cases, mockIO } from "./fixtures.mjs";
import { collectTask, bindTask } from "../../tasks/bind.mjs";
const c=cases[0],id="02-delivery/github",entry=collectors[id];
const data=await collectTask({id,entry,kind:entry.kind,options:c.options,connection:{}},mockIO(c));
const server=createLocalServer(new Map([[entry.name,bindTask(id,entry,data)]]));
await server.connect(new StdioServerTransport());
