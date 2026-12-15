"""Optional source size comparison. Requires tiktoken and o200k_base."""
from pathlib import Path
import json
import tiktoken

codec = tiktoken.get_encoding("o200k_base")
base = Path(__file__).parent
def measure(files):
    texts = [f.read_text() for f in files]
    return dict(tokens=sum(len(codec.encode_ordinary(t)) for t in texts),
                bytes=sum(len(t.encode()) for t in texts))

out = {}
for mode in ("hugr", "raw"):
    for model in ("luna", "astra"):
        arm = model + "-" + mode
        out[arm] = {
            "brief": measure([base / "common.md", base / (mode+".md")]),
            "amendment": measure([base / "audit.md"]),
            "reviewNote": measure([base / "review.md"] + ([base / "limits.md"] if mode=="hugr" else [])),
        }
        for step in ("create", "audit", "review"):
            files = list((base / "submissions").glob(arm+"-"+step+".*"))
            assert len(files) == (2 if mode == "hugr" else 1)
            out[arm][step] = measure(files)
print(json.dumps(out, indent=2))
