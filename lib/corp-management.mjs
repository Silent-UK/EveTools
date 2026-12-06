import {towerAttackNotices} from './tower-attacks.mjs';
import {collectDestructions} from './structure-destruction.mjs';
import {moonFractureNotices} from './moon-fracture.mjs';
import {structureAttackResolutions,structureUnanchoringTimers,destroyedStructureIds,structureAttackNotices,customsOfficeTimers,moonDrillReinforcementTimers,moonDrillAnchoringTimers,NOTIFICATIONS_SCOPE} from './customs-office-timers.mjs';
import {retainStructureReinforcement} from './structure-reinforcement.mjs';
import {esiLocationBackoff,localStationLookup} from './esi-location-backoff.mjs';
import {esiTrace} from './esi-trace.mjs';
import {drillLocationService} from './drill-locations.mjs';
import {moonIncome} from './moon-income.mjs';
import {corporateLocations} from './corp-locations.mjs';
import {corpDataService} from './corp-data.mjs';
import {overviewService} from './corp-overview.mjs';
import moonRecipes from './moon-recipes.json' with {type:'json'};
import {moonScanStore} from './moon-scan-upload.mjs';
import {surveyList,estimateExtraction,surveyBrowser,refinedSurvey,moonListValues} from './moon-surveys.mjs';
import {valueHarvest} from "./harvest.mjs";
import {CORE_CORP_SCOPES,MINING_SCOPE,INDUSTRY_SCOPE,STEMP_ID,verifyCorporation} from './corp.mjs';
import {exchange,verifyToken} from './eve.mjs';
import {transaction} from './store.mjs';
import {FUEL_BLOCKS,miningState,structureRate,moonHistory} from './corp-fuel.mjs';
const HOUR=3600000;
const denied=()=>Object.assign(Error('corporation CEO or Director access is required. Connect your corporation character again.'),{status:403});
export function corporationService(db,box,config,cat,eve) {
 const corporationId=config.corporationId||STEMP_ID;
 const scans=moonScanStore(db,cat);
 const trace=esiTrace(config),locations=esiLocationBackoff(db),network=(url,options)=>trace.request(config.corpNetwork||fetch,url,options,{source:'corporation'}),locks=new Map(),checks=new Map();let busy=false,cooldown=0;const contractCooldowns=new Map();
 async function token(row) {
  if(locks.has(row.user_id))return locks.get(row.user_id);
  const work=(async()=>{
   const current=db.prepare('SELECT * FROM corp_authorizations WHERE user_id=?').get(row.user_id);
   if(!current)throw denied();
   const saved=box.open(current.tokens);
   if(saved.linked_character_id!==undefined){
    const character=db.prepare('SELECT * FROM characters WHERE id=? AND user_id=?').get(current.character_id,current.user_id);
    if(saved.linked_character_id!==current.character_id||!character||character.owner_hash!==current.owner_hash||!JSON.parse(current.scopes).every(scope=>JSON.parse(character.scopes).includes(scope)))throw denied();
    if(eve.token)return eve.token(character);
    // Custom clients may supply already-valid credentials without a refresh provider.
    const personal=box.open(character.tokens);
    if(character.expires>Date.now()+60000&&typeof personal.access_token==='string')return personal.access_token;
    throw denied();
   }
   if(current.expires>Date.now()+60000)return saved.access_token;
   const next=await (config.exchange||exchange)(config,{grant_type:'refresh_token',refresh_token:saved.refresh_token});
   const id=await (config.verifyToken||verifyToken)(next.access_token,config.client,JSON.parse(current.scopes));
   if(id.id!==current.character_id||id.owner!==current.owner_hash)throw denied();
   if(!db.prepare('UPDATE corp_authorizations SET tokens=?,expires=? WHERE user_id=? AND tokens=?').run(box.seal({...next,refresh_token:next.refresh_token||saved.refresh_token}),id.expires,row.user_id,current.tokens).changes)throw denied();
   return next.access_token;
  })();locks.set(row.user_id,work);try{return await work;}finally{locks.delete(row.user_id);}
 }
 async function access(user,force=false) {
  const row=db.prepare('SELECT * FROM corp_authorizations WHERE user_id=?').get(user);
  if(!row||row.corporation_id!==corporationId)return false;
  const saved=checks.get(user);
  if(!force&&saved?.until>Date.now()&&saved.character===row.character_id&&saved.verified===row.verified)return saved.ok;
  try {
   const corp=await (config.verifyCorporation||verifyCorporation)(await token(row),row.character_id,network);
   const current=db.prepare('SELECT * FROM corp_authorizations WHERE user_id=?').get(user);
   if(!current||current.character_id!==row.character_id||current.owner_hash!==row.owner_hash||current.corporation_id!==corporationId)return false;
   const ok=corp.id===corporationId&&['CEO','Director'].includes(corp.role);
   const at=Date.now();
   db.prepare('UPDATE corp_authorizations SET role=?,verified=? WHERE user_id=?').run(ok?corp.role:'Revoked',at,user);
   checks.set(user,{ok,until:at+300000,character:row.character_id,verified:at});return ok;
  }catch(error) {
   // ESI outages are not evidence that a previously verified role was removed.
   const current=db.prepare('SELECT * FROM corp_authorizations WHERE user_id=?').get(user);
   if(error.corporationRoleDenied && current?.character_id===row.character_id && current?.owner_hash===row.owner_hash)db.prepare("UPDATE corp_authorizations SET role='Revoked',verified=? WHERE user_id=?").run(Date.now(),user);
   const transient=error.transient===true || error.status>=500 || ['TypeError','AbortError','TimeoutError'].includes(error.name);
   const ok=transient && current?.character_id===row.character_id && current?.owner_hash===row.owner_hash && current?.corporation_id===corporationId && current.verified>0 && ['CEO','Director'].includes(current.role);
   checks.set(user,{ok:Boolean(ok),until:Date.now()+30000,character:row.character_id,verified:row.verified});return Boolean(ok);
  }
 }
 function connected(user) {checks.delete(user);queue();}
 async function request(path,row,method="GET",body=null) {
  if(method==='GET'){const local=localStationLookup(path);if(local)return {data:local,pages:1,observed:Date.now()};}
  const hit=db.prepare('SELECT * FROM corp_http_cache WHERE character_id=? AND path=? AND expires>?').get(row.character_id,path,Date.now());
  if(hit&&method==="GET"){trace.cache('corporation',path);return JSON.parse(hit.data);}
  if(method==='GET'){const denied=locations.get(path,'corporation:'+row.character_id);if(denied){trace.cache('corporation',path,true);throw locations.error(denied);}}
  if(path.includes('/contracts')&&Date.now()<(contractCooldowns.get(row.character_id)||0))throw Object.assign(Error('Corporation contracts are cooling down; saved data retained.'),{status:429});
  if(Date.now()<cooldown){trace.cooldown('corporation',path,cooldown);throw Error('ESI cooling down. Previous corporation data retained.');}
  const r=await network('https://esi.evetech.net'+path,{method,body:body?JSON.stringify(body):undefined,headers:{...(body?{'Content-Type':'application/json'}:{}),Authorization:'Bearer '+await token(row),'X-Compatibility-Date':'2026-10-17','User-Agent':'EveTools ('+config.contact+')'},signal:AbortSignal.timeout(30000)});
  if(method==='GET')locations.record(path,'corporation:'+row.character_id,r.status);
  if(r.status===429&&path.includes('/contracts'))contractCooldowns.set(row.character_id,Date.now()+Math.max(60,Number(r.headers.get('retry-after')||60))*1000);
  if(r.status===420||(r.status===429&&!path.includes('/contracts'))||Number(r.headers.get('x-esi-error-limit-remain')??100)<10)cooldown=Date.now()+Math.max(60,Number(r.headers.get('retry-after')||r.headers.get('x-esi-error-limit-reset')||60))*1000;
  if(!r.ok)throw Object.assign(Error('Corporation ESI returned HTTP '+r.status+'. Previous data retained.'),{status:r.status});
  const maxAge=Number(/max-age=(\d+)/.exec(r.headers.get('cache-control')||'')?.[1]||0);
  const expires=Date.parse(r.headers.get('expires')||'')||Date.now()+maxAge*1000;
  const result={data:await r.json(),pages:Number(r.headers.get('x-pages')||1),observed:Date.parse(r.headers.get('last-modified')||'')||Date.now()};
  if(!db.prepare('SELECT 1 FROM corp_authorizations WHERE user_id=? AND character_id=? AND owner_hash=?').get(row.user_id,row.character_id,row.owner_hash))throw denied();
  if(method==='GET')db.prepare('INSERT INTO corp_http_cache VALUES(?,?,?,?) ON CONFLICT(character_id,path) DO UPDATE SET data=excluded.data,expires=excluded.expires').run(row.character_id,path,JSON.stringify(result),expires);
  return result;
 }
 async function pages(path,row,key) {
  let expected=1,observed=null;const found=new Map();
  for(let page=1;page<=expected;page++){
   const r=await request(path+(path.includes('?')?'&':'?')+'page='+page,row);
   if(!Number.isSafeInteger(r.pages)||r.pages<1||r.pages>10000||(page>1&&r.pages!==expected)||!Array.isArray(r.data))throw Error('Corporation inventory pagination changed; previous snapshot retained.');
   expected=r.pages;
   if(page<expected&&!r.data.length)throw Error('Corporation inventory page incomplete.');
   observed=observed===null?r.observed:Math.min(observed,r.observed);
   for(const item of r.data){if(!Number.isSafeInteger(item[key])||found.has(item[key]))throw Error('Duplicate or invalid corporation inventory record.');found.set(item[key],item);}
  }
  return {data:[...found.values()],observed};
 }
 function industrySnapshot(){
  const saved=db.prepare('SELECT data FROM public_cache WHERE path=?').get('/tools/corp-industry');
  return {...(saved?JSON.parse(saved.data):{rows:[],updated:null,error:'Sync corporation to collect industry jobs. Reconnect Corp ESI if requested.'}),job:snapshot().job};
 }
 async function collectIndustry(row){
  const previous=industrySnapshot();let result;
  try{
   if(!JSON.parse(row.scopes).includes(INDUSTRY_SCOPE)){
    for(const candidate of db.prepare('SELECT * FROM corp_authorizations WHERE corporation_id=? ORDER BY verified DESC').all(corporationId)){
     if(JSON.parse(candidate.scopes).includes(INDUSTRY_SCOPE)&&await access(candidate.user_id,true)){row=candidate;break;}
    }
   }
   if(!JSON.parse(row.scopes).includes(INDUSTRY_SCOPE))throw Error('Reconnect Corp ESI to authorise corporation industry jobs, then sync corporation.');
   const response=await pages('/corporations/'+corporationId+'/industry/jobs?include_completed=false',row,'job_id');
   if(response.data.some(j=>!Number.isFinite(Date.parse(j.end_date))||!Number.isSafeInteger(j.runs)||j.runs<0||!['active','ready','paused','delivered','cancelled','reverted'].includes(j.status)))throw Error('Invalid corporation industry jobs returned by ESI.');
   const installers=new Map(),locations=new Map(snapshot().structures.map(s=>[s.id,s.name]));
   const rows=[];
   for(const j of response.data.filter(j=>['active','ready','paused'].includes(j.status))){
    if(!installers.has(j.installer_id)){try{installers.set(j.installer_id,(await eve.publicGet('/characters/'+j.installer_id)).name||'Pilot '+j.installer_id);}catch{installers.set(j.installer_id,'Pilot '+j.installer_id);}}
    const location=j.location_id||j.facility_id;
    if(!locations.has(location)){try{locations.set(location,location>=60000000&&location<64000000?(await eve.publicGet('/universe/stations/'+location)).name:'Location '+location);}catch{locations.set(location,'Location '+location);}}
    rows.push({...j,name:cat.type(j.product_type_id||j.blueprint_type_id)?.name||'Type '+(j.product_type_id||j.blueprint_type_id),installer:installers.get(j.installer_id),location:locations.get(location)||'Location '+location});
   }
   result={rows,updated:response.observed,error:null};
  }catch(e){result={rows:previous.rows,updated:previous.updated,error:e.message};}
  db.prepare('INSERT INTO public_cache VALUES(?,?,?) ON CONFLICT(path) DO UPDATE SET data=excluded.data,expires=excluded.expires').run('/tools/corp-industry',JSON.stringify(result),0);
 }
 function extractionSnapshot(){
  const saved=db.prepare('SELECT data FROM public_cache WHERE path=?').get('/tools/moon-extractions');
  return saved?JSON.parse(saved.data):{rows:[],updated:null,error:'Extraction data not collected yet. Sync corporation.'};
 }
 async function collectExtractions(row){
  let result=extractionSnapshot();
  try{
   if(!JSON.parse(row.scopes).includes(MINING_SCOPE))throw Error('Reconnect Corp ESI to authorise moon extraction timers.');
   const found=await pages('/corporation/'+corporationId+'/mining/extractions',row,'structure_id');
   if(found.data.some(e=>![e.chunk_arrival_time,e.natural_decay_time,e.extraction_start_time].every(v=>Number.isFinite(Date.parse(v)))))throw Error('Invalid extraction timers returned by ESI.');
   result={rows:found.data,updated:found.observed,error:null};
  }catch(e){result={...result,error:e.message};}
  db.prepare('INSERT INTO public_cache VALUES(?,?,?) ON CONFLICT(path) DO UPDATE SET data=excluded.data,expires=excluded.expires').run('/tools/moon-extractions',JSON.stringify(result),0);
 }
 async function collect(row) {
  if(!CORE_CORP_SCOPES.every(s=>JSON.parse(row.scopes).includes(s)))throw Error('Reconnect Corp ESI to authorise structures, assets and starbases.');
  const prefix='/corporations/'+corporationId;
  const structures=await pages(prefix+'/structures',row,'structure_id');
  const assets=await pages(prefix+'/assets',row,'item_id');
  const byLocation=new Map(),fittingTypes=new Map();
  for(const asset of assets.data){
   if(!byLocation.has(asset.location_id))byLocation.set(asset.location_id,[]);
   byLocation.get(asset.location_id).push(asset);
  }
  const towers=await pages(prefix+'/starbases',row,'starbase_id');
  const previous=db.prepare('SELECT data FROM corp_snapshots WHERE corporation_id=?').get(corporationId);
  const old=new Map((previous?JSON.parse(previous.data):[]).map(s=>[s.id,s]));
  let sov=null,alliance=0;
  try {const corp=await eve.publicGet('/corporations/'+corporationId);alliance=corp.alliance_id||0;sov=await eve.publicGet('/sovereignty/systems');if(!Array.isArray(sov.solar_systems))sov=null;}catch{}
  const systems=new Map(),regions=new Map();const rows=[];
  for(const item of [...structures.data,...towers.data]){
   if(item.corporation_id&&item.corporation_id!==corporationId)throw Error('Unexpected corporation in structure response.');
   const pos=!!item.starbase_id,id=item.starbase_id||item.structure_id,type=cat.type(item.type_id);
   const kind=pos?'POS':/Metenox/i.test(type?.name||'')?'Moon Drill':'Structure';
   if(!systems.has(item.system_id)){
    try {
     const system=await eve.publicGet('/universe/systems/'+item.system_id);systems.set(item.system_id,system.name);
     const constellation=await eve.publicGet('/universe/constellations/'+system.constellation_id);
     const region=await eve.publicGet('/universe/regions/'+constellation.region_id);regions.set(item.system_id,region.name);
    }catch{if(!systems.has(item.system_id))systems.set(item.system_id,'System '+item.system_id);}
   }
   const holds=sov?!!alliance&&sov.solar_systems.some(s=>s.solar_system_id===item.system_id&&s.claim?.alliance?.alliance_id===alliance):null;
   const relevant=byLocation.get(id)||[];
   let fuelItems,inventoryAt=assets.observed,moon=null;
   if(pos){
    const detail=await request(prefix+'/starbases/'+id+'?system_id='+item.system_id,row);
    fuelItems=detail.data.fuels??null;inventoryAt=detail.observed;
    if(item.moon_id){try{moon=(await eve.publicGet('/universe/moons/'+item.moon_id)).name;}catch{moon='Moon '+item.moon_id;}}
   }else fuelItems=relevant.filter(a=>a.location_flag==='StructureFuel');
   const fuel=fuelItems===null?null:fuelItems.reduce((sum,a)=>sum+(FUEL_BLOCKS.has(a.type_id)?a.quantity:0),0);
   const gas=kind==='Moon Drill'?fuelItems.filter(a=>a.type_id===81143).reduce((n,a)=>n+a.quantity,0):null;
   const materialsMap=new Map();
   for(const a of relevant.filter(a=>a.location_flag==='MoonMaterialBay'))materialsMap.set(a.type_id,(materialsMap.get(a.type_id)||0)+a.quantity);
   const materials=[...materialsMap].filter(([,q])=>q>0).map(([type_id,quantity])=>({type_id,quantity,name:cat.type(type_id)?.name||'Type '+type_id}));
   const result={id,type_id:item.type_id,type_name:type?.name||'Type '+item.type_id,kind,structure_observed:structures.observed,name:item.name||moon||type?.name||'POS '+id,system:systems.get(item.system_id),region:regions.get(item.system_id)||null,moon_id:item.moon_id||old.get(id)?.moon_id||null,moon,state:item.state||'unknown',timer:item.state_timer_end||item.reinforced_until||null,unanchors_at:item.unanchors_at||null,reinforce_hour:item.reinforce_hour??null,services:item.services??null,fuel_expires:item.fuel_expires||null,fuel,gas,inventory_at:inventoryAt,fuels:fuelItems?.map(a=>({type_id:a.type_id,quantity:a.quantity,name:cat.type(a.type_id)?.name||'Type '+a.type_id}))??null,materials,mining:kind==='Moon Drill'?miningState(item.services):null};
   result.rate=structureRate(result,relevant,id=>cat.type(id),holds);
   result.gas_rate=kind==='Moon Drill'?(result.mining==='online'?200:result.mining==='offline'?0:null):null;
   const prior=old.get(id);
   if([1404,1406,1657].includes(type?.group_id)){
    if(prior?.fitting&&prior.fitting.updated>assets.observed)result.fitting=prior.fitting;
    else {
     const items=[],seen=new Set();
     const queue=relevant.filter(a=>/^(?:(?:Hi|Med|Lo|Rig|Service)Slot\d+|Fighter(?:Bay|Tube\d+)|SpecializedAmmoHold|Cargo|DroneBay|QuantumCoreRoom)$/.test(a.location_flag))
      .map(asset=>({asset,slot:asset.location_flag,nested:false}));
     for(const {asset,slot,nested} of queue){
      if(seen.has(asset.item_id))continue;
      seen.add(asset.item_id);
      if(!fittingTypes.has(asset.type_id))fittingTypes.set(asset.type_id,cat.type(asset.type_id));
      const itemType=fittingTypes.get(asset.type_id);
      if(itemType?.category_id===8||(!nested&&slot!=='Cargo')||(/^Fighter/.test(slot)&&itemType?.category_id===87)){
       items.push({type_id:asset.type_id,quantity:asset.quantity,name:itemType?.name||'Type '+asset.type_id,
        slot:itemType?.category_id===8?'Ammunition':slot});
      }
      for(const child of byLocation.get(asset.item_id)||[])queue.push({asset:child,slot,nested:true});
     }
     result.fitting={items,updated:assets.observed};
    }
   }
   retainStructureReinforcement(result,prior,Date.now());
   // Cached or older inventory must never move the collection baseline backwards.
   if(prior&&inventoryAt<=prior.inventory_at){result.fuel=prior.fuel;result.gas=prior.gas;result.materials=prior.materials;result.inventory_at=prior.inventory_at;}
   result.history=kind==='Moon Drill'?moonHistory(prior,result.materials,result.inventory_at):[];
   rows.push(result);
  }
  return rows.sort((a,b)=>a.system.localeCompare(b.system)||a.name.localeCompare(b.name));
 }
 const customsOfficeKey='/tools/corp-customs-office-timers';
 function customsOfficeSnapshot(){
  const saved=db.prepare('SELECT data FROM public_cache WHERE path=?').get(customsOfficeKey);
  return saved?JSON.parse(saved.data):{timers:[],updated:null};
 }
 const notificationChecks=new Map(),verifiedPilots=new Map();
 let notificationBusy=false,nextNotificationCheck=0;
 async function tickNotifications(){
  const now=Date.now();
  if(notificationBusy||now<nextNotificationCheck)return;
  const savedConnections=db.prepare('SELECT * FROM corp_authorizations WHERE corporation_id=?').all(corporationId);
  const candidates=new Map(savedConnections.map(row=>[row.character_id,{row}]));
  if(eve.token)for(const pilot of db.prepare("SELECT c.*,s.data FROM characters c JOIN snapshots s ON s.character_id=c.id AND s.kind='roles' WHERE c.scopes LIKE ?").all('%'+NOTIFICATIONS_SCOPE+'%')){
   const roles=JSON.parse(pilot.data);
   if(roles.corporation_id===corporationId&&roles.roles?.includes('Director'))candidates.set(pilot.id,{pilot,row:candidates.get(pilot.id)?.row});
  }
  const eligible=[...candidates].filter(([,entry])=>entry.pilot||JSON.parse(entry.row.scopes).includes(NOTIFICATIONS_SCOPE)||
   db.prepare('SELECT 1 FROM characters WHERE id=? AND user_id=? AND owner_hash=? AND scopes LIKE ?').get(entry.row.character_id,entry.row.user_id,entry.row.owner_hash,'%'+NOTIFICATIONS_SCOPE+'%'));
  nextNotificationCheck=now+Math.max(60000,Math.ceil(HOUR/Math.max(eligible.length,1)));
  const candidate=eligible.sort(([a],[b])=>(notificationChecks.get(a)||0)-(notificationChecks.get(b)||0))[0];
  if(!candidate)return;
  const [id,{row,pilot}]=candidate;
  notificationChecks.set(id,now);
  notificationBusy=true;
  try{
   const path='/characters/'+id+'/notifications';
   let notices,character=pilot;
   if(row){
    if(!await access(row.user_id))return;
    character=db.prepare('SELECT * FROM characters WHERE id=? AND user_id=? AND owner_hash=?').get(id,row.user_id,row.owner_hash);
   }else if((verifiedPilots.get(id)?.until||0)<=now||verifiedPilots.get(id)?.owner!==pilot.owner_hash){
    const verified=await (config.verifyCorporation||verifyCorporation)(await eve.token(pilot),id,network);
    if(verified.id!==corporationId||!['CEO','Director'].includes(verified.role))return;
    verifiedPilots.set(id,{until:now+HOUR,owner:pilot.owner_hash});
   }
   if(character&&JSON.parse(character.scopes).includes(NOTIFICATIONS_SCOPE))notices=await eve.get(path,character);
   else if(row&&JSON.parse(row.scopes).includes(NOTIFICATIONS_SCOPE))notices=(await request(path,row)).data;
   if(!Array.isArray(notices))return;
   await collectCorporationTimers(notices,row,character);
  }finally{notificationBusy=false;}
 }
 async function collectCorporationTimers(notices,selected,character){
  const now=Date.now(),saved=customsOfficeSnapshot(),towerStructures=snapshot().structures;
  await collectDestructions(db,notices,{structures:towerStructures,corporationId,cat,eve},now);
  const timers=customsOfficeTimers(notices,saved.timers,now);
  const moonNotifications=moonFractureNotices(notices,saved.moonNotifications||[],now);
  const destroyed=destroyedStructureIds(notices,saved.destroyed||[],now);
  const attackResolutions=structureAttackResolutions(notices,saved.attackResolutions||[],now);
  const attacks=structureAttackNotices(notices,saved.attacks||[],now).filter(attack=>!destroyed.has(attack.id));
  const towerAttacks=towerAttackNotices(notices,saved.towerAttacks||[],now).filter(attack=>!attack.id||!destroyed.has(attack.id));
  for(const attack of towerAttacks){
   const row=towerStructures.find(row=>row.kind==='POS'&&(row.id===attack.id||attack.moonId&&row.moon_id===attack.moonId));
   if(row){attack.id=row.id;attack.moon=row.moon;attack.system=row.system;attack.region=row.region;attack.typeId??=row.type_id;}
   if(attack.typeId)attack.typeName=cat.type(attack.typeId)?.name||attack.typeName;
   if(!attack.moon&&attack.moonId)try{attack.moon=(await eve.publicGet('/universe/moons/'+attack.moonId))?.name;}catch{}
   if(!attack.system&&attack.systemId)try{attack.system=(await eve.publicGet('/universe/systems/'+attack.systemId))?.name;}catch{}
  }
  const reinforced=moonDrillReinforcementTimers(notices,saved.reinforced||[],now).filter(timer=>!destroyed.has(timer.id));
  const anchoring=moonDrillAnchoringTimers(notices,saved.anchoring||[],corporationId,now).filter(timer=>!destroyed.has(timer.id));
  const unanchoring=structureUnanchoringTimers(notices,saved.unanchoring||[],corporationId,now).filter(timer=>!destroyed.has(timer.id));
  for(const timer of [...anchoring,...unanchoring]){
   if(!timer.name){
    try{timer.name=(selected?(await request('/universe/structures/'+timer.id,selected)).data:await eve.get('/universe/structures/'+timer.id,character))?.name||null;}catch{}
   }
   if(timer.system||!timer.systemId)continue;
   try{timer.system=(await eve.publicGet('/universe/systems/'+timer.systemId))?.name||null;}catch{}
  }
  for(const timer of timers){
   if(timer.name)continue;
   try{timer.name=(await eve.publicGet('/universe/planets/'+timer.planetId))?.name||null;}catch{}
  }
  db.prepare('INSERT INTO public_cache VALUES(?,?,?) ON CONFLICT(path) DO UPDATE SET data=excluded.data,expires=excluded.expires')
   .run(customsOfficeKey,JSON.stringify({timers,anchoring,unanchoring,reinforced,attackResolutions,attacks,towerAttacks,moonNotifications,destroyed:[...destroyed],updated:now}),0);
 }
 function queue() {
  const j=db.prepare('SELECT * FROM corp_jobs WHERE corporation_id=?').get(corporationId);
  if(j&&['queued','running'].includes(j.status))return;
  // Manual refresh respects the same cached ESI results; prevent accidental repeated large runs.
  if(j?.attempted>Date.now()-60000)return;
  db.prepare("INSERT INTO corp_jobs(corporation_id,status,next_due) VALUES(?,'queued',?) ON CONFLICT(corporation_id) DO UPDATE SET status='queued'").run(corporationId,Date.now()+HOUR);
 }
 function schedule(now=Date.now()) {
  drillLocations.schedule();
  if(!db.prepare('SELECT 1 FROM corp_authorizations WHERE corporation_id=?').get(corporationId))return;
  const job=db.prepare('SELECT * FROM corp_jobs WHERE corporation_id=?').get(corporationId);
  if(!job||job.next_due<=now)queue();
 }
 async function tick() {
  if(busy)return;const job=db.prepare("SELECT * FROM corp_jobs WHERE status='queued'").get();if(!job)return;
  busy=true;db.prepare("UPDATE corp_jobs SET status='running',attempted=?,next_due=? WHERE corporation_id=?").run(Date.now(),Date.now()+HOUR,corporationId);
  try{
   let row;
   for(const candidate of db.prepare('SELECT * FROM corp_authorizations WHERE corporation_id=? ORDER BY verified DESC').all(corporationId).sort((a,b)=>Number(JSON.parse(b.scopes).includes(MINING_SCOPE))-Number(JSON.parse(a.scopes).includes(MINING_SCOPE)))){
    if(CORE_CORP_SCOPES.every(s=>JSON.parse(candidate.scopes).includes(s))&&await access(candidate.user_id,true)){row=candidate;break;}
   }
   if(!row)throw Error('Connect a current corporation CEO or Director with all corporation scopes.');
   await collectIndustry(row);
   const rows=await collect(row);
   await collectExtractions(row);
   transaction(db,()=>{
    db.prepare('INSERT INTO corp_snapshots VALUES(?,?,?) ON CONFLICT(corporation_id) DO UPDATE SET data=excluded.data,updated=excluded.updated').run(corporationId,JSON.stringify(rows),Date.now());
    db.prepare("UPDATE corp_jobs SET status='idle',error=NULL WHERE corporation_id=?").run(corporationId);
   });
  }catch(e){db.prepare("UPDATE corp_jobs SET status='failed',error=? WHERE corporation_id=?").run(e.message,corporationId);}finally{busy=false;}
 }
 async function memberSources(){
  let source=null,trackingSource=null;
  for(const row of db.prepare('SELECT * FROM corp_authorizations WHERE corporation_id=? ORDER BY verified DESC').all(corporationId)){
   const scopes=JSON.parse(row.scopes);
   if((scopes.includes('esi-corporations.read_corporation_membership.v1')||scopes.includes('esi-corporations.track_members.v1'))&&await access(row.user_id)){
    if(scopes.includes('esi-corporations.read_corporation_membership.v1'))source=row;
    if(scopes.includes('esi-corporations.track_members.v1'))trackingSource=row;
   }
  }
  return {source,trackingSource};
 }
 async function readMemberRoster(source){
  if(!source)throw Error('Reconnect Corp ESI with corporation membership access.');
  const {data:ids,pages,observed}=await request('/corporations/'+corporationId+'/members',source);
  if(pages>1||!Array.isArray(ids)||!ids.length||ids.some(id=>!Number.isSafeInteger(id)||id<=0))
   throw Error('Corporation member list is incomplete or invalid.');
  return {ids,observed:observed||Date.now()};
 }
 async function memberRoster(){
  return readMemberRoster((await memberSources()).source);
 }
 async function memberNames(ids){
  const names={};
  for(let i=0;i<ids.length;i+=1000){try{const r=await eve.request('/universe/names',null,'POST',ids.slice(i,i+1000));for(const n of r.data)names[n.id]=n.name;}catch{}}
  return names;
 }
 async function members(){
  const {source,trackingSource}=await memberSources();
  if(!source)return {rows:[],updated:null,error:'Reconnect Corp ESI with corporation membership access.'};
  const roster=await readMemberRoster(source),ids=roster.ids;
  let observed=roster.observed;
  let tracking=[],trackingError=null;
  if(trackingSource){try{const response=await request('/corporations/'+corporationId+'/membertracking',trackingSource);tracking=response.data;observed=Math.min(observed,response.observed||observed);if(!Array.isArray(tracking))throw Error('Invalid tracking');}catch{tracking=[];trackingError='Member tracking is unavailable.';}}
  else trackingError='Reconnect Corp ESI with member tracking access for last active, ship and location.';
  const names=await memberNames(ids);
  const locations={};
  const placeIds=[...new Set(tracking.map(t=>t.location_id).filter(Boolean))];
  for(const id of placeIds){const place=await resolveLocation(id,trackingSource||source);locations[id]=place.system||'System unavailable';}
  return {updated:observed,error:trackingError,rows:ids.map(id=>{const t=tracking.find(r=>r.character_id===id)||{};const account=db.prepare('SELECT u.main_id,u.name FROM characters c JOIN users u ON u.id=c.user_id WHERE c.id=?').get(id);return {id,account_main_id:account?.main_id||null,account_main_name:account?.name||null,name:names[id]||'Pilot '+id,last_active:[t.logoff_date,t.logon_date].filter(d=>Number.isFinite(Date.parse(d))).sort((a,b)=>Date.parse(b)-Date.parse(a))[0]||null,ship:t.ship_type_id?cat.type(t.ship_type_id)?.name||'Type '+t.ship_type_id:null,location:t.location_id?locations[t.location_id]||'System unavailable':null,location_id:t.location_id||null,signed_up:!!db.prepare('SELECT 1 FROM characters WHERE id=?').get(id)};}).sort((a,b)=>a.name.localeCompare(b.name))};
 }
 const resolveLocation=corporateLocations({db,eve,request,snapshot});
 const data=corpDataService({db,cat,eve,request,pages,access,members,snapshot,id:corporationId});
 const overview=overviewService(db,eve,config,corporationId);
 function snapshot(){const s=db.prepare('SELECT * FROM corp_snapshots WHERE corporation_id=?').get(corporationId);const observed=s&&db.prepare("SELECT MAX(json_extract(data,'$.observed')) AS at FROM corp_http_cache WHERE path=? AND json_extract(data,'$.observed')<=?").get('/corporations/'+s.corporation_id+'/structures?page=1',s.updated)?.at;return {customsOffices:customsOfficeSnapshot(),structures:s?JSON.parse(s.data).map(row=>({...row,structure_observed:row.structure_observed??observed})).map(row=>row.kind==='POS'?{...row,rate:structureRate(row,[],id=>cat.type(id),null)}:row):[],updated:s?.updated||null,job:db.prepare('SELECT status,attempted,error,next_due FROM corp_jobs WHERE corporation_id=?').get(corporationId)||null};}
    let priceRequest=null;
 async function marketPrices() {
  const key='/tools/corp-harvest-prices';
  const saved=db.prepare('SELECT * FROM public_cache WHERE path=?').get(key);
  if(saved?.expires>Date.now())return JSON.parse(saved.data);
  if(priceRequest)return priceRequest;
  priceRequest=(async()=>{
   try {
    const prices=await eve.publicGet('/markets/prices');
    if(!Array.isArray(prices))throw Error('Invalid prices');
    const result={prices,checked:Date.now(),error:null};
    db.prepare('INSERT INTO public_cache VALUES(?,?,?) ON CONFLICT(path) DO UPDATE SET data=excluded.data,expires=excluded.expires').run(key,JSON.stringify(result),Date.now()+3600000);
    return result;
   }catch {
    const result={...(saved?JSON.parse(saved.data):{prices:[],checked:null}),error:'Price refresh failed; last available prices retained.'};
    db.prepare('INSERT INTO public_cache VALUES(?,?,?) ON CONFLICT(path) DO UPDATE SET data=excluded.data,expires=excluded.expires').run(key,JSON.stringify(result),Date.now()+60000);
    return result;
   }
  })();try{return await priceRequest;}finally{priceRequest=null;}
 }
 async function surveys(query){
  const result=surveyBrowser(query,scans.dataset()),market=result.selected?await marketPrices():{prices:[],checked:null,error:null};
  return {...result,moons:moonListValues(result.moons,moonRecipes.recipes,market.prices,cat,{daily_m3:result.daily_m3,refine:query.refine??90}),detail:refinedSurvey(result.selected,moonRecipes.recipes,market.prices,cat,{daily_m3:result.daily_m3,refine:query.refine??90,mode:query.mode}),prices:{checked:market.checked,error:market.error}};
 }
 const drillLocations=drillLocationService({db,eve,snapshot,corporation:corporationId});
 async function harvest(){
  drillLocations.schedule();
  const state=snapshot(),market=await marketPrices();
  const surveys=scans.dataset(),byId=new Map(surveys.rows.filter(s=>s.moon_id).map(s=>[s.moon_id,s]));
  const extractions=extractionSnapshot();
  extractions.rows=extractions.rows.map(e=>({...e,estimate:estimateExtraction(e,byId.get(e.moon_id),market.prices,id=>cat.type(id),name=>cat.named?.(name),surveys.daily_m3)}));
  return {...state,income:moonIncome(state.structures,surveys,moonRecipes.recipes,market.prices,cat),refineries:state.structures.filter(s=>s.kind!=='Moon Drill'),extractions,structures:valueHarvest(state.structures,market.prices,id=>cat.type(id)),prices:{checked:market.checked,error:market.error}};
 }
 db.prepare("UPDATE corp_jobs SET status='queued' WHERE status='running'").run();
 return {access,connected,invalidate:user=>checks.delete(user),queue,schedule,tick,tickNotifications,snapshot,collect,harvest,industrySnapshot,surveys,surveyList:query=>surveyList(query,scans.dataset()),submitMoonScan:scans.submit,members,memberRoster,memberNames,overview,...data};
}
