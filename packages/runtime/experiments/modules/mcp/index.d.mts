import type {Server} from '@modelcontextprotocol/sdk/server/index.js'
import type {Capability,Definition} from '@hugr/contracts'
export type Options={name:string;version?:string;timeoutMs?:number;maxActive?:number;maxBytes?:number;tools:readonly (Capability<any,any>|Definition<any,any>)[]}
export function create(options:Options):Server
export function serve(options:Options):Promise<Server>
