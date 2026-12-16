from pathlib import Path
import sys,shutil
for tag in sys.argv[2:]:
    m,d,b=tag
    src=Path(sys.argv[1])/tag
    dest=Path('authors')/tag
    dest.mkdir(parents=True)
    if b=='u':
        names=['decision.mjs','log.ndjson','selection.json','refusal.json']
    else:
        ext='json' if m=='h' else 'ts'
        if b=='r':
            assert (src/('original.'+ext)).read_bytes()==(Path('authors')/(m+d+'x')/('publish.'+ext)).read_bytes()
        names=['publish.'+ext,'refusal.json']
    for name in names:
        if (src/name).exists():shutil.copyfile(src/name,dest/name)
    if m=='t' and b!='u':
        assert Path('library.ts').read_bytes()==(src/'library.ts').read_bytes()
        shutil.copyfile('library.ts',dest/'library.ts')
        if b=='r':shutil.copyfile(src/'original.ts',dest/'original.ts')
