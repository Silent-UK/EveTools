import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {dashboardAttacks} from '../lib/dashboard-attacks.mjs';

test('Dashboard attacks expire at twelve hours, deduplicate and clear globally',()=>{
 const db=new DatabaseSync(':memory:');
 db.exec('CREATE TABLE dashboard_attack_resolutions(structure_id INTEGER PRIMARY KEY,resolved_at INTEGER);CREATE TABLE dashboard_attack_dismissals(attack_key TEXT PRIMARY KEY,dismissed INTEGER)');
 const now=1800000000000,hour=3600000;
 const snapshot={structures:[{id:1,name:'Tower',kind:'POS',type_id:16213}],customsOffices:{attacks:[{id:1,at:now-hour},{id:1,at:now-2*hour}]}};
 try{
  let alerts=dashboardAttacks(db,snapshot,[],now);
  assert.equal(alerts.length,1);assert.equal(alerts[0].at,now-hour);
  assert.equal(dashboardAttacks(db,snapshot,[],now+11*hour).length,0);

  db.prepare('INSERT INTO dashboard_attack_dismissals VALUES(?,?)').run(alerts[0].attackKey,now);
  assert.equal(dashboardAttacks(db,snapshot,[],now).length,0);
  snapshot.customsOffices.attacks.push({id:1,at:now+1});
  assert.equal(dashboardAttacks(db,snapshot,[],now+1).length,1);
 }finally{db.close();}
});

import {structureAttackResolutions} from '../lib/customs-office-timers.mjs';
function database(){const db=new DatabaseSync(':memory:');db.exec('CREATE TABLE dashboard_attack_resolutions(structure_id INTEGER PRIMARY KEY,resolved_at INTEGER);CREATE TABLE dashboard_attack_dismissals(attack_key TEXT PRIMARY KEY,dismissed INTEGER)');return db}
test('clear watermark hides delayed attack notices predating the clear, but permits new attacks',()=>{const db=database(),now=1800000000000,s={structures:[{id:1}],customsOffices:{attacks:[{id:1,at:now-2000}]}};try{db.prepare('INSERT INTO dashboard_attack_dismissals VALUES(?,?)').run('1:'+(now-3000),now-1000);assert.equal(dashboardAttacks(db,s,[],now).length,0);s.customsOffices.attacks.push({id:1,at:now});assert.equal(dashboardAttacks(db,s,[],now).length,1)}finally{db.close()}});
test('reinforcement suppression survives timer removal and restored old notifications',()=>{const db=database(),now=1800000000000,s={structures:[{id:1}],customsOffices:{attacks:[{id:1,at:now-2000}]}};try{assert.equal(dashboardAttacks(db,s,[{id:'reinforcement-1',kind:'reinforcement',source:'corp-structures'}],now).length,0);assert.equal(dashboardAttacks(db,s,[],now+1000).length,0);s.customsOffices.attacks.push({id:1,at:now+2000});assert.equal(dashboardAttacks(db,s,[],now+2000).length,1)}finally{db.close()}});
test('rotating director notifications retain later reinforcement evidence; older attacks stay hidden',()=>{const db=database(),now=1800000000000;try{const resolved=structureAttackResolutions([{type:'StructureLostArmor',timestamp:new Date(now-1000).toISOString(),text:'structureID: 1'}],[],now);assert.deepEqual(structureAttackResolutions([],resolved,now+1000),resolved);const s={structures:[{id:1}],customsOffices:{attackResolutions:resolved,attacks:[{id:1,at:now-2000}]}};assert.equal(dashboardAttacks(db,s,[],now).length,0);assert.equal(dashboardAttacks(db,{...s,customsOffices:{attacks:s.customsOffices.attacks}},[],now+1000).length,0)}finally{db.close()}});
