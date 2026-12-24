import {test} from 'node:test';
import assert from 'node:assert/strict';
import {runtimeConfig} from '../lib/runtime-config.mjs';
const env={BASE_URL:'https://tools.example.com',DATA_DIR:'/tmp/evetools',EVE_CLIENT_ID:'test',EVE_CLIENT_SECRET:'test',ENCRYPTION_KEY:'ab'.repeat(32),OWNER_CHARACTER_ID:'123',CORPORATION_ID:'456',CORPORATION_NAME:'Example',CORPORATION_TICKER:'EX',ESI_CONTACT:'https://example.com/contact'};
test('public startup requires operator credentials and identity without a developer owner fallback',()=>{
 assert.throws(()=>runtimeConfig({}),/OWNER_CHARACTER_ID/);const c=runtimeConfig(env);assert.equal(c.owner,123);assert.equal(c.corporationId,456);assert.equal(c.siteName,'EveTools');assert.equal(c.port,3014);assert.equal(c.allianceTicker,'');
 for(const patch of [{OWNER_CHARACTER_ID:'0'},{CORPORATION_ID:'bad'},{ENCRYPTION_KEY:'x'},{BASE_URL:'https://example.com/path'},{BASE_URL:'http://example.com'},{PORT:'65536'}])assert.throws(()=>runtimeConfig({...env,...patch}));
 assert.equal(runtimeConfig({...env,BASE_URL:'http://127.0.0.1:3014'}).base,'http://127.0.0.1:3014');
});

test('fresh 1.2 install uses only the operator corporation, no seeded pilots, public catalogue and opt-in Wealth',async t=>{
 const {mkdtempSync,rmSync}=await import('node:fs');
 const {tmpdir}=await import('node:os');
 const {join}=await import('node:path');
 const {createApp}=await import('../server.mjs');
 const dir=mkdtempSync(join(tmpdir(),'evetools-fresh-'));
 t.after(()=>rmSync(dir,{force:true,recursive:true}));
 const {app,db,cat}=createApp(runtimeConfig({...env,DATA_DIR:dir}));
 t.after(()=>{db.close();cat.close();});
 assert.deepEqual(db.prepare('SELECT corporation_id FROM login_whitelist').all().map(r=>r.corporation_id),[456]);
 for(const table of ['users','characters','login_whitelist_entities'])assert.equal(db.prepare('SELECT count(*) AS n FROM '+table).get().n,0);
 assert.ok(!db.prepare("SELECT enabled FROM service_plugin_settings WHERE plugin='wealth'").get()?.enabled);
 assert.equal(cat.release.buildNumber,3857798);
 const server=app.listen(0,'127.0.0.1');
 await new Promise(resolve=>server.once('listening',resolve));
 t.after(()=>new Promise(resolve=>server.close(resolve)));
 const url='http://127.0.0.1:'+server.address().port;
 const health=await (await fetch(url+'/health')).json();
 assert.equal(health.version,'1.2.1');assert.equal(health.ok,true);
 for(const path of ['/api/admin/system-health','/api/net-asset-value'])assert.ok([401,403].includes((await fetch(url+path)).status));
});
