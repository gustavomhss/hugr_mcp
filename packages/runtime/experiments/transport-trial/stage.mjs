import {seed} from '../real-trial/backend.mjs'
import {suite} from './suite.mjs'
const letter=process.argv[3]
if(!/^[abc]$/.test(letter))throw Error('domain')
const {entries,tests}=suite(await import('./'+letter+'/cases.mjs'))
if(tests.length!==400)throw Error('suite size')
seed(entries.map(e=>({...e,ref:letter+e.ref})))
