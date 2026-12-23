import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {managementStore,managedGroupIds,canManageGroup,grants} from '../lib/management.mjs';
import {fuelMeter} from '../public/corp-workspace-model.mjs';
import {managementNavigation,accessChanged} from '../public/access-state.mjs';
test('fuel runway levels preserve stock and distinguish unknown, expired and 30-day cap',()=>{
 const now=Date.UTC(2026,11,22),s={kind:'Moon Drill',fuel:7200,rate:10,gas:3360,gas_rate:10,inventory_at:now};
 assert.deepEqual(fuelMeter(s,'fuel',now),{stock:7200,days:30,fill:30,tone:'healthy'});
 assert.equal(fuelMeter(s,'gas',now).tone,'warning');
 assert.equal(fuelMeter({...s,fuel:1680},'fuel',now).tone,'critical');
 assert.equal(fuelMeter({...s,rate:0},'fuel',now).tone,'unknown');
 assert.equal(fuelMeter({...s,fuel:0},'fuel',now).days,0);
 assert.equal(fuelMeter({...s,fuel:14400},'fuel',now).fill,30);
});
test('group administration is scoped and does not grant membership or page access',()=>{
 const db=new DatabaseSync(':memory:');db.exec('PRAGMA foreign_keys=ON; CREATE TABLE users(id INTEGER PRIMARY KEY); CREATE TABLE characters(id INTEGER PRIMARY KEY); CREATE TABLE documents(id TEXT PRIMARY KEY)');
 managementStore(db);db.exec("INSERT INTO users VALUES(1),(2); INSERT INTO access_groups(id,name,icon,description,mode,rules,pages) VALUES(1,'Industry','◇','','approval','[]','[\"corp-industry\"]'),(2,'Other','◇','','approval','[]','[]'); INSERT INTO group_admins VALUES(1,1)");
 assert.deepEqual(managedGroupIds(db,1),[1]);assert.equal(canManageGroup(db,1,1),true);assert.equal(canManageGroup(db,1,2),false);assert.equal(canManageGroup(db,2,1),false);
 assert.deepEqual(grants(db,1),[]);db.exec('DELETE FROM access_groups WHERE id=1');assert.deepEqual(managedGroupIds(db,1),[]);db.close();
});
test('delegate navigation is scoped, unavailable to recruits or inspection, and refreshes when assignments change',()=>{
 const me={managed_groups:[1]};assert.ok(managementNavigation(me).some(r=>r[0]==='group-management'));
 assert.ok(!managementNavigation({...me,recruit:true}).some(r=>r[0]==='group-management'));
 assert.ok(!managementNavigation({...me,inspect:{}}).some(r=>r[0]==='group-management'));
 assert.ok(accessChanged(me,{managed_groups:[]}));
});
test('delegated route refuses unassigned groups, self approval, and inspection; permits existing applications',async()=>{
 const {managementRoutes}=await import('../lib/management-routes.mjs');
 const {openStore}=await import('../lib/store.mjs');
 const {mkdtempSync,rmSync}=await import('node:fs'),{tmpdir}=await import('node:os'),{join}=await import('node:path');
 const dir=mkdtempSync(join(tmpdir(),'tools-delegation-')),db=openStore(dir);
 try{
  db.exec("INSERT INTO users VALUES(1,101,'Delegate',0),(2,102,'Applicant',0),(3,103,'Other',0); INSERT INTO access_groups(id,name,icon,description,mode,rules,pages) VALUES(1,'Industry','◇','','approval','[]','[]'),(2,'Other','◇','','approval','[]','[]'); INSERT INTO group_admins VALUES(1,1); INSERT INTO group_members VALUES(1,2,'pending'),(1,1,'pending'),(2,2,'pending')");
  const routes=new Map(),app=Object.fromEntries(['get','post','delete'].map(method=>[method,(path,...handlers)=>routes.set(method+' '+path,handlers)]));
  managementRoutes(app,{db,config:{owner:999},groupChanged:()=>{}});
  const handler=routes.get('post /api/group-management/:id/member')[0];
  const run=async(id,user,extra={})=>{let status=200;const res={sendStatus:s=>{status=s},json:()=>{}};await handler({params:{id:String(id)},body:{user_id:user,status:'approved'},session:{user_id:1,main_id:101},...extra},res);return status;};
  assert.equal(await run(2,2),403);assert.equal(await run(1,1),403);assert.equal(await run(1,3),403);assert.equal(await run(1,2,{inspect:{}}),403);assert.equal(await run(1,2,{recruit:true}),403);assert.equal(await run(1,2),200);
  assert.equal(db.prepare('SELECT status FROM group_members WHERE group_id=1 AND user_id=2').get().status,'approved');
  db.exec('DELETE FROM group_admins');assert.equal(await run(1,2),403);
 }finally{db.close();rmSync(dir,{recursive:true,force:true});}
});
test('Wealth route disabled by default and guards inspection and recruit access',async()=>{
 const {netAssetValueRoutes}=await import('../lib/net-asset-value.mjs');
 const {openStore}=await import('../lib/store.mjs');
 const {mkdtempSync,rmSync}=await import('node:fs'),{tmpdir}=await import('node:os'),{join}=await import('node:path');
 const dir=mkdtempSync(join(tmpdir(),'tools-wealth-plugin-')),db=openStore(dir);
 try{
  db.exec("CREATE TABLE service_plugin_settings(plugin TEXT PRIMARY KEY,enabled INTEGER); INSERT INTO users VALUES(1,101,'Pilot',0)");
  let handler,write;const plugin=netAssetValueRoutes({get:(path,fn)=>{handler=fn},post:(path,fn)=>{write=fn}},{db,eve:{},cat:{},jitaQuotes:async()=>({})});
  const req={session:{user_id:1,main_id:101},query:{}},statuses=[],res={sendStatus:s=>statuses.push(s),json:()=>assert.fail('disabled or restricted response must not expose NAV')};
  handler(req,res);write(req,res);await plugin.tick();db.exec("INSERT INTO service_plugin_settings VALUES('wealth',1)");handler({...req,inspect:{}},res);handler({...req,recruit:true},res);
  write({...req,inspect:{}},res);write({...req,recruit:true},res);
  assert.deepEqual(statuses,[403,403,403,403,403,403]);
 }finally{db.close();rmSync(dir,{recursive:true,force:true});}
});
