"""Build a reproducible fresh-install ZIP from the Git index. Never scan the working directory."""
from pathlib import Path
import gzip, hashlib, json, subprocess, sys, zipfile
from io import BytesIO

output = Path(sys.argv[1] if len(sys.argv)>1 else 'dist')
output.mkdir(exist_ok=True,parents=True)
listing = subprocess.check_output(['git','ls-files','--stage','-z']).decode().split('\0')
files = {}
for entry in listing:
    if not entry:
        continue
    meta,name = entry.split('\t',1)
    mode,sha,stage = meta.split()
    path = Path(name)
    if stage!='0' or mode not in ('100644','100755') or path.is_absolute() or '..' in path.parts:
        raise SystemExit('Unsupported index entry '+name)
    if name.startswith('.github/'):
        continue
    if path.parts[0] not in ('lib','public','scripts','docs','tests','vendor','deploy','server.mjs','README.md','AGENTS.md','LICENSE','.env.example','.gitignore','.gitattributes','package.json','package-lock.json'):
        raise SystemExit('Unexpected release path '+name)
    if name not in ('vendor/vyraj/runtime/data/sde.mjs','vendor/vyraj/src/data/sde.ts') and any(p in ('data','node_modules','.git','uploads') for p in path.parts) or path.name.startswith('.env') and name!='.env.example' or name.endswith(('.log','.sqlite','.db','.pem','.key','.bak')):
        raise SystemExit('Private file '+name)
    files[name]=subprocess.check_output(['git','cat-file','blob',sha])
if json.loads(gzip.decompress(files['lib/moon-surveys.json.gz']))['rows']:
    raise SystemExit('Non-empty moon surveys')
for name in ['lib/sde-catalog.json.gz','lib/fitting-source.zip','LICENSE','vendor/vyraj/NOTICE.md','deploy/SETUP.md','.env.example']:
    if not files[name]:
        raise SystemExit('Missing '+name)
with zipfile.ZipFile(BytesIO(files['lib/fitting-source.zip'])) as src:
    for item in src.namelist():
        name=item.removeprefix('tools-source/')
        if name not in files or src.read(item)!=files[name]:
            raise SystemExit('Untracked or stale embedded source '+name)
version=json.loads(files['package.json'])['version']
archive=output/('EveTools-v'+version+'.zip')
with zipfile.ZipFile(archive,'w') as z:
    for name,content in sorted(files.items()):
        info=zipfile.ZipInfo(name)
        info.create_system=3
        info.external_attr=(0o100755 if name.endswith('.sh') else 0o100644)<<16
        z.writestr(info,content)
digest=hashlib.sha256(archive.read_bytes()).hexdigest()
(output/'SHA256SUMS.txt').write_bytes((digest+'  '+archive.name+'\n').encode())
print(archive,len(files),'files',digest)
