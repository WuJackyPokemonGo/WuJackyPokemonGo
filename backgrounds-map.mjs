// World map view for the background atlas. Uses the same filtered rows as the list view.
// Coordinates come from data/background-locations.json (city / venue-town reference points only).
const NS='http://www.w3.org/2000/svg',W=820,H=390;
export const projectLonLat=(lon,lat)=>[(lon+180)*W/360,(84-lat)*H/142];

// Group filtered rows by place. Rows without a reliable place stay list-only.
export function groupRowsByPlace(rows,locations){
 const places=new Map(),unmapped=[],special=[];
 for(const r of rows){
  if(r.type!=='location'){special.push(r);continue}
  const key=locations?.assignments?.[r.background_id],place=key&&locations.places?.[key];
  if(!place||!Number.isFinite(place.lat)||!Number.isFinite(place.lon)){unmapped.push(r);continue}
  if(!places.has(key)){const [x,y]=projectLonLat(place.lon,place.lat);places.set(key,{key,place,rows:[],x,y})}
  places.get(key).rows.push(r);
 }
 return {places:[...places.values()],unmapped,special};
}
// Greedy screen-space clustering: radius is given in SVG units for the current zoom.
export function clusterPlaces(places,radius){
 const sorted=[...places].sort((a,b)=>b.rows.length-a.rows.length||a.key.localeCompare(b.key)),clusters=[];
 for(const p of sorted){const hit=clusters.find(c=>Math.hypot(c.x-p.x,c.y-p.y)<radius);if(hit){hit.members.push(p);const n=hit.members.length;hit.x=hit.x+(p.x-hit.x)/n;hit.y=hit.y+(p.y-hit.y)/n}else clusters.push({x:p.x,y:p.y,members:[p]})}
 return clusters;
}

export function createAtlasMap(ui){
 const {svg,markers,land,shell,tr,getLocale}=ui,onSale=rows=>ui.onSaleCount?.(rows)||0;
 let locations=null,groups={places:[],unmapped:[],special:[]},view={x:0,y:0,w:W,h:H},selected=null,selectedRow=null,selectedPokemonIndex=0,openSeries=null,drag=null,moved=false,ready=false;
 const svgEl=(name,attrs={})=>{const n=document.createElementNS(NS,name);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);return n};
 const node=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n};
 const placeName=p=>getLocale()==='zh'?p.place.zh:p.place.en;
 const precisionText=p=>({city:tr('座標為城市代表點','Pinned at the city reference point'),site:tr('座標為場館所在城鎮（約略）','Pinned at the venue town (approximate)'),prefecture:tr('座標為縣代表點','Pinned at the prefecture reference point')})[p.place.precision]||'';
 const scale=()=>W/view.w;
 function clampView(){view.w=Math.min(W,Math.max(W/12,view.w));view.h=view.w*H/W;view.x=Math.min(W-view.w,Math.max(0,view.x));view.y=Math.min(H-view.h,Math.max(0,view.y))}
 function applyView(){clampView();svg.setAttribute('viewBox',`${view.x} ${view.y} ${view.w} ${view.h}`);svg.classList.toggle('is-near',scale()>=3);svg.style.touchAction=scale()>1.01?'none':'pan-y';ui.zoomOut.disabled=scale()<=1.01;ui.reset.disabled=scale()<=1.01;ui.zoomIn.disabled=scale()>=11.9;drawMarkers()}
 function zoomTo(factor,cx=view.x+view.w/2,cy=view.y+view.h/2){const w=Math.min(W,Math.max(W/12,view.w/factor));view={x:cx-w/2,y:cy-(w*H/W)/2,w,h:w*H/W};applyView()}
 function fit(points){
  const xs=points.map(p=>p.x),ys=points.map(p=>p.y),minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys);
  let w=Math.max((maxX-minX)*1.6,(maxY-minY)*1.6*W/H,W/12);w=Math.min(w,view.w/2);
  view={x:(minX+maxX)/2-w/2,y:(minY+maxY)/2-(w*H/W)/2,w,h:w*H/W};applyView();
 }
 function pxPerUnit(){return (shell.clientWidth||W)/view.w}
 function drawMarkers(){
  if(!ready)return;markers.replaceChildren();
  const ppu=pxPerUnit(),k=1/ppu,chosen=groups.places.find(p=>p.key===selected),clusters=[...clusterPlaces(groups.places.filter(p=>p!==chosen),30/ppu),...(chosen?[{x:chosen.x,y:chosen.y,members:[chosen]}]:[])];
  // 有在售商品的地點亮起；聚合圈畫在最上面，數字不會被旁邊的地名蓋住
  for(const c of clusters)c.sale=onSale(c.members.flatMap(p=>p.rows));
  const top=c=>(c.members.length>1?2:0)+(c.sale?1:0);clusters.sort((a,b)=>top(a)-top(b));
  for(const c of clusters)if(c.sale)markers.append(svgEl('circle',{class:'glow',cx:c.x,cy:c.y,r:(c.members.length>1?38:28)*k,fill:'url(#litGlow)'}));
  for(const c of clusters){
   const rows=c.members.reduce((n,p)=>n+p.rows.length,0),single=c.members.length===1,p=c.members[0],isSel=single&&selected===p.key;
   const g=svgEl('g',{class:'map-marker'+(single?'':' is-cluster')+(isSel?' is-selected':'')+(c.sale?' is-lit':''),transform:`translate(${c.x} ${c.y}) scale(${k})`,role:'button',tabindex:'0'});
   g.setAttribute('aria-label',(single?tr('{place}，{n} 筆背景紀錄','{place}, {n} background entries').split('{place}').join(placeName(p)).split('{n}').join(rows):tr('{places} 個地點、{n} 筆背景紀錄，放大查看','{places} places, {n} background entries — zoom in').split('{places}').join(c.members.length).split('{n}').join(rows))+(c.sale?' · '+tr('{n} 樣商品在售中','{n} on sale').replace('{n}',c.sale):''));
   if(single)g.setAttribute('aria-pressed',String(isSel));
   g.append(svgEl('circle',{r:22,class:'hit'}),svgEl('circle',{r:single?(rows>9?13:11):16,class:'pin'}));
   // 地名放在數字前面，順序和 aria-label 一致（畫面位置由 x、y 決定，不受影響）
   if(single&&(isSel||scale()>=4)){const label=svgEl('text',{x:16,y:5,class:'label'});label.textContent=placeName(p);g.append(label,' ')}
   const t=svgEl('text',{'text-anchor':'middle',y:4,class:'count'});t.textContent=String(rows);g.append(t);
   const act=()=>{if(moved)return;if(single)select(p.key,{center:false});else fit(c.members)};
   g.addEventListener('click',act);g.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();act()}});
   markers.append(g);
  }
 }
 function renderList(){
  const host=ui.placeList,term=(ui.placeFilter.value||'').trim().toLowerCase();host.replaceChildren();
  const list=[...groups.places].sort((a,b)=>b.rows.length-a.rows.length||placeName(a).localeCompare(placeName(b))).filter(p=>!term||[p.place.zh,p.place.en,p.rows[0]?.region_zh,p.rows[0]?.region_en].some(v=>String(v||'').toLowerCase().includes(term)));
  for(const p of list){const li=node('li'),b=node('button',null,'place-item');b.type='button';b.setAttribute('aria-pressed',String(selected===p.key));b.dataset.key=p.key;b.append(node('strong',placeName(p)),node('span',(getLocale()==='zh'?p.rows[0]?.region_zh:p.rows[0]?.region_en)||'','subtle'),node('span',String(p.rows.length),'place-count'));b.onclick=()=>{select(p.key,{center:true});if(matchMedia('(max-width:780px)').matches)shell.scrollIntoView?.({block:'start'})};li.append(b);host.append(li)}
  if(!list.length)host.append(node('li',groups.places.length?tr('沒有符合的地點。','No matching places.'):tr('目前篩選沒有可放上地圖的地點。','No mappable places for the current filters.'),'subtle'));
 }
 function renderSpotlight(){
  const host=ui.spotlight;host.replaceChildren();const p=groups.places.find(x=>x.key===selected);
  host.classList.toggle('is-open',!!p);document.querySelector('.map-view')?.classList.toggle('has-city',!!p);
  if(!p){host.append(node('p',groups.places.length?tr('點地圖上的標記或下方地點，查看當地背景。','Select a marker or a place below to see its backgrounds.'):tr('沒有可顯示的地點。','No places to show.'),'subtle'));return}
  const rows=[...p.rows].sort((a,b)=>String(b.start_date||b.year||'').localeCompare(String(a.start_date||a.year||'')));
  if(!rows.includes(selectedRow)){selectedRow=rows[0];selectedPokemonIndex=0}
  const close=node('button',tr('關閉','Close'),'map-close');close.type='button';close.setAttribute('aria-label',tr('關閉 {place}','Close {place}').split('{place}').join(placeName(p)));
  close.onclick=()=>{const key=selected;selected=null;selectedRow=null;openSeries=null;drawMarkers();renderList();renderSpotlight();ui.onSelect?.(null);(markers.querySelector('[aria-pressed="true"]')||ui.placeList.querySelector(`[data-key="${key}"]`))?.focus?.({preventScroll:true})};
  host.append(close);
  host.append(node('p',tr('地點','Place'),'map-eyebrow'),node('h3',placeName(p)+((getLocale()==='zh'?rows[0].region_zh:rows[0].region_en)?' · '+(getLocale()==='zh'?rows[0].region_zh:rows[0].region_en):'')),node('p',tr('{n} 筆背景紀錄・{precision}','{n} background entries · {precision}').split('{n}').join(rows.length).split('{precision}').join(precisionText(p)),'subtle'));
  // Activities at this place: each opens to Pokémon cards; a card shows that background below.
  // One activity = one year of a named series; generic series ("其他活動") fall back to the record name without its place suffix.
  const GENERIC=/^(其他活動|other( events?)?|)$/i;
  const seriesOf=r=>{const series=String((getLocale()==='zh'?r.series_zh||r.series:r.series)||'').trim();const name=GENERIC.test(series)?String(ui.titleOf(r)).replace(/\s*[-－–]\s*[^-－–]*$/,'').trim()||ui.titleOf(r):series;return (r.year&&!name.startsWith(String(r.year))?r.year+' · ':'')+name};
  const groupsBySeries=new Map();
  for(const r of rows){const k=seriesOf(r);if(!groupsBySeries.has(k))groupsBySeries.set(k,[]);groupsBySeries.get(k).push(r)}
  const acts=node('div',null,'map-activities'),entry=node('div',null,'map-entry'),cards=[];
  function selectCard(row,index){
   selectedRow=row;selectedPokemonIndex=index;
   for(const {button,r,pokemonIndex} of cards)button.setAttribute('aria-pressed',String(r===row&&pokemonIndex===index));
   renderEntry(row);
  }
  for(const [name,list] of groupsBySeries){
   const d=node('details',null,'map-activity');d.open=openSeries===name||(openSeries==null&&list.includes(selectedRow)&&groupsBySeries.size===1);
   d.append(node('summary',name));
   d.addEventListener('toggle',()=>{
    if(!d.isConnected)return;
    if(!d.open){if(openSeries===name)openSeries='';return}
    openSeries=name;
    for(const other of acts.querySelectorAll('details[open]'))if(other!==d)other.open=false;
    if(!list.includes(selectedRow))selectCard(list[0],0);
    d.scrollIntoView?.({block:'nearest'});
   });
   const grid=node('ul',null,'pokemon-grid');grid.setAttribute('aria-label',tr('{name} 適用寶可夢','{name} Pokémon').split('{name}').join(name));
   for(const r of list){const mons=(r.pokemon??[]).length?r.pokemon:[{name_zh:ui.titleOf(r),name_en:ui.titleOf(r)}];
    for(const [pokemonIndex,m] of mons.entries()){const li=node('li'),b=node('button',null,'pokemon-card');b.type='button';cards.push({button:b,r,pokemonIndex});
     const pic=node('span',null,'pokemon-pic'),url=ui.imageOf(r);if(url){const img=node('img');img.src=url;img.alt='';img.loading='lazy';img.referrerPolicy='no-referrer';pic.append(img)}else pic.append(node('span',tr('圖片暫缺','No image'),'subtle'));
     b.append(pic,node('strong',getLocale()==='zh'?m.name_zh||m.name_en:m.name_en||m.name_zh));
     b.onclick=()=>{selectCard(r,pokemonIndex);entry.scrollIntoView?.({block:'nearest'})};li.append(b);grid.append(li)}}
   d.append(grid);acts.append(d);
  }
  host.append(acts,entry);
  selectCard(selectedRow,selectedPokemonIndex);
  function renderEntry(r){
  const zoom=node('button',null,'map-entry-pic');zoom.type='button';
  // 沒有圖片時按鈕裡看得到「圖片暫缺」，名稱也要包含這幾個字。
  const zoomName=tr('放大 {name} 背景圖','Enlarge {name} background').split('{name}').join(ui.titleOf(r)),noImage=()=>{const text=tr('圖片暫缺','Image unavailable');zoom.setAttribute('aria-label',zoomName+' · '+text);return node('span',text,'subtle')};zoom.setAttribute('aria-label',zoomName);
  const url=ui.imageOf(r);if(url){const img=node('img');img.src=url;img.alt='';img.loading='lazy';img.referrerPolicy='no-referrer';img.onerror=()=>img.replaceWith(noImage());zoom.append(img)}else zoom.append(noImage());
  zoom.onclick=()=>ui.onZoom(rows,rows.indexOf(r),zoom);
  const info=node('div',null,'map-entry-info');info.append(node('strong',ui.titleOf(r)),node('span',r.background_id+' · '+(r.start_date||r.year||tr('日期待核對','Date to verify')),'subtle'),node('span',tr('活動：','Event: ')+seriesOf(r).replace(/^\d{4} · /,''),'subtle'));
  const mons=[...(r.pokemon??[])];if(mons.length)info.append(node('span',tr('適用寶可夢：','Pokémon: ')+mons.slice(0,6).map(m=>getLocale()==='zh'?m.name_zh||m.name_en:m.name_en).join('、')+(mons.length>6?tr(' 等 {n} 款',' +{more} more').split('{n}').join(mons.length).split('{more}').join(mons.length-6):''),'subtle'));
  const products=ui.productSummary(r);if(products)info.append(node('span',products,'stockhint'));
  const actions=node('div',null,'map-entry-actions'),big=node('button',tr('放大檢視','View larger'),'quiet');big.type='button';big.onclick=()=>ui.onZoom(rows,rows.indexOf(r),big);
  const detail=node('a',tr('背景詳情','Background details'),'quiet');detail.href='backgrounds.html?background='+encodeURIComponent(r.background_id)+'&lang='+getLocale();detail.onclick=e=>{e.preventDefault();ui.onOpenDetail(r)};
  actions.append(big,detail);info.append(actions);entry.replaceChildren(zoom,info);
  }
 }
 function select(key,{center=false}={}){
  selected=key;selectedRow=null;openSeries=null;const p=groups.places.find(x=>x.key===key);
  if(p&&center&&scale()<6)zoomTo(6/scale(),p.x,p.y);else if(p&&center){view.x=p.x-view.w/2;view.y=p.y-view.h/2;applyView()}else drawMarkers();
  renderList();renderSpotlight();ui.onSelect?.(key);
 }
 function renderCounts(){
  const n=groups.places.reduce((s,p)=>s+p.rows.length,0);
  ui.count.textContent=tr('地圖：{places} 個地點・{n} 筆背景紀錄（符合目前篩選）。數字代表背景紀錄，不是不重複圖樣款數。','Map: {places} places · {n} background entries for the current filters. Numbers count entries, not unique designs.').split('{places}').join(groups.places.length).split('{n}').join(n);
  ui.unmappedNote.textContent=tr('另有 {unmapped} 筆地點背景缺可靠座標、{special} 筆特殊背景不屬單一城市，請用列表或「全球特殊背景」瀏覽。','{unmapped} location entries lack a reliable place and {special} special backgrounds are not tied to one city; browse them in the list or under Global special backgrounds.').split('{unmapped}').join(groups.unmapped.length).split('{special}').join(groups.special.length);
 }
 // Panning by drag; markers keep their screen size.
 svg.addEventListener('pointerdown',e=>{if(e.button!==0)return;drag={x:e.clientX,y:e.clientY,vx:view.x,vy:view.y,id:e.pointerId};moved=false});
 svg.addEventListener('pointermove',e=>{if(!drag||e.pointerId!==drag.id)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(!moved&&Math.hypot(dx,dy)<5)return;if(scale()<=1.01)return;moved=true;svg.setPointerCapture?.(e.pointerId);const ppu=pxPerUnit();view.x=drag.vx-dx/ppu;view.y=drag.vy-dy/ppu;applyView()});
 const endDrag=()=>{drag=null;setTimeout(()=>{moved=false},0)};svg.addEventListener('pointerup',endDrag);svg.addEventListener('pointercancel',endDrag);
 svg.addEventListener('dblclick',e=>{const r=svg.getBoundingClientRect();zoomTo(2,view.x+(e.clientX-r.left)/r.width*view.w,view.y+(e.clientY-r.top)/r.height*view.h)});
 svg.addEventListener('wheel',e=>{if(!e.ctrlKey)return;e.preventDefault();const r=svg.getBoundingClientRect();zoomTo(e.deltaY<0?1.25:0.8,view.x+(e.clientX-r.left)/r.width*view.w,view.y+(e.clientY-r.top)/r.height*view.h)},{passive:false});
 ui.zoomIn.onclick=()=>zoomTo(2);ui.zoomOut.onclick=()=>zoomTo(.5);ui.reset.onclick=()=>{view={x:0,y:0,w:W,h:H};applyView()};
 ui.placeFilter.oninput=renderList;
 if(typeof ResizeObserver==='function')new ResizeObserver(()=>drawMarkers()).observe(shell);
 return {
  setData(locs,landPath,dotPath){locations=locs;land.setAttribute('d',landPath||'');if(!svg.querySelector('#litGlow')){const glow=svgEl('radialGradient',{id:'litGlow'});for(const [offset,alpha] of [[0,.95],[.4,.5],[1,0]])glow.append(svgEl('stop',{offset,'stop-color':'#ffc93d','stop-opacity':alpha}));land.before(glow)}if(dotPath&&!svg.querySelector('.map-dots'))land.after(svgEl('path',{class:'map-dots',d:dotPath}));ready=true;applyView()},
  get ready(){return ready},
  update(rows,{keepSelection=true}={}){
   groups=groupRowsByPlace(rows,locations);
   if(!keepSelection||!groups.places.some(p=>p.key===selected)){selected=null;selectedRow=null}
   drawMarkers();renderList();renderSpotlight();renderCounts();
  },
  litPlaces:()=>groups.places.filter(p=>onSale(p.rows)).length,
  select,
  get selected(){return selected},
  counts:()=>({places:groups.places.length,mapped:groups.places.reduce((s,p)=>s+p.rows.length,0),unmapped:groups.unmapped.length,special:groups.special.length}),
 };
}
