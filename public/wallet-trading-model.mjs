import {walletBounds} from './personal-wallet-model.mjs';
export const marketFeeTypes=new Set(['transaction_tax','brokers_fee','market_provider_tax']);
export const isMarketFee=r=>marketFeeTypes.has(r.ref_type);
const money=value=>BigInt(Math.round(value*100));
const isk=value=>Number(value)/100;
const validDate=value=>Number.isFinite(Date.parse(value));
const within=(date,bounds,now)=>validDate(date)&&(bounds.start===null||Date.parse(date)>=bounds.start)&&Date.parse(date)<Math.min(bounds.end??now+1,now+1);
export function marketFees(pilots,filters,now=Date.now()){
 const bounds=walletBounds(filters,now),seen=new Set(),rows=[];
 for(const pilot of pilots)for(const entry of pilot.data?.journal||[]){
  const key=pilot.id+':'+entry.id;if(seen.has(key)||!isMarketFee(entry)||!Number.isFinite(entry.amount)||!validDate(entry.date))continue;seen.add(key);
  rows.push({...entry,pilot_id:pilot.id,pilot:pilot.name,fee:-entry.amount,in_period:within(entry.date,bounds,now)});
 }
 return rows;
}
export function tradingAnalysis(pilots,characters,filters,now=Date.now()){
 const bounds=walletBounds(filters,now),end=Math.min(bounds.end??now+1,now+1),owned=new Set(characters.map(c=>Number(c.id))),fees=marketFees(pilots,filters,now),feeMap=new Map(),seen=new Set(),trades=[],books=new Map(),sales=[];
 for(const fee of fees)if(fee.context_id_type==='market_transaction_id'&&Number.isSafeInteger(fee.context_id)){
  const key=fee.pilot_id+':'+fee.context_id;feeMap.set(key,(feeMap.get(key)||0n)+money(fee.fee));
 }
 let invalid=0,internal=0;
 for(const pilot of pilots)for(const trade of pilot.data?.transactions||[]){
  if(filters.personal_only!==false&&trade.is_personal===false)continue;
  const key=pilot.id+':'+trade.transaction_id;if(seen.has(key))continue;seen.add(key);
  if(!validDate(trade.date)||!Number.isSafeInteger(trade.transaction_id)||!Number.isSafeInteger(trade.type_id)||!Number.isSafeInteger(trade.quantity)||trade.quantity<=0||!Number.isFinite(trade.unit_price)||trade.unit_price<0||!Number.isSafeInteger(Math.round(trade.unit_price*100))||typeof trade.is_buy!=='boolean'){invalid++;continue;}
  if(Date.parse(trade.date)>=end)continue;
  if(owned.has(Number(trade.client_id))){internal++;continue;}
  trades.push({...trade,pilot_id:pilot.id,pilot:pilot.name,fees:feeMap.get(key)||0n,key});
 }
 trades.sort((a,b)=>a.date.localeCompare(b.date)||a.transaction_id-b.transaction_id||a.pilot_id-b.pilot_id);
 const linked=new Set(trades.map(t=>t.key));
 for(const trade of trades){
  // Personal and corporation trades never share a cost basis, even with alt pooling enabled.
  const key=(filters.pool?'linked':trade.pilot_id)+':'+(trade.is_personal===false?'corp':'personal')+':'+trade.type_id;
  if(!books.has(key))books.set(key,{lots:[],head:0});const book=books.get(key);
  if(trade.is_buy){book.lots.push({...trade,left:trade.quantity,unit:money(trade.unit_price),feeLeft:trade.fees});continue;}
  let remaining=trade.quantity,cost=0n,buyFees=0n,matched=0;const matches=[];
  while(remaining>0&&book.head<book.lots.length){
   const lot=book.lots[book.head],take=Math.min(remaining,lot.left),fee=lot.feeLeft*BigInt(take)/BigInt(lot.left);
   cost+=lot.unit*BigInt(take);buyFees+=fee;matched+=take;remaining-=take;lot.left-=take;lot.feeLeft-=fee;
   matches.push({pilot:lot.pilot,transaction_id:lot.transaction_id,date:lot.date,quantity:take,unit_price:lot.unit_price,cost:isk(lot.unit*BigInt(take)),fees:isk(fee)});
   if(!lot.left)book.head++;
  }
  if(!within(trade.date,bounds,now))continue;
  const revenue=money(trade.unit_price)*BigInt(trade.quantity),matchedRevenue=money(trade.unit_price)*BigInt(matched),saleFees=trade.fees*BigInt(matched)/BigInt(trade.quantity),gross=matchedRevenue-cost;
  sales.push({...trade,fees:undefined,revenue:isk(revenue),matched_quantity:matched,unknown_quantity:remaining,cost:isk(cost),matched_revenue:isk(matchedRevenue),linked_fees:isk(buyFees+saleFees),gross:matched?isk(gross):null,net:matched?isk(gross-buyFees-saleFees):null,matches});
 }
 const query=String(filters.q||'').trim().toLocaleLowerCase(),match=r=>!query||[r.name,r.type_id,r.pilot].join(' ').toLocaleLowerCase().includes(query);
 const rows=sales.filter(r=>match(r)&&(filters.min==null||filters.min===''||r.revenue>=Number(filters.min))&&(filters.max==null||filters.max===''||r.revenue<=Number(filters.max)));
 const inventory=[];
 for(const book of books.values())for(const lot of book.lots.slice(book.head))if(match(lot))inventory.push({pilot_id:lot.pilot_id,pilot:lot.pilot,type_id:lot.type_id,name:lot.name,quantity:lot.left,date:lot.date,cost:isk(lot.unit*BigInt(lot.left)),linked_fees:isk(lot.feeLeft),age_days:Math.max(0,Math.floor((Math.min(end,now)-Date.parse(lot.date))/86400000))});
 const itemMap=new Map(),daily=new Map();let matchedQuantity=0,unknownQuantity=0,revenue=0,matchedRevenue=0,cost=0,linkedFees=0,gross=0;
 for(const row of rows){
  matchedQuantity+=row.matched_quantity;unknownQuantity+=row.unknown_quantity;revenue+=row.revenue;matchedRevenue+=row.matched_revenue;cost+=row.cost;linkedFees+=row.linked_fees;gross+=row.gross??0;
  const item=itemMap.get(row.type_id)||{type_id:row.type_id,name:row.name||'Type '+row.type_id,quantity:0,matched_quantity:0,unknown_quantity:0,revenue:0,cost:0,linked_fees:0,gross:0,net:0,trades:0};
  for(const field of ['quantity','matched_quantity','unknown_quantity','revenue','cost','linked_fees','gross','net'])item[field]+=row[field]??0;item.trades++;itemMap.set(row.type_id,item);
  const day=row.date.slice(0,10),d=daily.get(day)||{day,gross:0,linked_fees:0,net:0};d.gross+=row.gross??0;d.linked_fees+=row.linked_fees;d.net+=row.net??0;daily.set(day,d);
 }
 const feeRows=fees.filter(f=>f.in_period),unallocatedFees=feeRows.filter(f=>!linked.has(f.pilot_id+':'+f.context_id)||f.context_id_type!=='market_transaction_id').reduce((n,f)=>n+f.fee,0);
 const items=[...itemMap.values()].sort((a,b)=>Number(b.matched_quantity>0)-Number(a.matched_quantity>0)|| (filters.trade_sort==='name'?a.name.localeCompare(b.name):filters.trade_sort==='revenue'?b.revenue-a.revenue:b.net-a.net));
 return {rows:rows.sort((a,b)=>b.date.localeCompare(a.date)||b.transaction_id-a.transaction_id),items,inventory:inventory.sort((a,b)=>b.age_days-a.age_days||a.name.localeCompare(b.name)),fees:feeRows,unallocated_fees:unallocatedFees,recorded_fees:feeRows.reduce((n,f)=>n+f.fee,0),daily:[...daily.values()].sort((a,b)=>a.day.localeCompare(b.day)),totals:{revenue,matched_revenue:matchedRevenue,cost,linked_fees:linkedFees,gross:matchedQuantity?gross:null,net:matchedQuantity?gross-linkedFees:null,matched_quantity:matchedQuantity,unknown_quantity:unknownQuantity,inventory_cost:inventory.reduce((n,l)=>n+l.cost,0)},invalid,internal,pool:!!filters.pool};
}
function exportCSV(columns,rows){
 const quote=value=>'"'+String(typeof value==='string'&&/^\s*[=+@\-\t\r\n]/.test(value)?"'"+value:value??'').replaceAll('"','""')+'"';
 return '\uFEFF'+[columns,...rows].map(r=>r.map(quote).join(',')).join('\r\n');
}
export function tradingCSV(rows){return exportCSV(['Sale UTC','Pilot','Item','Type ID','Transaction ID','Units sold','Matched units','Unknown-cost units','Sales revenue ISK','Known FIFO purchase cost ISK','Matched gross profit ISK','Linked fees ISK','Matched profit after linked fees ISK'],rows.map(r=>[r.date,r.pilot,r.name,r.type_id,r.transaction_id,r.quantity,r.matched_quantity,r.unknown_quantity,r.revenue,r.cost,r.gross,r.linked_fees,r.net]));}
export function tradingItemsCSV(items){return exportCSV(['Item','Type ID','Units sold','Matched units','Unknown-cost units','Sales revenue ISK','Known FIFO purchase cost ISK','Matched gross profit ISK','Linked fees ISK','Matched profit after linked fees ISK'],items.map(r=>[r.name,r.type_id,r.quantity,r.matched_quantity,r.unknown_quantity,r.revenue,r.cost,r.matched_quantity?r.gross:null,r.linked_fees,r.matched_quantity?r.net:null]));}
export function tradingInventoryCSV(lots){return exportCSV(['Item','Type ID','Purchasing pilot','Remaining units','Purchase cost ISK','Linked purchase fees remaining ISK','Age days','Purchase UTC'],lots.map(l=>[l.name,l.type_id,l.pilot,l.quantity,l.cost,l.linked_fees,l.age_days,l.date]));}
