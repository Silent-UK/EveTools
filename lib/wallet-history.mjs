export async function collectWalletHistory(c,eve,cat,previous){
 if(!JSON.parse(c.scopes).includes('esi-wallet.read_character_wallet.v1'))throw Object.assign(Error('Reconnect this character to enable Wallet.'),{status:403});
 const prefix='/characters/'+c.id+'/wallet',journal=[],transactions=[],seenJournal=new Set(),seenTransactions=new Set();
 let pages=1;
 for(let page=1;page<=pages;page++){
  const result=await eve.request(prefix+'/journal?page='+page,c);
  if(!Array.isArray(result.data)||!Number.isInteger(result.pages)||result.pages<1||result.pages>1000||(page>1&&result.pages!==pages))throw Error('Incomplete wallet journal');
  pages=result.pages;
  for(const r of result.data){if(!Number.isSafeInteger(r.id)||!Number.isFinite(Date.parse(r.date))||(r.amount!=null&&!Number.isFinite(r.amount)))throw Error('Invalid wallet journal');if(seenJournal.has(r.id))continue;seenJournal.add(r.id);journal.push(r)}
 }
 let cursor=null;
 for(let page=0;page<1000;page++){
  const result=await eve.request(prefix+'/transactions'+(cursor===null?'':'?from_id='+cursor),c);
  if(!Array.isArray(result.data))throw Error('Invalid wallet transactions');
  if(!result.data.length)break;
  const pageRows=result.data.filter(r=>cursor===null||r.transaction_id!==cursor);
  if(!pageRows.length)break;
  for(const r of pageRows){if(!Number.isSafeInteger(r.transaction_id)||(cursor!==null&&r.transaction_id>=cursor)||!Number.isFinite(Date.parse(r.date))||!Number.isSafeInteger(r.quantity)||r.quantity<0||!Number.isFinite(r.unit_price)||r.unit_price<0||typeof r.is_buy!=='boolean')throw Error('Invalid wallet transaction');if(seenTransactions.has(r.transaction_id))continue;seenTransactions.add(r.transaction_id);transactions.push({...r,name:cat.type(r.type_id)?.name||'Type '+r.type_id})}
  cursor=Math.min(...pageRows.map(r=>r.transaction_id));if(page===999)throw Error('Incomplete transaction history');
 }
 const names={...(previous?.names||{}),...(c.name?{[c.id]:c.name}:{})},ids=[...new Set([...[...journal,...(previous?.journal||[])].flatMap(r=>[r.first_party_id,r.second_party_id]),...[...transactions,...(previous?.transactions||[])].map(r=>r.client_id)].filter(id=>Number.isSafeInteger(id)&&id>0&&!names[id]))].slice(0,5000);
 for(let i=0;i<ids.length;i+=1000){try{const result=await eve.request('/universe/names',null,'POST',ids.slice(i,i+1000));for(const n of result.data)names[n.id]=n.name;}catch{/* Keep IDs visible when public name lookup is unavailable. */}}
 const merge=(old,fresh,key)=>[...new Map([...(old||[]),...fresh].map(r=>[r[key],r])).values()].sort((a,b)=>b.date.localeCompare(a.date)||b[key]-a[key]);
 const retained=merge(previous?.transactions,transactions,'transaction_id'),locations={...(previous?.locations||{})},locationChecks={...(previous?.location_checks||{})},now=Date.now();
 const typeCache=new Map();for(const row of retained){if(!typeCache.has(row.type_id)){try{typeCache.set(row.type_id,cat.type(row.type_id));}catch{typeCache.set(row.type_id,null);}}const type=typeCache.get(row.type_id);if(type){row.name=type.name||row.name;row.item_category_id=type.category_id??row.item_category_id??null;}}
 // Bounded enrichment: inaccessible structures keep their IDs and never fail the wallet sync.
 const locationIds=[...new Set(retained.map(r=>r.location_id).filter(id=>Number.isSafeInteger(id)&&((id>=60000000&&id<64000000)||id>=1000000000000)&&(!locationChecks[id]||now-locationChecks[id]>(locations[id]?86400000:21600000))))].slice(0,20);
 for(const id of locationIds){locationChecks[id]=now;try{const result=await eve.request(id>=1000000000000?'/universe/structures/'+id:'/universe/stations/'+id,id>=1000000000000?c:null);if(result.data?.name)locations[id]={name:result.data.name,system_id:result.data.solar_system_id||result.data.system_id||null};}catch{/* Private/inaccessible locations remain explicit IDs. */}}
 return {journal:merge(previous?.journal,journal,'id'),transactions:retained,names,locations,location_checks:locationChecks,started_at:previous?.started_at||now};
}
