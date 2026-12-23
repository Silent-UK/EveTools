import {AsyncLocalStorage} from 'node:async_hooks';
const sources=new AsyncLocalStorage();
export const withEsiSource=(name,fn)=>sources.run(name,fn);
export const esiSource=fallback=>sources.getStore()||fallback;

// Identifiers are used only for private bucket keys. Diagnostics use path templates.
export function esiLimits(now,skip){
 const learned=new Map(),until=new Map(),metrics=new Map(),deadlines=new WeakMap();
 let globalUntil=0;
 function describe(url,context={}){
  const path=new URL(url,'https://esi.evetech.net').pathname.replace(/\/$/,'').replace(/\/\d+(?=\/|$)/g,'/:id');
  const family=path.replace(/^(\/(?:characters|corporations)\/:id\/contracts)\/.*/,'$1');
  const owner=context.character_id?'pilot:'+context.character_id:'public';
  const source=esiSource(context.source||'public');
  const key=source+' '+path;
  if(!metrics.has(key)&&metrics.size<200)metrics.set(key,{source,path,requests:0,limits:0,skipped:0,errors:0,last:0,until:0});
  return {family,owner,row:metrics.get(key)};
 }
 const bucket=d=>d.owner+' '+(learned.get(d.family)||d.family);
 function check(url,context){
  const d=describe(url,context),key=bucket(d),at=now();
  const end=Math.max(globalUntil,until.get(key)||0);
  if(end<=at){until.delete(key);return d;}
  if(d.row){d.row.skipped++;d.row.until=end;}
  skip(context?.source||'public',d.family,end);
  throw Object.assign(Error('ESI is cooling down; the next scheduled sync will retry'),{status:429,retryAt:end});
 }
 function record(d,r){
  const header=k=>r.headers?.get?.(k);
  const group=header('x-ratelimit-group');
  if(group&&/^[a-z0-9_-]{1,80}$/i.test(group))learned.set(d.family,group);
  const global=r.status===420||Number(header('x-esi-error-limit-remain')??100)<10;
  const limited=r.status===420||r.status===429;
  if(d.row){
   if(!r.ok)d.row.errors++;
   if(limited)d.row.limits++;
  }
  if(!global&&!limited)return;
  const at=now(),retry=header('retry-after'),seconds=Number(retry);
  const requested=Number.isFinite(seconds)?at+1000*seconds:Date.parse(retry);
  const reset=Number(header('x-esi-error-limit-reset'));
  const end=Math.max(at+60000,Number.isFinite(requested)?requested:0,global&&Number.isFinite(reset)?at+reset*1000:0);
  if(global)globalUntil=Math.max(globalUntil,end);
  if(r.status===429)until.set(bucket(d),Math.max(until.get(bucket(d))||0,end));
  if(until.size>256)for(const [key,t] of until)if(t<=at)until.delete(key);
  deadlines.set(r,end);
  if(d.row)Object.assign(d.row,{last:at,until:end,reason:global?'Global error budget':learned.get(d.family)||'Route limit'});
 }
 return {check,record,retryAt:r=>deadlines.get(r),stats:()=>({globalUntil,groups:[...metrics.values()].sort((a,b)=>b.last-a.last||b.requests-a.requests).slice(0,25)})};
}
