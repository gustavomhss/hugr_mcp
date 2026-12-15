import type {z} from 'zod'
export type Definition<I extends z.ZodObject,O extends z.ZodObject> = {
  name:string;description:string;version?:number;input:I;output:O
  run:(args:z.output<I>,context:{signal?:AbortSignal})=>z.input<O>|Promise<z.input<O>>
}
export interface Capability<I extends z.ZodObject,O extends z.ZodObject> {
  readonly version:number
  readonly fingerprint:string
  readonly descriptor:{name:string;description:string;inputSchema:object;outputSchema:object;annotations:{readOnlyHint:true}}
  invoke(args:z.input<I>,context?:{signal?:AbortSignal}):Promise<z.output<O>>
}
export function capability<I extends z.ZodObject,O extends z.ZodObject>(def:Definition<I,O>):Capability<I,O>
