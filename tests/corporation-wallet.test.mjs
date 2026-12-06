import test from 'node:test';
import assert from 'node:assert/strict';
import {corporationWalletData,corporationWalletPreferences,corporationWalletView,corporationWalletCSV,corporationWalletController} from '../public/corporation-wallet.mjs';
import {personalWalletRows,walletAnalysis} from '../public/personal-wallet-model.mjs';
import {tradingAnalysis} from '../public/wallet-trading-model.mjs';
const now=Date.parse('2026-12-06T12:00:00Z'),corp=98000001,date=n=>new Date(now-n*86400000).toISOString();
const trade=(id,buy,qty,price,day)=>({transaction_id:id,is_buy:buy,quantity:qty,unit_price:price,date:date(day),name:'Ishtar',type_id:12005,client_id:99,character_id:777});
const data=()=>({corporation_id:corp,updated:now,names:{[corp]:'Test corporation',99:'Trader',777:'Trading Pilot'},rows:[{division:1,name:'Purchases',balance:100,journal:[{id:1,ref_type:'corporation_payment',first_party_id:corp,second_party_id:99,amount:-10,date:date(1)},{id:2,ref_type:'bounty_prizes',amount:20,date:date(1)}],transactions:[trade(1,true,50,100e6,4)]},{division:2,name:'Sales',balance:200,journal:[{id:3,ref_type:'transaction_tax',amount:-5,date:date(1),context_id_type:'market_transaction_id',context_id:2}],transactions:[trade(2,false,50,110e6,1)]}]});
test('corporation adapters isolate selected divisions and retain true corporation party IDs',()=>{
 const d=data(),a=corporationWalletData(d,'1');assert.equal(a.pilots.length,1);assert.equal(a.balanceCharacters[0].isk,100);assert.equal(a.pilots[0].data.transactions[0].is_personal,false);
 const rows=personalWalletRows(a.pilots,a.characters,corporationWalletPreferences({mode:'transactions'}),now);assert.equal(rows[0].from_id,corp);assert.equal(rows[0].from,'Test corporation');assert.equal(rows[0].to_id,99);
 assert.equal(corporationWalletData(d,'7').pilots.length,0);assert.equal(corporationWalletPreferences({division:'999',personal_only:true}).division,'');assert.equal(corporationWalletPreferences({personal_only:true}).personal_only,false);
});
test('corporation FIFO is per division unless explicitly pooled and attributes sales and fees to the right division',()=>{
 const a=corporationWalletData(data()),f=corporationWalletPreferences({mode:'trading'});assert.equal(tradingAnalysis(a.pilots,a.characters,f,now).totals.unknown_quantity,50);
 const pooled=tradingAnalysis(a.pilots,a.characters,{...f,pool:true},now);assert.equal(pooled.totals.gross,500e6);assert.equal(pooled.totals.linked_fees,5);assert.equal(pooled.rows[0].pilot,'Sales');
 const single=corporationWalletData(data(),'2');assert.equal(tradingAnalysis(single.pilots,single.characters,{...f,pool:true},now).totals.unknown_quantity,50);
});
test('transfer/payment and operating presets classify journal entries without claiming internal transfers',()=>{
 const a=corporationWalletData(data());const prefs=corporationWalletPreferences({corp_flows:'transfers'});assert.equal(walletAnalysis(a.pilots,a.characters,prefs,now).rows.length,1);assert.equal(walletAnalysis(a.pilots,a.characters,{...prefs,corp_flows:'operating'},now).rows.length,2);
});
test('corporation rendering uses division labels, no personal controls, and escapes names',()=>{
 const d=data();d.rows[0].name='<script>bad</script>';for(const mode of ['journal','transactions','trading']){const html=corporationWalletView(d,corporationWalletPreferences({mode}),0,[],now);assert(!html.includes('<script>'));assert(html.includes('&lt;script&gt;'));assert(html.includes('corp-wallet-filter'));assert(!html.includes('name="personal_only"'));assert(!html.includes('name="exclude_own"'));assert(!html.includes('Character comparison'));assert(!html.includes('<th>Pilot</th>'));assert(html.includes('data-corp-wallet-action'));assert.match(html,/do not prove an internal division transfer/);}
 const html=corporationWalletView(d,corporationWalletPreferences(),0,[],now);assert(!html.includes('<small>Own transfers</small>'));assert(html.includes('data-wallet-height'));
});
test('corporation CSV exports use division labels and real corporation parties',()=>{
 const csv=corporationWalletCSV(data(),corporationWalletPreferences({mode:'transactions'}),'export',now);assert(csv.includes('Division ID'));assert(!csv.split('\r\n')[0].includes('Pilot'));assert(csv.includes('"98000001"'));assert(!csv.includes('"-1"'));
 const fifo=corporationWalletCSV(data(),corporationWalletPreferences({mode:'trading',pool:true}),'export-items',now);assert(fifo.includes('500000000'));assert(fifo.includes('Unknown-cost units'));
});
test('corporation controller persists presets, division changes, and pooled FIFO without touching personal preferences',async t=>{
 const old={document:globalThis.document,localStorage:globalThis.localStorage,FormData:globalThis.FormData},events=new Map(),saved=new Map();globalThis.document={addEventListener:(type,fn)=>events.set(type,fn)};globalThis.localStorage={getItem:k=>saved.get(k)||null,setItem:(k,v)=>saved.set(k,v)};globalThis.FormData=class{constructor(form){return new Map(Object.entries(form.fields));}};
 t.after(()=>Object.assign(globalThis,old));let html='',errors=[];const ctx={page:'corp-wallet',me:{main_id:123,installation:{corporationId:corp}}};let controller;const refresh=async()=>{html=controller.render(data());};controller=corporationWalletController({context:()=>ctx,refresh,toast:e=>errors.push(e)});html=controller.render(data());
 const click=async dataset=>{const b={dataset,closest:()=>true};await events.get('click')({target:{closest:()=>b}});};
 await click({corpWalletMode:'trading'});assert(html.includes('Trading profit · FIFO'));
 await events.get('submit')({target:{id:'corp-wallet-filter',fields:{mode:'trading',days:'30',pool:'on',min:'',max:'',q:''}},preventDefault(){}});assert(html.includes('500,000,000.00'));assert(html.includes('Pool selected wallet divisions'));assert.equal(errors.length,0);
 await click({corpWalletSelectDivision:'2'});assert(html.includes('2" selected'));assert(html.includes('Unknown-cost sold units'));
 assert([...saved.keys()].every(key=>key.startsWith('tools-corporation-wallet:')));
 ctx.page='wallet';const before=saved.size;await click({corpWalletMode:'journal'});assert.equal(saved.size,before);
});
