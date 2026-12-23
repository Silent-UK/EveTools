// Diagnostics go only to the server journal. Never inspect tokens, bodies or query values.
import {esiLimits,esiSource} from './esi-limits.mjs';
const clients=new WeakMap();
export function esiTrace(config){
 if(!clients.has(config))clients.set(config,createEsiTrace({write:config.esiTraceLog,enabled:config.esiTrace!==false}));
 return clients.get(config);
}
export function createEsiTrace({write=line=>console.log('[ESI trace] '+JSON.stringify(line)),enabled=true,now=()=>Date.now()}={}){
 let since=now(),details=0,skipped=0;const endpoints=new Map();
 const emit=event=>{if(enabled)try{write({at:new Date(now()).toISOString(),...event});}catch{}};
 const route=url=>{try{return new URL(url).pathname.replace(/\/\d+(?=\/|$)/g,'/:id').slice(0,180);}catch{return 'unknown';}};
 function summary(reason){if(!enabled||!endpoints.size)return;emit({event:'summary',reason,window_ms:now()-since,cooldown_skips:skipped,endpoints:[...endpoints.values()].sort((a,b)=>b.errors-a.errors||b.requests-a.requests).slice(0,20)});}
 function bucket(source,method,endpoint){if(now()-since>=60000){summary('minute');since=now();details=0;skipped=0;endpoints.clear();}const key=source+' '+method+' '+endpoint;if(!endpoints.has(key)&&endpoints.size<100)endpoints.set(key,{source,method,endpoint,requests:0,cache_hits:0,errors:0,statuses:{},total_ms:0,max_ms:0});return endpoints.get(key);}
 function cache(source,path,negative=false){hits++;if(!enabled)return;const b=bucket(source,'GET',route('https://esi.evetech.net'+path));if(b){b.cache_hits++;if(negative)b.negative_cache_hits=(b.negative_cache_hits||0)+1;}}
 function cooldown(source,path,until){if(!enabled)return;skipped++;if(skipped===1)emit({event:'cooldown_skip',source,endpoint:route('https://esi.evetech.net'+path),retry_at:new Date(until).toISOString()});}
 // Shared by personal and corporation traffic. Reserve capacity for non-market requests.
 let active=0,market=0,hits=0,limits=0,requests=0;
 const queue=[],budgets=esiLimits(now,cooldown);
 let nextWealth=0,wake;
 const priority=q=>q.wealth?2:q.market?1:0;
 function drain(){
  while(active<10){
   const index=queue.findIndex(q=>(!q.market||market<4)&&(!q.wealth||now()>=nextWealth));
   if(index<0&&queue.some(q=>q.wealth)&&!wake&&nextWealth>now()){
    wake=setTimeout(()=>{wake=null;drain();},nextWealth-now());
   }
   if(index<0)return;
   const q=queue.splice(index,1)[0];
   if(q.signal?.aborted){q.reject(q.signal.reason);continue;}
   if(q.wealth)nextWealth=now()+500;
   active++;if(q.market)market++;
   q.start();
  }
 }
 async function request(network,url,options={},context={}){
  const low=String(url).includes('/markets/'),wealth=low&&esiSource()==='Wealth';
  budgets.check(url,context);
  await new Promise((start,reject)=>{
   if(queue.length>=500)return reject(Object.assign(Error('ESI queue busy'),{status:503}));
   queue.push({market:low,wealth,start,reject,signal:options.signal});
   queue.sort((a,b)=>priority(a)-priority(b));drain();
  });
  try{
   const d=budgets.check(url,context);
   if(d.row)d.row.requests++;
   requests++;
   const response=await traced(network,url,options,context);
   budgets.record(d,response);
   if([420,429].includes(response.status))limits++;
   return response;
  }finally{active--;if(low)market--;drain();}
 }
 async function traced(network,url,options={},context={}){
  if(!enabled)return network(url,options);
  const source=context.source||'unknown',method=options.method||'GET',endpoint=route(url),b=bucket(source,method,endpoint),start=now();let response,error;
  try{response=await network(url,options);return response;}catch(e){error=e;throw e;}finally{
   const ms=Math.max(0,now()-start),status=response?.status??0,failed=!!error||!response?.ok;
   if(b){b.requests++;b.errors+=Number(failed);b.total_ms+=ms;b.max_ms=Math.max(b.max_ms,ms);b.statuses[status]=(b.statuses[status]||0)+1;}
   const headers={};for(const key of ['x-esi-error-limit-remain','x-esi-error-limit-reset','retry-after','x-ratelimit-limit','x-ratelimit-remaining','x-ratelimit-reset','x-ratelimit-used','x-ratelimit-group']){const value=response?.headers?.get(key);if(value!=null)headers[key]=value.slice(0,100);}
   const low=headers['x-esi-error-limit-remain']!=null&&Number(headers['x-esi-error-limit-remain'])<10,trigger=low||status===420||status===429;
   if((failed||trigger||ms>=5000)&&details++<200)emit({event:trigger?'cooldown_trigger':failed?'request_failure':'slow_request',source,method,endpoint,status,duration_ms:ms,...(/^\/universe\/(structures|stations)\/\d+\/?$/.test(new URL(url).pathname)?{location_id:Number(new URL(url).pathname.split('/')[3])}:{}),...(Number.isSafeInteger(context.character_id)?{character_id:context.character_id}:{}),headers,...(error?{error:['TimeoutError','AbortError','TypeError'].includes(error.name)?error.name:'Error'}:{}),...(response?.headers?.get('x-esi-request-id')?{request_id:response.headers.get('x-esi-request-id').replace(/[^a-zA-Z0-9:_-]/g,'').slice(0,100)}:{})});
   if(trigger)summary('cooldown_trigger');
  }
 }
 return {request,cache,cooldown,summary,check:budgets.check,retryAt:budgets.retryAt,stats:()=>({requests,hits,limits,active,queued:queue.length,...budgets.stats()})};
}
