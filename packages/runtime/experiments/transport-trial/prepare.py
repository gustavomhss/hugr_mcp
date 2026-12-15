"""Build the isolated handoff directories for a new author run."""
from pathlib import Path
import shutil,sys
dest=Path(sys.argv[1])
for arm in sys.argv[3:]:
    directory=dest/arm
    directory.mkdir(parents=True)
    domain='abc'[int(arm[1])-1]
    hybrid=arm[0]=='h'
    files=['COMMON.md',domain+'/SPEC.md','../open-contract/tools.json']
    files+=['hybrid.md','../open-contract/v2/sdk.ts'] if hybrid else (['library.md','transport.d.ts'] if arm[0]=='t' else ['direct.md','TRANSPORT.md'])
    if len(sys.argv)>2 and sys.argv[2]=='extend':
        files+=[domain+'/NEXT.md','submissions/'+arm+'/contract.ts']
        if not hybrid:files+=['submissions/'+arm+'/adapter.ts']
    else:files+=[domain+'/FIRST.md']
    for src in files:shutil.copyfile(src,directory/Path(src).name)
