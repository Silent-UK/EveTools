// One-time incident cleanup. Does not touch regular memberships, group policy,
// site admin rights, Discord mappings or user accounts.
import {transaction} from './store.mjs';
import {writeAudit} from './audit-log.mjs';
export function resetGroupAdmins(db){
 return transaction(db,()=>{
  const migration='group-admin-assignment-reset-v1';
  if(db.prepare('SELECT 1 FROM site_migrations WHERE name=?').get(migration))return 0;
  const {changes}=db.prepare('DELETE FROM group_admins').run();
  if(changes)writeAudit(db,{},'Group administrators reset',changes+' delegated assignments removed; group membership unchanged','groups');
  db.prepare('INSERT INTO site_migrations VALUES(?)').run(migration);
  return changes;
 });
}
