import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openStore} from '../lib/store.mjs';
import {eveClient} from '../lib/eve.mjs';
import {syncService} from '../lib/sync.mjs';
import {createEsiTrace,esiTrace} from '../lib/esi-trace.mjs';
import {withEsiSource} from '../lib/esi-limits.mjs';
import {jitaPricing} from '../lib/pi.mjs';

function fixture(t){
 const dir=mkdtempSync(join(tmpdir(),'esi-retry-')),db=openStore(dir);
 t.after(()=>{db.close();rmSync(dir,{recursive:true,force:true})});
 db.exec("INSERT INTO users VALUES(1,120,'Main',0); INSERT INTO characters VALUES(120,1,'Main','owner','test','[]',9999999999999,0)");
 return db;
}
test('market 429 skips only the market group, waits for Retry-After and records no identifiers',async t=>{
 const db=fixture(t),config={esiTrace:false},client=eveClient(db,{open:()=>({access_token:'test'})},config);
 let now=1e9,count=0;t.mock.method(Date,'now',()=>now);
 t.mock.method(globalThis,'fetch',async()=>++count===1?new Response('{}',{status:429,headers:{'x-ratelimit-group':'market-order','retry-after':'619'}}):new Response('{}'));
 await assert.rejects(withEsiSource('Wealth',()=>client.request('/markets/10000002/orders?type_id=987654')),e=>e.status===429&&e.retryAt===now+619000);
 await assert.rejects(client.request('/markets/10000003/orders?type_id=34'),{status:429});
 for(const k of ['skills','wallet','assets','clones','industry/jobs','contracts','mail','location','orders','blueprints','planets','loyalty/points','mining'])await client.get('/characters/120/'+k,{id:120});
 assert.equal(count,14);
 const stats=esiTrace(config).stats();
 assert.equal(stats.limits,1);assert.equal(stats.groups[0].source,'Wealth');
 assert.equal(stats.groups.reduce((n,g)=>n+g.skipped,0),1);
 assert.doesNotMatch(JSON.stringify(stats.groups),/10000002|987654|type_id|characters\/120/);
 now+=619000;await client.request('/markets/10000002/orders?type_id=34');assert.equal(count,15);
});
test('global error budget is enforced even for queued calls and across services',async()=>{
 const trace=createEsiTrace({enabled:false});
 const load=()=>trace.request(async()=>new Response('{}',{status:420}),'https://esi.evetech.net/markets/1/orders');
 const results=await Promise.allSettled(Array.from({length:6},load));
 assert.equal(results.filter(r=>r.status==='rejected').length,2);
 await assert.rejects(trace.request(()=>assert.fail(),'https://esi.evetech.net/corporations/42/assets',{}, {source:'corporation',character_id:22}),{status:429});
});
test('old cooldowns are staggered, retried after restart, and cleared only on successful refresh',async t=>{
 const db=fixture(t);let now=1e9,limited=true;const calls=[];
 t.mock.method(Date,'now',()=>now);
 db.exec("INSERT INTO sync_errors VALUES(120,'skills','ESI rate-limit cooldown; saved data retained. Next sync will retry.'),(120,'wallet','Other error'); INSERT INTO snapshots VALUES(120,'skills','{}',1,2,NULL),(120,'wallet','{}',1,2,NULL)");
 const eve={get:async path=>{calls.push(path);if(limited)throw Object.assign(Error('throttled'),{status:429,retryAt:now+500000});return path.endsWith('/skillqueue')?[]:{}}};
 let svc=syncService(db,eve,{});
 await svc.tick();assert.equal(calls.length,0);
 now+=60000;await svc.tick();
 assert.equal(calls.length,1);
 assert.equal(db.prepare('SELECT due FROM sync_retries').get().due,now+500000);
 assert.equal(db.prepare("SELECT updated FROM snapshots WHERE kind='skills'").get().updated,1);
 limited=false;svc=syncService(db,eve,{});
 now+=499999;await svc.tick();assert.equal(calls.length,1);
 now++;await svc.tick();
 assert.equal(calls.length,4);assert.ok(calls.every(x=>!x.includes('wallet')));
 assert.equal(db.prepare('SELECT count(*) n FROM sync_retries').get().n,0);
 assert.equal(db.prepare('SELECT kind FROM sync_errors').get().kind,'wallet');
 assert.equal(db.prepare("SELECT updated FROM snapshots WHERE kind='skills'").get().updated,now);
});
test('interactive and Wealth prices share one in-flight order book and public history lookup',async t=>{
 const db=fixture(t),client=eveClient(db,{}, {esiTrace:false}),prices=jitaPricing(db,client,true);let count=0;
 t.mock.method(globalThis,'fetch',async()=>{count++;return new Response('[]')});
 const history=()=>client.publicGet('/markets/10000002/history?type_id=34');
 await Promise.all([prices([34]),withEsiSource('Wealth',()=>prices([34])),history(),history()]);
 assert.equal(count,2);
});
test('Wealth pacing leaves a character request free to pass',async()=>{
 const trace=createEsiTrace({enabled:false}),calls=[];
 const send=path=>trace.request(async()=>{calls.push([path,Date.now()]);return new Response('[]')},'https://esi.evetech.net'+path);
 const work=withEsiSource('Wealth',()=>Promise.all([send('/markets/1/orders'),send('/markets/1/history')]));
 await send('/characters/1/skills');await work;
 assert.equal(calls[1][0],'/characters/1/skills');assert.ok(calls[2][1]-calls[0][1]>=480);
});
test('low legacy budget pauses all tracked groups until reset even with a successful response',async()=>{
 let at=100000;
 const trace=createEsiTrace({enabled:false,now:()=>at});
 await trace.request(async()=>new Response('[]',{headers:{'x-esi-error-limit-remain':'8','x-esi-error-limit-reset':'120'}}),'https://esi.evetech.net/markets/1/orders');
 const next=()=>trace.request(async()=>new Response('[]'),'https://esi.evetech.net/characters/2/skills');
 await assert.rejects(next(),e=>e.retryAt===220000);
 at=220000;assert.equal((await next()).status,200);
});
