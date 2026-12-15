export class ReadError extends Error { code:string; status?:number }
type Query = Record<string,string|number|boolean|readonly (string|number)[]|undefined>
type Parse<T> = (json:unknown, headers:Headers)=>T
export function client(opts:{origin:string;headers?:HeadersInit;signal?:AbortSignal;timeoutMs?:number;maxReads?:number;maxBytes?:number;retry?:number[];backoffMs?:number;fetchImpl?:typeof fetch}):{
  readonly reads:number
  get<T=unknown>(path:string, options?:{query?:Query;parse?:Parse<T>}):Promise<T>
  pages<T=unknown>(path:string, options?:{query?:Query;cursor?:string;maxPages?:number;maxRows?:number;parse?:Parse<{items:T[];next:string|number|null}>}):Promise<T[]>
}
