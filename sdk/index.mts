import type {Catalog,Metrics} from './catalog.mjs'

export type SourceId = keyof Catalog
type Path<S extends SourceId> = keyof Catalog[S] & string
type Scalar<S extends SourceId> = Exclude<Path<S>, `${string}[]${string}`>
type Keys<S extends SourceId> = {
  [K in Path<S>]: NonNullable<Catalog[S][K]> extends number|string ? K : never
}[Path<S>]
type Op = 'eq'|'gt'|'lt'
type Condition<S extends SourceId, F extends Path<S>> = {
  [K in F]: [field: K, op: NonNullable<Catalog[S][K]> extends number ? Op : 'eq', value: NonNullable<Catalog[S][K]>]
}[F]
type Predicate = ({field:string}|{metric:string}) & {op:Op,value:unknown}
type Spec = {on?:string[],where?:Predicate[],require?:Predicate[]}

class Source<S extends SourceId> {
  constructor(readonly source:S, readonly spec:Spec={}) {}
  on(...keys:[Keys<S>,...Keys<S>[]]){
    if(this.spec.on) throw Error('duplicate on')
    return new Source(this.source,{...this.spec,on:keys})
  }
  private append(key:'where'|'require',test:Predicate): Source<S>{
    return new Source(this.source,{...this.spec,[key]:[...this.spec[key]??[],test]})
  }
  where(...[field,op,value]:Condition<S,Path<S>>){
    return this.append('where',{field,op,value})
  }
  require(...[field,op,value]:Condition<S,Scalar<S>>){
    return this.append('require',{field,op,value})
  }
  metric(metric:Metrics[S],op:Op,value:number){
    return this.append('where',{metric,op,value})
  }
}

export function from<S extends SourceId>(id:S){ return new Source(id) }

type Sources = Record<string, {source:SourceId, spec:Spec}>
type Ref<T extends Sources> = {
  [A in keyof T & string]: `${A}.${Path<T[A]['source']>}`
}[keyof T & string]
type Value<T extends Sources,R> = R extends `${infer A extends keyof T & string}.${infer K}`
  ? K extends keyof Catalog[T[A]['source']] ? Catalog[T[A]['source']][K] : never : never
type Options = {pageSize:number,maxRows?:number,coverage?:'verified',auditKeys?:boolean}
declare const row:unique symbol
export type RowOf<Q extends {readonly [row]?:unknown}> = NonNullable<Q[typeof row]>

export function query<const T extends Sources, const P extends Record<string,Ref<NoInfer<T>>>>(
  sources:T, select:P, {maxRows,...output}:Options
){
  const from=Object.entries(sources).map(([as,{source,spec}])=>({as,source,...spec}))
  const plan={operation:'compose' as const,from,select,output,
    ...maxRows===undefined?{}:{join:{mode:'many_to_many' as const,maxRows}}}
  return plan as typeof plan & {readonly [row]?:{ -readonly [C in keyof P]:Value<T,P[C]> }}
}
