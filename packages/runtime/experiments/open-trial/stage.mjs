import {seed} from '../real-trial/backend.mjs'
import {suite} from './suite.mjs'
import * as alpha from './alpha/cases.mjs'
import * as beta from './beta/cases.mjs'
seed([alpha,beta].flatMap((x,i)=>suite(x).entries.map(e=>({...e,ref:(i?'b':'a')+e.ref}))))
