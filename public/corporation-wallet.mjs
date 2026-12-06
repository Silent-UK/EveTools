import {walletPreferences,validateWalletFilters,walletAnalysis,walletCSV} from './personal-wallet-model.mjs';
import {personalWalletView} from './personal-wallet-view.mjs';
import {tradingAnalysis,tradingCSV,tradingItemsCSV,tradingInventoryCSV} from './wallet-trading-model.mjs';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const isk=n=>Number.isFinite(n)?n.toLocaleString('en-GB',{minimumFractionDigits:2,maximumFractionDigits:2}):'Unavailable';
export function corporationWalletPreferences(raw={}){
 const filters=walletPreferences({...raw,exclude_own:false,personal_only:false});
 return {...filters,division:/^[1-7]$/.test(String(raw.division||''))?String(raw.division):'',exclude_own:false,personal_only:false};
}
export function corporationWalletData(data,division=''){
 const divisions=(data.rows||[]).filter(r=>Number.isSafeInteger(r.division)&&r.division>=1&&r.division<=7),selected=division?divisions.filter(d=>String(d.division)===String(division)):divisions,owner=Number(data.corporation_id)||null;
 const pilots=selected.map(d=>({id:-d.division,owner_id:owner,name:d.name||'Wallet '+d.division,updated:data.updated||null,error:data.error||null,data:{started_at:data.started_at,names:{...(owner?{[owner]:data.corporation_name||data.names?.[owner]||'Corporation'}:{}),...(data.names||{})},locations:data.locations||{},journal:d.journal||[],transactions:(d.transactions||[]).map(t=>({...t,is_personal:false,trader:data.names?.[t.character_id]||null}))}}));
 const balanceCharacters=selected.map(d=>({id:-d.division,name:d.name||'Wallet '+d.division,isk:d.balance})),characters=[...balanceCharacters,...(owner?[{id:owner,name:data.names?.[owner]||'Corporation'}]:[])];
 return {divisions,pilots,characters,balanceCharacters};
}
export function corporationWalletView(data,filters,offset=0,presets=[],now=Date.now()){
 const adapted=corporationWalletData(data,filters.division),{divisions,pilots,characters,balanceCharacters}=adapted;
 const top=`<section class="panel compact wallet-preset-bar"><div class="toolbar"><label>Division<select data-corp-wallet-division><option value="">All divisions</option>${divisions.map(d=>`<option value="${d.division}" ${String(d.division)===filters.division?'selected':''}>${esc(d.name||'Wallet '+d.division)}</option>`).join('')}</select></label>${[['journal','Journal'],['transactions','Transactions'],['trading','Trading profit · FIFO']].map(([id,name])=>`<button data-corp-wallet-mode="${id}" aria-pressed="${filters.mode===id}">${name}</button>`).join('')}<button data-corp-wallet-preset="fees">Fees</button><button data-corp-wallet-preset="transfers">Transfers / payments</button><button data-corp-wallet-preset="operating">Operating cash flow</button><button data-corp-wallet-action="save-preset">Save current filters</button>${presets.map((p,i)=>`<span class="wallet-saved-preset"><button data-corp-wallet-saved="${i}">${esc(p.name)}</button><button data-corp-wallet-remove="${i}" aria-label="Delete saved preset ${esc(p.name)}">×</button></span>`).join('')}</div></section>`;
 const balances=`<details class="panel compact"><summary>Wallet divisions · ${divisions.length} · ${divisions.length?isk(divisions.reduce((sum,d)=>sum+(Number.isFinite(d.balance)?d.balance:0),0)):'Unavailable'} ISK</summary><div class="wallet-scroll"><table><thead><tr><th>Division</th><th>Current balance · ISK</th></tr></thead><tbody>${divisions.map(d=>`<tr><td><button class="wallet-drilldown" data-corp-wallet-select-division="${d.division}">${esc(d.name||'Wallet '+d.division)}</button></td><td class="wallet-number">${isk(d.balance)}</td></tr>`).join('')}</tbody></table></div></details>`;
 const body=personalWalletView(pilots,characters,filters,offset,balanceCharacters,now,{corporation:true}).replace('id="wallet-filter"','id="corp-wallet-filter"').replace(/\bdata-wallet-(?!height\b)([a-z-]+)=/g,'data-corp-wallet-$1=');
 const scope=filters.corp_flows?` · ${filters.corp_flows==='transfers'?'Transfer/payment categories only':'Transfer/payment categories excluded'}`:'';
 return `<section class="corp-wallet-analytics">${top}<p class="muted">Corporation-owned records only. Selected divisions: ${esc(filters.division||'all')}${scope}. Transfer/payment categories do not prove an internal division transfer. Trading profit is separate from wallet cash flow.</p>${balances}${body}</section>`;
}
export function corporationWalletCSV(data,filters,kind='export',now=Date.now()){
 const {pilots,characters}=corporationWalletData(data,filters.division),a=filters.mode==='trading'?tradingAnalysis(pilots,characters,filters,now):null;
 const value=a?(kind==='export-items'?tradingItemsCSV(a.items):kind==='export-inventory'?tradingInventoryCSV(a.inventory):tradingCSV(a.rows)):walletCSV(walletAnalysis(pilots,characters,filters,now).rows.map(r=>({...r,pilot_id:Math.abs(r.pilot_id)})),filters);
 const end=value.indexOf('\r\n');if(end<0)return value;
 return value.slice(0,end).replaceAll('Pilot','Division').replaceAll('pilot','division')+value.slice(end);
}
export function corporationWalletController({context,refresh,toast}){
 let scope='',filters=corporationWalletPreferences(),presets=[],offset=0,current=null;
 const store=()=>{try{localStorage.setItem(scope,JSON.stringify({filters,presets}));}catch{toast('Could not save wallet preferences in this browser.');}};
 function load(data){const {me}=context(),key='tools-corporation-wallet:'+me.main_id+':'+(me.inspect?.main_id||'self')+':'+(data.corporation_id||me.installation?.corporationId||'corporation');if(key===scope)return;scope=key;offset=0;filters=corporationWalletPreferences();presets=[];
  try{const raw=JSON.parse(localStorage.getItem(scope)||'null');if(raw){filters=corporationWalletPreferences(raw.filters||raw);validateWalletFilters(filters);presets=Array.isArray(raw.presets)?raw.presets.filter(p=>p&&typeof p.name==='string'&&p.name.length<=60).slice(0,12).map(p=>({name:p.name,filters:corporationWalletPreferences(p.filters)})):[];}}catch{filters=corporationWalletPreferences();presets=[];}
 }
 const active=()=>current&&context().page==='corp-wallet';
 document.addEventListener('submit',async e=>{if(e.target.id!=='corp-wallet-filter'||!active())return;e.preventDefault();try{const form=new FormData(e.target),next={...filters,...Object.fromEntries(form)},changed=next.mode!==filters.mode;if(changed){next.type='';next.direction='';next.fees_only=false;next.item_category='';next.corp_flows='';}next.pool=next.mode==='trading'?form.has('pool'):filters.pool;validateWalletFilters(next);filters=corporationWalletPreferences(next);offset=0;store();await refresh();}catch(error){toast(error.message);}});
 document.addEventListener('change',async e=>{if(!active())return;if(e.target.hasAttribute?.('data-corp-wallet-division')){filters=corporationWalletPreferences({...filters,division:e.target.value});offset=0;store();await refresh();return;}if(e.target.form?.id==='corp-wallet-filter'&&e.target.name==='days'){const custom=e.target.value==='custom';e.target.form.querySelectorAll('[data-wallet-custom]').forEach(label=>{label.hidden=!custom;label.querySelector('input').disabled=!custom;label.querySelector('input').required=custom;});}});
 document.addEventListener('click',async e=>{if(!active())return;const b=e.target.closest('[data-corp-wallet-action],[data-corp-wallet-offset],[data-corp-wallet-mode],[data-corp-wallet-preset],[data-corp-wallet-saved],[data-corp-wallet-remove],[data-corp-wallet-category],[data-corp-wallet-item],[data-corp-wallet-trade-item],[data-corp-wallet-select-pilot],[data-corp-wallet-select-division],[data-corp-wallet-day],[data-corp-wallet-item-category]');if(!b?.closest('.corp-wallet-analytics'))return;
  try{const d=b.dataset,action=d.corpWalletAction;
   if(action?.startsWith('export')){const value=corporationWalletCSV(current,filters,action),url=URL.createObjectURL(new Blob([value],{type:'text/csv;charset=utf-8'})),link=document.createElement('a');link.href=url;link.download='corporation-wallet-'+(filters.division||'all')+'-'+filters.mode+'-'+action+'.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);return;}
   if(action==='clear')filters=corporationWalletPreferences({mode:filters.mode,division:filters.division});
   if(action==='save-preset'){const name=prompt('Name for these corporation wallet filters:')?.trim().slice(0,60);if(!name)return;presets=presets.filter(p=>p.name!==name);presets.push({name,filters:{...filters}});presets=presets.slice(-12);}
   if(d.corpWalletMode)filters=corporationWalletPreferences({...filters,mode:d.corpWalletMode,type:'',direction:'',fees_only:false,item_category:'',corp_flows:''});
   if(d.corpWalletPreset)filters=corporationWalletPreferences({...filters,mode:'journal',type:'',q:'',direction:'',min:'',max:'',item_category:'',fees_only:d.corpWalletPreset==='fees',corp_flows:d.corpWalletPreset==='fees'?'':d.corpWalletPreset});
   if(d.corpWalletSaved!==undefined){const saved=presets[Number(d.corpWalletSaved)];if(!saved)return;validateWalletFilters(saved.filters);filters=corporationWalletPreferences(saved.filters);}
   if(d.corpWalletRemove!==undefined)presets.splice(Number(d.corpWalletRemove),1);
   if(d.corpWalletCategory!==undefined)filters=corporationWalletPreferences({...filters,mode:d.corpWalletCategoryMode||'journal',type:d.corpWalletCategory,q:'',direction:'',fees_only:false,corp_flows:''});
   if(d.corpWalletItem!==undefined)filters=corporationWalletPreferences({...filters,mode:'transactions',type:'buy',q:d.corpWalletItem,direction:'',fees_only:false,item_category:'',corp_flows:''});
   if(d.corpWalletTradeItem!==undefined)filters=corporationWalletPreferences({...filters,mode:'trading',q:d.corpWalletTradeItem});
   if(d.corpWalletSelectPilot)filters=corporationWalletPreferences({...filters,division:String(Math.abs(Number(d.corpWalletSelectPilot)))});
   if(d.corpWalletSelectDivision)filters=corporationWalletPreferences({...filters,division:d.corpWalletSelectDivision});
   if(d.corpWalletDay)filters=corporationWalletPreferences({...filters,days:'custom',from:d.corpWalletDay,to:d.corpWalletDay});
   if(d.corpWalletItemCategory)filters=corporationWalletPreferences({...filters,mode:'transactions',type:'buy',q:'',direction:'',fees_only:false,item_category:d.corpWalletItemCategory,corp_flows:''});
   offset=d.corpWalletOffset!==undefined?Math.max(0,Number(d.corpWalletOffset)||0):0;store();await refresh();
  }catch(error){toast(error.message);}
 });
 return {render:data=>{const me=context().me,value={...data,corporation_id:data.corporation_id||me.installation?.corporationId,corporation_name:data.corporation_name||me.installation?.corporationName};load(value);current=value;return corporationWalletView(value,filters,offset,presets);}};
}
