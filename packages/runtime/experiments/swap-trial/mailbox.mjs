// Test adapter for isolated hosted agents. Only public model packets cross
// this boundary. Each worker writes its complete JSON by atomic rename.
import {readFileSync,writeFileSync,existsSync} from 'node:fs'
import {setTimeout as sleep} from 'node:timers/promises'
import {join} from 'node:path'

const folder=process.argv[2]
writeFileSync(join(folder,'input.json'),readFileSync(0),{mode:0o600,flag:'wx'})
const answer=join(folder,'answer.json')
while (!existsSync(answer)) await sleep(250)
process.stdout.write(readFileSync(answer))
