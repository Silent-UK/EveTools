import test from 'node:test';
import assert from 'node:assert/strict';
import {collectWalletHistory} from '../lib/wallet-history.mjs';
import {walletRows,walletView} from '../public/wallet-view.mjs';
const c={id:1,scopes:'["esi-wallet.read_character_wallet.v1"]'},cat={type:()=>({name:'Ore'})};
const trade={transaction_id:5,date:'2026-10-29T12:00:00Z',quantity:10,unit_price:3,is_buy:true,type_id:34,client_id:99};
test('wallet follows journal pages and transaction cursors, retains history and deduplicates',async()=>{
 const eve={request:async path=>path.includes('journal')?{pages:2,data:[{id:path.endsWith('=1')?1:2,date:trade.date,amount:20}]}:path.includes('from_id')?{data:[]}:path.includes('transactions')?{data:[trade]}:{data:[{id:99,name:'Trader'}]}};
 const previous={journal:[{id:1,date:trade.date,amount:1},{id:3,date:'2026-01-01',amount:2}],transactions:[trade],names:{},started_at:1};
 const result=await collectWalletHistory(c,eve,cat,previous);assert.equal(result.journal.length,3);assert.equal(result.journal.find(r=>r.id===1).amount,20);assert.equal(result.transactions.length,1);assert.equal(result.names[99],'Trader');assert.equal(result.started_at,1);
});
test('wallet rejects incomplete pages and a repeating transaction cursor',async()=>{
 await assert.rejects(collectWalletHistory(c,{request:async()=>({pages:0,data:[]})},cat),/journal/);
 await assert.rejects(collectWalletHistory(c,{request:async p=>p.includes('journal')?{pages:1,data:[]}:{data:[trade,{...trade,transaction_id:6}]}},cat),/transaction/);
 await assert.rejects(collectWalletHistory({...c,scopes:'[]'}, {},cat),/Reconnect/);
});
test('wallet views keep journal and market totals separate, filter and escape text',()=>{
 const pilots=[{id:1,name:'<Pilot>',data:{names:{99:'<Trader>'},journal:[{id:1,date:trade.date,amount:20,description:'Gift'}],transactions:[{...trade,name:'<Ore>'}]}}];
 const filters={mode:'transactions',days:'all',q:'',direction:''};assert.equal(walletRows(pilots,filters)[0].amount,-30);assert.equal(walletRows(pilots,{...filters,mode:'journal'})[0].amount,20);assert.equal(walletRows(pilots,{...filters,direction:'in'}).length,0);
 const html=walletView(pilots,filters);assert(html.includes('&lt;Ore&gt;'));assert(!html.includes('<Trader>'));assert(html.includes('-30.00'));
});

test('wallet accepts inclusive cursor overlap and stops at the final boundary',async()=>{
 const calls=[];const eve={request:async path=>{calls.push(path);if(path.includes('journal'))return {pages:1,data:[]};if(path.includes('from_id=4'))return {data:[{...trade,transaction_id:4}]};if(path.includes('from_id=5'))return {data:[trade,{...trade,transaction_id:4}]};if(path.includes('transactions'))return {data:[trade]};return {data:[]};}};
 const result=await collectWalletHistory(c,eve,cat);assert.deepEqual(result.transactions.map(r=>r.transaction_id),[5,4]);assert.equal(calls.filter(p=>p.includes('transactions')).length,3);
});


test('wallet journal deduplicates overlapping pages without dropping unique entries',async()=>{
 const eve={request:async path=>path.includes('journal')?{pages:2,data:path.endsWith('=1')?[{id:3,date:trade.date,amount:30},{id:2,date:trade.date,amount:20}]:[{id:2,date:trade.date,amount:20},{id:1,date:trade.date,amount:10}]}:{data:[]}};
 const result=await collectWalletHistory(c,eve,cat);assert.deepEqual(result.journal.map(r=>r.id),[3,2,1]);
});

test('sync diagnostics explain wallet and ESI failures without exposing arbitrary error contents',async()=>{
 const {syncFailureMessage}=await import('../lib/sync.mjs');
 assert.match(syncFailureMessage(Error('Incomplete wallet journal')),/pagination/);
 assert.match(syncFailureMessage({status:502,message:'private response'}),/HTTP 502/);
 assert.match(syncFailureMessage({name:'TimeoutError'}),/timed out/);
 assert.equal(syncFailureMessage(Error('secret token')), 'Refresh failed; previous data retained. Next sync will retry.');
});


test('wallet accepts duplicate transactions within an ESI page and retains unique trades once',async()=>{
 const calls=[];
 const eve={request:async path=>{
  calls.push(path);
  if(path.includes('journal'))return {pages:1,data:[{id:1,date:trade.date,amount:20}]};
  if(path.includes('from_id=4'))return {data:[{...trade,transaction_id:4}]};
  if(path.includes('transactions'))return {data:[trade,trade,{...trade,transaction_id:4}]};
  return {data:[]};
 }};
 const previous={transactions:[{...trade,transaction_id:3}],journal:[],names:{}};
 const result=await collectWalletHistory(c,eve,cat,previous);
 assert.deepEqual(result.transactions.map(r=>r.transaction_id),[5,4,3]);assert.equal(result.journal.length,1);
 assert.equal(calls.filter(p=>p.includes('transactions')).length,2);
});

test('duplicate wallet IDs do not bypass malformed data validation',async()=>{
 const eve={request:async path=>path.includes('journal')?{pages:1,data:[]}:{data:[trade,{...trade,quantity:-1}]}};
 await assert.rejects(collectWalletHistory(c,eve,cat),/Invalid wallet transaction/);
});

test('wallet enriches transaction locations and item categories with bounded, retryable lookups',async()=>{
 const calls=[];let fail=false;const eve={request:async(path)=>{calls.push(path);if(path.includes('journal'))return {pages:1,data:[]};if(path.includes('from_id'))return {data:[]};if(path.includes('transactions'))return {data:[{...trade,location_id:60003760}]};if(path.includes('/universe/stations/')){if(fail)throw Error('503');return {data:{name:'Jita IV - Moon 4',system_id:30000142}};}return {data:[{id:99,name:'Trader'}]};}};
 const result=await collectWalletHistory(c,eve,{type:()=>({name:'Ore',category_id:25})});assert.equal(result.locations[60003760].name,'Jita IV - Moon 4');assert.equal(result.transactions[0].item_category_id,25);
 calls.length=0;await collectWalletHistory(c,eve,cat,result);assert(!calls.some(path=>path.includes('/universe/stations/')));
 fail=true;const noLocation=await collectWalletHistory(c,eve,cat);assert.equal(noLocation.transactions.length,1);assert.equal(noLocation.locations[60003760],undefined);assert(noLocation.location_checks[60003760]);
});
