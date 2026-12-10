import {renderDrawReveal} from './cwl-raffle-reveal.mjs?grind-public=1';
import {eventIdFromHash,validatePublicSnapshot} from './grind-public-view.mjs';
import {grindObsidianModel} from './grind-obsidian-model.mjs';
import {icon,n,add,button,fmt,identity,overview,goalCard,member,createShell} from './grind-obsidian-components.mjs';
const date=x=>typeof x==='string'&&Number.isFinite(Date.parse(x))?new Date(x).toLocaleString('de-AT',{timeZone:'Europe/Vienna',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}):'Noch kein belegter Stand';
const day=x=>/^\d{4}-\d{2}-\d{2}$/.test(x||'')?x.split('-').reverse().join('.'):x||'';
const sourceNames={donations:'Spenden',wars:'Clankriege',raid:'Raid',battle:'Ranked / Multiplayer',games:'Clanspiele'};
export function mountObsidianPublic({root,read,win=window,refreshMs=60000}){
 let id=null,snapshot=null,model=null,chosen=null,active='overview',query='',filter=false,pending=false,failed=false,unavailable=false,generation=0,controller=null,timer=null,destroyed=false,dialogState=null;
 let teamOffset=0,layoutTeam=null,resizeFrame=null;
 const routes=[['overview','Übersicht','overview'],['players','Spieler','users'],['event','Event','trophy']];
 // Navigation origin is presentation only, never an authentication signal.
 // Consume the URL marker so even a manually copied address remains public-only.
 const openedFromPlanner=new URLSearchParams(win.location.search).get('from')==='planner';
 const fromPlanner=openedFromPlanner||win.history?.state?.grindPlannerReturn===true;
 if(openedFromPlanner){try{const clean=new URL(win.location.href);clean.searchParams.delete('from');win.history.replaceState({...win.history.state,grindPlannerReturn:true},'',clean.href)}catch{}}
 const shell=createShell(root,{routes,onRoute:navigate,returnToPlanner:fromPlanner}),{main,dialog,notice}=shell;
 const storageKey=()=> 'cwl-grind-player:'+id;
 const readChoice=()=>{try{return win.localStorage.getItem(storageKey())}catch{return null}};
 function remember(ref){chosen=ref;try{if(ref)win.localStorage.setItem(storageKey(),ref);else win.localStorage.removeItem(storageKey())}catch{}}
 function closeDialog(){const wasReplay=dialogState?.kind==='replay';dialogState=null;if(dialog.open)dialog.close();else dialog.removeAttribute('open');if(wasReplay)dialog.replaceChildren()}
 dialog.addEventListener('close',()=>{if(dialogState?.kind==='replay')dialog.replaceChildren();dialogState=null});
 function showDialog(label){dialog.setAttribute('aria-label',label);if(!dialog.open){if(typeof dialog.showModal==='function')dialog.showModal();else dialog.setAttribute('open','')}}
 const closeButton=()=>button('Schließen',closeDialog,'quiet','close');
 function choose(p){remember(p.id);closeDialog();navigate('overview')}
 function navigate(route){if(!routes.some(r=>r[0]===route))return;active=route;query='';filter=false;teamOffset=0;closeDialog();render();win.scrollTo?.({top:0,behavior:'auto'})}
 function pick(){if(!model)return;dialogState={kind:'pick'};dialog.replaceChildren();const head=add(n('div','','dialog-title'),n('h2','Spieler auswählen'),closeButton()),input=n('input'),list=n('div','','dialog-list');input.type='search';input.placeholder='Spieler suchen …';input.setAttribute('aria-label','Spieler suchen');function update(){list.replaceChildren();for(const p of model.players.filter(p=>p.name.toLocaleLowerCase('de-AT').includes(input.value.toLocaleLowerCase('de-AT')))){const b=button(p.name,()=>choose(p),p.id===chosen?'selected':'');b.append(n('small',p.tickets+' Lose'));list.append(b)}if(!list.children.length)list.append(n('p','Keine Spieler gefunden.','empty'))}input.oninput=update;update();dialog.append(head,input,list);showDialog('Spieler auswählen');input.focus()}
 function sources(p){const list=n('div','','source-list');for(const [key,label] of Object.entries(sourceNames)){const s=p?.sources?.[key],value=date(s?.lastObservedAt)+(s?.quality==='partial'?' · teilweise':s?.kind==='ended_raid_evidence'&&s.lastObservedAt?' · Endstand':'');list.append(add(n('div','','source-line'),n('span',label),n('span',value)))}return list}
 function inspect(p){dialogState={kind:'player',id:p.id};dialog.replaceChildren();const goals=n('div','','inspect-goals');for(const g of p.goals)goals.append(goalCard(g));const info=add(n('div','','inspect-info'),n('strong',p.met+' / '+p.categoryCount+' '+p.unitName),n('strong',p.tickets+' Lose','gold')),details=n('details');details.append(n('summary','Datenaktualität'),sources(p));dialog.append(add(n('div','','dialog-title'),identity(p),closeButton()),info,goals,details,button(p.id===chosen?'Auswahl beibehalten':'Als meinen Spieler wählen',()=>choose(p),'primary','check'));showDialog(p.name+' · Fortschritt')}
 function freshness(){dialogState={kind:'freshness'};const p=model?.players.find(p=>p.id===chosen);dialog.replaceChildren(add(n('div','','dialog-title'),n('h2','Datenaktualität'),closeButton()),n('p','Eventstand: '+date(model?.refreshedAt),'muted'),n('p','Ein aktueller Eventstand ist keine Garantie für vollständige Aktivitätsdaten. Clankriege und Raids werden erst nach Abschluss gewertet.','muted'));if(p)dialog.append(sources(p));dialog.append(button('Aktualisieren',()=>{closeDialog();refresh()},'primary','clock'));showDialog('Datenaktualität')}
 function heading(title,sub){const h=n('div','','intro'),left=n('div'),meta=add(n('div','','meta'),n('span',model.clanName||'GOLDPASS GRIND','eyebrow gold'),n('span','·'),n('span',model.startAt?date(model.startAt)+' – '+date(model.endAt)+' · Lokalzeit AT':day(model.start)+' – '+day(model.end)));left.append(meta,n('h1',title),n('p',sub,'muted'));h.append(left,button('Datenstand · '+date(model.refreshedAt),freshness,'quiet source-button','clock'));return h}
 function team(all=false){
  const section=n('section','','team'),title=n('div','','section-title'),head=add(n('div'),n('h2',all?'Alle Spieler':'Clan-Fortschritt'),n('small',model.participantCount+' Teilnehmer · '+model.qualifiedCount+' qualifiziert · '+model.totalTickets+' Lose'));
  const search=n('input');search.type='search';search.placeholder='Spieler suchen';search.setAttribute('aria-label','Spieler suchen');search.value=query;
  const f=button('Qualifizierte',()=>{filter=!filter;teamOffset=0;f.setAttribute('aria-pressed',String(filter));fill()},'quiet');f.setAttribute('aria-pressed',String(filter));
  title.append(head,add(n('div','','toolbar'),add(n('label','','search'),icon('search'),search),f));
  const grid=n('div','','team-grid'+(all?' all-grid':'') ),pager=n('nav','','team-pager'),info=n('span','','team-page-info');
  pager.setAttribute('aria-label','Spielerseiten');info.setAttribute('aria-live','polite');
  let size=1,rows=[],cards=[];
  const prev=button('Zurück',()=>step(-1),'quiet'),next=button('Weiter',()=>step(1),'quiet');
  prev.prepend(icon('chevron'));next.append(icon('chevron'));prev.classList.add('previous-page');next.classList.add('next-page');
  pager.append(prev,info,next);pager.hidden=true;section.append(title,grid,pager);
  function step(direction){if(!rows.length)return;teamOffset=Math.max(0,Math.min(teamOffset+direction*size,Math.floor((rows.length-1)/size)*size));paint(direction)}
  function paint(direction=0){
   teamOffset=Math.floor(Math.min(teamOffset,Math.max(0,rows.length-1))/size)*size;
   grid.replaceChildren(...cards.slice(teamOffset,teamOffset+size));
   if(!rows.length)grid.append(n('p','Keine Spieler gefunden.','empty'));
   const total=Math.max(1,Math.ceil(rows.length/size)),current=Math.floor(teamOffset/size)+1;
   info.textContent='Seite '+current+' von '+total+' · '+(rows.length?teamOffset+1:0)+'–'+Math.min(teamOffset+size,rows.length)+' von '+rows.length;
   prev.disabled=current<=1;next.disabled=current>=total;pager.hidden=total<=1;
   if(direction&&!win.matchMedia('(prefers-reduced-motion: reduce)').matches&&grid.animate)grid.animate([{opacity:.55,transform:'translateX('+(direction*12)+'px)'},{opacity:1,transform:'translateX(0)'}],{duration:180,easing:'ease-out'});
  }
  function fill(){
   rows=model.players.filter(p=>(!filter||p.qualified)&&p.name.toLocaleLowerCase('de-AT').includes(query.toLocaleLowerCase('de-AT')));
   cards=rows.map(p=>member(p,inspect));grid.replaceChildren(...cards);
   if(all||!win.matchMedia('(min-width: 1280px)').matches||!rows.length){pager.hidden=true;if(!rows.length)grid.append(n('p','Keine Spieler gefunden.','empty'));return}
   // Measure actual cards in the current grid, not a hard-coded count.
   // This synchronous layout pass is followed by slicing before the next paint.
   pager.hidden=false;info.textContent='Seite 1 von 1';
   const style=win.getComputedStyle(grid),cols=Math.max(1,style.gridTemplateColumns.trim().split(/\s+/).length);
   const gap=parseFloat(style.rowGap)||0,cardHeight=Math.max(1,...cards.map(card=>card.getBoundingClientRect().height));
   const top=grid.getBoundingClientRect().top+(win.scrollY||0),reserve=pager.getBoundingClientRect().height+48;
   const available=win.innerHeight-top-reserve;
   size=Math.max(1,Math.floor((available+gap)/(cardHeight+gap)))*cols;
   paint();
  }
  search.oninput=()=>{query=search.value;teamOffset=0;fill()};
  layoutTeam=fill;return section;
 }
 function replay(o=model?.replacementDraws.at(-1)||model?.official){
  if(!o)return;
  const previous=o!==(model.replacementDraws.at(-1)||model.official);
  const winner=model.players.find(p=>p.id===o.winnerId);if(!winner)return;
  const names=new Map(model.players.map(p=>[p.id,p.name]));
  const rows=o.pool.map(p=>({tag:p.id,name:names.get(p.id),tickets:p.tickets}));
  if(rows.some(p=>!p.name))return;
  dialogState={kind:'replay'};
  dialog.replaceChildren(add(n('div','','dialog-title'),n('h2','Offizielle Ziehung · Wiedergabe'),closeButton()),
   n('p','Die Ziehung ist bereits abgeschlossen. Die Animation zeigt nur das gespeicherte Ergebnis.','muted'),
   renderDrawReveal({winnerName:winner.name,winnerTag:winner.id,rows,ticket:o.ticket,animate:true,weighted:rows.some(p=>p.tickets!==1),publicReplay:true,forfeited:previous||model.prizeStatus==='unawarded',pendingReview:!previous&&model.prizeStatus==='pending',subtitle:(previous?'Frühere Ziehung · Gewinn verfallen · ':'Gespeichert am ')+date(o.drawnAt)}));
  showDialog('Offizielle Ziehung · Wiedergabe');
 }
 function official(){
  if(model.closedAt)return add(n("section","","surface official-result"),n("span","OFFIZIELLES ERGEBNIS","eyebrow gold"),n("h2","Ohne Gewinner abgeschlossen"),n("p","Keine gültigen Lose vorhanden. Es wurde kein Gewinner gezogen."),n("small","Gespeichert am "+date(model.closedAt)));
  if(!model.official)return null;
  const rounds=[model.official,...model.replacementDraws],o=rounds.at(-1),p=model.players.find(x=>x.id===o.winnerId),total=o.pool.reduce((sum,e)=>sum+e.tickets,0);
  const section=add(n('section','','surface official-result'),n('span','OFFIZIELLES ERGEBNIS','eyebrow gold'),n('h2',model.prizeStatus==='unawarded'?'Ohne Gewinnvergabe abgeschlossen':p?.name||'Gezogener Spieler'),n('p',(model.prizeStatus==='unawarded'?'Letzte Ziehung: '+p.name+' · ':'')+'Gewinnlos '+(o.ticket+1)+' von '+total),n('small','Gespeichert am '+date(o.drawnAt)),...(model.prizeStatus?[n('p',model.prizeStatus==='confirmed'?'Gewinnfreigabe bestätigt':model.prizeStatus==='unawarded'?'Keine weiteren gültigen Lose vorhanden.':'Gewinnübergabe noch offen','muted')]:[]),button('Ziehung ansehen',()=>replay(o),'primary','trophy'));
  if(rounds.length>1){
   const h=n('details');h.append(n('summary','Bisherige Ziehungen'));
   for(const [i,d] of rounds.slice(0,-1).entries()){const player=model.players.find(x=>x.id===d.winnerId);h.append(n('p',(i?'Nachziehung '+i:'Erste Ziehung')+' · '+player.name+' · Gewinn verfallen','muted'),button('Wiedergabe '+(i+1),()=>replay(d),'quiet','trophy'))}
   section.append(h);
  }
  return section;
 }
 function overviewPage(page){page.append(heading(model.title,model.ruleSummary+' · bis zu '+model.maximumTickets+' Lose pro Spieler'));const result=official();if(result)page.append(result);const layout=n('div','','main-layout'),left=n('div','','left'),p=model.players.find(p=>p.id===chosen);if(p){const g=n('div','','goals');for(const x of p.goals)g.append(goalCard(x));left.append(overview(p,model,{pick,event:()=>navigate('event')}),add(n('div','','section-title'),add(n('div'),n('h2','Aktivitätsziele'),n('small',p.met+' von '+p.categoryCount+' '+p.unitName+' erfüllt · '+p.statusText))),g)}else left.append(add(n('section','','surface empty-personal'),n('h2','Mein Fortschritt'),n('p','Wähle deinen Spieler aus. Die Auswahl bleibt auf diesem Gerät gespeichert.','muted'),button('Spieler auswählen',pick,'primary','users')));layout.append(left,team());page.append(layout)}
 function playersPage(page){page.append(heading('Teilnehmer','Fortschritt und Losstand aller Spieler'),team(true))}
 function eventPage(page){page.append(heading('Event & Regeln','Teilnahmebedingungen und offizielle Verlosung'),add(n('div','','surface event-prize'),n('span','GEWINN','eyebrow gold'),n('h2','Goldpass'),n('p','Ein Goldpass · jedes gültige Los hat bei der Ziehung dieselbe Chance.','muted')));const result=official();if(result)page.append(result);const rules=n('div','','rule-grid'),pairs=[['Qualifikation',model.ruleSummary+(model.goalMode?'. Jedes Ziel zählt einzeln.':'. Alle Ziele innerhalb einer Kategorie müssen erfüllt sein.')],['Grundlose',(model.bonus?.baseTickets??1)+' Los(e) nach bestätigter Qualifikation.'],['Bonuslose',model.bonus?'Bis zu '+model.bonus.cap+' zusätzliche Lose nach den festgelegten Eventregeln.':'Keine Bonuslose vorgesehen.'],['Offizielle Ziehung',model.official?'Jede Ziehung bleibt gespeichert. Bei einer Nachziehung werden die Lose des bisherigen Gewinners entfernt.':'Das Ergebnis erscheint nach der offiziellen Ziehung.']];if(!model.official||model.prizeStatus)pairs.push(['Gewinnübergabe','Die Discord-Mitgliedschaft wird nur beim gezogenen Spieler geprüft und ist für die Gewinnfreigabe erforderlich. Eine vorherige Einzelprüfung aller Teilnehmer entfällt.']);if(model.manual.length)pairs.push(['Zusätzliche Pflichtbedingungen',model.manual.map(r=>r.label).join(' · ')]);if(model.onePerPerson)pairs.push(['Mehrere Accounts','Je zugeordneter Person zählt ein qualifizierter Account. Leistungen werden nicht zusammengezählt.']);if(model.bonus?.extraCategories)pairs.push([model.goalMode?'Zusätzliche Ziele':'Zusätzliche Kategorien',model.goalMode?'Weitere erfüllte Wahlziele können Bonuslose bringen.':'Weitere Wahlkategorien können Bonuslose bringen.']);if(model.bonus?.performance?.length)pairs.push(['Leistungsbonus',model.bonus.performance.map(r=>(model.players[0]?.goals.find(g=>g.metric===r.metric)?.label||r.metric)+': '+fmt(r.minimum)).join(' · ')]);for(const [a,b] of pairs)rules.append(add(n('section','','surface rule'),n('h3',a),n('p',b,'muted')));page.append(rules)}
 const pages={overview:overviewPage,players:playersPage,event:eventPage};
 function updateNotice(){root.setAttribute('aria-busy',String(pending));notice.replaceChildren();notice.hidden=!failed&&!(snapshot&&!snapshot.official&&Date.now()-Date.parse(snapshot.refreshedAt)>15*60000);if(!notice.hidden)notice.append(n('span','Fortschrittsstand möglicherweise veraltet. '+(failed?'Aktualisierung fehlgeschlagen.':'Datenquellen können später aktualisiert werden.')),button('Erneut versuchen',refresh,'quiet'))}
 function render(){layoutTeam=null;document.documentElement.classList.add('interactive');shell.nav(active);shell.eventName.textContent=model?.clanName||model?.title||'';shell.badge.textContent=model?.official||model?.closedAt?'ABGESCHLOSSEN':model?.startAt?Date.now()<Date.parse(model.startAt)?'GEPLANT':Date.now()>=Date.parse(model.endAt)?'BEENDET':'AKTIV':'EVENT';updateNotice();if(!model){const text=pending?'Event wird geladen …':!id?'Öffne den vollständigen Eventlink aus deinem Clan.':unavailable?'Dieser Eventlink ist nicht verfügbar oder wurde deaktiviert.':'Event konnte nicht geladen werden.';const p=add(n('section','','surface empty-personal'),n('h1','Goldpass Grind'),n('p',text,'muted'));if(id&&!pending&&!unavailable)p.append(button('Erneut versuchen',refresh,'primary'));main.replaceChildren(p);return}const focused=document.activeElement?.type==='search'&&main.contains(document.activeElement);const page=n('div','','page');pages[active](page);page.append(add(n('footer','','footer'),n('span','Goldpass Grind · Eventstand '+date(model.refreshedAt)),n('span','Ohne Anmeldung · beobachtete Aktivität')));main.replaceChildren(page);layoutTeam?.();if(focused)main.querySelector('input[type=search]')?.focus({preventScroll:true})}
 function schedule(){win.clearTimeout(timer);if(!destroyed&&id&&!document.hidden&&!unavailable)timer=win.setTimeout(refresh,refreshMs)}
 async function refresh(){if(!id||pending||destroyed)return;const current=generation;pending=true;failed=false;controller=new AbortController();if(!snapshot)render();else updateNotice();try{const x=await read(id,controller.signal);if(current!==generation||destroyed)return;if(x===null){snapshot=null;model=null;unavailable=true;closeDialog();render();return}const next=validatePublicSnapshot(x),changed=!snapshot||JSON.stringify(next)!==JSON.stringify(snapshot);snapshot=next;model=grindObsidianModel(snapshot);unavailable=false;if(chosen&&!model.players.some(p=>p.id===chosen))remember(null);if(changed){render();if(dialogState?.kind==='player'){const p=model.players.find(p=>p.id===dialogState.id);if(p)inspect(p);else closeDialog()}else if(dialogState?.kind==='freshness')freshness()}}catch{if(current===generation&&!destroyed)failed=true}finally{if(current===generation&&!destroyed){pending=false;if(!snapshot)render();else updateNotice();schedule()}}}
 function route(){generation++;controller?.abort();win.clearTimeout(timer);id=eventIdFromHash(win.location.hash);snapshot=null;model=null;pending=false;failed=false;unavailable=false;active='overview';query='';filter=false;teamOffset=0;chosen=id?readChoice():null;closeDialog();render();if(id)refresh()}
 function visibility(){if(document.hidden)win.clearTimeout(timer);else if(id&&!unavailable)refresh()}
 function resize(){if(resizeFrame!==null)win.cancelAnimationFrame(resizeFrame);resizeFrame=win.requestAnimationFrame(()=>{resizeFrame=null;layoutTeam?.()})}
 win.addEventListener('resize',resize);win.addEventListener('hashchange',route);document.addEventListener('visibilitychange',visibility);route();
 return {refresh,destroy(){destroyed=true;generation++;layoutTeam=null;if(resizeFrame!==null)win.cancelAnimationFrame(resizeFrame);win.removeEventListener('resize',resize);controller?.abort();win.clearTimeout(timer);closeDialog();win.removeEventListener('hashchange',route);document.removeEventListener('visibilitychange',visibility)}};
}
