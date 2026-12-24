import {warmBriefs,alertDelay} from './workspace-summary.mjs';
import {homePreferenceKeys} from '../public/home-categories.mjs';
import {visibleSitePages} from './site-pages.mjs';
import {recruitAccount} from './recruitment-store.mjs';
import {recruitLinksHidden} from './recruitment-store.mjs';
import {parseBountyReason,RATTING_TYPES} from '../public/ratting-model.mjs';
import {adminNav,FONT_SIZES,notificationOptions} from '../public/settings-options.mjs';
import {allowedGroupIcon} from '../public/group-icons.mjs';
import {notificationIdentity} from './notification-identity.mjs';
import {personalAlerts} from '../public/personal-alerts.mjs';
import {THEMES} from '../public/themes.mjs';
import {transaction} from './store.mjs';
import {isSiteAdmin} from './admin.mjs';
import {denAlerts} from '../public/den-model.mjs';
import {STEMP_ID} from './corp.mjs';
import {DISPLAY_PAGES,OPTIONAL_PAGES,CORPORATE_PAGES,MANAGEMENT_PAGES,CORPORATE_VISIBILITY_PAGES,preferences,groupList,grants,eligible,rattingSummary,managedGroupIds,canManageGroup} from './management.mjs';
const bad=message=>Object.assign(Error(message),{status:400});
function groupImage(value){
 const match=typeof value==='string'&&/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
 if(!match)throw bad('Choose a PNG, JPEG or WebP image.');
 const [,mime,encoded]=match,data=Buffer.from(encoded,'base64');
 const valid=mime==='image/png'?data.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):
  mime==='image/jpeg'?data.subarray(0,3).equals(Buffer.from([255,216,255])):
  data.toString('ascii',0,4)==='RIFF'&&data.toString('ascii',8,12)==='WEBP';
 if(!valid||data.length>512*1024||data.toString('base64')!==encoded)throw bad('Choose a valid PNG, JPEG or WebP image up to 512 KB.');
 return {mime,data};
}
export function managementRoutes(app,{db,eve,corp,cat,config,whitelist,discord,groupEnrolment,projectsAccess,groupAvailable=()=>true,groupChanged=()=>{}}){
 const admin=(req,res,next)=>isSiteAdmin(req.session,config.owner)?next():res.sendStatus(403);
 const text=(v,max)=>String(v||'').trim().slice(0,max);
 app.get('/api/settings',async(req,res)=>{const projects=await projectsAccess(req);const available=isSiteAdmin(req.session,config.owner)||await corp.access(req.session.user_id)?Object.keys(CORPORATE_PAGES):grants(db,req.session.user_id);res.json({pages:{...DISPLAY_PAGES,...OPTIONAL_PAGES},display_pages:Object.keys(DISPLAY_PAGES),custom_pages:visibleSitePages(db,req,config),admin_pages:isSiteAdmin(req.session,config.owner)?Object.fromEntries(adminNav.filter(([id])=>id!=='admin-users').map(([id,,name])=>[id,name])):{},corporate_pages:Object.fromEntries(Object.entries(CORPORATE_VISIBILITY_PAGES).filter(([id])=>id==='admin-announcements'?isSiteAdmin(req.session,config.owner):id==='corp-projects'?projects:available.includes(id))),preferences:preferences(db,req.session.user_id)});});
 app.post('/api/settings',(req,res)=>{
  const p=req.body,custom=new Set(visibleSitePages(db,req,config).map(p=>'page-'+p.id));
  if(!p||Array.isArray(p)||typeof p!=='object'||Object.keys(p).some(k=>k==='theme'?(typeof p[k]!=='string'||!Object.hasOwn(THEMES,p[k])):k==='font_size'?(typeof p[k]!=='string'||!Object.hasOwn(FONT_SIZES,p[k])):k==='sidebar_font_size'?(!Number.isInteger(p[k])||p[k]<10||p[k]>20):((k!=='overview_guide_dismissed'&&k!=='links-section'&&!custom.has(k)&&!homePreferenceKeys.has(k)&&!Object.hasOwn(notificationOptions,k)&&!Object.hasOwn(DISPLAY_PAGES,k)&&!Object.hasOwn(OPTIONAL_PAGES,k)&&!Object.hasOwn(CORPORATE_VISIBILITY_PAGES,k)&&!adminNav.filter(([id])=>id!=='admin-users').some(([id])=>id===k))||typeof p[k]!=='boolean')))throw bad('Invalid page preference');
  const next={...preferences(db,req.session.user_id),...p};
  db.prepare('INSERT INTO page_preferences VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET data=excluded.data').run(req.session.user_id,JSON.stringify(next));res.json(next);
 });
 function notifications(user,includeDismissed=false,timed=false){
  const prefs=preferences(db,user);
  warmBriefs(db,user);
  const rows=[],byPilot=new Map();
  for(const r of db.prepare(`SELECT c.id,c.name,s.kind,coalesce(b.data,s.data) data,s.updated,e.message error FROM characters c JOIN snapshots s ON s.character_id=c.id LEFT JOIN snapshot_brief b ON b.character_id=c.id AND b.kind=s.kind AND b.updated=s.updated LEFT JOIN sync_errors e ON e.character_id=c.id AND e.kind=s.kind WHERE c.user_id=? AND s.kind IN ('dens','skills','industry','market','pi')`).all(user)){
   r.data=JSON.parse(r.data);
   if(r.kind==='dens')rows.push(r);
   else {if(!byPilot.has(r.id))byPilot.set(r.id,{});byPilot.get(r.id)[r.kind]=r;}
  }
  const pilots=db.prepare("SELECT c.id,c.name,COALESCE((SELECT parent_id FROM character_groups WHERE character_id=c.id),(SELECT main_id FROM users WHERE id=c.user_id),c.id) parent_id,COALESCE((SELECT expires_on FROM character_subscriptions WHERE character_id=COALESCE((SELECT parent_id FROM character_groups WHERE character_id=c.id),(SELECT main_id FROM users WHERE id=c.user_id),c.id)),(SELECT expires_on FROM character_subscriptions WHERE character_id=c.id)) subscription_end FROM characters c WHERE c.user_id=?").all(user).map(pilot=>({...pilot,snapshots:byPilot.get(pilot.id)||{}}));
  const alerts=[...(prefs.dens===false?[]:denAlerts(rows).map(alert=>({...alert,page:'dens'}))),...personalAlerts(pilots,prefs),...(()=>{const u=db.prepare('SELECT main_id,admin FROM users WHERE id=?').get(user),d=discord?.read();return isSiteAdmin(u,config.owner)&&d?.enabled&&!d.guide_hidden?[{character_id:u.main_id,kind:'discord-setup',pilot:'Discord',location:'Setup',event_key:'discord-setup',page:'admin-discord',message:d.connected?'Discord connected. Setup instructions can now be hidden in Admin → Plugins → Discord.':'Discord setup required. Open Admin → Plugins → Discord for step-by-step bot setup instructions.'}]:[];})()].map(alert=>({...alert,id:notificationIdentity(alert)}));
  const dismissed=includeDismissed?new Set():new Set(db.prepare('SELECT event_key FROM notification_dismissals WHERE user_id=?').all(user).map(row=>row.event_key));
  const visible=alerts.filter(alert=>prefs['notify-'+alert.kind]!==false&&!dismissed.has(alert.id));
  return timed?{alerts:visible,delay:alertDelay(rows,pilots)}:visible;
 }
 app.get('/api/notifications',(req,res)=>res.json(notifications(req.session.user_id,false,req.query?.timed==='1')));
 app.post('/api/notifications/dismiss',(req,res)=>{
  const keys=req.body?.keys;if(!Array.isArray(keys)||keys.length>5000||keys.some(key=>typeof key!=='string'||!/^[a-f0-9]{64}$/.test(key)))throw bad('Choose notifications to clear.');
  const available=new Set(notifications(req.session.user_id,true).map(alert=>alert.id)),dismissed=[...new Set(keys)].filter(key=>available.has(key));
  const save=db.prepare('INSERT OR IGNORE INTO notification_dismissals VALUES(?,?,?)');for(const key of dismissed)save.run(req.session.user_id,key,Date.now());
  res.json({dismissed});
 });
 app.get('/api/admin/group-conditions',admin,async(req,res)=>{
  try{const d=await corp.pilots();res.json({corporation_id:(config.corporationId||STEMP_ID),titles:d.titles||[...new Map((d.rows||[]).flatMap(p=>p.titles||[]).map(t=>[t.id,t])).values()],roles:[...new Set(['Director','Accountant','Junior_Accountant','Personnel_Manager','Factory_Manager','Trader',...(d.rows||[]).flatMap(p=>Object.values(p.rights?.assigned||{}).flat())])].sort(),error:d.error||null});}
  catch(e){res.json({corporation_id:(config.corporationId||STEMP_ID),titles:[],roles:['Director','Accountant','Junior_Accountant','Personnel_Manager','Factory_Manager','Trader'],error:'Title choices are unavailable. Connect an eligible director and refresh corporation data.'});}
 });
 app.get('/api/ratting',(req,res)=>{
  const pilots=db.prepare("SELECT c.id,c.name,s.data,s.updated FROM characters c LEFT JOIN snapshots s ON s.character_id=c.id AND s.kind='wallet-history' WHERE c.user_id=?").all(req.session.user_id).map(c=>({...c,data:c.data?JSON.parse(c.data):null,error:db.prepare("SELECT message FROM sync_errors WHERE character_id=? AND kind='wallet-history'").get(c.id)?.message||null}));
  if(req.query.detail==='1'){
   const types=new Map();return res.json(pilots.map(p=>{const journal=(p.data?.journal||[]).filter(r=>Object.hasOwn(RATTING_TYPES,r.ref_type)&&Number.isFinite(r.amount)&&r.amount>0),npc_types={};for(const row of journal)if(row.ref_type==='bounty_prizes')for(const {id} of parseBountyReason(row.reason).rats){if(!types.has(id)){let type=null;try{type=cat.type(id);}catch{}types.set(id,type?{name:type.name}:null);}if(types.get(id))npc_types[id]=types.get(id);}
    return {...p,data:p.data?{journal,npc_types,names:p.data.names||{},started_at:p.data.started_at}:null};}));
  }
  res.json({...rattingSummary(pilots,req.query.period||'30'),coverage:pilots.map(({data,...c})=>({...c,started_at:data?.started_at||null}))});
 });
 const recruitGroups=req=>Boolean(req.recruit||req.inspect?.recruitment_only||req.inspect&&recruitAccount(db,req.session.user_id));
 const visibleGroups=req=>groupList(db,req.session.user_id).filter(g=>groupAvailable(g,req)&&!g.hidden&&(!recruitGroups(req)||g.recruit_visible));
 app.get('/api/groups',(req,res)=>res.json(visibleGroups(req).map(g=>({...g,eligible:['restricted','auto-enrol'].includes(g.mode)?eligible(db,req.session.user_id,g.rules):null}))));
 app.get('/api/groups/:id/image',(req,res)=>{
  const id=Number(req.params.id);
  if(!isSiteAdmin(req.session,config.owner)&&!visibleGroups(req).some(g=>g.id===id))return res.sendStatus(404);
  const image=db.prepare('SELECT mime,data FROM group_images WHERE group_id=?').get(id);
  if(!image)return res.sendStatus(404);
  res.set({'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}).type(image.mime).send(Buffer.from(image.data));
 });
 app.post('/api/groups/:id/apply',(req,res)=>{
  const g=visibleGroups(req).find(g=>g.id===Number(req.params.id));if(!g)return res.sendStatus(404);
  if(g.mode==='auto-enrol')return res.status(403).json({error:'This group is managed by automatic enrolment. Ask an admin to review a manual rejection.'});
  if(['restricted','auto-enrol'].includes(g.mode)&&!eligible(db,req.session.user_id,g.rules))throw bad('No single pilot meets every requirement with fresh skills/assets. Sync your characters and try again.');
  const status=g.mode==='approval'?'pending':'approved';
  transaction(db,()=>{
   const changed=db.prepare("INSERT INTO group_members VALUES(?,?,?) ON CONFLICT(group_id,user_id) DO UPDATE SET status=excluded.status WHERE group_members.status NOT IN ('approved',excluded.status)").run(g.id,req.session.user_id,status);
   if(changed.changes)groupChanged(g,req.session.user_id,status);
  });
  res.json({ok:true});
 });
 app.post('/api/groups/:id/leave',(req,res)=>{
  if(req.inspect)return res.sendStatus(403);
  const user=req.session.user_id,g=visibleGroups(req).find(g=>g.id===Number(req.params.id)&&g.mode!=='auto-enrol'&&g.status==='approved');
  if(!g)return res.sendStatus(404);
  transaction(db,()=>{
   if(db.prepare("DELETE FROM group_members WHERE group_id=? AND user_id=? AND status='approved'").run(g.id,user).changes)
    groupChanged(g,user,'left');
  });
  res.json({ok:true});
 });
 app.get('/api/admin/groups',admin,(req,res)=>res.json({groups:groupList(db,req.session.user_id).map(g=>({...g,policy:db.prepare('SELECT * FROM group_policy WHERE group_id=?').get(g.id),admin_ids:db.prepare("SELECT user_id FROM group_admins WHERE group_id=?").all(g.id).map(r=>r.user_id)})),discord_enabled:!!discord?.read().enabled,pages:CORPORATE_PAGES,management_pages:MANAGEMENT_PAGES,users:db.prepare("SELECT u.id,u.name,u.main_id,(SELECT json_group_array(c.name) FROM characters c WHERE c.user_id=u.id) pilot_names FROM users u ORDER BY u.name COLLATE NOCASE").all(),requests:db.prepare("SELECT m.*,u.name,u.main_id,(SELECT json_group_array(c.name) FROM characters c WHERE c.user_id=u.id) pilot_names,g.name group_name FROM group_members m JOIN users u ON u.id=m.user_id JOIN access_groups g ON g.id=m.group_id ORDER BY g.name,u.name").all()}));
 app.get('/api/group-management',(req,res)=>{
  if(req.inspect||req.recruit)return res.sendStatus(403);
  const ids=managedGroupIds(db,req.session.user_id);if(!ids.length)return res.sendStatus(403);
  const allowed=new Set(ids),groups=groupList(db,req.session.user_id).filter(g=>allowed.has(g.id)).map(({discord_role_id,discord_notify,...g})=>g);
  const requests=db.prepare("SELECT m.*,u.name,u.main_id,CASE WHEN p.alts THEN (SELECT json_group_array(c.name) FROM characters c WHERE c.user_id=u.id) ELSE '[]' END pilot_names,CASE WHEN m.status='approved' THEN coalesce(p.members,1) ELSE coalesce(p.applications,1) END manageable,g.name group_name FROM group_members m LEFT JOIN group_policy p ON p.group_id=m.group_id JOIN users u ON u.id=m.user_id JOIN access_groups g ON g.id=m.group_id JOIN group_admins a ON a.group_id=g.id AND a.user_id=? ORDER BY g.name,u.name").all(req.session.user_id);
  res.json({groups,requests,pages:CORPORATE_PAGES,management_pages:MANAGEMENT_PAGES});
 });
 app.post('/api/admin/groups',admin,(req,res)=>{
  const b=req.body,name=text(b.name,80),mode=b.mode,rules=b.rules||[],pages=b.pages||[];
  if(b.hidden!==undefined&&typeof b.hidden!=='boolean')throw bad('Hidden group must be a checkbox value.');
  if(b.recruit_visible!==undefined&&typeof b.recruit_visible!=='boolean')throw bad('Recruit visibility must be a checkbox value.');
  const validRule=r=>r&&['ship-type','ship-group','skill','role','title','corporation'].includes(r.kind)&&(r.kind==='role'?typeof r.id==='string'&&/^[A-Za-z][A-Za-z0-9_]{0,80}$/.test(r.id):Number.isSafeInteger(r.id)&&r.id>0)&&(r.kind!=='skill'||(Number.isInteger(r.level)&&r.level>=1&&r.level<=5));
  if(!name||!['auto','approval','restricted','auto-enrol'].includes(mode)||!Array.isArray(pages)||pages.some(p=>!Object.hasOwn(CORPORATE_PAGES,p)&&!Object.hasOwn(MANAGEMENT_PAGES,p))||!Array.isArray(rules)||rules.length>20||rules.some(r=>!validRule(r))||(['restricted','auto-enrol'].includes(mode)&&!rules.length))throw bad('Check group name, mode, requirements and pages');
  for(const r of rules){
   if(r.kind==='corporation'){r.id=(config.corporationId||STEMP_ID);r.name='Member of '+(config.corporationTicker||'corporation');}
   else if(r.kind==='role'||r.kind==='title'){r.corporation_id=(config.corporationId||STEMP_ID);r.name=text(r.name,150)||(r.kind==='role'?r.id.replaceAll('_',' '):'Corporation Title '+r.id);}
   else if(r.kind!=='ship-group'){const t=cat.type(r.id);if(!t||t.category_id!==(r.kind==='skill'?16:6))throw bad('Choose a valid '+(r.kind==='skill'?'skill':'ship')+' from the search results');r.name=t.name;}
  }
  const icon=text(b.icon,12)||'◇',current=b.id?db.prepare('SELECT icon,is_hidden,create_events,create_timers,discord_notify FROM access_groups WHERE id=?').get(Number(b.id)):null;
  const currentIcon=current?.icon;
  if(!allowedGroupIcon(icon,currentIcon))throw bad('Choose an icon from the group icon picker.');
  const role=String(b.discord_role_id||'').trim();if(role&&!/^[1-9]\d{5,19}$/.test(role))throw bad('Enter a valid Discord Role ID, or leave it blank.');
  if(['create_events','create_timers'].some(key=>b[key]!==undefined&&typeof b[key]!=='boolean'))
   throw bad('Choose which actions this group can perform.');
  if(b.discord_notify!==undefined&&typeof b.discord_notify!=='boolean')throw bad('Discord notifications must be a checkbox value.');
  if(b.admin_ids!==undefined)throw bad('Refresh the page and use the dedicated group administrator controls.');
  const image=b.image==null?null:groupImage(b.image);
  const values=[name,icon,text(b.description,2000),mode,JSON.stringify(rules),JSON.stringify(pages),role,Number(b.recruit_visible===true),b.hidden===undefined?(current?.is_hidden||0):Number(b.hidden),
   Number(b.create_events??!!current?.create_events),Number(b.create_timers??!!current?.create_timers),Number(b.discord_notify??!!current?.discord_notify)];
  if(b.id&&!current)return res.sendStatus(404);
  transaction(db,()=>{
   const id=b.id?Number(b.id):Number(db.prepare('INSERT INTO access_groups(name,icon,description,mode,rules,pages,discord_role_id,recruit_visible,is_hidden,create_events,create_timers,discord_notify) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)').run(...values).lastInsertRowid);
   if(b.id)db.prepare('UPDATE access_groups SET name=?,icon=?,description=?,mode=?,rules=?,pages=?,discord_role_id=?,recruit_visible=?,is_hidden=?,create_events=?,create_timers=?,discord_notify=? WHERE id=?').run(...values,id);
   if(b.policy!==undefined){
    if(!['applications','members','alts'].every(k=>typeof b.policy?.[k]==='boolean'))throw bad('Invalid delegate permissions');
    db.prepare('INSERT OR REPLACE INTO group_policy VALUES(?,?,?,?)').run(id,+b.policy.applications,+b.policy.members,+b.policy.alts);
   }
   if(image)db.prepare('INSERT INTO group_images VALUES(?,?,?) ON CONFLICT(group_id) DO UPDATE SET mime=excluded.mime,data=excluded.data').run(id,image.mime,image.data);
   else if(b.image===null)db.prepare('DELETE FROM group_images WHERE group_id=?').run(id);
  });
  groupEnrolment?.invalidate();res.json({ok:true});
 });
 app.post('/api/admin/groups/:id/admin',admin,(req,res)=>{
  if(req.inspect||req.recruit)return res.sendStatus(403);
  const group=Number(req.params.id),{user_id:user,action}=req.body||{};
  if(!Number.isSafeInteger(user)||user<=0||!['add','remove'].includes(action))throw bad('Choose one account and an explicit action.');
  const g=db.prepare('SELECT name FROM access_groups WHERE id=?').get(group),u=db.prepare('SELECT name FROM users WHERE id=?').get(user);
  if(!g||!u)return res.sendStatus(404);
  if(action==='add'&&recruitAccount(db,user))throw bad('Only registered member accounts can manage a group.');
  if(action==='add')db.prepare('INSERT OR IGNORE INTO group_admins(group_id,user_id) VALUES(?,?)').run(group,user);
  else db.prepare('DELETE FROM group_admins WHERE group_id=? AND user_id=?').run(group,user);
  req.auditTarget=g.name+' · '+u.name+' · '+(action==='add'?'Administrator added':'Administrator removed');
  res.json({ok:true});
 });
 app.delete('/api/admin/groups/:id',admin,(req,res)=>{db.prepare('DELETE FROM access_groups WHERE id=?').run(Number(req.params.id));res.json({ok:true});});
 const decideMember=async(req,res,delegate=false)=>{
  const allowed=()=>!req.inspect&&!req.recruit&&(!delegate||canManageGroup(db,req.session.user_id,Number(req.params.id)));
  if(!allowed())return res.sendStatus(403);
  if(!['approved','rejected'].includes(req.body.status))throw bad('Invalid decision');
  const user=req.body.user_id;if(!Number.isSafeInteger(user)||user<=0)throw bad('Choose a registered account.');if(!db.prepare('SELECT 1 FROM users WHERE id=?').get(user))return res.sendStatus(404);
  const existingMembership=()=>!!db.prepare("SELECT 1 FROM group_members m LEFT JOIN group_policy p ON p.group_id=m.group_id WHERE m.group_id=? AND m.user_id=? AND CASE WHEN m.status='approved' THEN coalesce(p.members,1) ELSE coalesce(p.applications,1) END").get(Number(req.params.id),user);
  if(delegate&&(user===req.session.user_id||!existingMembership()))return res.sendStatus(403);
  if(req.body.status==='approved')await groupEnrolment?.check(user);
  if(!allowed()||(delegate&&!existingMembership()))return res.sendStatus(403);
  if(!db.prepare('SELECT 1 FROM users WHERE id=?').get(user))return res.sendStatus(404);
  const g=db.prepare('SELECT * FROM access_groups WHERE id=?').get(Number(req.params.id));if(!g)return res.sendStatus(404);
  if(['restricted','auto-enrol'].includes(g.mode)&&req.body.status==='approved'&&!eligible(db,Number(req.body.user_id),JSON.parse(g.rules)))throw bad('Requirements are not met');
  const existing=db.prepare('SELECT status FROM group_members WHERE group_id=? AND user_id=?').get(g.id,user)?.status;
  const status=req.body.status;
  if(status==='rejected'&&!existing)return res.sendStatus(404);
  if(status!==existing)transaction(db,()=>{
   db.prepare('INSERT INTO group_members VALUES(?,?,?) ON CONFLICT(group_id,user_id) DO UPDATE SET status=excluded.status').run(g.id,user,status);
   if(status==='approved')groupChanged(g,user,status);
   else if(existing==='approved')groupChanged(g,user,'left');
  });
  req.auditTarget=g.name+' · '+db.prepare('SELECT name FROM users WHERE id=?').get(user).name+' · '+status;
  res.json({ok:true});
 };
 app.post('/api/admin/groups/:id/member',admin,(req,res)=>decideMember(req,res,false));
 app.post('/api/group-management/:id/member',(req,res)=>decideMember(req,res,true));
 app.get('/api/links',(req,res)=>recruitLinksHidden(db,req)?res.status(403).json({error:'Links are available to members only.'}):res.json(db.prepare('SELECT * FROM external_links ORDER BY name').all()));
 app.get('/api/admin/links',admin,(req,res)=>res.json(db.prepare('SELECT * FROM external_links ORDER BY name').all()));
 app.post('/api/admin/links',admin,(req,res)=>{
  const name=text(req.body.name,80),description=text(req.body.description,1000);let url;
  try{const target=String(req.body.url||'').trim();url=new URL(/^[a-z][a-z0-9+.-]*:/i.test(target)?target:'https://'+target);}catch{throw bad('Enter a valid URL');}
  if(!name||!['https:','http:'].includes(url.protocol)||url.username||url.password)throw bad('Use a name and an HTTP(S) URL without credentials');
  const slug=String(req.body.slug||'').trim().replace(/^\//,'');
  if(slug&&(!/^[A-Za-z][A-Za-z0-9_-]{0,59}$/.test(slug)||['api','auth','recruit','health','public','assets','favicon','robots','index','source','discord'].includes(slug.toLowerCase())))throw bad('Choose a unique short path using letters, numbers, underscores or hyphens. This path is reserved or invalid.');
  if(slug&&db.prepare('SELECT 1 FROM external_links WHERE slug=? COLLATE NOCASE AND id<>?').get(slug,Number(req.body.id)||0))throw bad('This short path is already used.');
  if(req.body.id){if(!db.prepare('UPDATE external_links SET name=?,description=?,url=?,slug=? WHERE id=?').run(name,description,url.href,slug,Number(req.body.id)).changes)return res.sendStatus(404);}
  else db.prepare('INSERT INTO external_links(name,description,url,slug) VALUES(?,?,?,?)').run(name,description,url.href,slug);res.json({ok:true});
 });
 app.delete('/api/admin/links/:id',admin,(req,res)=>{db.prepare('DELETE FROM external_links WHERE id=?').run(Number(req.params.id));res.json({ok:true});});
 async function mailNames(rows,c){
  const ids=[...new Set(rows.flatMap(row=>[row.from,...(row.recipients||[]).filter(r=>r.recipient_type!=='mailing_list').map(r=>r.recipient_id)]).filter(id=>Number.isSafeInteger(id)&&id>0))],names={};
  for(let i=0;i<ids.length;i+=1000)try{const result=await eve.request('/universe/names',null,'POST',ids.slice(i,i+1000));for(const entry of result.data)names[entry.id]=entry.name;}catch{}
  if(rows.some(row=>(row.recipients||[]).some(r=>r.recipient_type==='mailing_list')))try{for(const list of await eve.get('/characters/'+c.id+'/mail/lists/',c))names['mailing_list:'+list.mailing_list_id]=list.name;}catch{}
  return names;
 }
 app.get('/api/inspect/:kind',async(req,res)=>{
  if(!req.inspect)return res.sendStatus(403);
  const kind=req.params.kind;if(!['mail','contacts'].includes(kind))return res.sendStatus(404);
  const c=db.prepare('SELECT * FROM characters WHERE id=? AND user_id=?').get(Number(req.query.character),req.session.user_id);if(!c)return res.sendStatus(404);
  const scope=kind==='mail'?'esi-mail.read_mail.v1':'esi-characters.read_contacts.v1';
  if(!JSON.parse(c.scopes).includes(scope))return res.status(403).json({error:'This pilot must reconnect to grant '+scope});
  if(kind==='mail'&&req.query.mail){const id=Number(req.query.mail);if(!Number.isSafeInteger(id)||id<1)throw bad('Invalid mail');const mail=await eve.get('/characters/'+c.id+'/mail/'+id,c);return res.json({...mail,names:await mailNames([mail],c)});}
  const result=await eve.request('/characters/'+c.id+'/'+kind+(kind==='contacts'?'/?page='+(Math.max(1,Math.min(10000,Number(req.query.page)||1))):'/'+(req.query.before?'?last_mail_id='+Number(req.query.before):'')),c);
  if(kind==='mail')return res.json({rows:result.data,pages:result.pages,names:await mailNames(result.data,c)});
  const ids=[...new Set(result.data.flatMap(r=>kind==='contacts'?[r.contact_id]:[r.from,...(r.recipients||[]).map(x=>x.recipient_id)]))];let names={};
  if(ids.length)try{const n=await eve.request('/universe/names',null,'POST',ids);names=Object.fromEntries(n.data.map(x=>[x.id,x.name]));}catch{}
  res.json({rows:result.data,pages:result.pages,names});
 });
 app.get('/api/admin/affiliations',admin,async(req,res)=>{
  const chars=db.prepare('SELECT id FROM characters').all(),out={};
  // Public affiliation batches avoid a separate lookup for every listed character.
  for(let i=0;i<chars.length;i+=1000)try{const r=await eve.request('/characters/affiliation',null,'POST',chars.slice(i,i+1000).map(c=>c.id));for(const x of r.data)out[x.character_id]={corporation_id:x.corporation_id};}catch{}
  const ids=[...new Set(Object.values(out).map(x=>x.corporation_id))];let names={};
  if(ids.length)try{const r=await eve.request('/universe/names',null,'POST',ids);names=Object.fromEntries(r.data.map(x=>[x.id,x.name]));}catch{}
  res.json(Object.fromEntries(Object.entries(out).map(([id,v])=>[id,{...v,corporation_name:names[v.corporation_id]||'Corporation '+v.corporation_id}])));
 });
}
