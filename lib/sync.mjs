import {collectDestructions,rememberDens,recentDenHistory} from './structure-destruction.mjs';
import {NOTIFICATIONS_SCOPE} from './customs-office-timers.mjs';
import {addDenReinforcement,applyDenNotifications} from './den-reinforcement.mjs';
import {collectAssetSafety} from './asset-safety.mjs';
import {collectAssetNames} from './asset-names.mjs';
import {collectLoyalty,LOYALTY_SCOPE} from './loyalty.mjs';
import {collectMarket,MARKET_SCOPE} from './personal-market.mjs';
import {syncEnabled} from './management.mjs';
import {collectContracts} from './contracts.mjs';
import {collectWalletHistory} from './wallet-history.mjs';
import {collectMining} from './mining.mjs';
import {launchpadUsage} from "./pi.mjs";
import {extractionProgramme} from "./pi.mjs";
import systemNames from "./system-names.json" with { type: "json" };
import { transaction } from "./store.mjs";
export function syncService(db, eve, cat) {
  let busy = false, denNotificationsBusy=false;
  const syncingDens=new Set();
  const dueDenNotifications=db.prepare(`SELECT c.*,s.data AS dens_data
    FROM snapshots s JOIN characters c ON c.id=s.character_id
    LEFT JOIN den_notification_checks n ON n.character_id=c.id
    LEFT JOIN esi_cache cache ON cache.character_id=c.id AND cache.path='/characters/'||c.id||'/notifications'
    WHERE s.kind='dens' AND c.reconnect=0
      AND instr(c.scopes,?)>0 AND COALESCE(n.next_due,0)<=? AND COALESCE(cache.expires,0)<=?
      AND (json_array_length(s.data)>0 OR EXISTS(SELECT 1 FROM public_cache watch WHERE watch.path='/tools/den-destruction-watch/'||c.id AND watch.expires>?))
    ORDER BY max(COALESCE(n.next_due,0),COALESCE(cache.expires,0)),c.id`);
  const saveDenCheck=db.prepare(`INSERT INTO den_notification_checks(character_id,next_due,checked) VALUES(?,?,?)
    ON CONFLICT(character_id) DO UPDATE SET next_due=excluded.next_due,checked=max(checked,excluded.checked)`);
  const currentDenPilot=db.prepare('SELECT 1 FROM characters WHERE id=? AND user_id=? AND owner_hash=? AND reconnect=0');
  const updateDenData=db.prepare("UPDATE snapshots SET data=? WHERE character_id=? AND kind='dens' AND data=?");

  async function tickDenNotifications(now=Date.now()){
    if(denNotificationsBusy)return;
    const pilot=dueDenNotifications.all(JSON.stringify(NOTIFICATIONS_SCOPE),now,now,now)
      .find(c=>!syncingDens.has(c.id)&&syncEnabled(db,c.user_id,'dens'));
    if(!pilot)return;
    denNotificationsBusy=true;
    let nextDue=now+60000,checked=0;
    try{
      const notices=await eve.get('/characters/'+pilot.id+'/notifications',pilot).catch(()=>null);
      if(!Array.isArray(notices))return;
      const dens=JSON.parse(pilot.dens_data);
      await applyDenNotifications(dens,notices,eve,now);
      if(syncingDens.has(pilot.id)||!currentDenPilot.get(pilot.id,pilot.user_id,pilot.owner_hash)||
         !syncEnabled(db,pilot.user_id,'dens'))return;
      if(!updateDenData.run(JSON.stringify(dens),pilot.id,pilot.dens_data).changes)return;
      await collectDestructions(db,notices,{structures:[...recentDenHistory(db,pilot.id,now),...dens],pilot,cat,eve},now);
      checked=now;
      nextDue=now+600000;
    }finally{
      try{
        if(currentDenPilot.get(pilot.id,pilot.user_id,pilot.owner_hash))saveDenCheck.run(pilot.id,nextDue,checked);
      }finally{denNotificationsBusy=false;}
    }
  }
  const reconnectRetries=new Map();
  let reconnectBusy=false;
  async function tickReconnects(now=Date.now()){
    if(reconnectBusy||!eve.token)return;
    const pilot=db.prepare(`SELECT c.* FROM characters c WHERE c.reconnect=1
      AND EXISTS(SELECT 1 FROM sync_errors e WHERE e.character_id=c.id
       AND e.message LIKE 'ESI returned HTTP 503%') ORDER BY c.id`)
      .all().find(c=>(reconnectRetries.get(c.id)||0)<=now);
    if(!pilot)return;
    reconnectBusy=true;
    reconnectRetries.set(pilot.id,now+300000);
    try{
      await eve.token(pilot);
      const changed=db.prepare('UPDATE characters SET reconnect=0 WHERE id=? AND user_id=? AND owner_hash=?')
        .run(pilot.id,pilot.user_id,pilot.owner_hash);
      if(changed.changes)queue(pilot.user_id,pilot.id,true);
    }catch{
      // A successful refresh is required before clearing the reconnect flag.
    }finally{reconnectBusy=false;}
  }
  async function planet(id) {
    try {
      return await eve.publicGet("/universe/planets/" + id);
    } catch {
      return { name: "Planet " + id };
    }
  }
  async function collect(c, kind) {
    const prefix = "/characters/" + c.id;
    if(kind==='roles'||kind==='titles'){
      const scope=kind==='roles'?'esi-characters.read_corporation_roles.v1':'esi-characters.read_titles.v1';
      if(!JSON.parse(c.scopes).includes(scope))throw Object.assign(Error('Reconnect this pilot for '+kind+' access.'),{status:403});
      const affiliation=await eve.publicGet('/characters/'+c.id),data=await eve.get(prefix+'/'+kind,c);
      if(!Number.isSafeInteger(affiliation.corporation_id))throw Error('Invalid pilot affiliation');
      if(kind==='titles'){if(!Array.isArray(data))throw Error('Invalid titles');return {corporation_id:affiliation.corporation_id,titles:data};}
      let identity={};try{const corporation=await eve.publicGet('/corporations/'+affiliation.corporation_id);identity.corporation_name=corporation.name||null;if(corporation.alliance_id){identity.alliance_id=corporation.alliance_id;identity.alliance_name=(await eve.publicGet('/alliances/'+corporation.alliance_id))?.name||null;}}catch{}
      return {...identity,corporation_id:affiliation.corporation_id,roles:[...new Set(['roles','roles_at_hq','roles_at_base','roles_at_other'].flatMap(key=>data[key]||[]))]};
    }
    if(kind === "market") {
      const saved=db.prepare("SELECT data FROM snapshots WHERE character_id=? AND kind='market'").get(c.id);
      return collectMarket(c,eve,cat,saved?JSON.parse(saved.data):null);
    }
    if(kind === "mining") {
      const saved=db.prepare("SELECT data FROM snapshots WHERE character_id=? AND kind='mining'").get(c.id);
      return collectMining(c,eve,cat,saved?JSON.parse(saved.data):null);
    }
    if(kind === 'contracts'){
      const saved=db.prepare("SELECT data FROM snapshots WHERE character_id=? AND kind='contracts'").get(c.id);
      return collectContracts(c,eve,cat,saved?JSON.parse(saved.data):null);
    }
    if(kind === 'wallet-history'){
      const saved=db.prepare("SELECT data FROM snapshots WHERE character_id=? AND kind='wallet-history'").get(c.id);
      return collectWalletHistory(c,eve,cat,saved?JSON.parse(saved.data):null);
    }
    if(kind==='standings'){
      const data=await eve.get(prefix+'/standings',c);if(!Array.isArray(data)||data.some(row=>!Number.isSafeInteger(row.from_id)||!Number.isFinite(row.standing)))throw Error('Invalid standings response');
      const names={};for(let i=0;i<data.length;i+=1000){try{const result=await eve.request('/universe/names',null,'POST',data.slice(i,i+1000).map(row=>row.from_id));for(const row of result.data)names[row.id]=row.name;}catch{}}return {rows:data.map(row=>({...row,name:names[row.from_id]||'ID '+row.from_id}))};
    }
    if(kind==='fatigue'){const data=await eve.get(prefix+'/fatigue',c);for(const value of Object.values(data))if(value!=null&&!Number.isFinite(Date.parse(value)))throw Error('Invalid fatigue timer');return data;}
    if(kind === 'loyalty')return collectLoyalty(c,eve);
    if(kind === "wallet") {
      if(!JSON.parse(c.scopes).includes("esi-wallet.read_character_wallet.v1")) throw Object.assign(Error("Reconnect this character to enable ISK balances."),{status:403});
      const balance=await eve.get(prefix+"/wallet",c);
      if(typeof balance!=="number" || !Number.isFinite(balance)) throw Error("Invalid wallet balance");
      return {balance};
    }
    if(kind === "clones") {
      if(!["esi-clones.read_clones.v1","esi-clones.read_implants.v1"].every(s=>JSON.parse(c.scopes).includes(s))) throw Object.assign(Error("Reconnect this character to enable Clones."),{status:403});
      const data=await eve.get(prefix+"/clones",c), active=await eve.get(prefix+"/implants",c);
      const skills=await eve.get(prefix+"/skills",c);
      const level=skills.skills.find(s=>s.skill_id===33399)?.active_skill_level||0;
      const implant=id=>({id,name:cat.type(id)?.name||String(id)});
      const clones=[]; const locations=new Map(),regions=new Map(),systems=new Map();
      const previousRow=db.prepare("SELECT data FROM snapshots WHERE character_id=? AND kind='clones'").get(c.id);
      const previous=previousRow?JSON.parse(previousRow.data).clones||[]:[];
      const assetRow=db.prepare("SELECT data FROM snapshots WHERE character_id=? AND kind='assets'").get(c.id);
      const assetNames=assetRow?JSON.parse(assetRow.data).locations||{}:{};
      const readable=name=>typeof name==='string'&&name.trim()&&!/^Location \d+(?:\s|$)/.test(name);
      const fallback=id=>{
        const old=previous.find(clone=>clone.location_id===id&&readable(clone.location));
        const name=readable(assetNames[id])?assetNames[id]:old?.location;
        return {location:name||'Location '+id+' (unavailable)',system_id:old?.system_id,system:old?.system||null,region:old?.region||null,location_unavailable:true};
      };
      for(const clone of data.jump_clones) {
        if(!locations.has(clone.location_id)) {
          try {
            const place=clone.location_type==="station"?await eve.publicGet("/universe/stations/"+clone.location_id):await eve.get("/universe/structures/"+clone.location_id,c);
            const systemId=place.system_id??place.solar_system_id;
            locations.set(clone.location_id,{location:place.name||fallback(clone.location_id).location,system_id:systemId,system:null,region:null});
            if(systemId){
              if(!regions.has(systemId)){
                try {const system=await eve.publicGet('/universe/systems/'+systemId);systems.set(systemId,system.name||null);const constellation=await eve.publicGet('/universe/constellations/'+system.constellation_id);const region=await eve.publicGet('/universe/regions/'+constellation.region_id);regions.set(systemId,region.name||null);}catch{regions.set(systemId,null);}
              }
              locations.get(clone.location_id).region=regions.get(systemId);
              locations.get(clone.location_id).system=systems.get(systemId)||null;
            }
          }
          catch {locations.set(clone.location_id,fallback(clone.location_id));}
        }
        clones.push({...clone,...locations.get(clone.location_id),implants:clone.implants.map(implant)});
      }
      let home_location=null;
      if(data.home_location?.location_id){const home=data.home_location;try{const place=home.location_type==='station'?await eve.publicGet('/universe/stations/'+home.location_id):await eve.get('/universe/structures/'+home.location_id,c);home_location={...home,name:place.name||'Location '+home.location_id};}catch{home_location={...home,name:'Location '+home.location_id+' (unavailable)'};}}
      return {home_location,capacity:skills.skills.reduce((sum,s)=>sum+([24242,33407,73910].includes(s.skill_id)?s.active_skill_level:0),0),clones:clones.sort((a,b)=>a.location.localeCompare(b.location)||(a.name||"").localeCompare(b.name||"")),active_implants:active.map(implant),ready_at:data.last_clone_jump_date?new Date(Date.parse(data.last_clone_jump_date)+(24-level)*3600000).toISOString():null};
    }
    if (kind === "industry") {
      const scopes = JSON.parse(c.scopes);
      if (
        ![
          "esi-industry.read_character_jobs.v1",
          "esi-characters.read_blueprints.v1",
        ].every((s) => scopes.includes(s))
      )
        throw Object.assign(
          Error(
            "Reconnect this character to enable Industry jobs and blueprints.",
          ),
          { status: 403 },
        );
      const jobs = await eve.get(
        prefix + "/industry/jobs?include_completed=false",
        c,
      );
      const blueprints = [];
      let pages = 1;
      for (let page = 1; page <= pages; page++) {
        const result = await eve.request(
          prefix + "/blueprints?page=" + page,
          c,
        );
        if (page === 1) pages = result.pages;
        if (
          !Number.isInteger(pages) ||
          pages < 1 ||
          pages > 10000 ||
          result.pages !== pages
        )
          throw Error("Blueprint pages changed during sync");
        blueprints.push(...result.data);
      }
      if (new Set(blueprints.map((b) => b.item_id)).size !== blueprints.length)
        throw Error("Blueprint inventory changed during sync");
      const names = {};
      const assets = db
        .prepare(
          "SELECT data FROM snapshots WHERE character_id=? AND kind='assets'",
        )
        .get(c.id);
      const saved = assets
        ? JSON.parse(assets.data)
        : { items: [], locations: {} };
      const roots = new Map(
        saved.items.map((a) => [a.item_id, a.root_location_id]),
      );
      for (const id of new Set([
        ...jobs.map((j) => j.station_id),
        ...blueprints.map((b) => roots.get(b.item_id) || b.location_id),
      ])) {
        if (saved.locations[id]) {
          names[id] = saved.locations[id];
          continue;
        }
        try {
          names[id] = (
            id >= 1000000000000
              ? await eve.get("/universe/structures/" + id, c)
              : await eve.publicGet("/universe/stations/" + id)
          ).name;
        } catch {
          names[id] = "Location " + id;
        }
      }
      return {
        jobs: jobs.map((j) => ({
          ...j,
          name:
            cat.type(j.product_type_id || j.blueprint_type_id)?.name ||
            String(j.blueprint_type_id),
          location: names[j.station_id],
        })),
        blueprints: blueprints.map((b) => ({
          ...b,
          name: cat.type(b.type_id)?.name || String(b.type_id),
          root_location_id: roots.get(b.item_id) || b.location_id,
          location: names[roots.get(b.item_id) || b.location_id],
        })),
      };
    }
    if (kind === "skills") {
      const skills = await eve.get(prefix + "/skills", c),
        queue = await eve.get(prefix + "/skillqueue", c),
        attributes = await eve.get(prefix + "/attributes", c);
      return { skills, queue, attributes };
    }
    if (kind === "pi") {
      const list = await eve.get(prefix + "/planets", c),
        rows = [];
      for (const p of list) {
        const detail = await eve.get(prefix + "/planets/" + p.planet_id, c);
        rows.push({ ...p, ...detail, info: await planet(p.planet_id) });
      }
      return rows;
    }
    if (kind === "dens") {
      const list = await eve.get(prefix + "/structures/mercenary-dens", c), operations = [];
      let operationsError = null;
      try {
        const ops=await eve.get(prefix + "/mercenary-tactical-operations", c);
        for(const o of ops.operations) operations.push(await eve.get(prefix + "/mercenary-tactical-operations/" + o.id,c));
      } catch {operationsError="MTO sync incomplete. Sync again to refresh operations.";}

      const rows = [];
      for (const d of list.mercenary_dens) {
        const detail = await eve.get(
          prefix + "/structures/mercenary-dens/" + d.id,
          c,
        );
        rows.push({
          ...detail,
          planet: await planet(d.planet_id),
          operations_error: operationsError,
          operations: operations
            .filter((o) => o.mercenary_den_id === d.id)
            .map((o) => ({
              ...o,
              definition: cat.operation(o.dungeon_type_id),
            })),
        });
      }
      const previous=db.prepare("SELECT data FROM snapshots WHERE character_id=? AND kind='dens'").get(c.id);
      const known=rememberDens(db,c,previous?JSON.parse(previous.data):[],rows);
      const notices=await addDenReinforcement(rows,known,c,eve);
      await collectDestructions(db,notices,{structures:known,pilot:c,cat,eve});
      return rows;
    }
    if (kind === "assets") {
      let items = [],
        pages = 1;
      for (let page = 1; page <= pages; page++) {
        const r = await eve.request(prefix + "/assets?page=" + page, c);
        if (page === 1) pages = r.pages;
        else if (r.pages !== pages)
          throw Error("Asset pages changed during sync; retrying next cycle");
        if (!Number.isInteger(pages) || pages < 1 || pages > 10000)
          throw Error("Invalid ESI asset page count");
        items.push(...r.data);
      }
      if (new Set(items.map((a) => a.item_id)).size !== items.length)
        throw Error("Asset list changed during sync");
      const byId = new Map(items.map((a) => [a.item_id, a])),
        locations = {},
        locationTypes = {};
      for (const item of items) {
        let parent = item,
          visited = new Set();
        while (
          byId.has(parent.location_id) &&
          !visited.has(parent.location_id)
        ) {
          visited.add(parent.location_id);
          parent = byId.get(parent.location_id);
        }
        item.group_id = cat.type(item.type_id)?.group_id || null;
        item.root_location_id = parent.location_id;
      }
      for (const id of new Set(items.map((a) => a.root_location_id))) {
        try {
          const path =
            id >= 1000000000000
              ? "/universe/structures/" + id
              : id>=30000000&&id<34000000?"/universe/systems/"+id:"/universe/stations/" + id;
          const place =
            id >= 1000000000000
              ? await eve.get(path, c)
              : await eve.publicGet(path);
          locations[id] = place.name;
          if (place.type_id) locationTypes[id] = place.type_id;
        } catch {
          locations[id] = "Location " + id + " (name unavailable)";
        }
      }
      const previous=db.prepare("SELECT data FROM snapshots WHERE character_id=? AND kind='assets'").get(c.id);
      const saved=previous?JSON.parse(previous.data):null;
      const naming=await collectAssetNames(items,saved,eve,c);
      const asset_safety=await collectAssetSafety(c,eve,saved);
      return { items, locations, locationTypes, ...naming, asset_safety };
    }
    throw Error("Unknown sync category");
  }
  // One persisted deadline per failed snapshot. Existing cooldowns have no saved
  // Retry-After, so recover them gradually after a conservative initial delay.
  db.exec(`CREATE TABLE IF NOT EXISTS sync_retries(
    character_id INTEGER,kind TEXT,due INTEGER NOT NULL,attempts INTEGER NOT NULL,
    PRIMARY KEY(character_id,kind),
    FOREIGN KEY(character_id,kind) REFERENCES sync_errors(character_id,kind) ON DELETE CASCADE);
    CREATE INDEX IF NOT EXISTS sync_retries_due ON sync_retries(due,character_id);`);
  db.prepare(`INSERT OR IGNORE INTO sync_retries
   SELECT character_id,kind,? + (character_id%60)*1000,1 FROM sync_errors
   WHERE message LIKE 'ESI rate-limit cooldown%' OR message LIKE 'ESI returned HTTP 429%'
   OR message LIKE 'ESI returned HTTP 420%'`).run(Date.now()+60000);
  const removeRetry=db.prepare('DELETE FROM sync_retries WHERE character_id=? AND kind=?');
  const retries=db.prepare('SELECT kind,due,attempts FROM sync_retries WHERE character_id=?');
  const saveRetry=db.prepare('INSERT OR REPLACE INTO sync_retries VALUES(?,?,?,?)');
  async function runCharacter(c,recover=false) {
    const waiting=new Map(retries.all(c.id).map(r=>[r.kind,r]));
    if(!recover)db.prepare(
      "INSERT INTO sync_attempts VALUES(?,?) ON CONFLICT(character_id) DO UPDATE SET attempted=excluded.attempted",
    ).run(c.id, Date.now());
    for (const kind of ["skills", "dens", "pi", "assets", "industry", "clones", "wallet", "mining", "wallet-history", "contracts", "market", "roles", "titles", "loyalty", "standings", "fatigue"]) {
      const retry=waiting.get(kind);
      if((recover&&!retry)||retry?.due>Date.now())continue;
      const skip=()=>{if(retry)removeRetry.run(c.id,kind);};
      if(!syncEnabled(db,c.user_id,kind)){skip();continue;}
      const previous = db
        .prepare(
          "SELECT expires FROM snapshots WHERE character_id=? AND kind=?",
        )
        .get(c.id, kind);
      if(['roles','titles'].includes(kind)&&!JSON.parse(c.scopes).includes(kind==='roles'?'esi-characters.read_corporation_roles.v1':'esi-characters.read_titles.v1')){skip();continue;}
      if(['standings','fatigue'].includes(kind)&&!JSON.parse(c.scopes).includes('esi-characters.read_'+kind+'.v1')){skip();continue;}
      if(kind==='loyalty'&&!JSON.parse(c.scopes).includes(LOYALTY_SCOPE)){skip();continue;}
      if(kind==="market" && !JSON.parse(c.scopes).includes(MARKET_SCOPE)){skip();continue;}
      if(kind==="contracts" && !JSON.parse(c.scopes).includes("esi-contracts.read_character_contracts.v1")){skip();continue;}
      if(kind==="mining" && !previous && !JSON.parse(c.scopes).includes("esi-industry.read_character_mining.v1")){skip();continue;}
      if (!retry && previous?.expires > Date.now()) continue;
      if(kind==="dens")syncingDens.add(c.id);
      try {
        const data = await collect(c, kind);
        if(!db.prepare('SELECT 1 FROM characters WHERE id=? AND user_id=? AND owner_hash=?').get(c.id,c.user_id,c.owner_hash))return;
        transaction(db, () => {
          db.prepare(
            "INSERT INTO snapshots VALUES(?,?,?,?,?,NULL) ON CONFLICT(character_id,kind) DO UPDATE SET data=excluded.data,updated=excluded.updated,expires=excluded.expires,error=NULL",
          ).run(
            c.id,
            kind,
            JSON.stringify(data),
            Date.now(),
            Date.now() + 3600000,
          );
          db.prepare(
            "DELETE FROM sync_errors WHERE character_id=? AND kind=?",
          ).run(c.id, kind);
        });
      } catch (e) {
        if(!db.prepare('SELECT 1 FROM characters WHERE id=? AND user_id=? AND owner_hash=?').get(c.id,c.user_id,c.owner_hash))return;
        transaction(db,()=>{
          db.prepare('INSERT INTO sync_errors VALUES(?,?,?) ON CONFLICT(character_id,kind) DO UPDATE SET message=excluded.message')
            .run(c.id,kind,syncFailureMessage(e));
          if(e.status===429||e.status===420){
            const attempts=(retry?.attempts||0)+1;
            const delay=Math.min(900000,60000*2**Math.min(attempts-1,4));
            saveRetry.run(c.id,kind,Math.max(Date.now()+delay,e.retryAt||0)+(c.id%15)*1000,attempts);
          }else removeRetry.run(c.id,kind);
        });
      }finally{
        if(kind==="dens")syncingDens.delete(c.id);
      }
    }
  }
  let ordinarySinceRetry=0;
  const dueRetry=db.prepare(`SELECT c.* FROM sync_retries r JOIN characters c ON c.id=r.character_id
    WHERE r.due<=? AND c.reconnect=0 ORDER BY r.due LIMIT 1`);
  async function tick() {
    if (busy) return;
    busy = true;
    try {
      const job = db
        .prepare(
          "SELECT c.* FROM jobs j JOIN characters c ON c.id=j.character_id WHERE j.status='queued' LIMIT 1",
        )
        .get();
      const recover=(!job||ordinarySinceRetry>=3)&&dueRetry.get(Date.now());
      if(recover){
        ordinarySinceRetry=0;
        await runCharacter(recover,true);
      }else if (job) {
        ordinarySinceRetry++;
        db.prepare("UPDATE jobs SET status='running' WHERE character_id=?").run(
          job.id,
        );
        await runCharacter(job);
        db.prepare("DELETE FROM jobs WHERE character_id=?").run(job.id);
      }
    } finally {
      busy = false;
    }
  }
  function queue(user, character = null, manual = false, scheduled = false) {
    let queued = 0;
    const chars = db
      .prepare("SELECT id FROM characters WHERE user_id=?")
      .all(user);
    for (const c of chars) {
      if (character !== null && c.id !== character) continue;
      if (
        scheduled &&
        (db
          .prepare("SELECT attempted FROM sync_attempts WHERE character_id=?")
          .get(c.id)?.attempted || 0) >
          Date.now() - 3600000
      )
        continue;
      if (
        manual &&
        !db.prepare("SELECT 1 FROM jobs WHERE character_id=?").get(c.id)
      )
        db.prepare("UPDATE snapshots SET expires=0 WHERE character_id=?").run(
          c.id,
        );
      queued += db.prepare("INSERT OR IGNORE INTO jobs(character_id) VALUES(?)").run(
        c.id,
      ).changes;
    }
    return queued;
  }
  function schedule(now = Date.now()) {
    transaction(db, () => {
      for (const c of db.prepare("SELECT b.*,c.user_id,c.reconnect FROM character_buckets b JOIN characters c ON c.id=b.character_id WHERE next_due<=?").all(now)) {
        if (now-c.next_due<600000 && !c.reconnect) queue(c.user_id,c.character_id,true);
        const slot=Math.floor(now/3600000)*3600000+c.minute*60000;
        db.prepare("UPDATE character_buckets SET next_due=? WHERE character_id=?").run(slot>now?slot:slot+3600000,c.character_id);
      }
    });
  }
  function rebalance(now = Date.now()) {
    return transaction(db, () => {
      const buckets=[0,10,20,30,40,50].map(minute=>({minute,rows:db.prepare('SELECT character_id FROM character_buckets WHERE minute=? ORDER BY character_id').all(minute)}));
      const total=buckets.reduce((n,b)=>n+b.rows.length,0),base=Math.floor(total/6),extra=total%6;
      // Keep larger buckets on the larger targets to minimize moved characters.
      const ranked=[...buckets].sort((a,b)=>b.rows.length-a.rows.length||a.minute-b.minute);
      ranked.forEach((b,i)=>b.target=base+Number(i<extra));
      const surplus=buckets.flatMap(b=>b.rows.slice(b.target)),update=db.prepare('UPDATE character_buckets SET minute=?,next_due=? WHERE character_id=?');
      let moved=0;
      for(const b of buckets){
        const slot=Math.floor(now/3600000)*3600000+b.minute*60000,next=slot>now?slot:slot+3600000;
        for(let i=b.rows.length;i<b.target;i++){update.run(b.minute,next,surplus[moved].character_id);moved++;}
      }
      return {moved,total};
    });
  }
  db.prepare("UPDATE jobs SET status='queued' WHERE status='running'").run();
  return { tick, tickDenNotifications, tickReconnects, queue, schedule, rebalance };
}
export function piSummary(rows, cat, now = Date.now()) {
  return rows.map((p) => {
    const consumed = new Set();
    const production = (p.pins || []).flatMap((pin) => {
      const ex = pin.extractor_details;
      if (ex?.product_type_id) {
        const active = Date.parse(pin.expiry_time) > now;
        const programme=extractionProgramme(pin,cat.type(pin.type_id)?.attributes);
        return [
          {
            type_id: ex.product_type_id,
            status: active
              ? "Running"
              : pin.expiry_time
                ? "Stopped"
                : "Unknown",
            name:
              cat.type(ex.product_type_id)?.name || String(ex.product_type_id),
            kind: "Extractor",
            pin_id:pin.pin_id,
            perHour:active?(programme?.perHour??null):0,
            averagePerHour:programme?.perHour??null,
            programmeTotal:programme?.total??null,
            programmeHours:programme?.hours??null,
            expires: pin.expiry_time,
            estimate: true,
          },
        ];
      }
      const s = cat.schematic(
        pin.schematic_id || pin.factory_details?.schematic_id || 0,
      );
      for (const input of s?.types || [])
        if (input.isInput) consumed.add(input._key);
      return s
        ? (s.types || [])
            .filter((t) => !t.isInput)
            .map((t) => ({
              type_id: t._key,
              status:
                Date.parse(pin.last_cycle_start) + s.cycleTime * 1000 > now
                  ? "Running"
                  : "Unknown",
              name: cat.type(t._key)?.name || String(t._key),
              kind: "Factory capacity",
              perHour: (t.quantity * 3600) / s.cycleTime,
              estimate: true,
            }))
        : [];
    });
    const storage = (p.pins || [])
      .filter((pin) => [1030,1029,1027].includes(cat.type(pin.type_id)?.group_id))
      .map((pin) => ({
        id: pin.pin_id,
        ...(cat.type(pin.type_id)?.group_id===1030?{usage:launchpadUsage(pin.contents||[],id=>cat.type(id))}:{}),
        kind:cat.type(pin.type_id)?.group_id===1030?"Launchpad":cat.type(pin.type_id)?.group_id===1029?"Storage":"Command centre",
        contents: (pin.contents || []).map((c) => ({
          ...c,
          name: cat.type(c.type_id)?.name || String(c.type_id),
        })),
      }));
    const launchpads=storage.filter(s=>s.kind==="Launchpad");
    const finals = new Map();
    for (const product of production.filter((r) => !consumed.has(r.type_id))) {
      if (!finals.has(product.type_id))
        finals.set(product.type_id, {
          type_id: product.type_id,
          name: product.name,
          perHour: 0,
          stored: 0,
        });
      finals.get(product.type_id).perHour += product.perHour||0;
    }
    for (const pad of launchpads)
      for (const item of pad.contents)
        if (finals.has(item.type_id))
          finals.get(item.type_id).stored += item.amount;
    const extractors = production.filter((r) => r.kind === "Extractor");
    const expiry = extractors
      .map((r) => r.expires)
      .filter(Boolean)
      .sort((a, b) => Date.parse(a) - Date.parse(b))[0];
    const running = production.some((r) => r.status === "Running");
    const stopped = production.some((r) => r.status === "Stopped");
    return {
      ...p,
      systemName:
        systemNames[p.solar_system_id || p.info?.system_id] || "Unknown system",
      finalProducts: [...finals.values()],
      resetAt: expiry || null,
      status: running
        ? stopped
          ? "Partially running"
          : "Running (estimated)"
        : stopped
          ? "Extractors stopped"
          : "Production status unknown",
      pins: undefined,
      links: undefined,
      routes: undefined,
      mode:extractors.length?(production.some(r=>r.kind==="Factory capacity")?"Extraction & refining":"Extraction only"):production.length?"Factory planet":"Storage planet",
      storage,
      production,
      launchpads,
    };
  });
}

export function syncFailureMessage(error){
 if(error.status===401||error.status===403)return error.message;
 const known={
  'Incomplete wallet journal':'Wallet journal pagination changed or was incomplete; saved history retained. Next sync will retry.',
  'Invalid wallet journal':'ESI returned an invalid wallet journal entry; saved history retained. Next sync will retry.',
  'Invalid wallet transactions':'ESI returned invalid wallet transaction data; saved history retained. Next sync will retry.',
  'Invalid wallet transaction':'Wallet transaction data or pagination was inconsistent; saved history retained. Next sync will retry.',
  'Incomplete transaction history':'Wallet transaction history exceeded the collection limit; saved history retained.',
  'ESI is cooling down; the next scheduled sync will retry':'ESI rate-limit cooldown; saved data retained. Next sync will retry.'
 };
 if(known[error.message])return known[error.message];
 if(Number.isInteger(error.status)&&error.status>=400&&error.status<=599)return 'ESI returned HTTP '+error.status+'; previous data retained. Next sync will retry.';
 if(['TimeoutError','AbortError'].includes(error.name))return 'ESI request timed out; previous data retained. Next sync will retry.';
 return 'Refresh failed; previous data retained. Next sync will retry.';
}
