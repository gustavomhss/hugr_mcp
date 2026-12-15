export type Reference = Readonly<{source:string;id:string;sha256:string}>
export function digest(value:unknown):string
export function evidence(max?:number):{add(source:string,id:string,row:unknown):Reference;list():Reference[]}
