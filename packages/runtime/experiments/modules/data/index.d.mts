export function index<T,K>(rows:Iterable<T>,key:(row:T)=>K,equal?:(a:T,b:T)=>boolean):Map<K,T>
export function group<T,K>(rows:Iterable<T>,key:(row:T)=>K):Map<K,T[]>
export function reconcile<K,L,R>(left:ReadonlyMap<K,L>,right:ReadonlyMap<K,R>):{matched:[L,R][];leftOnly:L[];rightOnly:R[]}
export function sumInt(values:Iterable<number>):number
export function mapLimit<T,R>(items:readonly T[],concurrency:number,fn:(item:T,i:number,signal:AbortSignal)=>Promise<R>|R,signal?:AbortSignal):Promise<R[]>
