"""Isolated handoff with command audit. The same client and prompt go to every participant."""
from pathlib import Path
import sys,shutil
for tag in sys.argv[2:]:
    stage,d,n=tag
    p=Path(sys.argv[1])/tag
    p.mkdir(parents=True)
    shutil.copyfile('catalog.json' if stage=='w' else 'sparse.json',p/'catalog.json')
    for f in ['registry.mjs','GUIDE.md']:shutil.copyfile('../exchange/'+f,p/f)
    shutil.copyfile('../exchange/cli.mjs',p/'client.mjs')
    shutil.copyfile('BRIEF.md',p/'BRIEF.md')
    shutil.copyfile(d+'/'+n+'.md',p/'TASK.md')
    (p/'cli.mjs').write_text("""import {appendFileSync} from 'node:fs'
appendFileSync('actions.ndjson',JSON.stringify(process.argv.slice(2))+'\\n')
await import('./client.mjs')
""")
