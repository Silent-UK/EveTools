import {discordPilotSync} from './discord-pilot-sync.mjs';
import {random,hash} from './security.mjs';
import {isSiteAdmin} from './admin.mjs';
import {eligibilityState} from './management.mjs';
import {auditStore,writeAudit} from './audit-log.mjs';
const nonCorpActions=new Set(['none','kick','remove_roles','assign_role']);
const snowflake=value=>typeof value==='string'&&/^[1-9]\d{5,19}$/.test(value);
const bad=message=>Object.assign(Error(message),{status:400});
export function discordStore(db){
 db.exec(`CREATE TABLE IF NOT EXISTS discord_config(id INTEGER PRIMARY KEY CHECK(id=1),data TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS discord_accounts(user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,discord_id TEXT NOT NULL UNIQUE,name TEXT NOT NULL,checked INTEGER NOT NULL DEFAULT 0,error TEXT);
 CREATE TABLE IF NOT EXISTS discord_oauth(state TEXT PRIMARY KEY,session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,expires INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS discord_roles(discord_id TEXT NOT NULL,role_id TEXT NOT NULL,PRIMARY KEY(discord_id,role_id));`);
 if(!db.prepare('PRAGMA table_info(access_groups)').all().some(c=>c.name==='discord_role_id'))db.exec("ALTER TABLE access_groups ADD COLUMN discord_role_id TEXT NOT NULL DEFAULT ''");
}
export function discordService(db,box,config,whitelist,membership){
 discordStore(db);auditStore(db);const network=config.discordNetwork||fetch,callback=config.base+'/auth/discord/callback';let busy=false,blockedUntil=0,nextScan=0;
 const read=()=>{const saved=db.prepare('SELECT data FROM discord_config WHERE id=1').get();return saved?box.open(saved.data):{enabled:false,manage_roles:false,client_id:'',guild_id:'',bot_token:'',client_secret:'',connected:0,guide_hidden:false};};
 const write=c=>db.prepare('INSERT INTO discord_config VALUES(1,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data').run(box.seal(c));
 async function request(path,{method='GET',body,authorization,reason}={}){
  if(Date.now()<blockedUntil)throw Object.assign(Error('Discord rate limit; retry is scheduled.'),{status:503});
  const c=read();
  if((method==='PUT'||method==='DELETE')&&/\/members\/\d+(?:\/roles\/\d+)?$/.test(path)&&(!c.enabled||!c.connected||c.manage_roles!==true||!path.startsWith('/guilds/'+c.guild_id+'/')))
   throw bad('Discord role management is off or no longer configured for this server.');
  const mutation=path.match(/^\/guilds\/(\d+)\/members\/(\d+)(?:\/roles\/(\d+))?$/);
  const log=mutation&&['PUT','DELETE'].includes(method)?(success,status)=>{
   const [,guild,id,role]=mutation;
   const linked=db.prepare('SELECT a.name,u.name pilot FROM discord_accounts a JOIN users u ON u.id=a.user_id WHERE a.discord_id=?').get(id);
   const groups=role?db.prepare('SELECT name FROM access_groups WHERE discord_role_id=? ORDER BY name').all(role).map(g=>g.name).join(', '):'';
   const action=role?(method==='PUT'?'Discord role added':'Discord role removed'):'Discord member kicked';
   const target=(linked?linked.pilot+' / '+linked.name:'Discord member')+' ['+id+']'+(role?' · Role '+role+(groups?' ('+groups+')':''):'')+' · '+(reason||'Role reconciliation')+(success?'':' · '+status);
   writeAudit(db,{session:{name:'Discord Bot'}},success?action:role?(method==='PUT'?'Discord role addition failed':'Discord role removal failed'):'Discord kick failed',target,'discord');
  }:null;
  let r;
  try{r=await network('https://discord.com/api/v10'+path,{method,headers:{Authorization:authorization||'Bot '+c.bot_token,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(15000)});}
  catch(error){log?.(false,'Network error');throw error;}
  if(r.status===429){let delay=60;try{delay=Number((await r.json()).retry_after)||60;}catch{}blockedUntil=Date.now()+Math.max(1,delay)*1000;}
  if(!r.ok){log?.(false,'HTTP '+r.status);throw Object.assign(Error(r.status===404?'Discord member or role not found. Join the configured server before syncing.':r.status===403?'Discord denied access. Check Manage Roles and role hierarchy.':'Discord request failed (HTTP '+r.status+').'),{status:503,discordStatus:r.status});}
  log?.(true);
  return r.status===204?null:r.json();
 }
 const pilotSync=discordPilotSync(db,{read,request,snowflake});
 function adminView(){const c=read();return {enabled:c.enabled,manage_roles:c.manage_roles===true,non_corp_action:c.non_corp_action??'none',non_corp_role:c.non_corp_role??'',client_id:c.client_id,guild_id:c.guild_id,connected:c.connected,guide_hidden:c.guide_hidden,has_bot_token:Boolean(c.bot_token),has_client_secret:Boolean(c.client_secret),callback,bot_name:c.bot_name||'',error:c.error||null,pilotSync:pilotSync.view(c.guild_id),accounts:db.prepare('SELECT a.user_id,a.name,a.checked,a.error,u.name pilot FROM discord_accounts a JOIN users u ON u.id=a.user_id ORDER BY u.name').all(),invite:c.client_id?'https://discord.com/oauth2/authorize?'+new URLSearchParams({client_id:c.client_id,scope:'bot',permissions:c.manage_roles===true?String(268435456+(c.non_corp_action==='kick'?2:0)):'0',guild_id:c.guild_id,disable_guild_select:'true'}):null};}
 function save(input){
  if(input.manage_roles!==undefined&&typeof input.manage_roles!=='boolean')throw bad('Choose whether Tools should manage Discord roles.');
  if(typeof input.enabled!=='boolean'||!snowflake(input.client_id)||!snowflake(input.guild_id))throw bad('Enter valid Discord Application and Server IDs.');
  const old=read(),next={...old,enabled:input.enabled,manage_roles:input.manage_roles??(old.manage_roles===true),client_id:input.client_id,guild_id:input.guild_id};
  next.non_corp_action=input.non_corp_action===undefined?(old.non_corp_action??'none'):input.non_corp_action;
  next.non_corp_role=next.non_corp_action==='assign_role'?(input.non_corp_role===undefined?old.non_corp_role:input.non_corp_role):'';
  if(!nonCorpActions.has(next.non_corp_action))throw bad('Choose a valid non-corp member action.');
  if(next.non_corp_action==='assign_role'&&(!snowflake(next.non_corp_role)||next.non_corp_role===next.guild_id))throw bad('Enter a valid non-corp Discord role ID.');
  for(const key of ['bot_token','client_secret']){if(input[key]!=null&&typeof input[key]!=='string')throw bad('Invalid Discord credential.');if(input[key]?.trim())next[key]=input[key].trim();}
  if(next.bot_token.length>500||next.client_secret.length>500)throw bad('Invalid Discord credential.');
  if((old.guild_id&&old.guild_id!==next.guild_id||old.client_id&&old.client_id!==next.client_id)&&(db.prepare('SELECT 1 FROM discord_accounts LIMIT 1').get()||db.prepare('SELECT 1 FROM discord_roles LIMIT 1').get()))throw bad('Unlink existing Discord accounts and allow role cleanup before changing the Application or Server ID.');
  if(!next.bot_token||!next.client_secret)throw bad('Enter both the Bot Token and OAuth2 Client Secret.');
  if(['client_id','guild_id','bot_token','client_secret'].some(k=>old[k]!==next[k])){next.connected=0;next.guide_hidden=false;}
  write(next);nextScan=0;return adminView();
 }
 async function test(){
  const c=read();
  try{
   const app=await request('/oauth2/applications/@me'),bot=await request('/users/@me');
   if(String(app.id)!==c.client_id||!bot.bot)throw bad('Bot Token must belong to the configured Application ID.');
   const member=await request('/guilds/'+c.guild_id+'/members/'+bot.id);
   if(c.manage_roles===true){
    const roles=await request('/guilds/'+c.guild_id+'/roles');
    const permission=roles.filter(r=>member.roles.includes(r.id)||r.id===c.guild_id).reduce((n,r)=>n|BigInt(r.permissions),0n);
    if(!(permission&(8n|268435456n)))throw bad('The bot needs Manage Roles in the selected server when role management is on.');
    if(c.non_corp_action==='kick'&&!(permission&(8n|2n)))throw bad('The bot needs Kick Members for the non-corp removal policy.');
   }
   const current=read();
   if(['client_id','guild_id','bot_token','client_secret','manage_roles','non_corp_action','non_corp_role'].some(key=>current[key]!==c[key]))throw bad('Discord settings changed. Test the connection again.');
   write({...current,connected:Date.now(),bot_name:bot.username,error:null});
   return adminView();
  }catch(error){
   const current=read();
   if(['client_id','guild_id','bot_token','client_secret','manage_roles','non_corp_action','non_corp_role'].every(key=>current[key]===c[key]))write({...current,connected:0,guide_hidden:false,error:error.message});
   throw error;
  }
 }
 const self=user=>{const c=read(),a=db.prepare('SELECT name,checked,error FROM discord_accounts WHERE user_id=?').get(user);return {enabled:Boolean(c.enabled&&c.connected),manage_roles:c.manage_roles===true,account:a||null};};
 async function applyNonCorpPolicy(c,account,stillOutside){
  const root='/guilds/'+c.guild_id;
  const path=root+'/members/'+account.discord_id;
  const action=c.non_corp_action;
  const change=async(role,method)=>{
   const current=read();
   if(current.non_corp_action!==action||current.non_corp_role!==c.non_corp_role||!stillOutside())
    throw bad('The non-corp policy changed during sync. Retrying on the next check.');
   return request(role?path+'/roles/'+role:path,{method,reason:'Confirmed non-corporation member · '+action});
  };
  let member;
  try{member=await request(path);}catch(error){if(error.discordStatus!==404)throw error;}
  if(!member)return;
  if(action==='kick'){
   await change(null,'DELETE');
   db.prepare('DELETE FROM discord_roles WHERE discord_id=?').run(account.discord_id);
   return;
  }
  const [roles,bot]=await Promise.all([request(root+'/roles'),request('/users/@me')]);
  const botMember=await request(root+'/members/'+bot.id);
  const top=Math.max(0,...roles.filter(role=>botMember.roles.includes(role.id)).map(role=>role.position));
  const manageable=role=>role&&!role.managed&&role.id!==c.guild_id&&role.position<top;
  if(action==='assign_role'){
   const role=roles.find(role=>role.id===c.non_corp_role);
   if(!manageable(role)||(BigInt(role.permissions)&(8n|32n|268435456n)))throw bad('The non-corp role must be below the bot, unmanaged, and have no administrative permissions.');
   if(!member.roles.includes(role.id)){
    await change(role.id,'PUT');
    db.prepare('INSERT OR IGNORE INTO discord_roles VALUES(?,?)').run(account.discord_id,role.id);
   }
   return;
  }
  for(const role of roles.filter(role=>member.roles.includes(role.id)&&manageable(role))){
   await change(role.id,'DELETE');
   db.prepare('DELETE FROM discord_roles WHERE discord_id=? AND role_id=?').run(account.discord_id,role.id);
  }
  if(member.roles.some(id=>!manageable(roles.find(role=>role.id===id))))throw bad('Some Discord roles are managed by Discord or are above the bot and could not be removed.');
 }
 const currentAccount=id=>db.prepare('SELECT a.*,u.main_id FROM discord_accounts a JOIN users u ON u.id=a.user_id WHERE discord_id=?').get(id);
 const approved=user=>db.prepare("SELECT g.*,m.status FROM access_groups g JOIN group_members m ON m.group_id=g.id WHERE m.user_id=? AND (m.status='approved' OR (m.status='ineligible' AND g.mode='auto-enrol')) AND g.discord_role_id<>''").all(user);
 function rolePlan(user){
  const desired=new Set(),protectedRoles=new Set();
  for(const g of approved(user)){
   const state=['restricted','auto-enrol'].includes(g.mode)?eligibilityState(db,user,JSON.parse(g.rules)):'eligible';
   if(state==='eligible'&&g.status==='approved')desired.add(g.discord_role_id);
   if(state!=='ineligible')protectedRoles.add(g.discord_role_id);
  }
  return {desired,protectedRoles};
 }
 // A main in a sister corporation does not prove that the linked account has
 // left the corporation. Only confirmed results for every linked character
 // permit destructive non-corp actions.
 async function outsideCorp(account){
  const ids=new Set([account.main_id,...db.prepare('SELECT id FROM characters WHERE user_id=?').all(account.user_id).map(p=>p.id)]);
  for(const id of ids){
   const a=await membership?.lookup(id);
   if(!Number.isSafeInteger(a?.corporation_id)||a.corporation_id<=0)throw bad('Could not verify the pilot’s current corporation.');
   if(a.corporation_id===membership.corporationId)return false;
  }
  return true;
 }
 const processing=new Set();
 async function syncOne(discordId){
  if(processing.has(discordId))return;
  processing.add(discordId);
  try{await reconcile(discordId);}finally{processing.delete(discordId);}
 }
 async function reconcile(discordId){
  const c=read();if(!c.enabled||!c.connected||c.manage_roles!==true)return;
  const account=currentAccount(discordId);
  const sameAccount=()=>currentAccount(discordId)?.user_id===account?.user_id;
  let allowed=Boolean(account);
  if(account)try{await whitelist.check(account.main_id);}catch(e){if(e.status!==403)throw e;allowed=false;}
  const plan=()=>allowed&&account&&sameAccount()?rolePlan(account.user_id):{desired:new Set(),protectedRoles:new Set()};
  if(account&&nonCorpActions.has(c.non_corp_action)&&c.non_corp_action!=='none'&&(!allowed||!plan().protectedRoles.size)&&await outsideCorp(account)){
   if(!sameAccount())return;
   // Explicit group grants take priority over the fallback non-corp policy.
   if(!allowed||!plan().protectedRoles.size){
    await applyNonCorpPolicy(c,account,()=>sameAccount()&&(!allowed||!plan().protectedRoles.size));
    db.prepare('UPDATE discord_accounts SET checked=?,error=NULL WHERE user_id=?').run(Date.now(),account.user_id);
    return;
   }
  }
  const tracked=db.prepare('SELECT role_id FROM discord_roles WHERE discord_id=?').all(discordId).map(r=>r.role_id);
  const member=await request('/guilds/'+c.guild_id+'/members/'+discordId).catch(e=>{if(e.discordStatus===404){if(sameAccount())db.prepare('DELETE FROM discord_roles WHERE discord_id=?').run(discordId);if(plan().desired.size)throw e;return null;}throw e;});
  if(member&&sameAccount()){
   if(!Array.isArray(member.roles))throw bad('Discord member roles could not be verified.');
   const present=new Set(member.roles);
   // Unknown evidence protects an existing role but never grants a new one.
   for(const id of tracked){
    if(!sameAccount())return;
    if(plan().protectedRoles.has(id))continue;
    if(present.has(id)){await request('/guilds/'+c.guild_id+'/members/'+discordId+'/roles/'+id,{method:'DELETE',reason:account?(allowed?'Group membership or requirements removed':'Confirmed whitelist denial'):'Tools account removed'});present.delete(id);}
    db.prepare('DELETE FROM discord_roles WHERE discord_id=? AND role_id=?').run(discordId,id);
   }
   if(plan().desired.size){
    const roles=await request('/guilds/'+c.guild_id+'/roles'),bot=await request('/users/@me'),botMember=await request('/guilds/'+c.guild_id+'/members/'+bot.id),top=Math.max(0,...roles.filter(r=>botMember.roles.includes(r.id)).map(r=>r.position));
    for(const id of plan().desired){
     if(!sameAccount()||!plan().desired.has(id))continue;
     const role=roles.find(r=>r.id===id);
     if(!role||role.managed||id===c.guild_id||role.position>=top||(BigInt(role.permissions)&(8n|32n|268435456n)))throw bad('Mapped roles must be below the bot, unmanaged, and cannot grant Administrator, Manage Server or Manage Roles.');
     if(!present.has(id)){await request('/guilds/'+c.guild_id+'/members/'+discordId+'/roles/'+id,{method:'PUT',reason:'Approved group membership'});present.add(id);}
     db.prepare('INSERT OR IGNORE INTO discord_roles VALUES(?,?)').run(discordId,id);
    }
   }
  }
  if(account&&sameAccount())db.prepare('UPDATE discord_accounts SET checked=?,error=NULL WHERE user_id=?').run(Date.now(),account.user_id);
 }
 async function tick(){if(busy||Date.now()<blockedUntil||Date.now()<nextScan)return;const c=read();if(!c.enabled||!c.connected||c.manage_roles!==true)return;busy=true;try{const a=db.prepare('SELECT discord_id FROM discord_accounts WHERE checked<? ORDER BY checked LIMIT 1').get(Date.now()-300000)||db.prepare('SELECT discord_id FROM discord_roles WHERE discord_id NOT IN (SELECT discord_id FROM discord_accounts) LIMIT 1').get();if(!a){nextScan=Date.now()+15000;return;}try{await syncOne(a.discord_id);}catch(e){db.prepare('UPDATE discord_accounts SET checked=?,error=? WHERE discord_id=?').run(Date.now(),e.message,a.discord_id);nextScan=Date.now()+15000;}}finally{busy=false;}}
 return {adminView,save,test,self,tick,request,read,write,syncOne,callback,snowflake,pilotSync,
  async unlink(user){const a=db.prepare('SELECT discord_id FROM discord_accounts WHERE user_id=?').get(user);if(!a)return;if(processing.has(a.discord_id))throw bad('Discord sync is in progress. Try again shortly.');processing.add(a.discord_id);try{const c=read();if(db.prepare('SELECT 1 FROM discord_roles WHERE discord_id=?').get(a.discord_id)&&(!c.enabled||!c.connected||c.manage_roles!==true))throw bad('Connect Discord and enable role management before unlinking an account with managed roles.');const tracked=db.prepare('SELECT role_id FROM discord_roles WHERE discord_id=?').all(a.discord_id);for(const r of tracked)try{await request('/guilds/'+c.guild_id+'/members/'+a.discord_id+'/roles/'+r.role_id,{method:'DELETE',reason:'Discord account unlinked'});}catch(e){if(e.discordStatus!==404)throw e;}db.prepare('DELETE FROM discord_roles WHERE discord_id=?').run(a.discord_id);db.prepare('DELETE FROM discord_accounts WHERE user_id=?').run(user);}finally{processing.delete(a.discord_id);}},
  begin(session){const c=read();if(!c.enabled||!c.connected)throw bad('Discord integration is not connected.');const state=random();db.prepare('DELETE FROM discord_oauth WHERE expires<?').run(Date.now());db.prepare('INSERT INTO discord_oauth VALUES(?,?,?)').run(hash(state),session.id,Date.now()+600000);return 'https://discord.com/oauth2/authorize?'+new URLSearchParams({client_id:c.client_id,response_type:'code',scope:'identify',redirect_uri:callback,state});},
  async complete(session,query){const state=db.prepare('DELETE FROM discord_oauth WHERE state=? AND session_id=? AND expires>? RETURNING state').get(hash(String(query.state||'')),session.id,Date.now());if(!state||typeof query.code!=='string')throw bad('Discord sign-in expired or was cancelled. Try again.');const c=read();if(!c.enabled||!c.connected)throw bad('Discord integration is disabled.');const r=await network('https://discord.com/api/v10/oauth2/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:c.client_id,client_secret:c.client_secret,grant_type:'authorization_code',code:query.code,redirect_uri:callback}),signal:AbortSignal.timeout(15000)});if(!r.ok)throw bad('Discord sign-in failed. Check the OAuth2 callback and Client Secret.');const token=await r.json(),user=await request('/users/@me',{authorization:'Bearer '+token.access_token});if(!snowflake(user.id)||typeof user.username!=='string')throw bad('Invalid Discord identity.');const used=db.prepare('SELECT user_id FROM discord_accounts WHERE discord_id=?').get(user.id),existing=db.prepare('SELECT discord_id FROM discord_accounts WHERE user_id=?').get(session.user_id);if(used&&used.user_id!==session.user_id)throw bad('This Discord account is already linked.');if(existing&&existing.discord_id!==user.id)throw bad('Unlink your existing Discord account first.');db.prepare('INSERT INTO discord_accounts(user_id,discord_id,name) VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET name=excluded.name,checked=0').run(session.user_id,user.id,user.username);return user;}
 };
}
export function discordRoutes(app,{discord,config,audit=()=>{}}){
 const admin=(req,res,next)=>!req.inspect&&isSiteAdmin(req.session,config.owner)?next():res.sendStatus(403);
 app.get('/api/admin/discord',admin,(_req,res)=>res.json(discord.adminView()));
 app.post('/api/admin/discord',admin,(req,res)=>res.json(discord.save(req.body)));
 app.post('/api/admin/discord/test',admin,async(_req,res)=>res.json(await discord.test()));
 app.post('/api/admin/discord/sync-pilots',admin,async(_req,res)=>res.json(await discord.pilotSync.sync()));
 app.post('/api/admin/discord/approve-pilot',admin,async(req,res)=>res.json(await discord.pilotSync.approve(req.body||{})));
 app.post('/api/admin/discord/hide-guide',admin,(_req,res)=>{const c=discord.read();if(!c.connected)throw bad('Connect the bot before hiding setup instructions.');discord.write({...c,guide_hidden:true});res.json({ok:true});});
 app.get('/api/discord',(req,res)=>{if(req.inspect)return res.sendStatus(403);res.json(discord.self(req.session.user_id));});
 app.post('/api/discord/connect',(req,res)=>{if(req.inspect)return res.sendStatus(403);res.json({url:discord.begin(req.session)});});
 app.post('/api/discord/unlink',async(req,res)=>{if(req.inspect)return res.sendStatus(403);await discord.unlink(req.session.user_id);res.json({ok:true});});
 app.get('/auth/discord/callback',async(req,res)=>{if(!req.session||req.inspect)return res.sendStatus(403);const linked=await discord.complete(req.session,req.query);audit(req,'Discord connected',linked?.username||req.session.name);res.redirect('/#settings');});
}
