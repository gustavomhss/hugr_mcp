"""Build the desktop extension from the pinned public release. No install scripts."""
import hashlib
import json
from pathlib import Path
import sys
import tarfile
import zipfile

root = Path(__file__).resolve().parent
archive, output = map(Path, sys.argv[1:])
if hashlib.sha256(archive.read_bytes()).hexdigest() != "af8e555cd56a2264f6801e9b5c94ef9d1b1b24089e975b43f95890b3d280c63d":
    raise ValueError("Expected the public HuGR MCP 1.1.0 archive")
entries = {name: (root / "mcpb" / name).read_bytes() for name in ["manifest.json", "start.mjs"]}
case = (root.parent / "packages/runtime/examples/investigation.json").read_bytes()
if hashlib.sha256(case).hexdigest() != "efdad53d7ccee17385bc38e7aedcb0d7d685bf2cb5a3e517b47d609b9a9c3480":
    raise ValueError("Expected the 1.1.0 synthetic case")
entries["investigation.json"] = case
with tarfile.open(archive, "r:gz") as package:
    for name in ["bin/hugr-mcp.mjs", "lib/local-decisions.mjs", "LICENSE", "THIRD_PARTY_LICENSES.md",
                 "README.md", "examples/refunds.source.json", "package.json"]:
        entries[name] = package.extractfile("package/" + name).read()
if json.loads(entries["manifest.json"])["version"] != json.loads(entries["package.json"])["version"]:
    raise ValueError("Mismatched versions")
with zipfile.ZipFile(output, "x") as bundle:
    for name, data in sorted(entries.items()):
        info = zipfile.ZipInfo(name, date_time=(2026, 12, 13, 0, 0, 0))
        info.create_system = 3
        info.external_attr = 0o100644 << 16
        bundle.writestr(info, data)
digest = hashlib.sha256(output.read_bytes()).hexdigest()
print(digest, output)
descriptor = json.loads((root.parent / "server.json").read_bytes())
if descriptor["packages"][0]["fileSha256"] != digest:
    raise ValueError("Bundle digest does not match server.json")
