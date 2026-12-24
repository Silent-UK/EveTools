// Available candidates are never presented as assigned administrators.
export function groupAdminPanel(group,users,esc){
 const assigned=new Set(group.admin_ids||[]);
 const label=u=>esc(u.name);
 return `<section class="panel compact"><div class="panelhead"><h2>Group Administrators · ${assigned.size}</h2></div><small>Only the accounts listed here can administer this group. Site administrators already have access.</small>
 <div>${users.filter(u=>assigned.has(u.id)).map(u=>`<div class="actions"><strong>${label(u)}</strong><button type="button" data-group-admin-remove="${Number(u.id)}">Remove</button></div>`).join('')||'<p>No group administrators assigned.</p>'}</div>
 <div class="actions"><label>Account <select id="group-admin-account"><option value="">Choose an account…</option>${users.filter(u=>!assigned.has(u.id)).map(u=>`<option value="${Number(u.id)}">${label(u)}</option>`).join('')}</select></label><button type="button" data-group-admin-add>Add Administrator</button></div></section>`;
}
