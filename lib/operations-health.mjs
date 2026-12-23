import {esiTrace} from './esi-trace.mjs';
import {statSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {monitorEventLoopDelay} from 'node:perf_hooks';
const delay=monitorEventLoopDelay({resolution:20});
delay.enable();
const percentile=(samples,p)=>Math.round([...samples].sort((a,b)=>a-b)[Math.ceil(samples.length*p)-1]||0);
export function operationsHealth(app,config,db,cat){
 const routes=new Map();
 const build=(()=>{try{return readFileSync(new URL('../REVISION',import.meta.url),'utf8').trim()}catch{return 'local'}})();
 app.use('/api',(req,res,next)=>{
  const start=performance.now();
  res.once('finish',()=>{
   const path=req.route?.path;
   if(typeof path!=='string'||!path.startsWith('/api/'))return;
   const key=req.method+' '+path;
   if(!routes.has(key))routes.set(key,{samples:[],count:0,errors:0,bytes:0});
   const row=routes.get(key);
   row.samples[row.count++%256]=performance.now()-start;
   if(res.statusCode>=500)row.errors++;
   row.bytes+=Number(res.getHeader('content-length'))||0;
  });
  next();
 });
 const size=name=>{try{return statSync(join(config.data,name)).size}catch{return null}};
 return {build,read(){
  const slow=[...routes].map(([path,r])=>({path,count:r.count,errors:r.errors,bytes:r.bytes,p50:percentile(r.samples,.5),p95:percentile(r.samples,.95),p99:percentile(r.samples,.99)})).sort((a,b)=>b.p95-a.p95);
  let backup=null;
  try{backup=statSync(join(config.data,'.backup-verified')).mtimeMs}catch{}
  return {build,backup,sde:cat?.release||null,uptime:Math.floor(process.uptime()),rss:process.memoryUsage().rss,db:size('tools.sqlite'),wal:size('tools.sqlite-wal'),loop:Math.round(delay.percentile(95)/1e6),
   jobs:db.prepare("SELECT count(*) n FROM jobs WHERE status IN ('queued','running')").get().n,errors:db.prepare('SELECT count(*) n FROM sync_errors').get().n,
   retries:db.prepare('SELECT count(*) categories,count(distinct character_id) pilots,min(due) next FROM sync_retries').get(),
   esi:esiTrace(config).stats(),slow:slow.slice(0,12)};
 }};
}
