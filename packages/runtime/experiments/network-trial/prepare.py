"""Recreate each isolated author kit, excluding hidden data and peer submissions."""
import sys,shutil,subprocess
from pathlib import Path
for tag in sys.argv[2:]:
    step,m,d=tag[:3]
    target=Path(sys.argv[1])/tag
    target.mkdir(parents=True)
    def copy(src,name=None):
        shutil.copyfile(src,target/(name or Path(src).name))
    copy('COMMON.md')
    copy(d+'/CORE.md')
    if m=='h':copy('../open-contract/v2/sdk.ts')
    else:copy('../transport-trial/transport.d.ts')
    if step=='p':
        copy('publish-'+m+'.md','JOB.md')
        continue
    copy(m+d+'/contract.ts')
    if step=='u':
        copy(d+'/'+tag[3]+'.md','TASK.md')
        copy('consumer.md','JOB.md')
    else:
        copy('integrate-'+m+'.md','JOB.md')
        spec="import {layout} from './layout.mjs'; import * as D from './"+d+"/cases.mjs';console.log(layout(D).spec("+str(int(step=='r'))+"))"
        (target/'LAYOUT.md').write_bytes(subprocess.check_output(['node','--input-type=module','-e',spec]))
