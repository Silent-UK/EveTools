import {withEsiSource} from './esi-limits.mjs';
// Net Asset Value: what everything a user's linked pilots own is worth right now.
// Built from opted-in corporations, saved ESI snapshots (assets, wallet, market, contracts, industry, clones) plus the shared Jita 4-4
// order-book prices (pi.mjs jitaPricing) and public Forge market history.
// Read-only: nothing here writes to EVE.
//
// Valuation rules:
// - Items are valued at the best Jita 4-4 buy order (what you would get now), never above the best Jita sell order.
//   The Jita sell price is reported only as upside. No hauling charge is applied.
// - Blueprints and copies are tooling and stay outside the total. PLEX, skill injectors/extractors, MCT and Daily Alpha
//   items are excluded.
// - Ships count their hull plus fitted modules, drones and fighters.
// - Sell orders count at item value, buy orders as escrowed ISK and wallets as ISK. Orders a pilot placed for its
//   corporation (is_corporation) and contracts issued for the corporation (for_corporation) belong to the corporation
//   and are left out, unless the user includes that corporation (see below).
// - Corporations: each player corporation one of the user's pilots belongs to can be included, wallets and market
//   orders separately; both are off by default. Wallets are read through a pilot with Accountant, Junior Accountant or
//   Director; orders through Accountant, Trader or Director. Without such a pilot, included orders fall back to the
//   orders the user's own pilots placed for that corporation. Hangar assets (Director) and contracts (corporation
//   contract access) can be included too and follow the personal rules. A switched-on value that cannot be read is
//   reported as unavailable with its reason and left out of the total, never shown as 0.
// - Goods in open item-exchange/auction contracts a pilot issued count at item value; collateral a pilot put up on a
//   courier contract it is still hauling counts as ISK.
// - A large stack is capped at what 10% of the last 30 days of The Forge volume could absorb; the remainder is shown as
//   "too thin to sell fast" and left out of the headline.
// - Implants plugged into clones cannot be sold, so they are shown beside the total, not in it.
// - Manufacturing jobs in progress count at the value of what they will produce.
import recipes from './manufacturing-recipes.json' with {type:'json'};
import {recruitAccount} from './recruitment-store.mjs';
import {preferences} from './management.mjs';
import {corporationAssetRoots} from './corp-asset-roots.mjs';

export const FORGE_REGION=10000002;
export const LIQUID_SHARE=0.10;
export const HISTORY_MIN_VALUE=10e6;
export const RESULT_TTL=900000;
export const VOLUME_READS_PER_RUN=50;
export const PARTS={wallets:'Wallets',assets:'Items',ships_fitted:'Ships and fits',sell_orders:'On sale',buy_escrow:'Buy-order escrow',contracts:'In contracts',in_production:'In production'};
const EXCLUDED_NAMES=new Set(['PLEX']);
const EXCLUDED_FRAGMENTS=['Skill Injector','Skill Extractor','Multiple Pilot Training','Daily Alpha'];
const FITTED_FLAGS=['HiSlot','MedSlot','LoSlot','RigSlot','SubSystemSlot','ServiceSlot','DroneBay','FighterBay','FighterTube'];
const OPEN_CONTRACT=new Set(['outstanding','in_progress']);
const IN_PROGRESS=new Set(['active','ready','paused']);
const BLUEPRINT_CATEGORY=9,SHIP_CATEGORY=6;
const SNAPSHOT_KINDS=['assets','wallet','market','contracts','industry','clones'];
export const NPC_CORPORATION_MAX=2000000;
export const CORP_WALLET_SCOPE='esi-wallet.read_corporation_wallets.v1',CORP_ORDER_SCOPE='esi-markets.read_corporation_orders.v1';
export const CORP_WALLET_ROLES=['Director','Accountant','Junior_Accountant'],CORP_ORDER_ROLES=['Director','Accountant','Trader'];
export const CORP_DATA_TTL=1200000;
export const CORP_ASSET_SCOPE='esi-assets.read_corporation_assets.v1',CORP_CONTRACT_SCOPE='esi-contracts.read_corporation_contracts.v1';
export const CORP_HEAVY_TTL=3600000,CORP_CONTRACT_ITEM_READS=50,OFFICE_TYPE=27;
// Each includable corporation value: the scope and roles a reading pilot needs, and what to say when nobody has them.
export const CORP_KINDS={
 wallets:{label:'wallets',scope:CORP_WALLET_SCOPE,roles:CORP_WALLET_ROLES,missing:'Needs a pilot with Accountant, Junior Accountant or Director'},
 orders:{label:'orders',scope:CORP_ORDER_SCOPE,roles:CORP_ORDER_ROLES,missing:'Needs a pilot with Accountant, Trader or Director'},
 assets:{label:'hangar assets',scope:CORP_ASSET_SCOPE,roles:['Director'],missing:'Needs a Director pilot'},
 contracts:{label:'contracts',scope:CORP_CONTRACT_SCOPE,roles:null,missing:'Needs a pilot signed in with corporation contract access'}};

export function isExcluded(name){return EXCLUDED_NAMES.has(name)||EXCLUDED_FRAGMENTS.some(f=>String(name).includes(f));}

// Jita buy, never above Jita sell (a lone absurd bid must not inflate the total). null when nothing is bid.
export function unitPrice(price){
 const buy=Number(price?.buy)||0,sell=Number(price?.sell)||0;
 if(buy<=0)return null;
 return sell>0?Math.min(buy,sell):buy;
}

// Units the Jita buy side could take over 30 days at a 10% share; at least one unit if anything traded.
export function absorbable(sum30){
 if(sum30===null||sum30===undefined)return null;
 if(sum30<=0)return 0;
 return Math.max(1,sum30*LIQUID_SHARE);
}

const typeName=(type,id)=>type(id)?.name||'Type '+id;
const isFitted=asset=>FITTED_FLAGS.some(f=>String(asset.location_flag||'').startsWith(f));
const isBlueprint=(asset,type)=>Object.hasOwn(asset,'is_blueprint_copy')||type(asset.type_id)?.category_id===BLUEPRINT_CATEGORY;

function* uniqueOrders(chars){
 const seen=new Set();
 for(const c of chars)for(const order of c.orders||[]){
  if(order.is_corporation===true||order.order_id!==undefined&&seen.has(order.order_id))continue;
  seen.add(order.order_id);yield [c,order];
 }
}

// Open item-exchange or auction contract this pilot issued for itself (not for its corporation).
const heldInContract=(contract,c)=>contract.issuer_id===c.id&&contract.for_corporation!==true&&OPEN_CONTRACT.has(contract.status)&&contract.type!=='loan'&&contract.type!=='courier';
// Contracts whose item list has not been read yet (EveTools reads contract items in bounded batches per sync).
export function pendingContractItems(chars){
 const seen=new Set();let n=0;
 for(const c of chars)for(const contract of c.contracts||[])if(!seen.has(contract.contract_id)&&heldInContract(contract,c)){seen.add(contract.contract_id);if(!Array.isArray(contract.items))n++;}
 return n;
}
// Goods in open contracts our pilots issued, once per contract. Requested items (is_included false) are not held.
function* contractItems(chars){
 const seen=new Set();
 for(const c of chars)for(const contract of c.contracts||[]){
  if(seen.has(contract.contract_id)||!heldInContract(contract,c))continue;
  seen.add(contract.contract_id);
  for(const item of contract.items||[])if(item.is_included)yield [c,contract,item];
 }
}

// {character_id: ISK} held as collateral on courier contracts one of our pilots accepted and is still hauling.
export function collateral(chars){
 const ours=new Set(chars.map(c=>c.id)),out=new Map(),seen=new Set();
 for(const c of chars)for(const contract of c.contracts||[]){
  if(seen.has(contract.contract_id)||contract.type!=='courier'||contract.status!=='in_progress'||!ours.has(contract.acceptor_id))continue;
  seen.add(contract.contract_id);
  out.set(contract.acceptor_id,(out.get(contract.acceptor_id)||0)+(Number(contract.collateral)||0));
 }
 return out;
}

export function implantTypes(char){
 return [...(char.implants||[]),...(char.clones||[]).flatMap(clone=>clone.implants||[])].map(i=>typeof i==='object'?i.id:i).filter(Number.isSafeInteger);
}

// Manufacturing jobs in progress, as {character_id, type_id, quantity} of what they will produce.
export function productionInProgress(chars,recipeBook=recipes.blueprints){
 const out=[];
 for(const c of chars)for(const job of c.jobs||[]){
  if(job.activity_id!==1||!IN_PROGRESS.has(job.status))continue;
  const recipe=recipeBook[String(job.blueprint_type_id)],product=recipe?.products?.[0];
  const typeId=job.product_type_id||product?.typeID;
  if(!typeId)continue;
  out.push({character_id:c.id,type_id:typeId,quantity:(product?.quantity||1)*(Number(job.runs)||1)});
 }
 return out;
}

// Flat list of valued holdings: assets, sell orders and goods in contracts. Blueprints and exclusions are tallied.
export function collectHoldings(chars,type){
 const holdings=[],skipped={blueprints:{originals:0,copies:0},excluded:{}};
 const exclude=(id,qty)=>{const name=typeName(type,id);skipped.excluded[name]=(skipped.excluded[name]||0)+qty;};
 for(const c of chars){
  for(const asset of c.assets||[]){
   const qty=Number(asset.quantity)||1;
   if(isBlueprint(asset,type)){skipped.blueprints[asset.is_blueprint_copy?'copies':'originals']+=qty;continue;}
   if(isExcluded(typeName(type,asset.type_id))){exclude(asset.type_id,qty);continue;}
   const kind=isFitted(asset)?'fitted':type(asset.type_id)?.category_id===SHIP_CATEGORY&&asset.is_singleton?'ship':'asset';
   holdings.push({character_id:c.id,type_id:asset.type_id,qty,location:asset.root_location_id??asset.location_id,kind});
  }
 }
 for(const [c,order] of uniqueOrders(chars)){
  if(order.is_buy_order||isExcluded(typeName(type,order.type_id)))continue;
  holdings.push({character_id:c.id,type_id:order.type_id,qty:Number(order.volume_remain)||0,location:order.location_id,kind:'sell_order'});
 }
 for(const [c,contract,item] of contractItems(chars)){
  const qty=Number(item.quantity)||1;
  if((item.raw_quantity??0)<0||type(item.type_id)?.category_id===BLUEPRINT_CATEGORY){skipped.blueprints[item.raw_quantity===-2?'copies':'originals']+=qty;continue;}
  if(isExcluded(typeName(type,item.type_id))){exclude(item.type_id,qty);continue;}
  holdings.push({character_id:c.id,type_id:item.type_id,qty,location:contract.start_location_id,kind:'contract'});
 }
 return {holdings,skipped};
}

const partOf=kind=>({fitted:'ships_fitted',ship:'ships_fitted',sell_order:'sell_orders',contract:'contracts'})[kind]||'assets';
const emptyParts=()=>Object.fromEntries(Object.keys(PARTS).map(k=>[k,0]));

// The whole valuation. prices: Map type_id -> {buy,sell}; volume30: Map type_id -> units traded in The Forge in 30 days.
export function valueNav(chars,prices,volume30,type){
 const {holdings,skipped}=collectHoldings(chars,type);
 const totals=new Map();for(const h of holdings)totals.set(h.type_id,(totals.get(h.type_id)||0)+h.qty);
 const unit=new Map([...totals.keys()].map(id=>[id,unitPrice(prices.get(id))])),fraction=new Map();
 for(const [id,qty] of totals){const cap=absorbable(volume30.get(id));fraction.set(id,cap===null||qty<=0?1:Math.min(1,cap/qty));}
 const parts=emptyParts(),perChar=new Map(chars.map(c=>[c.id,emptyParts()])),perLocation=new Map(),items=new Map(),unpriced=new Map();
 let illiquid=0,upside=0;
 for(const h of holdings){
  const price=unit.get(h.type_id);
  if(price===null){unpriced.set(h.type_id,(unpriced.get(h.type_id)||0)+h.qty);continue;}
  const share=fraction.get(h.type_id),full=h.qty*price,counted=full*share,sell=Number(prices.get(h.type_id)?.sell)||price,part=partOf(h.kind);
  parts[part]+=counted;perChar.get(h.character_id)[part]+=counted;
  perLocation.set(h.location,(perLocation.get(h.location)||0)+counted);
  illiquid+=full-counted;upside+=h.qty*Math.max(sell-price,0)*share;
  const row=items.get(h.type_id)||{qty:0,value:0,excess:0,sell_value:0};
  row.qty+=h.qty;row.value+=counted;row.excess+=full-counted;row.sell_value+=h.qty*sell*share;items.set(h.type_id,row);
 }
 for(const c of chars){const isk=Number(c.wallet)||0;parts.wallets+=isk;perChar.get(c.id).wallets+=isk;}
 for(const [c,order] of uniqueOrders(chars))if(order.is_buy_order){const isk=Number(order.escrow)||0;parts.buy_escrow+=isk;perChar.get(c.id).buy_escrow+=isk;}
 for(const [id,isk] of collateral(chars)){parts.contracts+=isk;perChar.get(id).contracts+=isk;}
 const implants={total:0,count:0,unpriced:0,per_character:{}};
 for(const c of chars){
  let worth=0;
  for(const id of implantTypes(c)){implants.count++;const price=unitPrice(prices.get(id));if(price===null)implants.unpriced++;else worth+=price;}
  if(worth){implants.per_character[c.id]=worth;implants.total+=worth;}
 }
 for(const job of productionInProgress(chars)){
  const price=unit.get(job.type_id)??unitPrice(prices.get(job.type_id));
  if(price){parts.in_production+=job.quantity*price;perChar.get(job.character_id).in_production+=job.quantity*price;}
 }
 const total=Object.values(parts).reduce((a,b)=>a+b,0);
 return {total,parts,per_character:Object.fromEntries([...perChar].map(([id,p])=>[id,{...p,total:Object.values(p).reduce((a,b)=>a+b,0)}])),
  per_location:perLocation,items,unit,unpriced,illiquid_excess:illiquid,sell_price_upside:upside,implants,skipped};
}

// Everything the page shows, from a valuation.
export function summariseNav(v,chars,type,names={},limit=40){
 const top=[...v.items].sort((a,b)=>b[1].value-a[1].value).slice(0,limit).map(([id,r])=>({type_id:id,name:typeName(type,id),qty:r.qty,unit:v.unit.get(id),
  value:r.value,excess:r.excess,sell_value:r.sell_value,share:v.total?r.value/v.total:0}));
 const places=[...v.per_location].sort((a,b)=>b[1]-a[1]).slice(0,15).map(([id,value])=>({id,name:names[id]||'Location '+id,value}));
 return {total:v.total,parts:v.parts,illiquid_excess:v.illiquid_excess,sell_price_upside:v.sell_price_upside,
  implants:{total:v.implants.total,count:v.implants.count,unpriced:v.implants.unpriced,in_total:false},
  characters:chars.map(c=>({id:c.id,name:c.name,...(c.corporation?{corporation:true,unavailable:c.unavailable||{}}:{}),...(v.per_character[c.id]||emptyParts()),implants:v.implants.per_character[c.id]||0,coverage:c.coverage||{},errors:c.errors||{},
  snapshot_updated:c.updated?.assets&&c.updated?.wallet?Math.min(c.updated.assets,c.updated.wallet):null})),
  top_items:top,places,
  unpriced:[...v.unpriced].sort((a,b)=>b[1]-a[1]).slice(0,20).map(([id,qty])=>({type_id:id,name:typeName(type,id),qty})),
  skipped:v.skipped};
}

// Turns saved snapshots into the per-pilot input valueNav expects. Missing snapshots are reported, never guessed.
export function charactersFromSnapshots(rows){
 const chars=new Map();
 for(const r of rows){
  if(!chars.has(r.id))chars.set(r.id,{id:r.id,name:r.name,assets:[],orders:[],contracts:[],jobs:[],implants:[],clones:[],wallet:0,names:{},coverage:{},errors:{},updated:{}});
  const c=chars.get(r.id);
  if(!r.kind)continue;
  let data;try{data=JSON.parse(r.data);}catch{continue;}
  c.coverage[r.kind]=true;c.updated[r.kind]=r.updated;
  if(r.kind==='assets'){c.assets=data.items||[];Object.assign(c.names,data.locations||{});}
  if(r.kind==='wallet')c.wallet=Number(data.balance)||0;
  if(r.kind==='market'){c.orders=data.active||[];for(const [id,name] of Object.entries(data.locations||{}))c.names[id]??=name;}
  if(r.kind==='contracts'){c.contracts=data.contracts||[];for(const [id,name] of Object.entries(data.locations||{}))c.names[id]??=name;}
  if(r.kind==='industry')c.jobs=data.jobs||[];
  if(r.kind==='clones'){c.implants=data.active_implants||[];c.clones=data.clones||[];}
 }
 return [...chars.values()];
}


// History keeps one point per hour for the last HOURLY_DAYS days, then the last point of each day.
export const HOURLY_DAYS=14;
export const HISTORY_EVERY=3600000;
export function navStore(db){
 db.exec(`CREATE TABLE IF NOT EXISTS nav_history(user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,hour TEXT NOT NULL,total REAL NOT NULL,parts TEXT NOT NULL,PRIMARY KEY(user_id,hour));
 CREATE TABLE IF NOT EXISTS nav_results(user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,data TEXT NOT NULL,updated INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS nav_corporations(user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,corporation_id INTEGER NOT NULL,assets INTEGER NOT NULL DEFAULT 0,contracts INTEGER NOT NULL DEFAULT 0,wallets INTEGER NOT NULL DEFAULT 0,orders INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(user_id,corporation_id));
 CREATE TABLE IF NOT EXISTS nav_corp_data(reader_id INTEGER NOT NULL REFERENCES characters(id) ON DELETE CASCADE,corporation_id INTEGER NOT NULL,kind TEXT NOT NULL,data TEXT NOT NULL,updated INTEGER NOT NULL,PRIMARY KEY(reader_id,corporation_id,kind));`);
}
export function saveHistoryPoint(db,userId,summary,at){
 const hour=new Date(at).toISOString().slice(0,13),cutoff=new Date(at-HOURLY_DAYS*86400000).toISOString().slice(0,10);
 db.prepare('INSERT INTO nav_history VALUES(?,?,?,?) ON CONFLICT(user_id,hour) DO UPDATE SET total=excluded.total,parts=excluded.parts').run(userId,hour,Math.round(summary.total),JSON.stringify(Object.fromEntries(Object.entries(summary.parts).map(([k,v])=>[k,Math.round(v)]))));
 db.prepare(`DELETE FROM nav_history WHERE user_id=? AND substr(hour,1,10)<? AND hour NOT IN (SELECT MAX(hour) FROM nav_history WHERE user_id=? GROUP BY substr(hour,1,10))`).run(userId,cutoff,userId);
}
// Player corporations the user's pilots belong to (from their roles snapshots), with the saved include settings and
// the first pilot able to read each corporation's wallets and orders.
export function navCorporations(db,userId){
 const settings=new Map(db.prepare('SELECT * FROM nav_corporations WHERE user_id=?').all(userId).map(r=>[r.corporation_id,r]));
 const out=new Map();
 for(const r of db.prepare("SELECT c.id,c.name,c.scopes,s.data FROM characters c JOIN snapshots s ON s.character_id=c.id AND s.kind='roles' WHERE c.user_id=? ORDER BY c.id").all(userId)){
  let d,scopes;try{d=JSON.parse(r.data);scopes=JSON.parse(r.scopes||'[]');}catch{continue;}
  const id=d?.corporation_id;if(!Number.isSafeInteger(id)||id<NPC_CORPORATION_MAX)continue;
  const saved=settings.get(id);
  const corp=out.get(id)||{id,name:d.corporation_name||'Corporation '+id,pilots:[],pilot_ids:[],readers:Object.fromEntries(Object.keys(CORP_KINDS).map(k=>[k,null])),...Object.fromEntries(Object.keys(CORP_KINDS).map(k=>[k,!!saved?.[k]]))};
  const roles=Array.isArray(d.roles)?d.roles:[];
  corp.pilots.push(r.name);corp.pilot_ids.push(r.id);
  for(const [kind,rule] of Object.entries(CORP_KINDS))if(!corp.readers[kind]&&scopes.includes(rule.scope)&&(!rule.roles||roles.some(x=>rule.roles.includes(x))))corp.readers[kind]={id:r.id,name:r.name};
  out.set(id,corp);
 }
 return [...out.values()];
}
export function saveNavCorporation(db,userId,corporationId,values){
 const v=k=>values[k]?1:0;
 db.prepare('INSERT INTO nav_corporations(user_id,corporation_id,wallets,orders,assets,contracts) VALUES(?,?,?,?,?,?) ON CONFLICT(user_id,corporation_id) DO UPDATE SET wallets=excluded.wallets,orders=excluded.orders,assets=excluded.assets,contracts=excluded.contracts').run(userId,corporationId,v('wallets'),v('orders'),v('assets'),v('contracts'));
}
// Contracts a corporation holds goods or collateral in: outstanding item exchanges and auctions it issued, and couriers
// it accepted and is still hauling. The same rules as a pilot's, with the corporation as the owner.
const OPEN_CONTRACT_STATES=new Set(['outstanding','in_progress']);
export const corpHeldContract=(c,id)=>c.issuer_corporation_id===id&&c.for_corporation===true&&OPEN_CONTRACT_STATES.has(c.status)&&(c.type==='item_exchange'||c.type==='auction');
export const corpHauledContract=(c,id)=>c.type==='courier'&&c.status==='in_progress'&&c.acceptor_id===id;
// jitaQuotes is the shared Jita 4-4 order-book reader from pi.mjs (jitaPricing(db,eve,true)); it returns {id,buy,sell,error}.
export function netAssetValueService(db,eve,cat,jitaQuotes,{now=()=>Date.now(),canValueUser=()=>true,corpReadBudget=60000}={}){
 navStore(db);
 const type=id=>{try{return cat.type(id);}catch{return null;}};
 const kinds=SNAPSHOT_KINDS.map(()=>'?').join(',');
 const running=new Map(),corpReads=new Map(),problems=new Map(),again=new Map();
 const roster=id=>db.prepare('SELECT roster,changed FROM workspace_revision WHERE user_id=?').get(id)||{roster:0,changed:0};
 const retry=new Map();
 const corpAccess=id=>JSON.stringify(navCorporations(db,id).filter(c=>Object.keys(CORP_KINDS).some(k=>c[k])));
 // Old valuations may be shown after an opt-in change, but never after loss of the old reader or pilot roster.
 function accessKept(candidate,userId){
  try{
   const old=JSON.parse(candidate.access??'[]'),current=navCorporations(db,userId);
   return Array.isArray(old)&&old.every(c=>{
    const n=current.find(x=>x.id===c.id);
    return n&&JSON.stringify(c.pilot_ids)===JSON.stringify(n.pilot_ids)&&Object.keys(CORP_KINDS).every(k=>!c[k]||(c.readers?.[k]?.id??null)===(n.readers[k]?.id??null));
   });
  }catch{return false;}
 }
 const objectRows=d=>Array.isArray(d)&&d.every(x=>x&&typeof x==='object'&&!Array.isArray(x));
 const validCorpData=(kind,d)=>kind==='contracts'?objectRows(d?.contracts)&&d.contracts.every(c=>c.items===undefined||objectRows(c.items)):objectRows(d);
 async function boundedCorpRead(corp,kind,userId){
  const key=[userId,corp.id,corp.readers[kind].id,kind].join(':');
  let task=corpReads.get(key);
  if(!task){
   task=Promise.resolve().then(()=>corpData(corp,kind,userId)).catch(()=>({error:'Corporation data unavailable'})).finally(()=>corpReads.delete(key));
   corpReads.set(key,task);
  }
  let timer;
  try{return await Promise.race([task,new Promise(resolve=>{timer=setTimeout(()=>resolve({error:'Still loading, will retry'}),corpReadBudget);})]);}
  finally{clearTimeout(timer);}
 }

 async function prices(ids){
  const quotes=ids.size?await jitaQuotes([...ids]):[];
  return {prices:new Map(quotes.filter(q=>!q.error).map(q=>[q.id,{buy:q.buy,sell:q.sell}])),failed:quotes.filter(q=>q.error).length};
 }

 // Units traded in The Forge over the last 30 days; publicGet caches each history until ESI's expiry. Unread types are absent.
 async function volumes(all){
  // Histories still in the public cache are free; at most VOLUME_READS_PER_RUN new ones are read per run, and the rest
  // stay unknown (counted in full) until a later run.
  const cachedAt=db.prepare('SELECT expires FROM public_cache WHERE path=?'),path=id=>`/markets/${FORGE_REGION}/history?type_id=${id}`;
  const ids=[];let fresh=0;
  for(const id of all){
   if((cachedAt.get(path(id))?.expires||0)<=Date.now()){
    if(fresh>=VOLUME_READS_PER_RUN)continue;
    fresh++;
   }
   ids.push(id);
  }
  const out=new Map(),cutoff=new Date(now()-30*86400000).toISOString().slice(0,10);
  for(let i=0;i<ids.length;i+=4)await Promise.all(ids.slice(i,i+4).map(async id=>{
   try{const rows=await eve.publicGet(`/markets/${FORGE_REGION}/history?type_id=${id}`);if(Array.isArray(rows))out.set(id,rows.filter(r=>String(r.date)>=cutoff).reduce((n,r)=>n+(Number(r.volume)||0),0));}
   catch{} // unknown volume: the stack counts in full rather than being written down on a failed read
  }));
  return out;
 }

 // Cache each pilot’s own corporation reads. On a transient failed read the last saved copy is used
 // and the error reported.
 async function corpPages(path,pilot,limit){
  const out=[];
  for(let page=1,pages=1;page<=pages&&page<=limit;page++){const r=await eve.request(path+(path.includes('?')?'&':'?')+'page='+page,pilot);if(!Array.isArray(r?.data))throw Error('Invalid corporation data');out.push(...r.data);if(!Number.isInteger(r.pages)||r.pages<1||r.pages>limit)throw Error('Incomplete corporation data');pages=r.pages;}
  return out;
 }
 async function corpData(corp,kind,userId){
  const reader=corp.readers[kind],ttl=kind==='assets'||kind==='contracts'?CORP_HEAVY_TTL:CORP_DATA_TTL;
  const row=db.prepare('SELECT data,updated FROM nav_corp_data WHERE reader_id=? AND corporation_id=? AND kind=?').get(reader.id,corp.id,kind);
  let saved=null;
  if(row){try{saved=JSON.parse(row.data);}catch{}if(!validCorpData(kind,saved)){saved=null;db.prepare('DELETE FROM nav_corp_data WHERE reader_id=? AND corporation_id=? AND kind=?').run(reader.id,corp.id,kind);}}
  if(saved&&now()-row.updated<ttl&&!saved.pending)return {data:saved};
  try{
   const pilot=db.prepare('SELECT * FROM characters WHERE id=? AND user_id=?').get(reader.id,userId),base='/corporations/'+corp.id;
   if(!pilot)return {error:'Pilot unlinked'};
   let data;
   if(kind==='wallets'){data=await eve.get(base+'/wallets',pilot);if(!Array.isArray(data))throw Error('Invalid corporation wallets');}
   else if(kind==='orders')data=await corpPages(base+'/orders',pilot,50);
   else if(kind==='assets'){
    // Hangar items keep the office's station or structure as their place; the office containers themselves are skipped.
    data=corporationAssetRoots(await corpPages(base+'/assets',pilot,200),{type},[]).filter(a=>a.type_id!==OFFICE_TYPE)
     .map(a=>({item_id:a.item_id,type_id:a.type_id,quantity:a.quantity,location_flag:a.location_flag,is_singleton:a.is_singleton,root_location_id:a.root_location_id,...(Object.hasOwn(a,'is_blueprint_copy')?{is_blueprint_copy:a.is_blueprint_copy}:{})}));
   }else{
    const known=new Map((saved?.contracts||[]).filter(c=>Array.isArray(c.items)).map(c=>[c.contract_id,c.items]));
    const contracts=(await corpPages(base+'/contracts',pilot,50)).filter(c=>corpHeldContract(c,corp.id)||corpHauledContract(c,corp.id)).map(c=>({...c,...(known.has(c.contract_id)?{items:known.get(c.contract_id)}:{})}));
    let reads=0;
    for(const c of contracts)if(corpHeldContract(c,corp.id)&&!c.items&&reads<CORP_CONTRACT_ITEM_READS){reads++;try{const items=await eve.get(base+'/contracts/'+c.contract_id+'/items',pilot);if(Array.isArray(items))c.items=items;}catch(error){if([401,403].includes(error.status))throw error;break;}}
    data={contracts,pending:contracts.filter(c=>corpHeldContract(c,corp.id)&&!c.items).length};
   }
   if(!validCorpData(kind,data))throw Error('Invalid corporation data');
   if(navCorporations(db,userId).find(c=>c.id===corp.id&&c[kind])?.readers[kind]?.id!==reader.id)return {error:'Access changed'};
   db.prepare('INSERT INTO nav_corp_data VALUES(?,?,?,?,?) ON CONFLICT(reader_id,corporation_id,kind) DO UPDATE SET data=excluded.data,updated=excluded.updated').run(reader.id,corp.id,kind,JSON.stringify(data),now());
   return {data};
   }catch(e){
   if([401,403,404].includes(e.status)){
    db.prepare('DELETE FROM nav_corp_data WHERE reader_id=? AND corporation_id=? AND kind=?').run(reader.id,corp.id,kind);
    return {error:'Access unavailable'};
   }
   return {data:saved,error:'ESI unavailable'};
  }
 }

 // Included corporations as extra entries beside the pilots, so their values flow through the same valuation. A
 // switched-on value nobody can read is recorded as unavailable (left out of the total, never 0).
 async function corporationEntries(userId,chars){
  const entries=[],failures=[],unavailable=[];
  for(const corp of navCorporations(db,userId).filter(c=>Object.keys(CORP_KINDS).some(k=>c[k]))){
   const entry={id:corp.id,name:corp.name,corporation:true,assets:[],orders:[],contracts:[],jobs:[],implants:[],clones:[],wallet:0,names:{},coverage:{},errors:{},updated:{},unavailable:{}};
   const apply={
    wallets:d=>{entry.wallet=d.reduce((n,w)=>n+(Number(w.balance)||0),0);entry.coverage.wallet=true;},
    orders:d=>{entry.orders=d;entry.coverage.market=true;},
    assets:d=>{entry.assets=d;entry.coverage.assets=true;},
    contracts:d=>{entry.contracts=d.contracts.map(c=>corpHeldContract(c,corp.id)?{...c,issuer_id:corp.id,for_corporation:false}:c);entry.coverage.contracts=true;}};
   for(const kind of Object.keys(CORP_KINDS)){
    if(!corp[kind])continue;
    if(!corp.readers[kind]){
     if(kind==='orders'){entry.orders=chars.filter(c=>corp.pilot_ids.includes(c.id)).flatMap(c=>c.orders.filter(o=>o.is_corporation===true)).map(o=>({...o,is_corporation:false}));entry.coverage.market=true;continue;}
     entry.unavailable[kind]=CORP_KINDS[kind].missing;unavailable.push({name:corp.name,kind,label:CORP_KINDS[kind].label,reason:CORP_KINDS[kind].missing});continue;
    }
    let r=await boundedCorpRead(corp,kind,userId);
    if(r.data){try{if(!validCorpData(kind,r.data))throw Error('Invalid data');apply[kind](r.data);}catch{r={error:'Corporation data unavailable'};}}
    if(r.error){
     entry.errors[kind]=r.error;failures.push(corp.name+' '+CORP_KINDS[kind].label);
     if(!r.data){entry.unavailable[kind]='Read failed: '+r.error;unavailable.push({name:corp.name,kind,label:CORP_KINDS[kind].label,reason:'Read failed: '+r.error});}
    }
   }
   entries.push(entry);
  }
  return {entries,failures,unavailable};
 }

 function pilots(userId,mainId){
  const chars=charactersFromSnapshots(db.prepare(`SELECT c.id,c.name,s.kind,s.data,s.updated FROM characters c
   LEFT JOIN snapshots s ON s.character_id=c.id AND s.kind IN (${kinds})
   WHERE c.user_id=? ORDER BY (c.id=?) DESC,(SELECT position FROM character_order WHERE character_id=c.id),c.id`).all(...SNAPSHOT_KINDS,userId,mainId??0));
  const errors=db.prepare(`SELECT e.character_id,e.kind,e.message FROM sync_errors e JOIN characters c ON c.id=e.character_id WHERE c.user_id=? AND e.kind IN (${kinds})`).all(userId,...SNAPSHOT_KINDS);
  for(const e of errors){const c=chars.find(c=>c.id===e.character_id);if(c)c.errors[e.kind]=e.message;}
  return chars;
 }

 function compute(...args){return withEsiSource('Wealth',()=>calculate(...args));}
 async function calculate(userId,mainId,{record=true}={}){
  const revision=roster(userId);
  const access=corpAccess(userId);
  const chars=pilots(userId,mainId),corps=await corporationEntries(userId,chars),all=[...chars,...corps.entries];
  const {holdings}=collectHoldings(all,type);
  const ids=new Set([...holdings.map(h=>h.type_id),...chars.flatMap(implantTypes),...productionInProgress(chars).map(j=>j.type_id)]);
  const priced=await prices(ids);
  const qty=new Map();for(const h of holdings)qty.set(h.type_id,(qty.get(h.type_id)||0)+h.qty);
  const heavy=[...qty].filter(([id,q])=>(unitPrice(priced.prices.get(id))||0)*Math.max(q,1)>=HISTORY_MIN_VALUE).map(([id])=>id);
  const volume30=await volumes(heavy);
  const v=valueNav(all,priced.prices,volume30,type);
  const summary=summariseNav(v,all,type,Object.assign({},...chars.map(c=>c.names)));
  const missing=chars.filter(c=>!c.coverage.assets||!c.coverage.wallet).map(c=>c.name);
  const failedSyncs=chars.filter(c=>c.errors.assets||c.errors.wallet).map(c=>c.name);
  const contractsPending=pendingContractItems(all);
  const degraded=priced.failed>0||missing.length>0||failedSyncs.length>0||contractsPending>0||corps.failures.length>0;
  const at=now();
  if(access!==corpAccess(userId)||roster(userId).roster!==revision.roster||!db.prepare('SELECT 1 FROM users WHERE id=?').get(userId))return null;
  if(record&&!degraded&&chars.length)saveHistoryPoint(db,userId,summary,at);
  const result={access,roster:revision.roster,roster_changed:revision.changed,generated_at:at,nav:summary,status:{characters:chars.length,missing_snapshots:missing,failed_syncs:failedSyncs,contract_items_pending:contractsPending,corporation_failures:corps.failures,corporation_unavailable:corps.unavailable,prices:priced.prices.size,price_failures:priced.failed,volumes_checked:volume30.size,volumes_requested:heavy.length,degraded,
   snapshots_updated:Math.max(0,...chars.flatMap(c=>Object.values(c.updated)))}};
  db.prepare('INSERT INTO nav_results VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET data=excluded.data,updated=excluded.updated').run(userId,JSON.stringify(result),at);
  return result;
 }

 function history(userId,limit=1000){
  return db.prepare('SELECT hour,total,parts FROM nav_history WHERE user_id=? ORDER BY hour DESC LIMIT ?').all(userId,limit).reverse().map(r=>({at:r.hour+':00:00Z',date:r.hour.slice(0,10),total:r.total,parts:JSON.parse(r.parts)}));
 }

 function launch(userId,mainId,record){
  const task=compute(userId,mainId,{record}).then(result=>{
   if(!result)problems.set(userId,{at:now(),message:'Pilots or corporation settings changed during valuation. Refresh pending.'});
   else problems.delete(userId);
   return result;
  }).catch(()=>{
   problems.set(userId,{at:now(),message:'The last valuation failed. Retry shortly; any available saved valuation is retained.'});
   console.error('Net asset value refresh failed');
  }).finally(()=>{
   running.delete(userId);
   const next=again.get(userId);
   if(next){again.delete(userId);if(db.prepare('SELECT 1 FROM users WHERE id=?').get(userId))launch(userId,next.mainId,next.record);}
  });
  running.set(userId,task);
  return task;
 }

 // Returns the last saved result at once and refreshes in the background when it is stale or snapshots are newer.
 function read(userId,mainId,{force=false,record=true,summary=false}={}){
  const row=db.prepare('SELECT data,updated FROM nav_results WHERE user_id=?').get(userId);
  let candidate=null;try{candidate=row?JSON.parse(row.data):null;}catch{}
  const sameRoster=candidate?.roster===roster(userId).roster,exact=sameRoster&&(candidate.access??'[]')===corpAccess(userId);
  const previousSettings=!exact&&sameRoster&&accessKept(candidate,userId);
  const saved=exact||(!summary&&previousSettings)?candidate:null;
  const newest=db.prepare(`SELECT MAX(s.updated) AS updated FROM snapshots s JOIN characters c ON c.id=s.character_id WHERE c.user_id=? AND s.kind IN (${kinds})`).get(userId,...SNAPSHOT_KINDS)?.updated||0;
  const stale=!exact||force||now()-row.updated>RESULT_TTL||newest>(candidate.status?.snapshots_updated||0);
  if(force&&running.has(userId))again.set(userId,{mainId,record});
  if(stale&&!running.has(userId)&&(force||!problems.has(userId)||now()-problems.get(userId).at>=60000))launch(userId,mainId,record);
  if(summary){
   const previous=db.prepare('SELECT hour,total FROM nav_history WHERE user_id=? AND hour<? ORDER BY hour DESC LIMIT 1').get(userId,new Date(now()).toISOString().slice(0,10));
   return {nav:saved?{total:saved.nav.total}:null,status:saved?{degraded:saved.status.degraded}:null,refreshing:running.has(userId),history:previous?[{date:previous.hour.slice(0,10),total:previous.total}]:[]};
  }
  const corporations=navCorporations(db,userId).map(c=>({id:c.id,name:c.name,pilots:c.pilots,...Object.fromEntries(Object.keys(CORP_KINDS).map(k=>[k,c[k]])),readers:Object.fromEntries(Object.entries(c.readers).map(([k,r])=>[k,r?.name||null])),missing:Object.fromEntries(Object.entries(CORP_KINDS).map(([k,v])=>[k,v.missing]))}));
  return {...(saved||{generated_at:null,nav:null,status:null}),refreshing:running.has(userId),history:history(userId),corporations,previous_settings:!!previousSettings,problem:problems.get(userId)||null};
 }

 // Admit one background valuation at a time. Prioritise the oldest successful sample.
 async function tick(){
  if(running.size)return;
  const nowMs=now();
  const due=[];
  // Indexed last point per account. Stop eligibility checks when the available slots are full.
  const candidates=db.prepare(`SELECT u.id,u.main_id,
   (SELECT hour FROM nav_history WHERE user_id=u.id ORDER BY hour DESC LIMIT 1) AS latest
   FROM users u WHERE EXISTS(SELECT 1 FROM characters c WHERE c.user_id=u.id)
   AND NOT EXISTS(SELECT 1 FROM nav_history WHERE user_id=u.id AND hour>=?)
   ORDER BY latest,u.id`).all(new Date(nowMs).toISOString().slice(0,13));
  for(const u of candidates){
   if(running.has(u.id)||(retry.get(u.id)||0)>nowMs||!canValueUser(u.id)||preferences(db,u.id).wealth===false)continue;
   due.push(u);
   break;
  }
  await Promise.all(due.map(u=>{
   retry.set(u.id,nowMs+15*60000);
   return launch(u.id,u.main_id,true).then(r=>{if(r&&!r.status.degraded)retry.delete(u.id);});
  }));
 }

 return {read,compute,history,tick,wait:userId=>running.get(userId)};
}

export function netAssetValueRoutes(app,{db,eve,cat,jitaQuotes}){
 const service=netAssetValueService(db,eve,cat,jitaQuotes,{canValueUser:id=>!recruitAccount(db,id)});
 const enabled=()=>!!db.prepare("SELECT enabled FROM service_plugin_settings WHERE plugin='wealth'").get()?.enabled;
 app.get('/api/net-asset-value',(req,res)=>{
  if(req.inspect||req.recruit||!enabled())return res.sendStatus(403);
  if(req.query.status==='1')return res.json({refreshing:!!service.wait(req.session.user_id)});
  res.json(service.read(req.session.user_id,req.session.main_id,{summary:req.query.summary==='1',force:req.query.refresh==='1',record:!req.inspect}));
 });
 app.post('/api/net-asset-value/corporations/batch',(req,res)=>{
  if(req.inspect||req.recruit||!enabled())return res.sendStatus(403);
  const changes=req.body?.changes,allowed=new Set(navCorporations(db,req.session.user_id).map(c=>c.id));
  if(!Array.isArray(changes)||!changes.length||changes.length>100||changes.some(c=>!c||!Number.isSafeInteger(c.id)||Object.keys(CORP_KINDS).some(k=>typeof c[k]!=='boolean'))||new Set(changes.map(c=>c.id)).size!==changes.length)return res.status(400).json({error:'Send unique corporation IDs and four boolean settings.'});
  if(changes.some(c=>!allowed.has(c.id)))return res.status(404).json({error:'None of your pilots is in one of those corporations.'});
  db.exec('BEGIN');
  try{for(const c of changes)saveNavCorporation(db,req.session.user_id,c.id,c);db.exec('COMMIT');}
  catch(e){db.exec('ROLLBACK');throw e;}
  res.json(service.read(req.session.user_id,req.session.main_id,{force:true}));
 });
 // Include or exclude one of your pilots' corporations: {wallets,orders,assets,contracts} as booleans.
 app.post('/api/net-asset-value/corporations/:id',(req,res)=>{
  if(req.inspect||req.recruit||!enabled())return res.sendStatus(403);
  const id=Number(req.params.id),body=req.body||{};
  if(Object.keys(CORP_KINDS).some(k=>typeof body[k]!=='boolean'))return res.status(400).json({error:'Send wallets, orders, assets and contracts as true or false.'});
  if(!navCorporations(db,req.session.user_id).some(c=>c.id===id))return res.status(404).json({error:'None of your pilots is in that corporation.'});
  saveNavCorporation(db,req.session.user_id,id,body);
  res.json(service.read(req.session.user_id,req.session.main_id,{force:true}));
 });
 return {...service,tick:()=>enabled()?service.tick():Promise.resolve()};
}
