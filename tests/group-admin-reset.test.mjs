import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openStore} from '../lib/store.mjs';
import {recruitmentStore} from '../lib/recruitment-store.mjs';
import {auditStore} from '../lib/audit-log.mjs';
import {resetGroupAdmins} from '../lib/group-admin-reset.mjs';
import {managementRoutes} from '../lib/management-routes.mjs';
import {groupAdminPanel} from '../public/group-admin-panel.mjs';
test('One-time cleanup only removes delegated administrators and preserves subsequent explicit assignments',()=>{
 const dir=mkdtempSync(join(tmpdir(),'tools-admin-reset-')),db=openStore(dir);
 try{
  auditStore(db);recruitmentStore(db);
  db.exec("INSERT INTO users VALUES(1,100,'Owner',1),(2,200,'Pilot',0),(3,300,'Other',0); INSERT INTO access_groups(id,name,icon,description,mode,rules,pages) VALUES(1,'One','◇','','approval','[]','[]'),(2,'Two','◇','','approval','[]','[]'); INSERT INTO group_members VALUES(1,2,'approved'),(2,3,'pending'); INSERT INTO group_admins SELECT g.id,u.id FROM access_groups g CROSS JOIN users u");
  assert.equal(resetGroupAdmins(db),6);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM group_admins').get().n,0);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM group_members').get().n,2);
  assert.equal(db.prepare('SELECT admin FROM users WHERE id=1').get().admin,1);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM audit_events WHERE action='Group administrators reset'").get().n,1);
  const routes=new Map(),app=Object.fromEntries(['get','post','delete'].map(method=>[method,(path,...handlers)=>routes.set(method+' '+path,handlers)]));
  managementRoutes(app,{db,config:{owner:100}});
  const [guard,handler]=routes.get('post /api/admin/groups/:id/admin');
  const invoke=(body,session={user_id:1,main_id:100},params={id:'1'})=>{
   let status=200;const req={body,session,params},res={sendStatus:n=>status=n,json:()=>{}};
   guard(req,res,()=>handler(req,res));return status;
  };
  assert.equal(invoke({user_id:2,action:'add'},{user_id:2,main_id:200}),403);
  assert.throws(()=>invoke({user_id:[2,3],action:'add'}));
  assert.equal(invoke({user_id:2,action:'add'}),200);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM group_admins').get().n,1);
  assert.equal(resetGroupAdmins(db),0);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM group_admins').get().n,1);
  assert.equal(invoke({user_id:2,action:'remove'}),200);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM group_admins').get().n,0);
 }finally{db.close();rmSync(dir,{recursive:true,force:true});}
});
test('Group admin UI clearly separates existing assignments from unselected candidates',()=>{
 const html=groupAdminPanel({admin_ids:[2]},[{id:1,name:'Owner'},{id:2,name:'Assigned'},{id:3,name:'Candidate'}],String);
 assert.match(html,/Group Administrators · 1/);
 assert.match(html,/data-group-admin-remove="2"/);
 assert.doesNotMatch(html,/data-group-admin-remove="3"/);
 assert.match(html,/<option value="">Choose an account/);
 assert.doesNotMatch(html,/<option value="2"/);
 assert.match(html,/<option value="3">Candidate/);
});
