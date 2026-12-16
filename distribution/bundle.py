"""Wrap a local operational archive and generate its desktop registry descriptor."""
import argparse
import hashlib
import json
from pathlib import Path
import tarfile
import zipfile

root = Path(__file__).resolve().parent
files = {"bin/hugr-mcp.mjs", "lib/local-decisions.mjs", "LICENSE", "THIRD_PARTY_LICENSES.md",
         "README.md", "examples/refunds.source.json", "package.json"}


def sha256(data):
    return hashlib.sha256(data).hexdigest()


def package_entries(archive, version):
    receipt_path = archive.with_name("build-receipt.json")
    receipt_bytes = receipt_path.read_bytes()
    receipt = json.loads(receipt_bytes)
    data = archive.read_bytes()
    digest = sha256(data)
    checksums = f"{digest}  {archive.name}\n{sha256(receipt_bytes)}  build-receipt.json\n"
    if (archive.with_name("SHA256SUMS").read_text() != checksums
            or receipt["archive"] != {"file": archive.name, "sha256": digest, "bytes": len(data)}
            or receipt["packageName"] != "hugr-mcp" or receipt["version"] != version
            or archive.name != f"hugr-mcp-{version}.tgz"):
        raise ValueError("Archive, receipt, checksums or version disagree")
    entries = {}
    with tarfile.open(archive, "r:gz") as package:
        for member in package:
            name = member.name.partition("package/")[2]
            if (member.name != "package/" + name or not member.isfile()
                    or name not in files or name in entries):
                raise ValueError("Unexpected archive entry: " + member.name)
            entries[name] = package.extractfile(member).read()
    records = [{"path": name, "sha256": sha256(content), "bytes": len(content)}
               for name, content in sorted(entries.items())]
    if entries.keys() != files or records != receipt["files"]:
        raise ValueError("Archive contents disagree with build receipt")
    return entries


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--write-registry", action="store_true",
                        help="Create server.json alongside the bundle. Otherwise compare it.")
    args = parser.parse_args()
    descriptor = json.loads((root.parent / "server.json").read_bytes())
    version = descriptor["version"]
    url = f"https://github.com/gustavomhss/hugr_mcp/releases/download/v{version}/hugr-mcp.mcpb"
    if descriptor["packages"] != [{"registryType": "mcpb", "identifier": url, "transport": {"type": "stdio"}}]:
        raise ValueError("Expected a digest-free template for the matching release asset")
    entries = package_entries(args.archive, version)
    for name in ["manifest.json", "start.mjs"]:
        entries[name] = (root / "mcpb" / name).read_bytes()
    for name in ["manifest.json", "package.json"]:
        metadata = json.loads(entries[name])
        if metadata["name"] != "hugr-mcp" or metadata["version"] != version:
            raise ValueError("Mismatched package identity: " + name)
    case = (root.parent / "packages/runtime/examples/investigation.json").read_bytes()
    if sha256(case) != "efdad53d7ccee17385bc38e7aedcb0d7d685bf2cb5a3e517b47d609b9a9c3480":
        raise ValueError("Expected the reviewed synthetic case")
    entries["investigation.json"] = case
    with zipfile.ZipFile(args.output, "x") as bundle:
        for name, data in sorted(entries.items()):
            info = zipfile.ZipInfo(name)  # Fixed timestamp and uncompressed bytes.
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            bundle.writestr(info, data)
    digest = sha256(args.output.read_bytes())
    descriptor["packages"][0]["fileSha256"] = digest
    registry = args.output.with_name("server.json")
    if args.write_registry:
        with registry.open("x", encoding="utf-8") as output:
            output.write(json.dumps(descriptor, indent=2) + "\n")
    elif json.loads(registry.read_bytes()) != descriptor:
        raise ValueError("Bundle does not match generated server.json")
    print(digest, args.output)


if __name__ == "__main__":
    main()
