import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openStore} from '../lib/store.mjs';
import {netAssetValueRoutes,CORP_ASSET_SCOPE,CORP_CONTRACT_SCOPE,VOLUME_READS_PER_RUN,unitPrice,absorbable,isExcluded,collectHoldings,valueNav,summariseNav,charactersFromSnapshots,productionInProgress,netAssetValueService,pendingContractItems,saveHistoryPoint,navStore,HOURLY_DAYS,navCorporations,saveNavCorporation,CORP_WALLET_SCOPE,CORP_ORDER_SCOPE} from '../lib/net-asset-value.mjs';
import {managementStore} from '../lib/management.mjs';
import {corpIncludeAll,corpIncludeState,corpPendingChanges,netAssetValueView,wealthRowVisible,wealthFilterSummary,breakdownBar,historyChart,compactIsk,overviewNavCard} from '../public/net-asset-value-view.mjs';
import {jitaPricing} from '../lib/pi.mjs';
const JITA_STATION=60003760;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const helpers={esc,num:v=>v==null?'—':Number(v).toLocaleString('en-GB'),date:v=>v?new Date(v).toISOString():'Not synced',empty:(t,x='')=>`<div class="empty"><strong>${esc(t)}</strong>${esc(x)}</div>`,table:(h,r)=>`<table><tr>${h.map(x=>`<th>${x}</th>`).join('')}</tr>${r.join('')}</table>`};

// Fictional catalogue: 10 Tritanium-like mineral, 20 ship hull, 21 module, 30 blueprint, 40 PLEX, 41 injector, 50 implant, 60 rare item.
const TYPES={10:{name:'Test Mineral',category_id:4},20:{name:'Test Hull',category_id:6},21:{name:'Test Module',category_id:7},30:{name:'Test Blueprint',category_id:9},
 40:{name:'PLEX',category_id:63},41:{name:'Large Skill Injector',category_id:17},50:{name:'Test Implant',category_id:20},60:{name:'Rare Trinket',category_id:17},70:{name:'Test Product',category_id:7}};
const type=id=>TYPES[id]||null;
const prices=new Map([[10,{buy:5,sell:6}],[20,{buy:1000,sell:1200}],[21,{buy:100,sell:90}],[50,{buy:400,sell:500}],[60,{buy:1e6,sell:2e6}],[70,{buy:50,sell:60}]]);

function pilots(){
 return [
  {id:101,name:'Alpha',wallet:1000,assets:[
   {item_id:1,type_id:20,quantity:1,is_singleton:true,location_flag:'Hangar',location_id:60003760,root_location_id:60003760},
   {item_id:2,type_id:21,quantity:2,is_singleton:false,location_flag:'HiSlot0',location_id:1,root_location_id:60003760},
   {item_id:3,type_id:10,quantity:100,location_flag:'Hangar',location_id:60003760,root_location_id:60003760},
   {item_id:4,type_id:30,quantity:1,is_blueprint_copy:true,location_flag:'Hangar',location_id:60003760,root_location_id:60003760},
   {item_id:5,type_id:30,quantity:1,location_flag:'Hangar',location_id:60003760,root_location_id:60003760},
   {item_id:6,type_id:40,quantity:500,location_flag:'Hangar',location_id:60003760,root_location_id:60003760},
   {item_id:7,type_id:41,quantity:1,location_flag:'Hangar',location_id:60003760,root_location_id:60003760},
   {item_id:8,type_id:60,quantity:100,location_flag:'Hangar',location_id:60003760,root_location_id:60003760}],
   orders:[{order_id:900,type_id:10,volume_remain:10,is_buy_order:false,location_id:60003760},{order_id:901,type_id:10,escrow:250,volume_remain:50,is_buy_order:true,location_id:60003760}],
   contracts:[{contract_id:7001,issuer_id:101,status:'outstanding',type:'item_exchange',start_location_id:60003760,items:[{type_id:10,quantity:20,is_included:true},{type_id:21,quantity:1,is_included:false},{type_id:30,quantity:1,is_included:true,raw_quantity:-2}]},
    {contract_id:7002,issuer_id:555,acceptor_id:102,status:'in_progress',type:'courier',collateral:3000}],
   jobs:[{activity_id:1,status:'active',blueprint_type_id:999,product_type_id:70,runs:3},{activity_id:8,status:'active',blueprint_type_id:999,runs:1}],
   implants:[{id:50,name:'Test Implant'}],clones:[{implants:[{id:50}]}]},
  {id:102,name:'Bravo',wallet:500,assets:[],orders:[{order_id:900,type_id:10,volume_remain:10,is_buy_order:false,location_id:60003760}],
   contracts:[{contract_id:7002,issuer_id:555,acceptor_id:102,status:'in_progress',type:'courier',collateral:3000}],jobs:[],implants:[],clones:[]}
 ];
}

test('unit price uses Jita buy capped at Jita sell and ignores missing bids',()=>{
 assert.equal(unitPrice({buy:5,sell:6}),5);
 assert.equal(unitPrice({buy:100,sell:90}),90);
 assert.equal(unitPrice({buy:7,sell:null}),7);
 assert.equal(unitPrice({buy:null,sell:10}),null);
 assert.equal(unitPrice(undefined),null);
});

test('liquidity cap absorbs 10% of 30-day volume with a one unit floor',()=>{
 assert.equal(absorbable(undefined),null);
 assert.equal(absorbable(0),0);
 assert.equal(absorbable(5),1);
 assert.equal(absorbable(1000),100);
});

test('PLEX, injectors and extractors are excluded',()=>{
 for(const name of ['PLEX','Large Skill Injector','Skill Extractor','Multiple Pilot Training Certificate','Daily Alpha Injector'])assert.equal(isExcluded(name),true);
 assert.equal(isExcluded('Tritanium'),false);
});

test('holdings classify ships, fittings, sell orders and contract goods and tally blueprints',()=>{
 const {holdings,skipped}=collectHoldings(pilots(),type);
 const kinds=holdings.map(h=>h.kind+':'+h.type_id).sort();
 assert.deepEqual(kinds,['asset:10','asset:60','contract:10','fitted:21','sell_order:10','ship:20'].sort());
 assert.deepEqual(skipped.blueprints,{originals:1,copies:2});
 assert.deepEqual(skipped.excluded,{'PLEX':500,'Large Skill Injector':1});
});

test('valuation follows the NAV rules',()=>{
 const chars=pilots(),v=valueNav(chars,prices,new Map([[60,50]]),type);
 assert.equal(v.parts.wallets,1500);
 assert.equal(v.parts.ships_fitted,1000+2*90);
 // 100 minerals + 1 rare trinket of 100 (5 absorbable of 50 traded => 5 counted).
 assert.equal(v.parts.assets,100*5+5*1e6);
 assert.equal(v.illiquid_excess,95*1e6);
 assert.equal(v.parts.sell_orders,10*5,'an order seen on two pilots counts once');
 assert.equal(v.parts.buy_escrow,250);
 assert.equal(v.parts.contracts,20*5+3000,'contract goods at item value plus courier collateral');
 assert.equal(v.parts.in_production,3*50);
 assert.equal(v.implants.total,800);
 assert.equal(v.implants.count,2);
 assert.equal(v.total,Object.values(v.parts).reduce((a,b)=>a+b,0));
 assert.equal(v.per_character[102].contracts,3000);
 assert.equal(v.per_character[102].total,500+3000);
 assert.ok(!('implants' in v.parts),'implants stay outside the total');
 const sum=summariseNav(v,chars,type,{60003760:'Jita IV - Moon 4'});
 assert.equal(sum.top_items[0].name,'Rare Trinket');
 assert.equal(sum.places[0].name,'Jita IV - Moon 4');
 assert.equal(sum.characters[0].implants,800);
});

test('items without a Jita bid are reported as unpriced',()=>{
 const v=valueNav([{id:1,name:'A',assets:[{item_id:1,type_id:10,quantity:3,root_location_id:1}]}],new Map(),new Map(),type);
 assert.equal(v.total,0);
 assert.equal(v.unpriced.get(10),3);
});

test('production in progress uses the recipe output per run',()=>{
 const out=productionInProgress([{id:1,jobs:[{activity_id:1,status:'active',blueprint_type_id:5,runs:4},{activity_id:1,status:'delivered',blueprint_type_id:5,runs:9}]}],{5:{products:[{typeID:77,quantity:10}]}});
 assert.deepEqual(out,[{character_id:1,type_id:77,quantity:40}]);
});

test('snapshots become pilots with coverage',()=>{
 const chars=charactersFromSnapshots([
  {id:1,name:'A',kind:'assets',data:JSON.stringify({items:[{item_id:1,type_id:10}],locations:{60003760:'Jita'}}),updated:5},
  {id:1,name:'A',kind:'wallet',data:JSON.stringify({balance:42}),updated:6},
  {id:2,name:'B',kind:null,data:null,updated:null}]);
 assert.equal(chars.length,2);
 assert.equal(chars[0].wallet,42);
 assert.deepEqual(chars[0].coverage,{assets:true,wallet:true});
 assert.deepEqual(chars[1].coverage,{});
});

// Fake ESI behind the real shared Jita reader (pi.mjs jitaPricing), so the service is tested with the code it uses in production.
function fakeEve(book){
 const calls=[];
 const id=path=>Number(new URL('https://x'+path).searchParams.get('type_id'));
 return {calls,async request(path){calls.push(path);if(!book[id(path)])throw Object.assign(Error('down'),{status:503});return {data:book[id(path)],pages:1,expires:Date.now()+300000};},
  async publicGet(path){calls.push(path);return [{date:new Date().toISOString().slice(0,10),volume:1e9}];}};
}

test('service prices from Jita, caches results and saves a daily history point',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'tools-nav-')),db=openStore(dir);
 try{
  db.prepare("INSERT INTO users VALUES(1,101,'Pilot',0)").run();
  db.prepare("INSERT INTO characters VALUES(101,1,'Alpha','owner','encrypted','[]',0,0)").run();
  const snap=(kind,data)=>db.prepare('INSERT OR REPLACE INTO snapshots VALUES(?,?,?,?,?,NULL)').run(101,kind,JSON.stringify(data),Date.now(),Date.now()+3600000);
  snap('assets',{items:[{item_id:1,type_id:10,quantity:100,location_flag:'Hangar',location_id:JITA_STATION,root_location_id:JITA_STATION}],locations:{[JITA_STATION]:'Jita IV - Moon 4'}});
  snap('wallet',{balance:1000});
  const order=(price,buy,location=JITA_STATION)=>({type_id:10,price,is_buy_order:buy,volume_remain:10,location_id:location});
  const eve=fakeEve({10:[order(5,true),order(4,true),order(9,true,123),order(6,false),order(7,false)]});
  const cat={type};
  const service=netAssetValueService(db,eve,cat,jitaPricing(db,eve,true));
  const first=service.read(1,101);
  assert.equal(first.nav,null);assert.equal(first.refreshing,true);
  await service.wait(1);
  const second=service.read(1,101);
  assert.equal(second.refreshing,false);
  assert.equal(second.nav.total,1000+100*5);
  assert.equal(second.history.length,1);
  assert.equal(second.history[0].total,1500);
  const before=eve.calls.length;
  await service.compute(1,101);
  assert.equal(eve.calls.length,before,'prices come from the shared Jita cache');
  const html=netAssetValueView(second,helpers);
  assert.match(html,/Net asset value/);assert.match(html,/Alpha/);assert.match(html,/Jita IV - Moon 4/);
 }finally{db.close();rmSync(dir,{recursive:true,force:true});}
});

test('a failed price read does not write a falsely low history point',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'tools-nav-')),db=openStore(dir);
 try{
  db.prepare("INSERT INTO users VALUES(1,101,'Pilot',0)").run();
  db.prepare("INSERT INTO characters VALUES(101,1,'Alpha','owner','encrypted','[]',0,0)").run();
  const snap=(kind,data)=>db.prepare('INSERT OR REPLACE INTO snapshots VALUES(?,?,?,?,?,NULL)').run(101,kind,JSON.stringify(data),Date.now(),Date.now()+3600000);
  snap('assets',{items:[{item_id:1,type_id:10,quantity:100,root_location_id:JITA_STATION}],locations:{}});snap('wallet',{balance:1000});
  const eve=fakeEve({}),service=netAssetValueService(db,eve,{type},jitaPricing(db,eve,true));
  const result=await service.compute(1,101);
  assert.equal(result.status.degraded,true);
  assert.equal(service.history(1).length,0);
  assert.match(netAssetValueView({...result,history:[]},helpers),/could not be priced/);
 }finally{db.close();rmSync(dir,{recursive:true,force:true});}
});

test('view escapes names and renders CSP-safe charts',()=>{
 assert.equal(compactIsk(1.5e9),'1.5bn ISK');assert.equal(compactIsk(2.5e6),'2.5m ISK');assert.equal(compactIsk(null),'Unavailable');
 const bar=breakdownBar({wallets:1,assets:3});
 assert.match(bar,/wealth-part-wallets/);assert.doesNotMatch(bar,/style=/);
 assert.match(historyChart([{date:'2026-12-01',total:1},{date:'2026-12-02',total:2}]),/<path class="wealth-chart-line"/);
 assert.match(historyChart([]),/first history point/);
 const html=netAssetValueView({generated_at:Date.now(),history:[],status:{prices:1,volumes_checked:0,missing_snapshots:[]},nav:{total:1,parts:{wallets:1},illiquid_excess:0,sell_price_upside:0,implants:{total:0,count:0},
  characters:[{id:1,name:'<b>x</b>',total:1,wallets:1,coverage:{},errors:{assets:'ESI unavailable'}}],top_items:[],places:[],unpriced:[],skipped:{blueprints:{originals:0,copies:0},excluded:{}}}},helpers);
 assert.doesNotMatch(html,/<b>x<\/b>/);assert.doesNotMatch(html,/style=/);assert.match(html,/Latest sync failed/);
});

test('overview card shows the headline, the change since the last saved day and links to Wealth',()=>{
 const card=overviewNavCard({nav:{total:2e9},history:[{date:'2000-01-01',total:1.5e9}],status:{degraded:false}});
 assert.match(card,/Net Asset Value/);assert.match(card,/2bn ISK/);assert.match(card,/\+500m ISK since 2000-01-01/);assert.match(card,/data-nav="wealth"/);
 assert.match(overviewNavCard({nav:null,refreshing:true}),/Valuing…/);
 assert.match(overviewNavCard(null),/Unavailable/);
 assert.match(overviewNavCard({nav:{total:1},history:[],status:{degraded:true}}),/partial/);
});

test('corporation orders and contracts are left out of personal NAV',()=>{
 const chars=[{id:1,name:'A',wallet:0,assets:[],orders:[{order_id:1,type_id:10,volume_remain:100,is_buy_order:false,is_corporation:true},{order_id:2,type_id:10,escrow:900,is_buy_order:true,is_corporation:true}],
  contracts:[{contract_id:1,issuer_id:1,status:'outstanding',type:'item_exchange',for_corporation:true,items:[{type_id:10,quantity:50,is_included:true}]}]}];
 const v=valueNav(chars,prices,new Map(),type);
 assert.equal(v.total,0);
});

test('open contracts without item details are counted as pending',()=>{
 assert.equal(pendingContractItems([{id:1,contracts:[{contract_id:1,issuer_id:1,status:'outstanding',type:'item_exchange'},{contract_id:2,issuer_id:1,status:'outstanding',type:'item_exchange',items:[]},{contract_id:3,issuer_id:1,status:'outstanding',type:'courier'},{contract_id:4,issuer_id:2,status:'outstanding',type:'item_exchange'}]}]),1);
});

test('history keeps hourly points for two weeks, then the last point of each day',()=>{
 const dir=mkdtempSync(join(tmpdir(),'tools-nav-')),db=openStore(dir);
 try{
  db.prepare("INSERT INTO users VALUES(1,101,'Pilot',0)").run();navStore(db);
  const end=Date.parse('2026-12-16T12:00:00Z');
  for(let h=(HOURLY_DAYS+3)*24;h>=0;h--)saveHistoryPoint(db,1,{total:h,parts:{wallets:h}},end-h*3600000);
  const rows=db.prepare('SELECT hour FROM nav_history WHERE user_id=1 ORDER BY hour').all().map(r=>r.hour);
  const old=rows.filter(h=>h.slice(0,10)<new Date(end-HOURLY_DAYS*86400000).toISOString().slice(0,10));
  assert.equal(old.length,new Set(old.map(h=>h.slice(0,10))).size,'one point per old day');
  assert.ok(rows.length>HOURLY_DAYS*24,'recent points stay hourly');
 }finally{db.close();rmSync(dir,{recursive:true,force:true});}
});

test('chart has a total and a by-component mode on a time axis',()=>{
 const h=[{at:'2026-12-01T00:00:00Z',date:'2026-12-01',total:3,parts:{wallets:1,assets:2}},{at:'2026-12-03T00:00:00Z',date:'2026-12-03',total:4,parts:{wallets:2,assets:2}}];
 assert.match(historyChart(h),/wealth-chart-area/);
 const parts=historyChart(h,undefined,'parts');
 assert.match(parts,/wealth-part-wallets wealth-chart-band/);assert.match(parts,/wealth-part-assets wealth-chart-band/);assert.doesNotMatch(parts,/style=/);
});

test('background tick values a due user once and skips hidden pages',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'tools-nav-')),db=openStore(dir);
 try{
  managementStore(db);
  for(const [id,main] of [[1,101],[2,201]]){db.prepare("INSERT INTO users VALUES(?,?,'Pilot',0)").run(id,main);db.prepare("INSERT INTO characters VALUES(?,?,'P','owner','encrypted','[]',0,0)").run(main,id);
   db.prepare('INSERT INTO snapshots VALUES(?,?,?,?,?,NULL)').run(main,'wallet',JSON.stringify({balance:id*100}),Date.now(),Date.now()+3600000);
   db.prepare('INSERT INTO snapshots VALUES(?,?,?,?,?,NULL)').run(main,'assets',JSON.stringify({items:[],locations:{}}),Date.now(),Date.now()+3600000);}
  db.prepare('INSERT INTO page_preferences VALUES(2,?)').run(JSON.stringify({wealth:false}));
  const eve=fakeEve({}),service=netAssetValueService(db,eve,{type},jitaPricing(db,eve,true));
  await service.tick();await service.tick();
  assert.equal(service.history(1).length,1);assert.equal(service.history(2).length,0);
 }finally{db.close();rmSync(dir,{recursive:true,force:true});}
});

test('a failed or malformed volume read leaves the stack counted in full',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'tools-nav-')),db=openStore(dir);
 try{
  db.prepare("INSERT INTO users VALUES(1,101,'Pilot',0)").run();
  db.prepare("INSERT INTO characters VALUES(101,1,'Alpha','owner','encrypted','[]',0,0)").run();
  db.prepare('INSERT INTO snapshots VALUES(?,?,?,?,?,NULL)').run(101,'assets',JSON.stringify({items:[{item_id:1,type_id:60,quantity:100,root_location_id:JITA_STATION}],locations:{}}),Date.now(),Date.now()+3600000);
  db.prepare('INSERT INTO snapshots VALUES(?,?,?,?,?,NULL)').run(101,'wallet',JSON.stringify({balance:0}),Date.now(),Date.now()+3600000);
  const eve=fakeEve({60:[{type_id:60,price:1e6,is_buy_order:true,volume_remain:5,location_id:JITA_STATION},{type_id:60,price:2e6,is_buy_order:false,volume_remain:5,location_id:JITA_STATION}]});
  eve.publicGet=async()=>({});
  const result=await netAssetValueService(db,eve,{type},jitaPricing(db,eve,true)).compute(1,101);
  const html=netAssetValueView({...result,roster_changed:Date.now(),history:[{at:'2020-01-01T00:00:00Z',total:10}]},helpers);
  assert.match(html,/Unverified stacks count in full/);
  assert.match(html,/Pilot roster changed/);
  assert.equal(result.nav.total,100e6);assert.equal(result.status.volumes_checked,0);assert.equal(result.status.volumes_requested,1);
 }finally{db.close();rmSync(dir,{recursive:true,force:true});}
});

test('a fresh valuation is not revalued on the next read, so the page stops polling',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'tools-nav-')),db=openStore(dir);
 try{
  db.prepare("INSERT INTO users VALUES(1,101,'Pilot',0)").run();
  db.prepare("INSERT INTO characters VALUES(101,1,'Alpha','owner','encrypted','[]',0,0)").run();
  for(const [kind,data] of [['wallet',{balance:5}],['assets',{items:[],locations:{}}],['clones',{implants:[]}],['market',{orders:[]}]])db.prepare('INSERT INTO snapshots VALUES(?,?,?,?,?,NULL)').run(101,kind,JSON.stringify(data),Date.now(),Date.now()+3600000);
  const eve=fakeEve({}),service=netAssetValueService(db,eve,{type},jitaPricing(db,eve,true));
  assert.equal(service.read(1,101).refreshing,true);
  await service.wait(1);
  assert.equal(service.read(1,101).refreshing,false);
 }finally{db.close();rmSync(dir,{recursive:true,force:true});}
});

test('collapsible sections keep the open state the user chose',()=>{
 const d={generated_at:Date.now(),history:[],status:{prices:1,volumes_checked:0,missing_snapshots:[]},nav:{total:1,parts:{wallets:1},illiquid_excess:0,sell_price_upside:0,implants:{total:0,count:0},
  characters:[{id:1,name:'A',total:1,wallets:1,coverage:{},errors:{}}],top_items:[],places:[],unpriced:[],skipped:{blueprints:{originals:0,copies:0},excluded:{}}}};
 assert.match(netAssetValueView(d,helpers),/data-wealth-section="characters" open/);
 assert.doesNotMatch(netAssetValueView(d,helpers),/data-wealth-section="how" open/);
 const html=netAssetValueView(d,{...helpers,open:{how:true,characters:false}});
 assert.match(html,/data-wealth-section="how" open/);assert.doesNotMatch(html,/data-wealth-section="characters" open/);
});

// Corporations: three pilots, two in an alt corporation (one an Accountant who can read its wallets), one in an NPC corporation.
function corpFixture(db){
 db.prepare("INSERT INTO users VALUES(1,101,'Pilot',0)").run();
 const scopes=JSON.stringify([CORP_WALLET_SCOPE,CORP_ORDER_SCOPE]);
 for(const [id,name,s] of [[101,'Alpha','[]'],[102,'Banker',JSON.stringify([CORP_WALLET_SCOPE])],[103,'Rookie',scopes]])db.prepare("INSERT INTO characters VALUES(?,1,?,'owner','encrypted',?,0,0)").run(id,name,s);
 const snap=(id,kind,data)=>db.prepare('INSERT OR REPLACE INTO snapshots VALUES(?,?,?,?,?,NULL)').run(id,kind,JSON.stringify(data),Date.now(),Date.now()+3600000);
 snap(101,'roles',{corporation_id:98000001,corporation_name:'Alt Holdings',roles:[]});
 snap(102,'roles',{corporation_id:98000001,corporation_name:'Alt Holdings',roles:['Accountant']});
 snap(103,'roles',{corporation_id:1000125,corporation_name:'Center for Advanced Studies',roles:[]});
 for(const id of [101,102,103]){snap(id,'assets',{items:[],locations:{}});snap(id,'wallet',{balance:100});}
 snap(101,'market',{active:[{order_id:7,type_id:10,is_buy_order:true,escrow:50,volume_remain:1,location_id:JITA_STATION,is_corporation:true}]});
}
function corpEve(){
 const calls=[];
 return {calls,
  async get(path){calls.push(path);if(path==='/corporations/98000001/wallets')return [{division:1,balance:1000},{division:2,balance:500}];throw Object.assign(Error('down'),{status:503});},
  async request(path){calls.push(path);if(path.startsWith('/corporations/98000001/orders'))return {data:[{order_id:7,type_id:10,is_buy_order:true,escrow:50,volume_remain:1,location_id:JITA_STATION},{order_id:8,type_id:10,is_buy_order:true,escrow:25,volume_remain:1,location_id:JITA_STATION}],pages:1};throw Object.assign(Error('down'),{status:503});},
  async publicGet(){return [];}};
}

test('player corporations of linked pilots are listed with readers and left out by default',()=>{
 const dir=mkdtempSync(join(tmpdir(),'tools-nav-')),db=openStore(dir);
 try{
  navStore(db);corpFixture(db);
  const corps=navCorporations(db,1);
  assert.equal(corps.length,1,'NPC corporations are not offered');
  assert.deepEqual({...corps[0],pilot_ids:undefined},{id:98000001,name:'Alt Holdings',pilots:['Alpha','Banker'],pilot_ids:undefined,readers:{wallets:{id:102,name:'Banker'},orders:null,assets:null,contracts:null},wallets:false,orders:false,assets:false,contracts:false});
  saveNavCorporation(db,1,98000001,{wallets:true,orders:false});
  assert.equal(navCorporations(db,1)[0].wallets,true);
 }finally{db.close();rmSync(dir,{recursive:true,force:true});}
});

test('an included corporation adds its wallets and orders; excluded ones add nothing',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'tools-nav-')),db=openStore(dir);
 try{
  corpFixture(db);
  const eve=corpEve(),service=netAssetValueService(db,eve,{type},async()=>[]);
  assert.equal((await service.compute(1,101)).nav.total,300,'pilot wallets only; the pilot corporation order is the corporation’s');
  assert.equal(eve.calls.length,0,'nothing is read for excluded corporations');
  saveNavCorporation(db,1,98000001,{wallets:false,orders:true});
  let r=await service.compute(1,101);
  assert.equal(r.nav.total,350,'without a Trader or Accountant only orders our pilots placed for the corporation count');
  assert.equal(r.nav.parts.buy_escrow,50);
  saveNavCorporation(db,1,98000001,{wallets:true,orders:true});
  db.prepare("UPDATE characters SET scopes=? WHERE id=101").run(JSON.stringify([CORP_ORDER_SCOPE]));
  db.prepare("UPDATE snapshots SET data=? WHERE character_id=101 AND kind='roles'").run(JSON.stringify({corporation_id:98000001,corporation_name:'Alt Holdings',roles:['Trader']}));
  r=await service.compute(1,101);
  assert.equal(r.nav.total,300+1500+75,'all corporation divisions and every corporation order, each order once');
  const corp=r.nav.characters.find(c=>c.corporation);
  assert.equal(corp.name,'Alt Holdings');assert.equal(corp.wallets,1500);assert.equal(corp.buy_escrow,75);
  const calls=eve.calls.length;await service.compute(1,101);
  assert.equal(eve.calls.length,calls,'corporation reads are reused for a while');
  const html=netAssetValueView({...r,history:[],corporations:service.read(1,101).corporations},helpers);
  assert.match(html,/data-wealth-corp="98000001" data-wealth-corp-kind="wallets" checked/);
  assert.match(html,/Read through Banker/);assert.match(html,/· corporation/);
 }finally{db.close();rmSync(dir,{recursive:true,force:true});}
});

test('a failed corporation read is reported and keeps the history point out',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'tools-nav-')),db=openStore(dir);
 try{
  corpFixture(db);
  const eve={...corpEve(),async get(){throw Object.assign(Error('Access denied by EVE; check character permissions'),{status:403});}};
  const service=netAssetValueService(db,eve,{type},async()=>[]);
  saveNavCorporation(db,1,98000001,{wallets:true,orders:false});
  const r=await service.compute(1,101);
  assert.equal(r.status.degraded,true);assert.deepEqual(r.status.corporation_failures,['Alt Holdings wallets']);
  assert.equal(service.history(1).length,0);
  assert.match(netAssetValueView({...r,history:[]},helpers),/Could not read Alt Holdings wallets/);
 }finally{db.close();rmSync(dir,{recursive:true,force:true});}
});

test('search matches names case-insensitively and alts are hidden unless shown',()=>{
 assert.equal(wealthRowVisible({text:'Example Main'},{}),true);
 assert.equal(wealthRowVisible({text:'Example Alt',alt:true},{}),false,'alts hidden by default');
 assert.equal(wealthRowVisible({text:'Example Alt',alt:true},{alts:true}),true);
 assert.equal(wealthRowVisible({text:'Tritanium'},{q:'  trit '}),true);
 assert.equal(wealthRowVisible({text:'Tritanium'},{q:'pyerite'}),false);
 assert.equal(wealthFilterSummary([{text:'a'},{text:'b',alt:true}],{}),'1 alt hidden · still counted in every total');
 assert.equal(wealthFilterSummary([{text:'ab'},{text:'b'}],{q:'a',alts:true}),'1 of 2 rows match');
});

test('Wealth tables hide alts by default, keep totals and filter by search',()=>{
 const pilot=(id,name,total)=>({id,name,total,wallets:total,coverage:{assets:true,wallet:true},errors:{}});
 const d={generated_at:Date.now(),history:[],status:{prices:1,volumes_checked:0,missing_snapshots:[]},corporations:[],nav:{total:300,parts:{wallets:300},illiquid_excess:0,sell_price_upside:0,implants:{total:0,count:0},
  characters:[pilot(1,'Main Pilot',100),pilot(2,'Alt Pilot',150),{...pilot(98000001,'Alt Holdings',50),corporation:true}],
  top_items:[{type_id:34,name:'Tritanium',qty:1,unit:1,value:1,excess:0,sell_value:1,share:0}],places:[{id:60003760,name:'Jita IV - Moon 4',value:1}],unpriced:[],skipped:{blueprints:{originals:0,copies:0},excluded:{}}}};
 const rowOf=(html,name)=>html.match(new RegExp('<tr[^>]*data-wealth-search="'+name.toLowerCase()+'"[^>]*>'))?.[0]||'';
 let html=netAssetValueView(d,{...helpers,altIds:new Set([2])});
 assert.match(rowOf(html,'Alt Pilot'),/data-wealth-alt hidden/);
 assert.doesNotMatch(rowOf(html,'Main Pilot'),/hidden/);
 assert.doesNotMatch(rowOf(html,'Alt Holdings'),/data-wealth-alt|hidden/,'corporations are never alts');
 assert.match(html,/300 ISK|300/);assert.match(html,/data-wealth-alts aria-pressed="false">Show alts/);
 html=netAssetValueView(d,{...helpers,altIds:new Set([2]),filter:{alts:true,q:'trit'}});
 assert.doesNotMatch(rowOf(html,'Tritanium'),/hidden/);assert.match(rowOf(html,'Main Pilot'),/hidden/);assert.match(rowOf(html,'Jita IV - Moon 4'),/hidden/);
 assert.match(html,/Hide alts/);assert.match(html,/value="trit"/);
});

test('new 30-day volume reads are capped per run',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'tools-nav-')),db=openStore(dir);
 try{
  db.prepare("INSERT INTO users VALUES(1,101,'Pilot',0)").run();
  db.prepare("INSERT INTO characters VALUES(101,1,'Alpha','owner','encrypted','[]',0,0)").run();
  const types=Array.from({length:VOLUME_READS_PER_RUN+20},(_,i)=>1000+i);
  const snap=(kind,data)=>db.prepare('INSERT OR REPLACE INTO snapshots VALUES(?,?,?,?,?,NULL)').run(101,kind,JSON.stringify(data),Date.now(),Date.now()+3600000);
  snap('assets',{items:types.map((t,i)=>({item_id:i,type_id:t,quantity:1e7,root_location_id:60003760})),locations:{}});snap('wallet',{balance:0});
  const eve={calls:[],async publicGet(path){this.calls.push(path);return [];}};
  const r=await netAssetValueService(db,eve,{type},async ids=>ids.map(id=>({id,buy:5,sell:7}))).compute(1,101);
  assert.equal(eve.calls.filter(p=>p.includes('/history?')).length,VOLUME_READS_PER_RUN);
  assert.equal(r.status.volumes_requested,types.length);
 }finally{db.close();rmSync(dir,{recursive:true,force:true});}
});

// An alt corporation where Director pilot 102 reads hangar assets and contracts, beside the earlier fixture.
function directorCorp(db){
 corpFixture(db);
 db.prepare("UPDATE characters SET scopes=? WHERE id=102").run(JSON.stringify([CORP_WALLET_SCOPE,CORP_ASSET_SCOPE,CORP_CONTRACT_SCOPE]));
 db.prepare("UPDATE snapshots SET data=? WHERE character_id=102 AND kind='roles'").run(JSON.stringify({corporation_id:98000001,corporation_name:'Alt Holdings',roles:['Director']}));
}
function directorEve({failAssets=false}={}){
 const calls=[],J=60003760;
 const assets=[{item_id:500,type_id:27,quantity:1,location_id:J,location_flag:'OfficeFolder',is_singleton:true},{item_id:501,type_id:10,quantity:100,location_id:500,location_flag:'CorpSAG1',is_singleton:false}];
 const contracts=[{contract_id:1,type:'item_exchange',status:'outstanding',issuer_corporation_id:98000001,for_corporation:true,start_location_id:J},
  {contract_id:2,type:'courier',status:'in_progress',acceptor_id:98000001,collateral:250},
  {contract_id:3,type:'item_exchange',status:'outstanding',issuer_corporation_id:98000001,for_corporation:false,start_location_id:J}];
 return {calls,
  async get(path){calls.push(path);if(path.endsWith('/wallets'))return [{division:1,balance:1000}];if(path==='/corporations/98000001/contracts/1/items')return [{type_id:10,quantity:10,is_included:true}];throw Object.assign(Error('down'),{status:503});},
  async request(path){calls.push(path);
   if(path.startsWith('/markets/10000002/orders'))return {data:[{type_id:10,is_buy_order:true,price:5,volume_remain:1,location_id:J}],pages:1};
   if(path.startsWith('/corporations/98000001/assets')){if(failAssets)throw Object.assign(Error('ESI unavailable (HTTP 503)'),{status:503});return {data:assets,pages:1};}
   if(path.startsWith('/corporations/98000001/contracts'))return {data:contracts,pages:1};
   throw Object.assign(Error('down'),{status:503});},
  async publicGet(path){calls.push(path);return [];}};
}

test('included corporation hangar assets and contracts count like a pilot’s; excluded ones are not read',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'tools-nav-')),db=openStore(dir);
 try{
  directorCorp(db);
  const eve=directorEve(),service=netAssetValueService(db,eve,{type},jitaPricing(db,eve,true));
  const base=(await service.compute(1,101)).nav.total;
  assert.equal(eve.calls.filter(p=>p.startsWith('/corporations/')).length,0,'nothing read while switched off');
  saveNavCorporation(db,1,98000001,{wallets:false,orders:false,assets:true,contracts:true});
  const r=await service.compute(1,101),corp=r.nav.characters.find(c=>c.corporation);
  assert.equal(corp.assets,500,'100 units in a corporation hangar at Jita buy 5; the office itself is skipped');
  assert.equal(corp.contracts,10*5+250,'goods in its outstanding item exchange plus collateral on the courier it hauls');
  assert.equal(r.nav.total,base+800);
  assert.deepEqual(corp.unavailable,{});assert.equal(r.status.degraded,false);
  assert.ok(r.nav.places.some(p=>p.id===60003760),'hangar items are placed at the office’s station');
  const reads=eve.calls.length;await service.compute(1,101);
  assert.equal(eve.calls.filter(p=>p.startsWith('/corporations/')).length,eve.calls.slice(0,reads).filter(p=>p.startsWith('/corporations/')).length,'assets and contracts are reused for an hour');
 }finally{db.close();rmSync(dir,{recursive:true,force:true});}
});

test('a switched-on corporation value nobody can read is Unavailable, left out of the total and never 0',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'tools-nav-')),db=openStore(dir);
 try{
  corpFixture(db); // Banker is an Accountant: wallets readable, no Director, no contract access
  const eve=directorEve(),service=netAssetValueService(db,eve,{type},jitaPricing(db,eve,true));
  saveNavCorporation(db,1,98000001,{wallets:true,orders:false,assets:true,contracts:true});
  const r=await service.compute(1,101),corp=r.nav.characters.find(c=>c.corporation);
  assert.deepEqual(corp.unavailable,{assets:'Needs a Director pilot',contracts:'Needs a pilot signed in with corporation contract access'});
  assert.equal(corp.wallets,1000);assert.equal(r.status.degraded,false,'missing permission is not a failed read');
  assert.deepEqual(r.status.corporation_unavailable.map(u=>u.kind),['assets','contracts']);
  assert.equal(eve.calls.filter(p=>p.includes('/assets')||p.includes('/contracts')).length,0);
  const html=netAssetValueView({...r,history:[],corporations:service.read(1,101).corporations},helpers);
  assert.match(html,/title="Needs a Director pilot">Unavailable</);
  assert.match(html,/The total leaves out Alt Holdings hangar assets \(Needs a Director pilot\)/);
  assert.match(html,/Unavailable · Needs a Director pilot/);
  assert.doesNotMatch(html.match(/<tr[^>]*data-wealth-search="alt holdings"[^>]*>[\s\S]*?<\/tr>/)[0],/<td>0 ISK<\/td><td>0 ISK<\/td><td>0 ISK<\/td>/);
 }finally{db.close();rmSync(dir,{recursive:true,force:true});}
});

test('a failed corporation asset read with no saved copy is Unavailable and keeps the history point out',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'tools-nav-')),db=openStore(dir);
 try{
  directorCorp(db);
  const service=netAssetValueService(db,directorEve({failAssets:true}),{type},null);
  saveNavCorporation(db,1,98000001,{wallets:false,orders:false,assets:true,contracts:false});
  const r=await service.compute(1,101);
  assert.equal(r.status.degraded,true);assert.match(r.nav.characters.find(c=>c.corporation).unavailable.assets,/^Read failed: /);
  assert.equal(service.history(1).length,0);
 }finally{db.close();rmSync(dir,{recursive:true,force:true});}
});

test('corporation contract items still to be read mark the valuation incomplete',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'tools-nav-')),db=openStore(dir);
 try{
  directorCorp(db);
  const eve={...directorEve(),async get(path){if(path.includes('/items'))throw Object.assign(Error('down'),{status:503});return [];}};
  const service=netAssetValueService(db,eve,{type},jitaPricing(db,eve,true));
  saveNavCorporation(db,1,98000001,{wallets:false,orders:false,assets:false,contracts:true});
  const r=await service.compute(1,101);
  assert.equal(r.status.contract_items_pending,1);assert.equal(r.status.degraded,true);
 }finally{db.close();rmSync(dir,{recursive:true,force:true});}
});

test('a role change invalidates saved Wealth and blocks an in-flight corporation result',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'tools-nav-')),db=openStore(dir);
 try{
  corpFixture(db);
  const eve=corpEve(),service=netAssetValueService(db,eve,{type},async()=>[]);
  saveNavCorporation(db,1,98000001,{wallets:true});
  assert.equal((await service.compute(1,101)).nav.total,1800);
  db.exec('DELETE FROM nav_corp_data');
  const pending=service.compute(1,101);
  db.prepare("UPDATE snapshots SET data=? WHERE character_id=102 AND kind='roles'").run(JSON.stringify({corporation_id:98000001,roles:[]}));
  assert.equal(await pending,null);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM nav_corp_data').get().n,0);
  assert.equal(service.read(1,101,{summary:true}).nav,null);
  await service.wait(1);
  assert.equal(service.read(1,101).nav.total,300);
 }finally{db.close();rmSync(dir,{recursive:true,force:true});}
});

test('a denied corporation read never falls back to the private copy',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'tools-nav-')),db=openStore(dir);
 try{
  corpFixture(db);
  const eve=corpEve(),service=netAssetValueService(db,eve,{type},async()=>[]);
  saveNavCorporation(db,1,98000001,{wallets:true});
  assert.equal((await service.compute(1,101)).nav.total,1800);
  db.exec('UPDATE nav_corp_data SET updated=0');
  eve.get=async()=>{throw Object.assign(Error('private details'),{status:403});};
  const next=await service.compute(1,101);
  assert.equal(next.nav.total,300);
  assert.equal(next.status.degraded,true);
  assert.doesNotMatch(JSON.stringify(next),/private details/);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM nav_corp_data').get().n,0);
 }finally{db.close();rmSync(dir,{recursive:true,force:true});}
});

test('corporation settings are available before a valuation and stage only readable values',()=>{
 const c={id:98000001,name:'Alt Holdings',pilots:['Alpha'],readers:{wallets:'Banker'},wallets:false,orders:false,assets:false,contracts:false};
 const staged=new Map([[c.id,corpIncludeAll(c,true)]]);
 assert.deepEqual(staged.get(c.id),{wallets:true,orders:true,assets:false,contracts:false});
 assert.equal(corpIncludeState(c,staged.get(c.id)),'all');
 assert.equal(corpIncludeState(c,{wallets:true,orders:false}),'some');
 assert.equal(corpPendingChanges([c],staged),2);
 const html=netAssetValueView({nav:null,corporations:[c],refreshing:true},{...helpers,staged});
 assert.match(html,/data-wealth-corp-all checked/);
 assert.match(html,/data-wealth-corp-kind="assets" disabled/);
 assert.match(html,/2 unsaved changes/);
 assert.match(html,/Save changes/);
});

test('previous settings show only while the old readers and roster remain authorized',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'tools-nav-')),db=openStore(dir);
 try{
  corpFixture(db);
  const service=netAssetValueService(db,corpEve(),{type},async()=>[]);
  saveNavCorporation(db,1,98000001,{wallets:true});
  await service.compute(1,101);
  saveNavCorporation(db,1,98000001,{wallets:false});
  const old=service.read(1,101,{force:true});
  assert.equal(old.nav.total,1800);assert.equal(old.previous_settings,true);
  assert.equal(service.read(1,101,{summary:true}).nav,null);
  db.prepare("UPDATE snapshots SET data=? WHERE character_id=102 AND kind='roles'").run(JSON.stringify({corporation_id:98000001,roles:[]}));
  assert.equal(service.read(1,101).nav,null,'old private wallets do not remain visible after role loss');
  await service.wait(1);
  assert.equal(service.read(1,101).nav.total,300);
 }finally{db.close();rmSync(dir,{recursive:true,force:true});}
});

test('slow corporate reads are bounded, deduplicated and never save partial history',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'tools-nav-')),db=openStore(dir);
 try{
  corpFixture(db);const eve=corpEve();let finish,reads=0;
  eve.get=()=>{reads++;return new Promise(resolve=>{finish=resolve;});};
  const service=netAssetValueService(db,eve,{type},async()=>[],{corpReadBudget:10});
  saveNavCorporation(db,1,98000001,{wallets:true});
  const first=await service.compute(1,101);
  assert.equal(first.status.degraded,true);assert.match(first.nav.characters.find(c=>c.corporation).unavailable.wallets,/Still loading/);
  assert.equal(service.history(1).length,0);
  await service.compute(1,101);assert.equal(reads,1);
  finish([{balance:1500}]);await new Promise(resolve=>setImmediate(resolve));
  const final=await service.compute(1,101);assert.equal(final.nav.total,1800);assert.equal(final.status.degraded,false);assert.equal(reads,1);
 }finally{db.close();rmSync(dir,{recursive:true,force:true});}
});

test('malformed cached corp data is isolated and replaced by a valid read',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'tools-nav-')),db=openStore(dir);
 try{
  corpFixture(db);const eve=corpEve(),service=netAssetValueService(db,eve,{type},async()=>[]);
  saveNavCorporation(db,1,98000001,{wallets:true});
  await service.compute(1,101);
  db.prepare("UPDATE nav_corp_data SET data=?").run(JSON.stringify({bad:true}));
  const r=await service.compute(1,101);assert.equal(r.nav.total,1800);assert.equal(r.status.degraded,false);
  assert.equal(eve.calls.filter(p=>p.endsWith('/wallets')).length,2);
 }finally{db.close();rmSync(dir,{recursive:true,force:true});}
});

test('a validated batch saves atomically and rejects unauthorized corporations',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'tools-nav-')),db=openStore(dir);
 try{
  corpFixture(db);db.exec("CREATE TABLE IF NOT EXISTS service_plugin_settings(plugin TEXT PRIMARY KEY,enabled INTEGER)");
  const routes={},eve=corpEve();
  const service=netAssetValueRoutes({get:()=>{},post:(p,fn)=>{routes[p]=fn;}},{db,eve,cat:{type},jitaQuotes:async()=>[]});
  const batch=routes['/api/net-asset-value/corporations/batch'];
  const call=(body,extra={})=>{const out={};const res={sendStatus:s=>{out.status=s;},status:s=>{out.status=s;return {json:j=>{out.json=j;}};},json:j=>{out.status=200;out.json=j;}};batch({session:{user_id:1,main_id:101},body,...extra},res);return out;};
  const c={id:98000001,wallets:true,orders:false,assets:false,contracts:false};
  assert.equal(call({changes:[c]}).status,403);
  db.exec("INSERT INTO service_plugin_settings VALUES('wealth',1)");
  assert.equal(call({changes:[c]},{inspect:{}}).status,403);
  assert.equal(call({changes:[c]},{recruit:true}).status,403);
  assert.equal(call({changes:[c,c]}).status,400);
  assert.equal(call({changes:[c,{...c,id:98000099}]}).status,404);
  assert.equal(navCorporations(db,1)[0].wallets,false);
  assert.equal(call({changes:[c]}).status,200);
  await service.wait(1);
  assert.equal(navCorporations(db,1)[0].wallets,true);
  assert.equal(eve.calls.filter(p=>p.endsWith('/wallets')).length,1);
 }finally{db.close();rmSync(dir,{recursive:true,force:true});}
});
