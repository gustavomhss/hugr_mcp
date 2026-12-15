import {createConnection} from 'node:net'
import {createInterface} from 'node:readline'
import {appendFileSync} from 'node:fs'
const [path,id,log]=process.argv.slice(2)
const socket=createConnection(path)
socket.pipe(process.stdout)
socket.on('end',()=>process.exit())
for await(const line of createInterface({input:process.stdin})){
  const m=JSON.parse(line)
  if(m.method==='tools/call')appendFileSync(log,JSON.stringify([id,m.params.name,m.params.arguments])+'\n')
  socket.write(line+'\n')
}
socket.end()
