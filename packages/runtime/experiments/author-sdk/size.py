"""Optional descriptive source measurement with tiktoken 0.13.0."""
import json
import subprocess
import tempfile
from pathlib import Path
import tiktoken

base = Path(__file__).parent
codec = tiktoken.get_encoding('o200k_base')
def size(file):
    source = file.read_text()
    return dict(bytes=len(source.encode()), nonblank=sum(bool(s.strip()) for s in source.splitlines()),
                tokens=len(codec.encode_ordinary(source)))

paths = [*sorted((base/'submissions').glob('*/*.mjs')), base/'sdk/index.mjs',
         base/'sdk/README.md', base/'pack.mjs', base/'brief/task.md']
results = {str(f.relative_to(base)):size(f) for f in paths}
with tempfile.TemporaryDirectory() as tmp:
    directory = Path(tmp)/'control'
    subprocess.run(['node', '--input-type=module', '-e',
                    "import {control} from './control.mjs'; control(process.argv[1])", str(directory)],
                   cwd=base, check=True)
    for file in sorted(directory.glob('*.mjs')):
        results['control/'+file.name] = size(file)
print(json.dumps(results, indent=2))
