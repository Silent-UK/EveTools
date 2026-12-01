import {timerboardRoutes} from '../lib/timerboard.mjs';
import {homeSections} from '../public/home-view.mjs';
import test from 'node:test';import assert from 'node:assert/strict';import {DatabaseSync} from 'node:sqlite';
import {structureUnanchoringTimers} from '../lib/customs-office-timers.mjs';
import {operationCalendar} from '../lib/operation-calendar.mjs';import {homeFeed} from '../lib/home-feed.mjs';
import {parseTimerDetail,timerDiscordCommand,timerStages} from '../public/timerboard-model.mjs';
const started=Date.parse('2026-12-01T13:40:00Z'),now=started+1200000,end=started+(2*86400+23*3600+59*60)*1000;
const notice={type:'StructureUnanchoring',timestamp:new Date(started).toISOString(),text:'structureID: 12345\nstructureTypeID: 81826\nsolarsystemID: 30000001\ntimeLeft: '+BigInt(end-started)*10000n+'\nownerCorpLinkData:\n- showinfo\n- 2\n- 42'};
test('unanchoring notification adds its duration to the sent timestamp and checks corporation ownership',()=>{
 const rows=structureUnanchoringTimers([notice],[],42,now);assert.equal(rows.length,1);assert.equal(rows[0].end,Date.parse('2026-12-04T13:39:00Z'));assert.equal(rows[0].typeId,81826);
 assert.equal(structureUnanchoringTimers([notice],[],99,now).length,0);assert.equal(structureUnanchoringTimers([notice],[],42,end).length,0);
 const online={type:'StructureOnline',timestamp:new Date(started+1).toISOString(),text:'structureID: 12345'};
 assert.equal(structureUnanchoringTimers([online,notice],[],42,now).length,0);
 assert.equal(structureUnanchoringTimers([notice,online],rows,42,now).length,0);
});
test('calendar and Dashboard show unanchoring, trust a newer snapshot and suppress destroyed/completed timers',()=>{
 const db=new DatabaseSync(':memory:');db.exec('CREATE TABLE public_cache(path TEXT PRIMARY KEY,data TEXT)');
 const structure={id:12345,name:'Q-L07F - STEMP V P5M6',kind:'Moon Drill',type_id:81826,system:'Q-L07F',state:'shield_vulnerable',structure_observed:started-1};
 const snapshot={structures:[structure],updated:now,customsOffices:{unanchoring:structureUnanchoringTimers([notice],[],42,now),updated:now}};
 const calendar=operationCalendar(db,{snapshot:()=>snapshot});
 try{
  let events=calendar.list(['corp-structures'],false,now).events.filter(e=>e.kind==='unanchoring');assert.equal(events.length,1);assert.equal(events[0].starts,end);
  const feed=homeFeed({prepare(){return {all(){return [];}};}},1,{}, {events,coverage:[]},now);assert.equal(feed.unanchoring.length,1);assert.equal(feed.unanchoring[0].timeLabel,'Unanchors');
  assert.equal(calendar.list([],false,now).events.length,0);
  structure.structure_observed=started+1;assert.equal(calendar.list(['corp-structures'],false,now).events.filter(e=>e.kind==='unanchoring').length,0);
  structure.unanchors_at=new Date(end).toISOString();assert.equal(calendar.list(['corp-structures'],false,now).events.filter(e=>e.kind==='unanchoring').length,1);
  snapshot.customsOffices.destroyed=[[12345,now]];assert.equal(calendar.list(['corp-structures'],false,now).events.filter(e=>e.kind==='unanchoring').length,0);
 }finally{db.close();}
});
test('manual unanchoring timers parse and copy with the correct stage',()=>{
 assert.ok(timerStages.includes('Unanchoring'));
 const parsed=parseTimerDetail('Q-L07F - STEMP V P5M6\n15 km\nUnanchoring until 2026.12.04 13:39:00');assert.equal(parsed.unanchoring,true);assert.equal(parsed.at,end);
 assert.match(timerDiscordCommand({...parsed,stage:'Unanchoring',type:'Metenox Moon Drill',stance:'Friendly',ticker:'STEMP'}),/Unanchoring until 2026.12.04 13:39:00/);
});

test('unanchoring Dashboard rows show a live countdown and the completion timestamp',()=>{
 const html=homeSections({unanchoring:[{page:'corp-structures',title:'Structure unanchoring',detail:'Q-L07F drill',at:end,timeLabel:'Unanchors'}]});
 assert.match(html,/Unanchoring Structures/);assert.match(html,new RegExp('data-event-countdown="'+end+'"'));assert.match(html,/Unanchors/);
});

test('Timerboard maps unanchoring ESI events and expires manual unanchoring without removing reinforcement grace',()=>{
 const db=new DatabaseSync(':memory:');db.exec('CREATE TABLE users(id INTEGER PRIMARY KEY)');
 const event={id:'unanchoring-1',kind:'unanchoring',title:'Drill',starts:end,typeId:81826,source:'corp-structures'};
 const board=timerboardRoutes({get(){},post(){},delete(){}},{db,cat:{type(){return {name:'Metenox Moon Drill'};}},calendar:{list:()=>({events:[event]})},corporationOwner:'STEMP/FRT',corporationName:'Sacred Templars'});
 try{
  const timers=board.listTimers({allowed:[]},now);assert.equal(timers.length,1);assert.equal(timers[0].stage,'Unanchoring');
  db.prepare("INSERT INTO timerboard_entries(stage,type,stance,ticker,name,system,at) VALUES('Unanchoring','Athanor','Friendly','STEMP','Completed','Jita',?)").run(now-1);
  assert.equal(board.listTimers({allowed:[]},now).length,1);
 }finally{db.close();}
});
