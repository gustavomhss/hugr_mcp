export type Source={contract:string,server:string,org:string,snapshot:string,profile:string,sha256:string,locator:unknown}
export type Servers=Record<string,{command:string,args:string[],allow:string[]}>
export function openTransport(servers:Servers): Promise<{
  prepare(source:Source,tool:string):()=>Promise<unknown[]>
  close():Promise<void>
}>
