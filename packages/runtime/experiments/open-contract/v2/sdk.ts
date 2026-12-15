import {z} from 'zod'
export {z}

type Labels = Record<string,string>
// Each named tuple is unique independently. Never concatenate components.
type KeyField<T> = Extract<{[P in keyof T]-?: T[P] extends string|number ? P : never}[keyof T],string>
type Constraints<T> = Record<string,readonly [KeyField<T>,...KeyField<T>[]]>
type Source = {claims:Labels,row:z.ZodType,unique:Record<string,readonly string[]>}
type Rows<S extends Record<string,Source>> = {[K in keyof S]:z.output<S[K]['row']>[]}
export function source<T extends z.ZodType>(claims:Labels,row:T,
  unique:Constraints<z.output<T>>){
  return {claims,row,unique}
}

export function define<S extends Record<string,Source>,I extends z.ZodType,O extends z.ZodType>(
  id:string, input:I, sources:S, output:O,
  decide:(data:Rows<S>,input:z.output<I>)=>z.input<O>){
  return {id,input,sources,output,decide}
}

type Feed = {profile:string, role:string, tool:string, claims:Labels, decode:(row:any)=>unknown}
export type Publication={id:string,sources:Record<string,Source>,input:z.ZodType,output:z.ZodType,
  decide:(rows:any,input:any)=>unknown}
export function provider<C extends Publication,K extends keyof C['sources'] & string>(
  contract:C,role:K,tool:string,profile:string,decoys:Record<string,Labels>,
  decode:(row:any)=>z.input<C['sources'][K]['row']>):Feed[]{
  const claims=contract.sources[role].claims
  const make=(profile:string,claims:Labels)=>({profile,role,tool,claims,decode})
  return [make(profile,claims),...Object.entries(decoys).map(([id,diff])=>make(id,{...claims,...diff}))]
}
