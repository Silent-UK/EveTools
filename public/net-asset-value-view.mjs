// Wealth page: Net Asset Value from /api/net-asset-value. Charts are CSP-safe SVG (no inline styles).
export const NAV_PARTS=[['wallets','Wallets'],['assets','Items'],['ships_fitted','Ships and fits'],['sell_orders','On sale'],['buy_escrow','Buy-order escrow'],['contracts','In contracts'],['in_production','In production']];
const COVERAGE=[['assets','Assets'],['wallet','Wallet'],['market','Market orders'],['contracts','Contracts'],['industry','Industry jobs'],['clones','Clones']];
// Same compact format as the Corporation Overview (corp-workspace.mjs).
export const compactIsk=value=>Number.isFinite(value)?value.toLocaleString('en-GB',{notation:'compact',maximumFractionDigits:2})+' ISK':'Unavailable';
const pct=v=>Number.isFinite(v)?(v*100).toFixed(1)+'%':'';
const plain=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export function breakdownBar(parts,esc=plain){
 const rows=NAV_PARTS.map(([k,label])=>[k,label,Number(parts?.[k])||0]).filter(r=>r[2]>0),total=rows.reduce((n,r)=>n+r[2],0);
 if(!total)return '';
 // Every non-zero part keeps a visible sliver (at least 0.8%) so one dominant part does not hide the rest; titles and legend carry exact values.
 const min=8,widths=rows.map(r=>Math.max(min,r[2]/total*1000)),scale=1000/widths.reduce((n,w)=>n+w,0);
 let x=0;
 const rects=rows.map(([k,label,v],i)=>{const w=widths[i]*scale,r=`<rect class="wealth-part-${k}" x="${x.toFixed(2)}" y="0" width="${Math.max(0,w-(i<rows.length-1?3:0)).toFixed(2)}" height="8"><title>${esc(label)} ${esc(compactIsk(v))} · ${pct(v/total)}</title></rect>`;x+=w;return r;}).join('');
 return `<svg class="wealth-bar" viewBox="0 0 1000 8" preserveAspectRatio="none" role="img" aria-label="Net asset value by component">${rects}</svg>
 <ul class="wealth-legend">${rows.map(([k,label,v])=>`<li><i class="wealth-swatch wealth-part-${k}" aria-hidden="true"></i>${esc(label)} <b>${esc(compactIsk(v))}</b> <small>${pct(v/total)}</small></li>`).join('')}</ul>`;
}

// Round axis steps (1, 2, 2.5, 5 × 10^n) so labels read 950bn, 1tn, 1.05tn rather than 985.02bn.
function niceTicks(lo,hi,count=5){
 const raw=(hi-lo||Math.abs(hi)||1)/(count-1),mag=10**Math.floor(Math.log10(raw)),step=[1,2,2.5,5,10].map(m=>m*mag).find(v=>v>=raw);
 const start=Math.floor(lo/step)*step,end=Math.ceil(hi/step)*step,ticks=[];
 for(let v=start;v<=end+step/2;v+=step)ticks.push(Number(v.toPrecision(12)));
 return ticks;
}
const axisIsk=v=>v===0?'0':compactIsk(v).replace(' ISK','');
const dayLabel=t=>new Date(t).toLocaleDateString('en-GB',{day:'numeric',month:'short',timeZone:'UTC'});

// History chart. mode 'total' zooms to the range of the total; 'parts' stacks each component from zero.
// Points carry `at` (hourly) and `date`; x is proportional to time so gaps in history stay visible.
// width is the drawing width in CSS pixels, so text and strokes keep the app's sizes at full panel width.
export function historyChart(history,esc=plain,mode='total',width=900){
 if(!history||history.length<2)return '<p class="muted">The first history point is saved with this valuation. The graph appears from the next hourly valuation.</p>';
 const W=Math.max(320,Math.round(width)),H=240,left=56,right=12,top=10,bottom=26,plotH=H-top-bottom,times=history.map(h=>Date.parse(h.at||h.date+'T12:00:00Z')),t0=times[0],t1=times.at(-1),tspan=t1-t0||1;
 const x=t=>left+(t-t0)/tspan*(W-left-right);
 const parts=NAV_PARTS.map(([k])=>k),stacked=history.map(h=>{let run=0;return parts.map(k=>run+=Math.max(0,Number(h.parts?.[k])||0));});
 const ys=history.map(h=>h.total),ticks=mode==='parts'?niceTicks(0,Math.max(...ys,...stacked.map(r=>r.at(-1)))):niceTicks(Math.min(...ys),Math.max(...ys));
 const lo=ticks[0],hi=ticks.at(-1),span=hi-lo||1;
 const y=v=>top+plotH*(1-(v-lo)/span),line=vals=>vals.map((v,i)=>(i?'L':'M')+x(times[i]).toFixed(1)+' '+y(v).toFixed(1)).join(' ');
 let shapes='';
 if(mode==='parts'){
  shapes=parts.map((k,j)=>{const upper=stacked.map(r=>r[j]),lower=stacked.map(r=>j?r[j-1]:0);
   if(upper.every((v,i)=>v===lower[i]))return '';
   const back=lower.map((v,i)=>'L'+x(times[i]).toFixed(1)+' '+y(v).toFixed(1)).reverse().join(' ');
   return `<path class="wealth-part-${k} wealth-chart-band" d="${line(upper)} ${back} Z"><title>${esc(NAV_PARTS[j][1])}</title></path>`;}).join('');
 }else shapes=`<path class="wealth-chart-area" d="${line(ys)} L${x(t1).toFixed(1)} ${top+plotH} L${x(t0).toFixed(1)} ${top+plotH} Z"></path>`;
 // About one date label per 110px, on whole UTC days.
 const labels=Math.max(2,Math.min(10,Math.floor((W-left-right)/110))),dayMs=86400000,stepDays=Math.max(1,Math.ceil(tspan/dayMs/(labels-1)));
 const dates=[];for(let t=Math.ceil(t0/dayMs)*dayMs;t<=t1;t+=stepDays*dayMs)dates.push(t);
 const dots=history.map((h,i)=>`<circle class="wealth-chart-dot" cx="${x(times[i]).toFixed(1)}" cy="${y(h.total).toFixed(1)}" r="5"><title>${esc((h.at||h.date).slice(0,16).replace('T',' '))} UTC · ${esc(compactIsk(h.total))}</title></circle>`).join('');
 const last=`<circle class="wealth-chart-last" cx="${x(t1).toFixed(1)}" cy="${y(ys.at(-1)).toFixed(1)}" r="3.5"></circle>`;
 return `<div class="wealth-chart-wrap"><svg class="wealth-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Net asset value over time, ${history.length} points, from ${esc(compactIsk(ys[0]))} to ${esc(compactIsk(ys.at(-1)))}">
 ${ticks.map(v=>`<line class="wealth-chart-grid" x1="${left}" x2="${W-right}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"></line><text x="${left-8}" y="${(y(v)+4).toFixed(1)}" text-anchor="end">${esc(axisIsk(v))}</text>`).join('')}
 ${dates.map(t=>`<line class="wealth-chart-tick" x1="${x(t).toFixed(1)}" x2="${x(t).toFixed(1)}" y1="${top+plotH}" y2="${top+plotH+4}"></line><text x="${x(t).toFixed(1)}" y="${H-6}" text-anchor="middle">${esc(dayLabel(t))}</text>`).join('')}
 ${shapes}<path class="wealth-chart-line" d="${line(ys)}"></path>${last}${dots}</svg></div>`;
}

function deltas(total,history,esc,now=Date.now()){
 const today=new Date(now).toISOString().slice(0,10),past=(history||[]).filter(h=>h.date<today);
 if(!past.length)return '<p class="muted">Changes show from tomorrow.</p>';
 const prev=past.at(-1),week=past.find(h=>h.date>=new Date(now-7*86400000).toISOString().slice(0,10)),signed=v=>(v>=0?'+':'')+compactIsk(v),diff=total-prev.total;
 return `<p class="muted"><span class="wealth-delta ${diff>=0?'up':'down'}">${esc(signed(diff))}</span> since ${esc(prev.date)}${week&&week!==prev?` · ${esc(signed(total-week.total))} since ${esc(week.date)}`:''}</p>`;
}

// Pure page body, given the app's shared helpers (app.js esc/table/num/date/empty).
export function netAssetValueView(d,{esc=plain,table,num,date,empty,chartMode='total',chartWidth=900}){
 if(!d?.nav)return d?.refreshing?empty('Valuing your pilots’ assets','The first run prices every item at Jita and can take a minute or two. This page updates by itself.')
  :`${empty('No valuation yet','Sync your pilots, then value them.')}<div class="actions"><button data-wealth-refresh>Value now</button></div>`;
 const nav=d.nav,s=d.status||{},imp=nav.implants||{},bp=nav.skipped?.blueprints||{originals:0,copies:0},excluded=Object.entries(nav.skipped?.excluded||{});
 const face=c=>`<span class="pilot-face"><img class="pilot-avatar" src="https://images.evetech.net/characters/${Number(c.id)}/portrait?size=64" alt="" loading="lazy"><strong>${esc(c.name)}</strong></span>`;
 const missing=nav.characters.map(c=>[c.name,COVERAGE.filter(([k])=>!c.coverage?.[k]).map(([,label])=>label)]).filter(([,labels])=>labels.length);
 const failed=nav.characters.map(c=>[c.name,COVERAGE.filter(([k])=>c.errors?.[k]).map(([,label])=>label)]).filter(([,labels])=>labels.length);
 const notices=[
  s.price_failures?`${num(s.price_failures)} item type${s.price_failures===1?'':'s'} could not be priced at Jita this time; those items are not counted and today’s history point was not saved.`:'',
  (s.missing_snapshots||[]).length?`No saved assets or wallet yet for ${s.missing_snapshots.join(', ')}. Sync those pilots; today’s history point was not saved.`:'',
  s.contract_items_pending?`${num(s.contract_items_pending)} open contract${s.contract_items_pending===1?'':'s'} you issued still await${s.contract_items_pending===1?'s':''} item details from the next syncs; their goods are not counted yet and no history point was saved.`:'',
  failed.length?`Latest sync failed · ${failed.map(([n,l])=>n+' ('+l.join(', ')+')').join('; ')}. Previous data retained where available.`:''
 ].filter(Boolean);
 const stat=(title,value,note)=>`<div class="card"><small>${esc(title)}</small><strong>${esc(value)}</strong><small>${esc(note)}</small></div>`;
 return `<div class="wealth-page">
 <div class="compact-data-status"><small>Valued ${date(d.generated_at)} · ${num(s.prices)} Jita 4-4 prices (ESI order book) · ${num(s.volumes_checked)} of ${num(s.volumes_requested??s.volumes_checked)} Forge 30-day volumes${d.refreshing?' · refreshing…':''}</small>${notices.map(n=>`<p class="notice error">${esc(n)}</p>`).join('')}</div>
 <section class="panel compact wealth-hero">
  <small class="muted">Net asset value</small>
  <div class="wealth-big" title="${esc(num(nav.total))} ISK">${esc(compactIsk(nav.total))}</div>
  ${deltas(nav.total,d.history,esc)}
  ${breakdownBar(nav.parts,esc)}
  <div class="wealth-chart-head"><h3>History</h3><small class="muted">${num((d.history||[]).length)} points · hourly for ${num(14)} days, then daily · UTC</small><span class="wealth-chart-modes">${[['total','Total'],['parts','By component']].map(([id,label])=>`<button data-wealth-chart="${id}" aria-pressed="${chartMode===id}">${label}</button>`).join('')}</span></div>
  ${historyChart(d.history,esc,chartMode,chartWidth)}
  <div class="actions"><button data-wealth-refresh ${d.refreshing?'disabled':''}>${d.refreshing?'Refreshing…':'Refresh now'}</button><small>Recalculates after each pilot sync and when you open this page (at most every 15 minutes), and about hourly in the background.</small></div>
 </section>
 <details class="panel compact"><summary>How NAV is counted · ${esc(compactIsk(nav.illiquid_excess))} too thin to sell fast · ${esc(compactIsk(nav.sell_price_upside))} upside at Jita sell · ${num(imp.count)} implants</summary>
  <p class="muted">Everything is valued at the best Jita 4-4 buy order, never above the best Jita sell order, with no hauling charge. Blueprints, PLEX, skill injectors and extractors are left out. A high-value stack counts only as much as 10% of the last 30 days of The Forge volume could absorb. Implants plugged into clones cannot be sold, so they show beside the total.</p>
  <div class="wallet-overview wealth-stats">${stat('Too thin to sell fast',compactIsk(nav.illiquid_excess),'Not counted')}${stat('Upside at Jita sell',compactIsk(nav.sell_price_upside),'Not counted')}${stat('Implants in clones',compactIsk(imp.total),num(imp.count)+' implants'+(imp.unpriced?' · '+num(imp.unpriced)+' unpriced':'')+' · not counted')}${stat('Blueprints left out',num(bp.originals+bp.copies),'BPO '+num(bp.originals)+' · BPC '+num(bp.copies))}</div>
  ${excluded.length?`<p class="muted">Excluded: ${excluded.map(([name,qty])=>`${esc(name)} × ${num(qty)}`).join(', ')}</p>`:''}
  <p class="muted">30-day volume checked for ${num(s.volumes_checked)} high-value types. Goods inside your outstanding courier contracts are not counted; collateral on couriers you are hauling is.</p>
 </details>
 <details class="panel compact" open><summary>By character · ${num(nav.characters.length)} pilots</summary>
  ${table(['Character','Total','Wallet','Items','Ships and fits','On sale','Escrow','Contracts','In production','Implants · not counted','Assets and wallet as of'],
   nav.characters.map(c=>`<tr><td>${face(c)}</td><td><strong>${esc(compactIsk(c.total))}</strong></td>${['wallets','assets','ships_fitted','sell_orders','buy_escrow','contracts','in_production','implants'].map(k=>`<td>${esc(compactIsk(c[k]))}</td>`).join('')}<td>${c.snapshot_updated?date(c.snapshot_updated):'Not synced'}</td></tr>`))}
  ${missing.length?`<p class="muted">Not synced yet · ${missing.map(([n,l])=>esc(n)+' ('+esc(l.join(', '))+')').join('; ')}. Hiding the Market or Industry page pauses those syncs.</p>`:''}
 </details>
 <details class="panel compact" open><summary>Where the value is · ${nav.top_items[0]?'biggest '+esc(nav.top_items[0].name)+' '+esc(compactIsk(nav.top_items[0].value))+' · ':''}${num(nav.top_items.length)} holdings</summary>
  ${table(['Item','Quantity','Jita buy','Value','Share','Too thin'],nav.top_items.map(r=>`<tr><td><img class="wealth-type-icon" src="https://images.evetech.net/types/${Number(r.type_id)}/icon?size=32" alt="" loading="lazy"> ${esc(r.name)}</td><td>${num(r.qty)}</td><td>${esc(compactIsk(r.unit))}</td><td><strong>${esc(compactIsk(r.value))}</strong></td><td>${pct(r.share)}</td><td>${r.excess>0?esc(compactIsk(r.excess)):''}</td></tr>`))}
  <details><summary>Places · ${num(nav.places.length)}</summary>${table(['Place','Value'],nav.places.map(p=>`<tr><td>${esc(p.name)}</td><td>${esc(compactIsk(p.value))}</td></tr>`))}</details>
  <details><summary>Unpriced items · ${num(nav.unpriced.length)} · no Jita buy order</summary>${nav.unpriced.length?table(['Item','Quantity'],nav.unpriced.map(u=>`<tr><td>${esc(u.name)}</td><td>${num(u.qty)}</td></tr>`)):'<p class="muted">Every holding has a Jita buy order.</p>'}</details>
 </details>
 </div>`;
}

// Overview summary card (same markup as the other Overview stat cards); links to the Wealth page.
export function overviewNavCard(d,{esc=plain}={}){
 const nav=d?.nav,past=(d?.history||[]).filter(h=>h.date<new Date().toISOString().slice(0,10)).at(-1);
 const value=nav?compactIsk(nav.total):d?.refreshing?'Valuing…':'Unavailable';
 const note=!nav?(d?.refreshing?'Pricing items at Jita':'Open Wealth to value your pilots'):past?((nav.total-past.total>=0?'+':'')+compactIsk(nav.total-past.total)+' since '+past.date):'At Jita buy prices';
 return `<div class="card overview-wealth"><div class="label">Net Asset Value</div><div class="stat">${esc(value)}</div><small>${esc(note)}${d?.status?.degraded?' · partial':''}</small><button data-nav="wealth">Open Wealth</button></div>`;
}

// Page module, wired like the other app.js page UIs: render(page) returns HTML or null.
export function netAssetValueUI({api,esc,intro,table,num,date,empty,context,refresh,toast}){
 let timer=null,chartMode='total';
 async function render(page){
  if(page!=='wealth')return null;
  const d=await api('/net-asset-value');
  clearTimeout(timer);
  if(d.refreshing)timer=setTimeout(()=>{if(context().page==='wealth')refresh();},4000);
  // Draw the chart at the content width so its text matches the rest of the page (panel padding ≈ 34px).
  const chartWidth=Math.max(320,(document.querySelector('#content')?.clientWidth||934)-34);
  return intro('Wealth','Net asset value of everything your linked pilots own, valued at Jita buy prices.')+netAssetValueView(d,{esc,table,num,date,empty,chartMode,chartWidth});
 }
 document.addEventListener('click',async e=>{
  const mode=e.target.closest('button[data-wealth-chart]');
  if(mode){chartMode=mode.dataset.wealthChart==='parts'?'parts':'total';try{await refresh();}catch(error){toast(error.message);}return;}
  const b=e.target.closest('button[data-wealth-refresh]');if(!b)return;
  b.disabled=true;
  try{await api('/net-asset-value?refresh=1');await refresh();}catch(error){toast(error.message);b.disabled=false;}
 });
 return {render};
}
