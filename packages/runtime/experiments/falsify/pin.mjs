// Supplemental preflight for the conventional client. Retain original
// public table declarations outside the replacement package.
import {isDeepStrictEqual} from 'node:util'
export function accepts(expected,installed) {
  return expected.every(({c})=>installed.every(p=>
    p.entries.some(next=>next.c.id===c.id&&isDeepStrictEqual(next.c,c))))
}
