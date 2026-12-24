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
// Collapsible sections keep their open state across re-renders (refresh polling, chart mode); `open` overrides the defaults.
export const WEALTH_SECTIONS={how:false,characters:true,corporations:false,holdings:true,places:false,unpriced:false};
// Search and alts, like the Planetary Industry filter bar: rows stay in the page and are hidden client-side, so
// filtering never revalues. Alts are hidden by default and still count in every total.
export function wealthRowVisible({text='',alt=false},{q='',alts=false}={}){
 return (alts||!alt)&&String(text).toLowerCase().includes(String(q).trim().toLowerCase());
}
export function wealthFilterSummary(rows,filter={}){
 const hiddenAlts=rows.filter(r=>r.alt&&!filter.alts).length,shown=rows.filter(r=>wealthRowVisible(r,filter)).length;
 return [hiddenAlts?hiddenAlts+' alt'+(hiddenAlts===1?'':'s')+' hidden · still counted in every total':'',String(filter.q||'').trim()?shown+' of '+rows.length+' rows match':''].filter(Boolean).join(' · ');
}
export function wealthFilterBar(filter={},{esc=plain}={}){
 return `<div class="pi-status-filters wealth-filters" role="group" aria-label="Filter Wealth"><label class="pi-search-label">Search<input id="wealth-search" type="search" maxlength="150" placeholder="Character, corporation, item or place…" value="${esc(filter.q||'')}"></label><button type="button" data-wealth-clear>Clear</button><small>Filters the tables below · totals always include every pilot</small><small id="wealth-filter-count" role="status"></small><button class="pi-filter-alts" data-wealth-alts aria-pressed="${!!filter.alts}">${filter.alts?'Hide alts':'Show alts'}</button></div>`;
}
// Re-applies the filter to rows already on the page (typing, the alts toggle) without redrawing.
export function applyWealthFilter(root,filter){
 const rows=[...root.querySelectorAll('[data-wealth-row]')].map(el=>({el,text:el.dataset.wealthSearch||'',alt:el.hasAttribute('data-wealth-alt')}));
 for(const r of rows)r.el.hidden=!wealthRowVisible(r,filter);
 const count=root.querySelector('#wealth-filter-count');if(count)count.textContent=wealthFilterSummary(rows,filter);
}

// Include or exclude each corporation your pilots belong to: its wallets and its market orders, separately.
// Which corporation value each column comes from, so an unreadable one shows as Unavailable rather than 0.
const CORP_PART_KIND={wallets:'wallets',assets:'assets',ships_fitted:'assets',sell_orders:'orders',buy_escrow:'orders',contracts:'contracts'};
export const CORP_KIND_LABELS={wallets:'Wallets',orders:'Market orders',assets:'Hangar assets',contracts:'Contracts'};
const CORP_KEYS=Object.keys(CORP_KIND_LABELS);
// Market orders are always available: without a reader, the orders your own pilots placed for the corporation count.
export const corpAvailable=(c,kind)=>kind==='orders'||!!c?.readers?.[kind];
// A corporation's switches as shown: the saved values with any unsaved changes on top.
export const corpValues=(c,staged)=>({...Object.fromEntries(CORP_KEYS.map(k=>[k,!!c[k]])),...(staged?.get?.(Number(c.id))||{})});
// "Include" switches on everything the user's pilots can read; values nobody can read stay off.
export const corpIncludeAll=(c,on)=>Object.fromEntries(CORP_KEYS.map(k=>[k,!!on&&corpAvailable(c,k)]));
export function corpIncludeState(c,values=corpValues(c)){
 if(!CORP_KEYS.some(k=>values[k]))return 'none';
 return CORP_KEYS.filter(k=>corpAvailable(c,k)).every(k=>values[k])?'all':'some';
}
export const corpIncludeSummary=values=>CORP_KEYS.some(k=>values[k])?CORP_KEYS.filter(k=>values[k]).map(k=>CORP_KIND_LABELS[k]).join(', '):'Left out';
export function corpPendingChanges(corporations=[],staged=new Map()){
 let n=0;
 for(const c of corporations||[]){const v=staged.get(Number(c.id));if(v)n+=CORP_KEYS.filter(k=>!!v[k]!==!!c[k]).length;}
 return n;
}
export const corpPendingText=n=>n?n+' unsaved change'+(n===1?'':'s'):'No unsaved changes';
export function corporationsPanel(corporations,{esc=plain,table,section,row=()=>'',staged=new Map(),open={}}){
 if(!corporations?.length)return '';
 const included=corporations.filter(c=>CORP_KEYS.some(k=>c[k])).length,pending=corpPendingChanges(corporations,staged);
 const note=(c,kind)=>{const r=c.readers?.[kind];
  if(kind==='orders')return r?'All corporation orders, read through '+r:'Only orders your pilots placed for it · Accountant, Trader or Director reads all';
  return r?'Read through '+r:'Unavailable · '+(c.missing?.[kind]||'No pilot can read this');};
 const toggle=(c,kind,v)=>`<label class="wealth-corp-toggle"><input type="checkbox" data-wealth-corp="${Number(c.id)}" data-wealth-corp-kind="${kind}"${v[kind]?' checked':''}${!corpAvailable(c,kind)&&!v[kind]?' disabled':''}> ${esc(CORP_KIND_LABELS[kind])}</label><br><small class="muted">${esc(note(c,kind))}</small>`;
 const line=c=>{
  const id=Number(c.id),v=corpValues(c,staged),state=corpIncludeState(c,v);
  const unreadable=CORP_KEYS.filter(k=>!corpAvailable(c,k)).map(k=>CORP_KIND_LABELS[k]+' unavailable: '+(c.missing?.[k]||'No pilot can read this'));
  // The indeterminate look is set from data-indeterminate after drawing (it is a property, not an attribute).
  return `<tr${row(c.name+' '+c.pilots.join(' '))}><td><span class="pilot-face"><img class="pilot-avatar" src="https://images.evetech.net/corporations/${id}/logo?size=64" alt="" loading="lazy"><strong>${esc(c.name)}</strong></span></td><td>${esc(c.pilots.join(', '))}</td>
   <td><label class="wealth-corp-toggle"><input type="checkbox" data-wealth-corp="${id}" data-wealth-corp-all${state==='all'?' checked':''}${state==='some'?' data-indeterminate':''} aria-label="Include ${esc(c.name)}"> Include</label><br><small class="muted" data-wealth-corp-summary="${id}">${esc(corpIncludeSummary(v))}</small>${unreadable.map(t=>'<br><small class="muted">'+esc(t)+'</small>').join('')}
   <details data-wealth-section="corp-${id}"${open['corp-'+id]?' open':''}><summary>Breakdown</summary>${CORP_KEYS.map(k=>'<p>'+toggle(c,k,v)+'</p>').join('')}</details></td></tr>`;
 };
 return `<details class="panel compact" ${section('corporations')}><summary>Corporations · ${included?included+' of '+corporations.length+' included':'none included'}</summary>
  <p class="muted">Corporation wallets, market orders, hangar assets and contracts are left out unless you include them here. Include alt corporations you own to count everything your pilots can read for them, or open Breakdown to choose each value. Leave out shared corporations whose ISK is not yours. A value no pilot of yours can read shows as Unavailable and is left out of the total. Changes count once you save them.</p>
  ${table(['Corporation','Your pilots','Included'],corporations.map(line))}
  <div class="actions" data-wealth-corp-bar><span class="muted" data-wealth-corp-pending>${corpPendingText(pending)}</span> <button class="primary" data-wealth-corp-save${pending?'':' disabled'}>Save changes</button> <button data-wealth-corp-discard${pending?'':' disabled'}>Discard</button></div>
 </details>`;
}
export function netAssetValueView(d,{esc=plain,table,num,date,empty,chartMode='total',chartWidth=900,open={},filter={},altIds=new Set(),staged=new Map()}){
 if(!d?.nav){
  const blankSection=key=>`data-wealth-section="${key}"${(open[key]??true)?' open':''}`;
  return '<div class="wealth-page">'+(d?.problem?.message?`<p class="notice">${esc(d.problem.message)}</p>`:'')+(d?.refreshing?empty('Valuing your pilots’ assets','The first run prices every item at Jita and can take a minute or two. This page updates by itself.')
   :`${empty('No valuation yet','Sync your pilots, then value them.')}<div class="actions"><button data-wealth-refresh>Value now</button></div>`)+corporationsPanel(d?.corporations,{esc,table,section:blankSection,staged,open})+'</div>';
 }
 const nav=d.nav,s=d.status||{},imp=nav.implants||{},bp=nav.skipped?.blueprints||{originals:0,copies:0},excluded=Object.entries(nav.skipped?.excluded||{});
 const face=c=>`<span class="pilot-face"><img class="pilot-avatar" src="https://images.evetech.net/${c.corporation?'corporations':'characters'}/${Number(c.id)}/${c.corporation?'logo':'portrait'}?size=64" alt="" loading="lazy"><strong>${esc(c.name)}</strong>${c.corporation?' <span class="muted">· corporation</span>':''}</span>`;
 const pilotRows=nav.characters.filter(c=>!c.corporation),corpRows=nav.characters.filter(c=>c.corporation);
 const missing=pilotRows.map(c=>[c.name,COVERAGE.filter(([k])=>!c.coverage?.[k]).map(([,label])=>label)]).filter(([,labels])=>labels.length);
 const failed=pilotRows.map(c=>[c.name,COVERAGE.filter(([k])=>c.errors?.[k]).map(([,label])=>label)]).filter(([,labels])=>labels.length);
 const notices=[
  d.previous_settings?`Showing the valuation from ${date(d.generated_at)}, before your latest corporation change${d.refreshing?'; the new one is being calculated':''}.`:'',
  d.problem?.message||'',
  s.price_failures?`${num(s.price_failures)} item type${s.price_failures===1?'':'s'} could not be priced at Jita this time; those items are not counted and today’s history point was not saved.`:'',
  (s.missing_snapshots||[]).length?`No saved assets or wallet yet for ${s.missing_snapshots.join(', ')}. Sync those pilots; today’s history point was not saved.`:'',
  s.contract_items_pending?`${num(s.contract_items_pending)} open contract${s.contract_items_pending===1?'':'s'} you issued still await${s.contract_items_pending===1?'s':''} item details from the next syncs; their goods are not counted yet and no history point was saved.`:'',
  (s.corporation_unavailable||[]).length?`The total leaves out ${s.corporation_unavailable.map(u=>u.name+' '+u.label+' ('+u.reason+')').join('; ')}.`:'',
  (s.corporation_failures||[]).length?`Could not read ${s.corporation_failures.join(', ')} from EVE; the last saved copy is used where there is one and this history point was not saved.`:'',
  failed.length?`Latest sync failed · ${failed.map(([n,l])=>n+' ('+l.join(', ')+')').join('; ')}. Previous data retained where available.`:''
 ].filter(Boolean);
 // Filterable rows carry their search text; alts are marked and hidden unless shown.
 const row=(text,alt=false)=>{return ` data-wealth-row data-wealth-search="${esc(String(text).toLowerCase())}"${alt?' data-wealth-alt':''}${wealthRowVisible({text,alt},filter)?'':' hidden'}`;};
 const section=key=>`data-wealth-section="${key}"${(open[key]??WEALTH_SECTIONS[key])?' open':''}`;
 const stat=(title,value,note)=>`<div class="card"><small>${esc(title)}</small><strong>${esc(value)}</strong><small>${esc(note)}</small></div>`;
 return `<div class="wealth-page">
 ${s.volumes_checked<s.volumes_requested?`<p class="notice">Estimated · volume verified for ${num(s.volumes_checked)} of ${num(s.volumes_requested)} high-value types. Unverified stacks count in full.</p>`:''}
 ${d.roster_changed&&d.history?.some(h=>Date.parse(h.at)<d.roster_changed)?`<small>Pilot roster changed ${date(d.roster_changed)} · totals before this date may differ.</small>`:''}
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
 <details class="panel compact" ${section('how')}><summary>How NAV is counted · ${esc(compactIsk(nav.illiquid_excess))} too thin to sell fast · ${esc(compactIsk(nav.sell_price_upside))} upside at Jita sell · ${num(imp.count)} implants</summary>
  <p class="muted">Everything is valued at the best Jita 4-4 buy order, never above the best Jita sell order, with no hauling charge. Blueprints, PLEX, skill injectors and extractors are left out. A high-value stack counts only as much as 10% of the last 30 days of The Forge volume could absorb. Implants plugged into clones cannot be sold, so they show beside the total.</p>
  <div class="wallet-overview wealth-stats">${stat('Too thin to sell fast',compactIsk(nav.illiquid_excess),'Not counted')}${stat('Upside at Jita sell',compactIsk(nav.sell_price_upside),'Not counted')}${stat('Implants in clones',compactIsk(imp.total),num(imp.count)+' implants'+(imp.unpriced?' · '+num(imp.unpriced)+' unpriced':'')+' · not counted')}${stat('Blueprints left out',num(bp.originals+bp.copies),'BPO '+num(bp.originals)+' · BPC '+num(bp.copies))}</div>
  ${excluded.length?`<p class="muted">Excluded: ${excluded.map(([name,qty])=>`${esc(name)} × ${num(qty)}`).join(', ')}</p>`:''}
  <p class="muted">30-day volume checked for ${num(s.volumes_checked)} high-value types. Goods inside your outstanding courier contracts are not counted; collateral on couriers you are hauling is.</p>
 </details>
 ${wealthFilterBar(filter,{esc})}
 <details class="panel compact" ${section('characters')}><summary>By character · ${num(pilotRows.length)} pilots${corpRows.length?' · '+num(corpRows.length)+(corpRows.length===1?' corporation':' corporations'):''}</summary>
  ${table(['Character','Total','Wallet','Items','Ships and fits','On sale','Escrow','Contracts','In production','Implants · not counted','Assets and wallet as of'],
   nav.characters.map(c=>`<tr${row(c.name,!c.corporation&&altIds.has(c.id))}><td>${face(c)}</td><td><strong>${esc(compactIsk(c.total))}</strong>${Object.keys(c.unavailable||{}).length?'<br><small class="muted">excludes unavailable</small>':''}</td>${['wallets','assets','ships_fitted','sell_orders','buy_escrow','contracts','in_production','implants'].map(k=>{const why=c.unavailable?.[CORP_PART_KIND[k]];return why?`<td class="muted" title="${esc(why)}">Unavailable</td>`:`<td>${esc(compactIsk(c[k]))}</td>`;}).join('')}<td>${c.corporation?'—':c.snapshot_updated?date(c.snapshot_updated):'Not synced'}</td></tr>`))}
  ${missing.length?`<p class="muted">Not synced yet · ${missing.map(([n,l])=>esc(n)+' ('+esc(l.join(', '))+')').join('; ')}. Hiding the Market or Industry page pauses those syncs.</p>`:''}
 </details>
 ${corporationsPanel(d.corporations,{esc,table,section,row,staged,open})}
 <details class="panel compact" ${section('holdings')}><summary>Where the value is · ${nav.top_items[0]?'biggest '+esc(nav.top_items[0].name)+' '+esc(compactIsk(nav.top_items[0].value))+' · ':''}${num(nav.top_items.length)} holdings</summary>
  ${table(['Item','Quantity','Jita buy','Value','Share','Too thin'],nav.top_items.map(r=>`<tr${row(r.name)}><td><img class="wealth-type-icon" src="https://images.evetech.net/types/${Number(r.type_id)}/icon?size=32" alt="" loading="lazy"> ${esc(r.name)}</td><td>${num(r.qty)}</td><td>${esc(compactIsk(r.unit))}</td><td><strong>${esc(compactIsk(r.value))}</strong></td><td>${pct(r.share)}</td><td>${r.excess>0?esc(compactIsk(r.excess)):''}</td></tr>`))}
  <details ${section('places')}><summary>Places · ${num(nav.places.length)}</summary>${table(['Place','Value'],nav.places.map(p=>`<tr${row(p.name)}><td>${esc(p.name)}</td><td>${esc(compactIsk(p.value))}</td></tr>`))}</details>
  <details ${section('unpriced')}><summary>Unpriced items · ${num(nav.unpriced.length)} · no Jita buy order</summary>${nav.unpriced.length?table(['Item','Quantity'],nav.unpriced.map(u=>`<tr${row(u.name)}><td>${esc(u.name)}</td><td>${num(u.qty)}</td></tr>`)):'<p class="muted">Every holding has a Jita buy order.</p>'}</details>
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
export function netAssetValueUI({api,esc,intro,table,num,date,empty,context,toast}){
 let timer,chartMode='total',data,sequence=0,delay=4000;
 let open={},staged=new Map(),saving=false,generation=0;
 document.addEventListener('toggle',e=>{const key=e.target.dataset?.wealthSection;if(key&&e.target.isConnected)open[key]=e.target.open;},true);
 // Search and alts filter, saved per main like the other pages (alts hidden by default).
 let filter={q:'',alts:false},filterScope='';
 const loadFilter=()=>{const {me}=context(),key='tools-wealth-view:'+me?.main_id+':'+(me?.inspect?.name||'self');if(key===filterScope)return;filterScope=key;open={};staged.clear();try{const v=JSON.parse(localStorage.getItem(key)||'{}');filter={q:String(v.q||'').slice(0,150),alts:v.alts===true};}catch{filter={q:'',alts:false};}};
 const saveFilter=()=>{try{localStorage.setItem(filterScope,JSON.stringify(filter));}catch{}};
 const altIds=()=>new Set((context().chars||[]).filter(c=>c.parent_id&&c.parent_id!==c.id).map(c=>c.id));
 const root=()=>context().page==='wealth'&&document.querySelector('.wealth-page');
 const refilter=()=>{const r=root();if(r){applyWealthFilter(r,filter);for(const b of r.querySelectorAll('[data-indeterminate]'))b.indeterminate=true;if(saving)for(const b of r.querySelectorAll('[data-wealth-corp], [data-wealth-corp-save], [data-wealth-corp-discard]'))b.disabled=true;}};
 const pending=()=>corpPendingChanges(data?.corporations,staged);
 const syncCorp=()=>{
  const r=root();if(!r)return;
  for(const c of data?.corporations||[]){
   const id=Number(c.id),v=corpValues(c,staged),state=corpIncludeState(c,v);
   for(const b of r.querySelectorAll('[data-wealth-corp="'+id+'"]')){
    if(b.hasAttribute('data-wealth-corp-all')){b.checked=state==='all';b.indeterminate=state==='some';b.toggleAttribute('data-indeterminate',state==='some');b.disabled=saving;}
    else{const k=b.dataset.wealthCorpKind;b.checked=v[k];b.disabled=saving||(!corpAvailable(c,k)&&!v[k]);}
   }
   const label=r.querySelector('[data-wealth-corp-summary="'+id+'"]');if(label)label.textContent=corpIncludeSummary(v);
  }
  const count=pending(),label=r.querySelector('[data-wealth-corp-pending]');if(label)label.textContent=corpPendingText(count);
  for(const b of r.querySelectorAll('[data-wealth-corp-save], [data-wealth-corp-discard]'))b.disabled=saving||!count;
 };
 const canLeave=()=>{if(saving){toast('Saving corporation settings. Please wait.');return false;}if(!pending())return true;if(!window.confirm('Discard unsaved corporation settings?'))return false;staged.clear();return true;};
 window.addEventListener('beforeunload',e=>{if(saving||pending()){e.preventDefault();e.returnValue='';}});
 document.addEventListener('input',e=>{if(e.target.id!=='wealth-search'||!root())return;filter.q=e.target.value.slice(0,150);saveFilter();refilter();});
 const active=id=>id===sequence&&context().page==='wealth'&&document.querySelector('[data-wealth-root="'+id+'"]');
 const draw=d=>netAssetValueView(d,{esc,table,num,date,empty,chartMode,open,filter,staged,altIds:altIds(),chartWidth:Math.max(320,(document.querySelector('#content')?.clientWidth||934)-34)});
 function schedule(id){
  clearTimeout(timer);
  timer=setTimeout(async()=>{
   if(!active(id))return;
   if(document.hidden)return schedule(id);
   try{
    const status=await api('/net-asset-value?status=1');
    if(!active(id))return;
    if(!status.refreshing)return await update(id,false);
    delay=Math.min(30000,delay*2);
    schedule(id);
   }catch(error){if(active(id))toast(error.message);}
  },delay);
 }
 async function update(id,force){
  if(saving)return;const request=++generation;
  const result=await api('/net-asset-value'+(force?'?refresh=1':''));
  const root=active(id);
  if(!root||request!==generation||saving)return;
  data=result;for(const id of staged.keys())if(!data.corporations?.some(c=>Number(c.id)===id))staged.delete(id);root.innerHTML=draw(data);refilter();delay=4000;
  if(data.refreshing)schedule(id);
 }
 async function render(page){
  const id=++sequence;
  clearTimeout(timer);data=null;
  if(page!=='wealth')return null;
  loadFilter();
  const d=await api('/net-asset-value');
  setTimeout(refilter);
  if(id!==sequence||context().page!=='wealth')return null;
  data=d;delay=4000;
  if(d.refreshing)schedule(id);
  return intro('Wealth','Net asset value of linked pilots at Jita buy prices.')+'<div data-wealth-root="'+id+'">'+draw(d)+'</div>';
 }
 document.addEventListener('change',e=>{
  const box=e.target.closest?.('input[data-wealth-corp]');if(saving||!box||!active(sequence)?.contains(box))return;
  const id=Number(box.dataset.wealthCorp),c=data?.corporations?.find(c=>Number(c.id)===id);if(!c)return;
  const k=box.dataset.wealthCorpKind,v=box.hasAttribute('data-wealth-corp-all')?corpIncludeAll(c,box.checked):{...corpValues(c,staged),[k]:box.checked&&corpAvailable(c,k)};
  if(CORP_KEYS.every(k=>v[k]===!!c[k]))staged.delete(id);else staged.set(id,v);
  syncCorp();
 });
 document.addEventListener('click',async e=>{
  const root=active(sequence);
  if(!root||!root.contains(e.target))return;
  if(e.target.closest('[data-wealth-corp-discard]')){if(!saving){staged.clear();syncCorp();}return;}
  if(e.target.closest('[data-wealth-corp-save]')){
   if(saving||!pending())return;
   const changes=(data?.corporations||[]).filter(c=>staged.has(Number(c.id))&&CORP_KEYS.some(k=>!!c[k]!==!!staged.get(Number(c.id))[k])).map(c=>({id:Number(c.id),...staged.get(Number(c.id))}));
   const token=sequence;saving=true;++generation;clearTimeout(timer);syncCorp();
   try{const result=await api('/net-asset-value/corporations/batch',{changes});staged.clear();if(active(token)){data=result;root.innerHTML=draw(data);}}
   catch(error){toast(error.message);}
   finally{saving=false;if(active(token)){refilter();syncCorp();if(data?.refreshing)schedule(token);}}
   return;
  }
  const alts=e.target.closest('[data-wealth-alts]');
  if(alts){filter.alts=!filter.alts;saveFilter();alts.setAttribute('aria-pressed',String(filter.alts));alts.textContent=filter.alts?'Hide alts':'Show alts';refilter();return;}
  if(e.target.closest('[data-wealth-clear]')){filter.q='';saveFilter();const input=document.querySelector('#wealth-search');if(input)input.value='';refilter();return;}
  const mode=e.target.closest('button[data-wealth-chart]');
  if(mode){chartMode=mode.dataset.wealthChart==='parts'?'parts':'total';root.innerHTML=draw(data);refilter();return;}
  const b=e.target.closest('button[data-wealth-refresh]');if(!b)return;
  b.disabled=true;
  try{await update(sequence,true);}catch(error){toast(error.message);b.disabled=false;}
 });
 return {render,canLeave};
}
