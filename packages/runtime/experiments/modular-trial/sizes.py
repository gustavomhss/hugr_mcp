"""Source only, excluding research, reasoning, tests and prompts."""
import json
from pathlib import Path
import tiktoken
codec = tiktoken.get_encoding('o200k_base')
base = Path(__file__).parent
def measure(path):
    src = path.read_text()
    return {'tokens':len(codec.encode_ordinary(src)), 'bytes':len(src.encode()),
            'nonblank':sum(bool(line.strip()) for line in src.splitlines())}
out = {str(p.relative_to(base)):measure(p) for p in sorted((base/'submissions').glob('*/*.mjs'))}
out['modules'] = {p.parent.name:measure(p) for p in sorted((base.parent/'modules').glob('*/index.mjs'))}
print(json.dumps(out,indent=2))
