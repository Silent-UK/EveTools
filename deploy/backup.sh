#!/usr/bin/env bash
set -euo pipefail
umask 077
data=/var/lib/evetools
out=/var/backups/evetools
key=/etc/evetools/backup.key
[[ -s "$key" && -s "$data/tools.sqlite" ]]
install -d -m 700 "$out"
exec 8>"$out/.lock"
flock -n 8 || exit 1
tmp=$(mktemp -d "$out/.check.XXXXXXXX")
trap 'rm -rf -- "$tmp"' EXIT

python3 - "$data/tools.sqlite" "$tmp/source" <<'PY'
import sqlite3,sys
with sqlite3.connect('file:'+sys.argv[1]+'?mode=ro',uri=True) as source,sqlite3.connect(sys.argv[2]) as dest:
 source.backup(dest,pages=256)
PY
/usr/bin/node --input-type=module - "$tmp" "$key" <<'JS'
import {createCipheriv,randomBytes} from 'node:crypto';
import {readFileSync,writeFileSync,appendFileSync,createReadStream,createWriteStream} from 'node:fs';
import {pipeline} from 'node:stream/promises';
const [root,keyPath]=process.argv.slice(2),key=readFileSync(keyPath);
if(key.length!==32)throw Error('Expected a 32-byte backup key');
const file=root+'/archive',iv=randomBytes(12),enc=createCipheriv('aes-256-gcm',key,iv);
writeFileSync(file,iv);
await pipeline(createReadStream(root+'/source'),enc,createWriteStream(file,{flags:'a'}));
appendFileSync(file,enc.getAuthTag());
JS
/usr/bin/node /usr/local/lib/evetools-restore.mjs "$tmp/archive" "$key" "$tmp/restore"
cmp "$tmp/source" "$tmp/restore"
python3 - "$tmp/restore" <<'PY'
import sqlite3,sys
with sqlite3.connect(sys.argv[1]) as db:
 if db.execute('pragma integrity_check').fetchall()!=[('ok',)]:raise SystemExit('Backup integrity error')
 if db.execute('pragma foreign_key_check').fetchone():raise SystemExit('Backup foreign key error')
 db.execute('select id from users limit 1').fetchone()
PY
mv "$tmp/archive" "$out/tools-$(date -u +%Y%m%dT%H%M%SZ).sqlite.enc"
runuser -u evetools -- touch "$data/.backup-verified"
find "$out" -maxdepth 1 -type f -name 'tools-????????T??????Z.sqlite.enc' -mtime +30 -delete
