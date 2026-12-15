"""Build the isolated handoff directories for a new author run."""
from pathlib import Path
import shutil,sys
dest=Path(sys.argv[1])
for arm in ['h1','h2','d1','d2']:
    directory=dest/arm
    directory.mkdir(parents=True)
    domain='alpha' if arm[1]=='1' else 'beta'
    hybrid=arm[0]=='h'
    files=['COMMON.md',domain+'/SPEC.md','../open-contract/tools.json']
    files+=['hybrid.md','../open-contract/sdk.ts'] if hybrid else ['direct.md','TRANSPORT.md']
    if len(sys.argv)>2 and sys.argv[2]=='extend':
        files+=[domain+'/NEXT.md','submissions/'+arm+'/contract.ts']
        if not hybrid:files+=['submissions/'+arm+'/adapter.ts']
    else:files+=[domain+'/FIRST.md']
    for src in files:shutil.copyfile(src,directory/Path(src).name)
