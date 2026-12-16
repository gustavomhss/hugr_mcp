import './freeze.mjs'
import {sparse,sorted,domains} from './catalog.mjs'
import {registry} from '../exchange/registry.mjs'
import {readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const published=process.argv.includes('--published')
const docs=published?sorted([...sparse,...domains.flatMap(d=>JSON.parse(readFileSync('authors/p'+d+'0/batch.json')))]):sparse
const file=published?'catalog.json':'sparse.json'
registry(docs)
if(process.argv.includes('--verify'))assert.deepEqual(JSON.parse(readFileSync(file)),docs)
else writeFileSync(file,JSON.stringify(docs,null,2)+'\n',{flag:'wx'})
console.log(file,docs.length)
