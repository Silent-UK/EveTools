"""Package only public CCP tables. Run from the repository root with the official JSONL export."""
import gzip, hashlib, json, sqlite3, subprocess, sys, tempfile, zipfile
from datetime import datetime
from pathlib import Path

archive = Path(sys.argv[1]).resolve()
with zipfile.ZipFile(archive) as z:
    meta = json.loads(z.read('_sde.jsonl'))
    meta['release'] = datetime.fromisoformat(meta['releaseDate'].replace('Z','+00:00')).strftime('%Y%m%dT%H%M%SZ')
    if str(meta['buildNumber']) not in archive.name:
        raise ValueError('Include the CCP build number in the archive filename')
    with archive.open('rb') as source:
        meta['sha256'] = hashlib.file_digest(source,'sha256').hexdigest()
    def rows(table):
        return map(json.loads, z.open(table+'.jsonl'))
    names = {r['_key']:r['name']['en'] for r in rows('mapSolarSystems')}
    effects = {11:'Low slots',12:'High slots',13:'Mid slots',2663:'Rigs',3772:'Subsystems'}
    slots = {r['_key']:effects[e['effectID']] for r in rows('typeDogma') for e in r.get('dogmaEffects',[]) if e['effectID'] in effects}
with tempfile.TemporaryDirectory() as temp:
    stage = Path(temp)
    (stage/'lib').mkdir()
    for script in ['import-sde','import-manufacturing-recipes','import-mining-recipes','build-fitting-data','build-station-locations','build-moon-celestials']:
        subprocess.run([sys.executable,str(Path('scripts',script+'.py').resolve()),str(archive)],cwd=stage,check=True)
    with sqlite3.connect(stage/'data/catalog.sqlite') as db:
        data = {t:db.execute('SELECT * FROM '+t+' ORDER BY id').fetchall() for t in ['types','schematics','operations']}
    db.close()
    if not all(data.values()) or not names or not slots:
        raise ValueError('Incomplete public tables')
    meta['counts'] = {t:len(r) for t,r in data.items()}
    (stage/'lib/sde-catalog.json.gz').write_bytes(gzip.compress(json.dumps(data,separators=(',',':')).encode(),mtime=0))
    (stage/'lib/sde-release.json').write_text(json.dumps(meta,indent=2)+'\n',encoding='utf8')
    for name,table in [('system-names',names),('fitting-slots',slots)]:
        (stage/'lib'/f'{name}.json').write_text(json.dumps(table,sort_keys=True),encoding='utf8')
    for file in (stage/'lib').iterdir():
        Path('lib',file.name).write_bytes(file.read_bytes())
