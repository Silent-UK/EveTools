import test from 'node:test';
import assert from 'node:assert/strict';
import {tradingAnalysis,tradingCSV,marketFees,tradingItemsCSV,tradingInventoryCSV} from '../public/wallet-trading-model.mjs';
import {walletPreferences,personalWalletRows} from '../public/personal-wallet-model.mjs';
import {personalWalletView} from '../public/personal-wallet-view.mjs';
const now=Date.parse('2026-12-06T12:00:00Z'),chars=[{id:1,name:'Main',isk:100},{id:2,name:'Alt',isk:200}],day=n=>new Date(now-n*86400000).toISOString();
const trade=(id,buy,quantity,unit_price,date=day(1),extra={})=>({transaction_id:id,is_buy:buy,quantity,unit_price,type_id:12005,name:'Ishtar',client_id:99,is_personal:true,date,...extra});
const pilot=(transactions,journal=[],id=1)=>({id,name:id===1?'Main':'Alt',updated:now,data:{transactions,journal}});
const f=extra=>walletPreferences({mode:'trading',days:'30',...extra});
const analyse=(rows,extra={})=>tradingAnalysis(rows,chars,f(extra),now);
test('FIFO reproduces two Ishtar batches: 500m then 250m, 750m gross',()=>{
 const a=analyse([pilot([trade(1,true,50,100e6,day(4)),trade(2,true,50,105e6,day(3)),trade(3,false,50,110e6,day(2)),trade(4,false,50,110e6)])]);
 assert.equal(a.totals.gross,750e6);assert.equal(a.rows.find(r=>r.transaction_id===3).gross,500e6);assert.equal(a.rows.find(r=>r.transaction_id===4).gross,250e6);assert.equal(a.inventory.length,0);
});
test('period filters apply to sales, not older purchase history; later buys never cover earlier sells',()=>{
 const a=analyse([pilot([trade(1,true,10,100,day(60)),trade(2,false,4,150,day(20)),trade(3,true,10,999,day(1))])]);assert.equal(a.totals.gross,200);assert.equal(a.inventory.reduce((n,l)=>n+l.quantity,0),16);
 const b=analyse([pilot([trade(1,false,10,150,day(3)),trade(2,true,10,100,day(1))])]);assert.equal(b.totals.gross,null);assert.equal(b.totals.unknown_quantity,10);assert.equal(b.inventory[0].quantity,10);
});
test('partial fills consume multiple lots and report unmatched sale units without zero-cost profit',()=>{
 const a=analyse([pilot([trade(1,true,3,10,day(4)),trade(2,true,2,20,day(3)),trade(3,false,8,30)])]);assert.equal(a.totals.gross,80);assert.equal(a.totals.cost,70);assert.equal(a.totals.unknown_quantity,3);assert.equal(a.totals.matched_revenue,150);assert.equal(a.items[0].quantity,8);assert.equal(a.rows[0].matches.length,2);
});
test('exact linked fees are allocated proportionally to filled units; unlinked broker fees stay separate',()=>{
 const journal=[{id:1,ref_type:'brokers_fee',amount:-10,date:day(4),context_id_type:'market_transaction_id',context_id:1},{id:2,ref_type:'transaction_tax',amount:-3,date:day(1),context_id_type:'market_transaction_id',context_id:2},{id:3,ref_type:'brokers_fee',amount:-77,date:day(1),context_id_type:'market_order_id',context_id:2}];
 const a=analyse([pilot([trade(1,true,10,100,day(4)),trade(2,false,3,110)],journal)]);assert.equal(a.totals.gross,30);assert.equal(a.totals.linked_fees,6);assert.equal(a.totals.net,24);assert.equal(a.unallocated_fees,77);assert.equal(a.inventory[0].linked_fees,7);
});
test('all allocated purchase-fee cents are retained across partial sales',()=>{
 const a=analyse([pilot([trade(1,true,3,1,day(4)),trade(2,false,1,2,day(3)),trade(3,false,1,2,day(2)),trade(4,false,1,2)],[{id:1,ref_type:'brokers_fee',amount:-.01,date:day(4),context_id_type:'market_transaction_id',context_id:1}])]);assert.equal(a.totals.linked_fees,.01);assert.equal(a.totals.net,2.99);
});
test('pilot cost books stay separate by default and pooling is explicit',()=>{
 const data=[pilot([trade(1,true,10,100,day(3))]),pilot([trade(2,false,10,120)],[],2)];
 assert.equal(analyse(data).totals.unknown_quantity,10);assert.equal(analyse(data,{pool:true}).totals.gross,200);assert.equal(analyse(data,{pool:true}).rows[0].pilot_id,2);
});
test('personal and corporation inventories never mix, including pooled mode',()=>{
 const a=analyse([pilot([trade(1,true,10,100,day(3),{is_personal:false}),trade(2,false,10,120)])],{pool:true,personal_only:false});assert.equal(a.totals.unknown_quantity,10);assert.equal(a.inventory[0].quantity,10);
});
test('deduplication, linked-character market trades, invalid values and future records do not inflate profit',()=>{
 const buy=trade(1,true,10,100,day(3)),sell=trade(2,false,10,120);
 const a=analyse([pilot([buy,buy,sell,sell,trade(3,false,2,999,day(-1)),trade(4,false,-1,999),trade(5,false,3,999,day(1),{client_id:2})])]);assert.equal(a.totals.gross,200);assert.equal(a.rows.length,1);assert.equal(a.invalid,1);assert.equal(a.internal,1);
});
test('custom report end controls FIFO stock snapshot; unknown amounts remain unknown',()=>{
 const a=analyse([pilot([trade(1,true,10,100,day(5)),trade(2,false,4,120,day(3)),trade(3,true,100,1,day(1))])],{days:'custom',from:day(4).slice(0,10),to:day(2).slice(0,10)});assert.equal(a.totals.gross,80);assert.equal(a.inventory[0].quantity,6);assert.equal(a.inventory.length,1);
 assert.equal(analyse([pilot([trade(1,false,1,100)])]).totals.net,null);
});
test('search and value filters only affect reported sales, not FIFO consumption',()=>{
 const a=analyse([pilot([trade(1,true,10,100,day(50)),trade(2,false,5,90,day(10)),trade(3,false,5,120)])],{min:'500'});assert.equal(a.rows.length,1);assert.equal(a.totals.gross,100);
});
test('preferences remember pooling and sort, eliminate redundant trade direction, and support fee/category presets',()=>{
 const prefs=f({direction:'in',pool:true,trade_sort:'revenue'});assert.equal(prefs.direction,'');assert.equal(prefs.pool,true);assert.equal(prefs.trade_sort,'revenue');
 const p=pilot([],[{id:1,ref_type:'brokers_fee',date:day(1),amount:-10},{id:2,ref_type:'market_escrow',date:day(1),amount:-100}]);assert.equal(personalWalletRows([p],chars,walletPreferences({fees_only:true}),now).length,1);
 assert.equal(marketFees([p],walletPreferences(),now).length,1);
 const categories=pilot([trade(1,true,1,1,day(1),{item_category_id:6}),trade(2,true,1,1,day(1),{item_category_id:7})]);assert.equal(personalWalletRows([categories],chars,walletPreferences({mode:'transactions',item_category:'6'}),now).length,1);
});
test('rendering escapes input and separates gross profit, linked fees, unknown costs and stock estimates',()=>{
 const p=pilot([trade(1,false,2,100,day(1),{name:'<script>x</script>'})]);const html=personalWalletView([p],chars,f(),0,chars,now);assert(!html.includes('<script>'));assert(html.includes('&lt;script&gt;'));assert.match(html,/Unknown-cost sold units|Unknown costs never default to zero/);assert.match(html,/not your actual hangars/);assert.match(html,/not guessed against items/);
 const transactions=personalWalletView([p],chars,walletPreferences({mode:'transactions'}),0,chars,now);assert(!transactions.includes('<label>Direction'));assert.match(transactions,/Sales revenue/);assert.match(transactions,/Purchase spend/);assert.match(transactions,/Trade cash flow/);
});
test('FIFO CSV neutralises formulas and includes unknown-cost coverage',()=>{
 const a=analyse([pilot([trade(1,false,1,100,day(1),{name:'=unsafe'})])]);const csv=tradingCSV(a.rows);assert(csv.startsWith('\uFEFF'));assert(csv.includes("'=unsafe"));assert(csv.includes('Unknown-cost units'));assert(csv.includes('""'));assert(tradingItemsCSV(a.items).includes("'=unsafe"));assert(tradingInventoryCSV([{name:'=unsafe',quantity:1}]).includes("'=unsafe"));
});
test('large FIFO histories retain lot accounting without per-sale scanning of past exhausted lots',()=>{
 const trades=[];for(let i=0;i<2000;i++){trades.push(trade(i*2+1,true,1,1,day(2)));trades.push(trade(i*2+2,false,1,2,day(1)));}const a=analyse([pilot(trades)]);assert.equal(a.totals.gross,2000);assert.equal(a.inventory.length,0);
});
