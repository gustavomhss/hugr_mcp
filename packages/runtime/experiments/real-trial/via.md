Your assigned library is the HuGR bridge. Import {open} from './bridge.mjs'.
const session=await open({servers}) establishes all sessions, discovers and
allowlists. session.catalog contains {server,tool,pin,descriptor} for each.
Inside read use const op=session.operation(), then await op.call(server,tool,args,'text')
to get a single text block string. Omitting 'text' uses structuredContent or
JSON.parse on one text block. call rejects errors and wrong tools, enforces
budgets. await session.close() for cleanup. No SDK imports.
