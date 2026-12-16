"""Copy immutable submissions only. Never rewrite a lock or decision."""
from pathlib import Path
import shutil,json,sys
for tag in sys.argv[2:]:
    src=Path(sys.argv[1])/tag
    dest=Path('authors')/tag
    dest.mkdir(parents=True,exist_ok=True)
    def unchanged(name,ref):
        assert (src/name).read_bytes()==Path(ref).read_bytes(),name
    unchanged('registry.mjs','../exchange/registry.mjs')
    unchanged('client.mjs','../exchange/cli.mjs')
    unchanged('catalog.json','catalog.json' if tag.startswith('w') else 'sparse.json')
    for name in ['decision.mjs','subscription.json','refusal.json','actions.ndjson']:
        if (src/name).is_file():shutil.copyfile(src/name,dest/name)
    batch=[r for f in sorted((src/'catalog.json.d').glob('*.json')) for r in json.loads(f.read_text())]
    if (dest/"batch.json").exists():assert json.loads((dest/"batch.json").read_text())==batch
    (dest/"batch.json").write_text(json.dumps(batch,indent=2,ensure_ascii=False)+'\n')
