import test from 'node:test';
import assert from 'node:assert/strict';
import {fourWeekRange} from '../public/operation-calendar-range.mjs';
import {operationCalendarUI} from '../public/operation-calendar-view.mjs';
test('four-week window stays Monday–Sunday across month/year boundaries and leap days',()=>{
 const range=fourWeekRange('2026-11-30');assert.equal(range.days.length,28);assert.equal(range.days[0],'2026-11-30');assert.equal(range.days[27],'2026-12-27');
 assert.equal(fourWeekRange('2026-12-02').days[0],'2026-11-30');
 assert.equal(fourWeekRange('2026-12-30').days[27],'2027-01-24');
 assert.ok(fourWeekRange('2024-02-28').days.includes('2024-02-29'));
 assert.equal(fourWeekRange('2026-11-30',4).days[0],'2026-12-28');
 assert.equal(fourWeekRange('2026-11-30',-4).days[0],'2026-11-02');
});
test('dashboard calendar renders 28 days, cross-month events and four-week navigation',async t=>{
 const originalDocument=globalThis.document,originalNow=Date.now,handlers={};let html='';
 const root={set innerHTML(value){html=value;},querySelector(){return {focus(){}};}};
 globalThis.document={addEventListener(type,fn){handlers[type]=fn;},getElementById(){return root;},querySelector(){return null;}};
 Date.now=()=>Date.parse('2026-11-30T12:00:00Z');
 t.after(()=>{globalThis.document=originalDocument;Date.now=originalNow;});
 const ui=operationCalendarUI({api:async()=>{},intro:()=>'',toast:()=>{},embedded:true});
 html=ui.mount({canEdit:false,events:[{id:1,title:'December operation',starts:Date.parse('2026-12-05T20:00:00Z'),kind:'operation',manual:true}],coverage:[]});
 assert.equal((html.match(/data-ops-day=/g)||[]).length,28);assert.ok(html.includes('December operation'));assert.ok(html.includes('30 Nov 2026 – 27 Dec 2026'));assert.ok(!html.includes('outside-month'));
 const click=action=>handlers.click({target:{closest(){return {dataset:{opsAction:action}};}}});
 await click('next');assert.ok(html.includes('28 Dec 2026 – 24 Jan 2027'));
 await click('today');assert.ok(html.includes('30 Nov 2026 – 27 Dec 2026'));
});
