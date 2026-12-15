"""Estimate edited source tokens separately from whole files and inference."""
from pathlib import Path
import difflib
import json
import tiktoken

root = Path(__file__).parent
codec = tiktoken.get_encoding('o200k_base')

def read(path):
    return codec.encode_ordinary(path.read_text()) if path.exists() else []

def change(old, new):
    # Count both sides of replaced spans. No whitespace normalization.
    n = sum(block.size for block in difflib.SequenceMatcher(None, old, new, autojunk=False).get_matching_blocks())
    return dict(previous=len(old), delivered=len(new), inserted=len(new)-n, removed=len(old)-n,
                touched=len(new)+len(old)-2*n)

def record(arm):
    files = {}
    for step, previous in [('base','review'),('feb',None),('apr','base' if arm.startswith('luna') else 'review'),('may','feb')]:
        sums = {}
        for ext in ['js','json']:
            new = root/'patches'/(arm+'-'+step+'.'+ext)
            if not new.exists():
                continue
            directory = root.parent/'submissions' if previous=='review' else root/'patches'
            old = read(directory/(arm+'-'+previous+'.'+ext)) if previous else []
            for key,v in change(old,read(new)).items():
                sums[key] = sums.get(key,0)+v
        if sums: files[step] = sums
    return files

print(json.dumps({arm:record(arm) for arm in ['luna-hugr','luna-raw','astra-hugr','astra-raw']},indent=2))
