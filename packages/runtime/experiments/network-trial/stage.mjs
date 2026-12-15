import {seed} from '../real-trial/backend.mjs'
import {scenarios} from './scenarios.mjs'
const d=process.argv[3]
const {entries}=scenarios(d,await import('./'+d+'/cases.mjs'))
seed(entries.map(e=>({...e,ref:d+e.ref})))
