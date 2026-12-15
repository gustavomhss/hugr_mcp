"""Submitted source files, not inference cost. tiktoken 0.13.0."""
import json
from pathlib import Path
import tiktoken
root = Path(__file__).parent
codec = tiktoken.get_encoding('o200k_base')
def size(file):
    src = file.read_text()
    return dict(tokens=len(codec.encode_ordinary(src)), bytes=len(src.encode()),
                nonblank=sum(bool(line.strip()) for line in src.splitlines()))
print(json.dumps({arm:size(root/'submissions'/arm/'solution.mjs')
                  for arm in ['direct','via']},indent=2))
