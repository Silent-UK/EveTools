// Store only fields consumed by personalAlerts and the character list.
export function compactSnapshot(kind,raw){
 const d=JSON.parse(raw);
 if(kind==='wallet')return JSON.stringify({balance:d?.balance});
 if(kind==='skills')return JSON.stringify({skills:{total_sp:d?.skills?.total_sp},queue:d?.queue});
 if(kind==='industry')return JSON.stringify({jobs:d?.jobs});
 if(kind==='market')return JSON.stringify({history:d?.history?.filter?.(o=>o?.state==='expired'&&!o.is_corporation)});
 if(kind==='pi'&&Array.isArray(d))return JSON.stringify(d.map(p=>({planet_id:p.planet_id,pins:p.pins?.filter?.(x=>x.extractor_details).map(x=>({pin_id:x.pin_id,extractor_details:true,expiry_time:x.expiry_time}))})));
 return raw;
}
export function workspaceStore(db){
 db.exec(`CREATE TABLE IF NOT EXISTS workspace_revision(user_id INTEGER PRIMARY KEY REFERENCES users ON DELETE CASCADE, revision INTEGER DEFAULT 0, roster INTEGER DEFAULT 0, changed INTEGER DEFAULT 0);
 CREATE TABLE IF NOT EXISTS snapshot_brief(character_id INTEGER,kind TEXT,data TEXT,updated INTEGER,PRIMARY KEY(character_id,kind),FOREIGN KEY(character_id,kind) REFERENCES snapshots ON DELETE CASCADE);
 CREATE INDEX IF NOT EXISTS delegate_user ON group_admins(user_id,group_id);`);
 db.function('brief',(kind,data)=>{try{return compactSnapshot(kind,data)}catch{return data}});
 // Connection-local triggers keep standalone SQLite maintenance independent of Node functions.
 for(const op of ['INSERT','UPDATE']){
  db.exec(`CREATE TEMP TRIGGER brief_${op} AFTER ${op} ON snapshots WHEN NEW.kind IN ('wallet','industry','market','skills','pi')
   BEGIN INSERT INTO snapshot_brief VALUES(NEW.character_id,NEW.kind,brief(NEW.kind,NEW.data),NEW.updated)
   ON CONFLICT(character_id,kind) DO UPDATE SET data=excluded.data,updated=excluded.updated; END;`);
 }
 for(const [table,key] of Object.entries({characters:'user_id',snapshots:'character_id',sync_errors:'character_id',jobs:'character_id',character_subscriptions:'character_id',character_groups:'character_id',character_training_time:'character_id',character_order:'character_id',page_preferences:'user_id',notification_dismissals:'user_id',users:'id'})){
  if(!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table))continue;
  for(const op of ['INSERT','UPDATE','DELETE']){
   if(table==='users'&&op!=='UPDATE')continue;
   const roster=table==='characters'&&op==='UPDATE'?'(OLD.user_id IS NOT NEW.user_id OR OLD.id IS NOT NEW.id)':String(Number(table==='characters'||table==='users'));
   const refs=op==='DELETE'?['OLD']:op==='INSERT'?['NEW']:['OLD','NEW'];
   const ids=refs.map(ref=>ref+'.'+key).join(',');
   const condition=table==='users'?' WHEN OLD.main_id IS NOT NEW.main_id':table==='characters'&&op==='UPDATE'?' WHEN OLD.user_id IS NOT NEW.user_id OR OLD.id IS NOT NEW.id OR OLD.reconnect IS NOT NEW.reconnect OR OLD.scopes IS NOT NEW.scopes OR OLD.name IS NOT NEW.name':'';
   db.exec(`CREATE TEMP TRIGGER rev_${table}_${op} AFTER ${op} ON ${table}${condition} BEGIN
    INSERT INTO workspace_revision(user_id,revision,roster,changed)
    SELECT id,1,${roster},(case when ${roster} then unixepoch()*1000 else 0 end) FROM users WHERE id IN (${key==='character_id'?'SELECT user_id FROM characters WHERE id IN ('+ids+')':ids})
    ON CONFLICT(user_id) DO UPDATE SET revision=revision+1,roster=roster+excluded.roster,changed=max(changed,excluded.changed); END;`);
  }
 }
}
// Fill older rows only for the active account. Missing summaries always fall back to the full snapshot.
export function warmBriefs(db,user){
 db.prepare(`INSERT OR IGNORE INTO snapshot_brief SELECT s.character_id,s.kind,brief(s.kind,s.data),s.updated
 FROM characters c JOIN snapshots s ON c.id=s.character_id LEFT JOIN snapshot_brief b USING(character_id,kind)
 WHERE c.user_id=? AND s.kind IN ('wallet','skills','industry','market','pi') AND b.kind IS NULL LIMIT 24`).run(user);
}

// Milliseconds until an alert could change without a database write.
export function alertDelay(rows,pilots,now=Date.now()){
 const day=86400000;
 let next=Math.min(now+day,now-now%day+day);
 function at(t){if(t>now&&t<next)next=t;}
 for(const r of rows){
  at(r.updated+7200001);
  for(const den of r.data||[]){
   at(Date.parse(den.reinforcement_timer?.end));
   for(const o of den.operations||[]){const end=Date.parse(o.expires);at(end-43200000);at(end);}
  }
 }
 for(const {snapshots:s} of pilots){
  for(const r of Object.values(s))at(r.updated+7200001);
  for(const q of s.skills?.data?.queue||[]){const end=Date.parse(q.finish_date);at(end-2*day+1);at(end);}
  for(const j of s.industry?.data?.jobs||[])at(Date.parse(j.end_date));
  for(const o of s.market?.data?.history||[]){const end=Date.parse(o.issued)+o.duration*day;at(end);at(end+day);}
  for(const p of s.pi?.data||[])for(const pin of p.pins||[])at(Date.parse(pin.expiry_time));
 }
 return next-now;
}
