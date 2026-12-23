import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openStore} from '../lib/store.mjs';
import {netAssetValueService} from '../lib/net-asset-value.mjs';
import {managementRoutes} from '../lib/management-routes.mjs';
import {createEsiTrace} from '../lib/esi-trace.mjs';
import {alertDelay,compactSnapshot} from '../lib/workspace-summary.mjs';
function fixture(t){
 const dir=mkdtempSync(join(tmpdir(),'workspace-')),db=openStore(dir);
 t.after(()=>{db.close();rmSync(dir,{recursive:true,force:true})});
 db.exec("INSERT INTO users VALUES(1,101,'Main',0),(2,201,'Delegate',0)");
 for(const id of [101,102]){
  db.prepare("INSERT INTO characters VALUES(?,1,?,'owner','encrypted','[]',0,0)").run(id,'Pilot '+id);
  for(const [kind,data] of Object.entries({wallet:{balance:id===101?100:900},assets:{items:[],locations:{}}}))
   db.prepare("INSERT INTO snapshots VALUES(?,?,?,?,?,NULL)").run(id,kind,JSON.stringify(data),Date.now(),Date.now()+60000);
 }
 return db;
}
test('unlink discards saved and in-flight NAV without dropping valid history',async t=>{
 const db=fixture(t),service=netAssetValueService(db,{},{type:()=>null},async()=>[]);
 assert.equal((await service.compute(1,101)).nav.total,1000);
 const pending=service.compute(1,101);
 db.exec('DELETE FROM characters WHERE id=102');
 assert.equal(await pending,null);
 const read=service.read(1,101);
 assert.equal(read.nav,null);assert.equal(read.refreshing,true);assert.equal(read.history.length,1);
 await service.wait(1);
 assert.equal(service.read(1,101,{summary:true}).nav.total,100);
 assert.equal(db.prepare('SELECT count(*) n FROM snapshot_brief WHERE character_id=102').get().n,0);
});
test('delegates default to main names and cannot override revocation of member permissions',async t=>{
 const db=fixture(t);
 db.exec("INSERT INTO access_groups(id,name,icon,description,mode,rules,pages) VALUES(1,'Test','◇','','approval','[]','[]'); INSERT INTO group_admins VALUES(1,2); INSERT INTO group_members VALUES(1,1,'approved')");
 const routes={},app=Object.fromEntries(['get','post','delete'].map(k=>[k,(path,...args)=>routes[path]=args.at(-1)]));
 managementRoutes(app,{db,config:{owner:999}});
 let result;
 const req={session:{user_id:2},body:{status:'rejected',user_id:1},params:{id:1}},res={json:r=>result=r,sendStatus:r=>result=r};
 routes['/api/group-management'](req,res);
 assert.equal(result.requests[0].pilot_names,'[]');
 db.exec('INSERT INTO group_policy VALUES(1,1,0,1)');
 routes['/api/group-management'](req,res);
 assert.match(result.requests[0].pilot_names,/Pilot 102/);
 await routes['/api/group-management/:id/member'](req,res);
 assert.equal(result,403);
});
test('brief snapshots track replacement and preserve time-based industry alerts',t=>{
 const db=fixture(t),now=Date.parse('2026-12-22T09:00:00Z');
 const insert=db.prepare("INSERT OR REPLACE INTO snapshots VALUES(101,'industry',?,?,?,NULL)");
 for(const id of [1,2])insert.run(JSON.stringify({jobs:[{job_id:id,end_date:new Date(now+10000).toISOString()}],blueprints:[{}]}),now,now+100000);
 const row=db.prepare("SELECT * FROM snapshot_brief WHERE kind='industry'").get();
 row.data=JSON.parse(row.data);assert.equal(row.data.jobs[0].job_id,2);assert.equal(row.data.blueprints,undefined);
 assert.equal(alertDelay([],[{snapshots:{industry:row}}],now),10000);
 assert.deepEqual(JSON.parse(compactSnapshot('skills','{"skills":{"total_sp":15,"skills":[1]},"queue":[]}')),{skills:{total_sp:15},queue:[]});
});
test('market traffic leaves ESI capacity for other work and releases slots on failures',async()=>{
 const client=createEsiTrace({enabled:false});
 let release;const gate=new Promise(resolve=>release=resolve);
 const tasks=Array.from({length:8},()=>client.request(async()=>{await gate;return {status:200}},'https://esi.evetech.net/markets/1'));
 assert.equal(client.stats().active,4);
 await assert.rejects(client.request(async()=>{throw Error('sample')},'https://esi.evetech.net/characters/1'));
 release();await Promise.all(tasks);assert.equal(client.stats().active,0);assert.equal(client.stats().queued,0);
});
