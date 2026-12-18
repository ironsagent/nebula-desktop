/* Nebula for Mac. The Nebula daily page, with live briefs from the engine's
   feed (cached for offline), Explore built from real topics, and desktop
   extras. Everything the person writes stays in this app's storage. */
{
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const load=(k,d)=>{try{return JSON.parse(localStorage.getItem(k))??d}catch{return d}};
/* every save of your own data marks it for the App Sync backup (onSave is set further down) */
let onSave=null,quietSave=false;
const keep=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch{}if(!quietSave)onSave?.(k)};
const clock=t=>{const[h,m]=t.split(':').map(Number);return (h%12||12)+':'+String(m).padStart(2,'0')+(h<12?' AM':' PM')};
const mins=t=>{const[h,m]=t.split(':').map(Number);return h*60+m};
/* the Mac's own time zone, so refresh times follow you when you travel */
const nowMins=()=>{const d=new Date();return d.getHours()*60+d.getMinutes()};
const ZONE=(()=>{try{return Intl.DateTimeFormat().resolvedOptions().timeZone.split('/').pop().replace(/_/g,' ')}catch{return 'local'}})();
const dayKey=()=>{const d=new Date();return d.getFullYear()+'-'+(d.getMonth()+1)+'-'+d.getDate()};
const longDate=iso=>{const[y,m,d]=iso.split('-').map(Number);return new Date(y,m-1,d).toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric'})};
const hm=t=>new Date(t).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'});
const MAX=5;

/* desktop bridge: present in the app, absent in a plain browser (tests) */
const T=window.__TAURI__,desk=!!T?.core;
const invoke=(c,a)=>T.core.invoke(c,a);
const openLink=u=>{if(!/^https?:\/\//.test(u))return;desk?T.opener.openUrl(u).catch(()=>{}):window.open(u,'_blank','noopener')};

/* ---------- live briefs: the Brief Log, through the sheet's Nebula connection ---------- */
let FEED=load('neb.feed.today',null),EXPLORE=load('neb.feed.explore',null),VIDS=load('neb.feed.videos',{at:0,byTopic:{}}),fstate=load('neb.feed.state',{at:0,ok:false,err:''});
let CHANNELS=[];
/* one call to the sheet script; in a plain browser (tests) the answers come from dev-feed/ */
const call=async(action,extra={})=>{let o;
 if(desk)o=JSON.parse(await invoke('nebula_call',{action,payload:extra}));
 else if(action==='sync-get')o={ok:true,sync:JSON.parse(sessionStorage.getItem('dev.sync')||'null')};
 else if(action==='sync-put'){sessionStorage.setItem('dev.sync',JSON.stringify({at:extra.at,device:extra.device,data:extra.data}));o={ok:true,at:extra.at}}
 else o=await fetch('dev-feed/'+action+'.json',{cache:'no-store'}).catch(()=>{throw new Error('offline')}).then(r=>{if(!r.ok)throw new Error(r.status===404?'not_connected':'HTTP '+r.status);return r.json()});
 if(!o?.ok)throw new Error(o?.error||'failed');return o};
const AI_SECTIONS={early:'Early signals',models:'Models',tools_repos:'Tools and repos',compute_infra:'Compute and infrastructure',builders:'Builders',where_ai_lands:'Where AI is landing',also_today:'Also today',small_shifts:'Small shifts to watch',emerging_shifts:'Emerging shifts',keep_learning:'Keep learning'};
const NOT_TOPICS=new Set(['also_today','small_shifts','keep_learning','tomorrow']);
const TITLE={ai:'AI',markets:'Markets'};
const safeLinks=a=>(Array.isArray(a)?a:[]).filter(l=>/^https:\/\//.test(l?.url||'')).slice(0,3).map(l=>({label:String(l.label||l.domain||'Source').slice(0,80),url:l.url}));
const secOf=(brief,it)=>{const s=String(it.section||'stories');if(brief==='markets'&&s==='today')return ['stories','Markets'];return [s.replace(/[^a-z0-9_]/g,'_'),AI_SECTIONS[s]||s.replace(/_/g,' ').replace(/^./,c=>c.toUpperCase())]};
const pct=v=>typeof v==='number'?(v>0?'+':v<0?'−':'')+Math.abs(v).toFixed(1)+'%':'';
const toEntry=r=>{const secs=new Map();
 for(const it of r.items||[]){if(it.kind==='calendar'||!it.headline)continue;const[key,label]=secOf(r.brief,it);
  if(!secs.has(key))secs.set(key,{key,label,items:[]});secs.get(key).items.push({id:String(it.id||r.date+'-'+r.brief+'-'+secs.size),headline:String(it.headline),summary:String(it.summary||''),links:safeLinks(it.links)})}
 const order=Object.keys(AI_SECTIONS),sections=[...secs.values()].sort((a,b)=>(a.key==='stories'?-1:order.indexOf(a.key))-(b.key==='stories'?-1:order.indexOf(b.key)));
 const e={brief:r.brief,title:TITLE[r.brief]||r.brief,date:r.date,sections};
 if(r.prices&&typeof r.prices==='object'){const d=r.day_change_pct||{},w=r.week_change_pct||{};
  e.portfolio={headers:['ETF','Price','Day','1W'],rows:Object.keys(r.prices).map(f=>[f,'$'+Number(r.prices[f]).toFixed(2),pct(d[f]),pct(w[f])])}}
 return e};
/* the newest record of each brief becomes Today; the last 7 days of sections become Explore topics */
const fromRecords=recs=>{recs=recs.filter(r=>r&&TITLE[r.brief]&&/^\d{4}-\d{2}-\d{2}$/.test(r.date)).sort((a,b)=>b.date.localeCompare(a.date));
 const briefs={},days={};for(const r of recs){const e=toEntry(r);if(!briefs[r.brief])briefs[r.brief]=e;(days[r.brief]??=[]).length<7&&days[r.brief].push(e)}
 const newest=recs[0]?.date,since=newest?new Date(new Date(newest).getTime()-7*864e5).toISOString().slice(0,10):'',topics=new Map();
 for(const r of recs){if(r.date<since)continue;for(const s of toEntry(r).sections){if(NOT_TOPICS.has(s.key))continue;const key=r.brief+':'+s.key;
  if(!topics.has(key))topics.set(key,{key,brief:r.brief,name:s.label,kind:BRIEF_KIND[r.brief],items:[]});const t=topics.get(key);
  for(const it of s.items)if(t.items.length<6&&!t.items.some(x=>x.id===it.id))t.items.push({...it,date:r.date})}}
 return [{v:1,briefs,days},{v:1,topics:[...topics.values()].sort((a,b)=>b.items.length-a.items.length)}]};
const ERR={not_connected:'Connect the sheet in Settings → Connection',denied:'The sheet refused the key. Check it in Settings → Connection',offline:'Offline',bad_url:'That isn’t the sheet’s web app address'};
let fetching=null;
const refresh=(quiet=true)=>fetching||(fetching=(async()=>{document.documentElement.classList.add('syncing');
 try{const o=await call('briefs');const[a,b]=fromRecords(o.records||[]);
  const changed=JSON.stringify(a)!==JSON.stringify(FEED)||JSON.stringify(b)!==JSON.stringify(EXPLORE);
  if(a.briefs&&JSON.stringify(a.briefs)!==JSON.stringify(FEED?.briefs))for(const k in looking)delete looking[k];
  FEED=a;EXPLORE=b;keep('neb.feed.today',a);keep('neb.feed.explore',b);fstate={at:Date.now(),ok:true,err:''};
  await refreshVideos();if(changed)redraw();if(!quiet)toast('Synced. Briefs up to date')}
 catch(err){const m=String(err?.message||err);fstate={...fstate,ok:false,err:m.slice(0,160)};if(!quiet)toast(ERR[m]||(FEED?'Couldn’t sync. Showing your saved copy':'Couldn’t reach the sheet'))}
 finally{document.documentElement.classList.remove('syncing');keep('neb.feed.state',fstate);fetching=null;drawFeedState();markFeedLine()}})());
const refreshVideos=async()=>{if(!CHANNELS.length)return;try{const o=await call('videos',{channels:CHANNELS.map(c=>({handle:c.handle}))}),by={},missing=[];
 for(const ch of o.channels||[]){const c=CHANNELS.find(x=>x.handle.replace(/^@/,'').toLowerCase()===String(ch.handle).toLowerCase());if(!c)continue;if(ch.error)missing.push(c.name);
  for(const v of ch.videos||[]){if(!/^[\w-]{11}$/.test(v.id))continue;(by[c.topic]??=[]).push({id:v.id,title:String(v.title||''),published:String(v.published||''),channel:c.name})}}
 for(const k in by)by[k].sort((a,b)=>b.published.localeCompare(a.published)).splice(8);VIDS={at:Date.now(),byTopic:by,missing};keep('neb.feed.videos',VIDS)}catch{}};
/* the date says how fresh a brief is; a line appears only when something needs you */
const feedLine=()=>{if(!FEED)return ERR[fstate.err]||'Waiting for the first sync';
 return fstate.ok||!fstate.err||fstate.err==='offline'?'':ERR[fstate.err]||'Couldn’t sync. Showing your saved copy'};
const markFeedLine=()=>$$('.fline').forEach(p=>{p.textContent=feedLine();p.hidden=!p.textContent});
const syncBtn='<button class="syncb" data-sync aria-label="Sync now" title="Sync now"><svg viewBox="0 0 24 24"><path d="M19 8a7.5 7.5 0 0 0-13.3-1.5M5 4v3.5h3.5M5 16a7.5 7.5 0 0 0 13.3 1.5M19 20v-3.5h-3.5"/></svg></button>';

/* ---------- content ---------- */
let PLAN=[];
const MED=["Become still. Sit comfortably. Slow your breathing. Put distractions aside.","Release distractions. Recognize what is occupying your mind. Acknowledge those concerns and bring them before God.","Refocus. Remember why you are studying: to know God through His Word, understand His teachings, and grow in obedience.","Become receptive. Ask God to help you understand Scripture accurately and recognize where your life needs to change.","Prepare. Transition into prayer and begin reading."];
const PRAY=["Father, quiet my mind and help me put aside the distractions of this world.","Give me the humility to receive Your Word, the wisdom to understand it, and the courage to apply what I learn.","Holy Spirit, guide me as I read and help me recognize where I need to grow.","Let this time be centered on You, not on my own expectations.","In Jesus’ name, Amen."];
const WEEK=["What did I learn about God?","What did I learn about who I am in Christ?","What behavior or attitude did Scripture challenge?","What did I actually change?","Has my prayer life become more intentional?","What do I still need to work on?"];
const timed=(id,arr,live)=>`<div class="timer"><div class="clock" id="${id}C">5:00</div><button class="btn" data-timer="${id}">Start</button></div>${arr.map(t=>`<p class="${live?'min':''}">${t}</p>`).join('')}`;
const sec=(t,r,body,open)=>`<div class="sec"><button data-sec aria-expanded="${!!open}"><h2>${t}</h2><span>${r}</span></button><div class="in" ${open?'':'hidden'}>${body}</div></div>`;
const asks=a=>a.map(q=>`<div><button class="ask" data-q aria-expanded="false">${esc(q)}</button></div>`).join('');
const passage=([r,v])=>`<p class="small ref">${r}</p><p class="vs">${v.map(([n,t])=>`<sup>${n}</sup>${esc(t)} `).join('')}</p>`;
const romans=day=>{const d=PLAN[day-1];if(!d)return '';
 return sec('Meditation','5 min',timed('med',MED,1),1)+sec('Prayer','5 min',timed('pray',PRAY))+sec('Study',d.r,`
<div class="x"><h3>X · Needs</h3><p>${esc(d.x)}</p></div>
<div class="x"><h3>J · Scripture</h3>${d.p.map(passage).join('')}<p class="small" style="margin-top:12px">World English Bible</p></div>
<div class="x"><h3>D · Get</h3><p>${esc(d.d)}</p><p><b>In context.</b> ${esc(d.k)}</p></div>
<div class="x"><h3>Q · Questions</h3>${asks(d.q)}</div>
<div class="x"><h3>T · Challenge</h3><p>${esc(d.c)}</p></div>`)+(day%7===0&&day<29?sec('Week '+day/7+' reflection','10 min',asks(WEEK)):'')};

/* votes: a person's own up or down on a story; they shape Explore, never the briefs */
let votes=load('neb.votes',{});
const UP='<path d="M12 19V6M6 11.5L12 5.5l6 6"/>',DOWN='<path d="M12 5v13M6 12.5l6 6 6-6"/>';
const voteBar=(id,topic)=>{const v=votes[id]?.v||0;return `<span class="vote"><button data-vote="1" data-item="${esc(id)}" data-topic="${esc(topic)}" aria-pressed="${v===1}" aria-label="More like this"><svg viewBox="0 0 24 24">${UP}</svg></button><button data-vote="-1" data-item="${esc(id)}" data-topic="${esc(topic)}" aria-pressed="${v===-1}" aria-label="Less like this"><svg viewBox="0 0 24 24">${DOWN}</svg></button></span>`};
const story=(it,topic)=>`<div class="story"><h2>${esc(it.headline)}</h2>${it.summary?`<p>${esc(it.summary)}</p>`:''}<div class="foot">${(it.links||[]).map(l=>`<a href="${esc(l.url)}">${esc(l.label)}</a>`).join('')}${voteBar(it.id,topic)}</div></div>`;
const table=p=>p?.headers?.length?`<table><tr>${p.headers.map(h=>`<th>${esc(h)}</th>`).join('')}</tr>${p.rows.map(r=>`<tr>${r.map(c=>`<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</table>`:'';
/* a brief tab shows the newest day; the picker steps back through the last 7 logged days */
const looking={};
const shortDate=iso=>{const[y,m,d]=iso.split('-').map(Number);return new Date(y,m-1,d).toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'})};
const briefPanel=n=>{const all=FEED?.days?.[n.feed]||(FEED?.briefs?.[n.feed]?[FEED.briefs[n.feed]]:[]),e=all.find(x=>x.date===looking[n.id])||all[0];
 if(!e)return `<div class="dhead"><h1>${esc(n.name)}</h1>${syncBtn}</div><p class="sub fline" ${feedLine()?'':'hidden'}>${esc(feedLine())}</p><div class="sec"><p class="small" style="padding:22px 0">Today’s ${esc(n.name)} brief appears here once the engine publishes it.</p></div>`;
 const many=e.sections.length>1;
 const pick=all.length>1?`<select data-look aria-label="Choose a day">${all.map(x=>`<option value="${esc(x.date)}" ${x===e?'selected':''}>${esc(longDate(x.date))}</option>`).join('')}</select>`:'';
 const back=e!==all[0]?`<button class="syncb" data-newest aria-label="Back to the newest brief" title="Back to the newest brief"><svg viewBox="0 0 24 24"><path d="M6 6l6 6-6 6M13 6l6 6-6 6"/></svg></button>`:'';
 return `<div class="dhead"><div class="dpick${pick?' can':''}"><h1>${esc(longDate(e.date))}</h1>${pick}</div>${back}${syncBtn}</div><p class="sub fline" ${feedLine()?'':'hidden'}>${esc(feedLine())}</p>${e!==all[0]?`<p class="small" style="margin-top:6px">An earlier day · ${esc(shortDate(all[0].date))} is the newest.</p>`:''}${table(e.portfolio)}${e.portfolio?'':'<div style="height:14px"></div>'}`+
  e.sections.map(s=>(many?`<p class="label">${esc(s.label)}</p>`:'')+s.items.map(it=>story(it,`${e.brief}:${s.key}`)).join('')).join('')+
  (n.feed==='markets'?'<p class="small" style="margin-top:12px">Not financial advice.</p>':'')};
const topicOf=key=>EXPLORE?.topics?.find(t=>t.key===key);
const vtime=v=>{const d=new Date(v.published);return isNaN(d)?'':d.toLocaleDateString('en-US',{month:'short',day:'numeric'})};
const video=v=>`<a class="vid" href="https://www.youtube.com/watch?v=${esc(v.id)}"><img src="https://i.ytimg.com/vi/${esc(v.id)}/mqdefault.jpg" alt="" loading="lazy"><span><b>${esc(v.title)}</b><span class="small">${esc(v.channel)}${vtime(v)?' · '+vtime(v):''} · YouTube</span></span></a>`;
const fresh=v=>Date.now()-new Date(v.published).getTime()<7*864e5;
const videosFor=key=>{const seen=new Set();return (VIDS.byTopic?.[key]||[]).filter(v=>fresh(v)&&!seen.has(v.channel)&&seen.add(v.channel))};
const watch=key=>{const v=videosFor(key).slice(0,2);return v.length?`<p class="label">Watch</p>${v.map(video).join('')}`:''};
const topicPanel=n=>{const t=topicOf(n.topic);
 return `<div class="dhead"><h1>${esc(n.name)}</h1>${syncBtn}</div><p class="sub fline" ${feedLine()?'':'hidden'}>${esc(feedLine())}</p>`+(t?t.items.map(it=>story(it,t.key)).join('')+watch(t.key):`<div class="sec"><p class="small" style="padding:22px 0">No new stories on this topic in the last week.</p></div>`)};

/* ---------- nebulas (days 0 = ongoing) ---------- */
const KNOWN={spirit:{id:'spirit',plan:'spirit',name:'Spiritual',type:'Spiritual',center:'Romans 8',days:30,day:1,time:'04:00'},markets:{id:'markets',feed:'markets',name:'Markets',type:'Brief',center:'',days:0,time:'09:45'},ai:{id:'ai',feed:'ai',name:'AI',type:'Brief',center:'',days:0,time:'22:45'}};
/* nebulas imported from the web version: its sample Markets and AI become the live briefs */
const modern=n=>{if(!n||typeof n!=='object'||!n.id)return null;if((n.plan==='markets'||n.plan==='ai')&&!n.feed){const{plan,...r}=n;return {...KNOWN[plan],...r,feed:plan}}return 'days'in n?n:null};
let nebs=load('neb.list',Object.values(KNOWN)).map(modern).filter(Boolean);
let log=load('neb.log',[]).filter(e=>!e.sample);
let manual=load('neb.manual',false),openId=null,dirty=false;
const active=()=>{const a=nebs.filter(n=>!n.stopped);return manual?a:a.sort((a,b)=>mins(a.time)-mins(b.time))};
const saved=()=>nebs.filter(n=>n.stopped);
const sorted=()=>active().filter(n=>!n.hidden);
const latest=()=>{const s=sorted().sort((a,b)=>mins(a.time)-mins(b.time)),n=nowMins();return (s.filter(x=>mins(x.time)<=n).pop()||s[s.length-1])?.id};
let cur=latest();
const by=id=>nebs.find(n=>n.id===id);

/* ---------- today ---------- */
const today=$('#today'),timers={};
const stopAll=()=>{for(const k in timers){clearInterval(timers[k].iv);delete timers[k]}};
const mark=()=>$$('#tabs button').forEach(b=>{if(b.dataset.go===cur){b.setAttribute('aria-current','true');const t=$('#tabs');t.scrollLeft=b.offsetLeft-t.offsetLeft-60}else b.removeAttribute('aria-current')});
const go=(id,smooth)=>{const i=sorted().findIndex(n=>n.id===id);if(i<0)return;cur=id;mark();if(smooth)feedDeck.to(i);else{feedDeck?.drop();today.scrollLeft=i*today.clientWidth}};
const dayTitle=(n,d)=>n.plan==='spirit'&&PLAN[d-1]?PLAN[d-1].t:n.center||n.name;
const ending=n=>`<div class="end"><h2>This is the last day of ${esc(n.center||n.name)}</h2><div class="row"><button class="btn" data-end="more">Continue</button><button class="btn q" data-end="new">Start something new</button><button class="btn q" data-end="stop">End</button></div></div>`;
const partList=a=>a?.length?`<ul class="parts">${a.map(p=>`<li><b>${esc(p.title)}${p.minutes?' · '+p.minutes+' min':''}</b><span>${esc(p.what)}</span></li>`).join('')}</ul>`:'';
const written=a=>a.map((p,i)=>sec(esc(p.title),'',String(p.text).split(/\n+/).map(t=>`<p>${esc(t)}</p>`).join(''),!i)).join('');
const waiting=(n,t)=>`<div class="sec"><h2 style="padding:22px 0 10px">${t}</h2>${partList(n.parts)}</div>`;
const panel=n=>{
 if(n.feed)return briefPanel(n);
 if(n.topic)return topicPanel(n);
 if(!n.days)return `<h1>${esc(n.center||n.name)}</h1><p class="sub">Ongoing${n.preview?' · Preview':''}</p>${n.preview?written(n.preview):waiting(n,'Arrives at '+clock(n.time))}`;
 const d=n.day,pre=n.preview&&d===1;
 return `<h1>${esc(dayTitle(n,d))}</h1><select class="day" id="d-${esc(n.id)}" aria-label="Day">${Array.from({length:n.days},(_,i)=>`<option value="${i+1}" ${i+1===d?'selected':''}>${esc(n.center||n.name)} · Day ${i+1} of ${n.days}</option>`).join('')}</select>${n.plan==='spirit'&&d<=30?romans(d):pre?written(n.preview):waiting(n,`Day ${d} arrives at ${clock(n.time)}`)}${d===n.days?ending(n):''}`};
const drawToday=()=>{stopAll();const s=sorted();
 $('#tabs').innerHTML=s.map(n=>`<button data-go="${esc(n.id)}">${esc(n.name)}</button>`).join('');
 today.innerHTML='<div class="track">'+(s.map(n=>`<section class="neb" data-id="${esc(n.id)}" aria-label="${esc(n.name)}">${panel(n)}</section>`).join('')||'<section class="neb"><h1>Nothing in your feed</h1><p class="sub">Follow a topic in Explore, or add a nebula in Settings.</p></section>')+'</div>';mark()};
/* redraw after new feed data, keeping the reader's place and any open timer */
const redraw=()=>{if(!today.hidden&&!Object.keys(timers).length){const p=today.querySelector(`.neb[data-id="${CSS.escape(cur||'')}"]`),y=p?.scrollTop||0;drawToday();go(cur);const q=today.querySelector(`.neb[data-id="${CSS.escape(cur||'')}"]`);if(q)q.scrollTop=y}else dirty=true;if(!$('#explore').hidden&&$('#read').hidden&&$('#maker').hidden)drawShelf()};

/* ---------- journal ---------- */
const monday=t=>{const d=new Date(t);d.setHours(0,0,0,0);d.setDate(d.getDate()-(d.getDay()+6)%7);return d};
const groups=()=>{const w0=monday(Date.now()),g=new Map();for(const e of [...log].sort((a,b)=>b.at-a.at)){const w=monday(e.at),k=Math.round((w0-w)/6048e5);let name;
 if(k<=0)name='This week';else if(k===1)name='Last week';else if(k<4)name='Week of '+w.toLocaleDateString('en-US',{month:'long',day:'numeric'});else name=new Date(e.at).toLocaleDateString('en-US',{month:'long',year:'numeric'});
 g.has(name)?g.get(name).push(e):g.set(name,[e])}return g};
const first=t=>{const s=t.trim().split(/(?<=[.!?])\s|\n/)[0];return s.length>110?s.slice(0,107).trimEnd()+'…':s};
let openG=null;
const drawLog=()=>{const g=[...groups()];$('#entries').innerHTML=g.length?g.map(([k,a])=>{const o=openG===k;return `<div class="past"><button data-g="${esc(k)}" aria-expanded="${o}"><span class="small">${esc(k)}</span>${o?'':a.slice(0,2).map(e=>`<span class="sum">${esc(first(e.text))}</span>`).join('')}</button>${o?a.map(e=>`<div class="entry" data-id="${e.id}"><p class="small">${new Date(e.at).toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric'})}${e.from?' · '+esc(e.from):''}</p>${e.q?`<p class="q">${esc(e.q)}</p>`:''}<p class="t">${esc(e.text)}</p><button data-edit>Edit</button><button data-del>Delete</button></div>`).join(''):''}</div>`}).join(''):'<p class="small">Past entries appear here, grouped by week.</p>'};

/* ---------- settings ---------- */
const status=n=>n.done?'Finished':n.stopped?(n.days?`Day ${n.day} of ${n.days}`:'Stopped'):[clock(n.time),n.hidden?'Hidden':''].filter(Boolean).join(' · ');
const item=n=>{const id=esc(n.id),o=openId===n.id;return `<div class="item ${n.hidden||n.stopped?'off':''}" data-id="${id}"><div class="line">${n.stopped?'':`<button class="grip" aria-label="Move ${esc(n.name)}, use up and down arrows"><svg viewBox="0 0 24 24"><path d="M5 9h14M5 15h14"/></svg></button>`}<button class="name" aria-expanded="${o}"><h2>${esc(n.name)}</h2><span class="small">${status(n)}</span></button></div>${o?`<div class="more">${n.stopped?'':`<label>Refresh time<input type="time" id="t-${id}" data-k="time" value="${esc(n.time)}"></label><label>Show in tabs<input type="checkbox" id="s-${id}" data-k="hidden" ${n.hidden?'':'checked'}></label>`}<div class="row" style="margin:10px 0 0">${n.stopped?`<button class="btn" data-resume>${n.done?'Run again':'Resume'}</button>`:''}${n.feed||n.topic?'':'<button class="btn q" data-share>Share</button>'}${n.stopped?'<button class="btn q" data-del1>Delete</button>':'<button class="btn q" data-stop>Stop</button>'}</div></div>`:''}</div>`};
const drawList=()=>{$('#byTime').hidden=!manual;$('#count').textContent=`${active().length} of ${MAX} · ${ZONE} time`;$('#list').innerHTML=active().map(item).join('');const s=saved();$('#savedH').hidden=!s.length;$('#saved').innerHTML=s.map(item).join('')};
const drawFeedState=()=>{const s=$('#feedState');if(!s)return;s.textContent=fstate.ok?'Connected':FEED?'Saved copy':'Not set up';
 $('#feedInfo').textContent=fstate.ok?`Last synced ${hm(fstate.at)}. Nebula syncs every 30 minutes, at each refresh time, when you open it, and when you press Sync.${backupAt?' Your data was last backed up to the sheet at '+hm(backupAt)+'.':''}${keyProblem?' Your sheet backup was locked by another Mac: paste that Mac’s sync key below to open it.':' Backups are encrypted on this Mac before they reach the sheet.'}${CHANNELS.length&&VIDS.at?` YouTube: ${CHANNELS.length-(VIDS.missing?.length||0)} of ${CHANNELS.length} channels found${VIDS.missing?.length?'; not found: '+VIDS.missing.join(', '):''}.`:''}`:fstate.err==='not_connected'?'Paste the sheet’s web app address and key to get your briefs.':fstate.err?`Last sync didn’t work: ${ERR[fstate.err]||fstate.err}`:'Not synced yet.'};

let tt;const toast=(m,act,label='Undo',ms)=>{const t=$('#toast');t.innerHTML=esc(m)+(act?`<button>${esc(label)}</button>`:'');t.hidden=false;clearTimeout(tt);tt=setTimeout(()=>t.hidden=true,ms||(act?6000:2200));if(act)t.querySelector('button').onclick=()=>{act();t.hidden=true}};
const saveLog=()=>{keep('neb.log',log);drawLog()},saveNebs=()=>{keep('neb.list',nebs);drawList();dirty=true};
const add=(text,q,from)=>{log.unshift({id:Date.now(),at:Date.now(),text,q,from});saveLog();toast('Saved to Journal')};
const snap=()=>{const o=JSON.stringify(nebs);return()=>{nebs=JSON.parse(o);saveNebs();if(!today.hidden)show('today')}};
const show=v=>{for(const x of['today','explore','journal','settings','share'])$('#'+x).hidden=x!==v;
 $('#tabs').hidden=v!=='today';$('.mark').hidden=v==='today';$('header').hidden=v==='explore';
 $$('nav button').forEach(b=>b.dataset.v===v?b.setAttribute('aria-current','page'):b.removeAttribute('aria-current'));
 if(v==='explore')drawShelf();else syncBar();
 if(v==='settings')drawFeedState();
 if(v==='today'){if(dirty){dirty=false;if(!sorted().some(n=>n.id===cur))cur=latest();drawToday()}go(cur)}};

/* ---------- timers ---------- */
const tick=id=>{const t=timers[id],s=Math.ceil(Math.max(0,t.end-Date.now())/1000);paint(id,s);
 if(!s){clearInterval(t.iv);delete timers[id];$(`[data-timer=${id}]`).textContent='Start again';toast(id==='med'?'Meditation done':'Prayer done')}};
const paint=(id,s)=>{const c=$('#'+id+'C');if(!c)return;c.textContent=Math.floor(s/60)+':'+String(s%60).padStart(2,'0');
 if(id==='med'){const k=Math.min(4,Math.floor((300-s)/60));$$('.min').forEach((p,i)=>p.classList.toggle('on',i===k))}};
const toggle=(id,b)=>{const t=timers[id];
 if(t?.iv){clearInterval(t.iv);t.iv=0;t.left=t.end-Date.now();b.textContent='Resume';return}
 const left=t?.left??300000;timers[id]={end:Date.now()+left};timers[id].iv=setInterval(()=>tick(id),250);b.textContent='Pause';tick(id)};

/* Page motion runs on transforms, which the graphics chip moves, instead of changing the scroll position every frame. */
let scrubbing=false;
const calm=matchMedia('(prefers-reduced-motion:reduce)');
let soft=true,slow=0,timing=false;
const pace=()=>{if(timing||!soft)return;timing=true;requestAnimationFrame(a=>requestAnimationFrame(b=>{timing=false;slow=b-a>30?slow+1:Math.max(0,slow-.5);if(slow>6)soft=false}))};
const look=f=>({filter:soft&&f>.02?`blur(${(7*f).toFixed(1)}px)`:'none',opacity:String(1-.5*f)});
const deck=view=>{let t=0,W=0,at=0,live=false,k=null,lit=[];
 const clear=()=>{lit.forEach(e=>{e.getAnimations().forEach(a=>a.cancel());e.style.filter=e.style.opacity=''});lit=[]};
 const focus=p=>{if(calm.matches||!view.firstElementChild?.classList.contains('track'))return;const i=Math.floor(p+.001),q=p-i,f=Math.sin(Math.PI*Math.min(1,Math.max(0,q)));
  if(f<.02){if(lit.length)clear();return}
  const now=[view.firstElementChild.children[i],view.firstElementChild.children[i+1]].filter(Boolean);lit.filter(e=>!now.includes(e)).forEach(e=>e.style.filter=e.style.opacity='');lit=now;for(const e of lit)Object.assign(e.style,look(f))};
 const put=p=>{at=p;k.style.transform=`translate3d(${-p*W}px,0,0)`;focus(p);pace()};
 const open=()=>{clearTimeout(t);if(live){k.style.transition='';lit.forEach(e=>e.getAnimations().forEach(a=>a.cancel()));return}
  k=view.firstElementChild;W=view.clientWidth;const p=view.scrollLeft/W;live=scrubbing=true;view.style.scrollSnapType='none';k.style.willChange='transform';put(p);view.scrollLeft=0};
 const land=i=>{clear();k.style.transform=k.style.transition=k.style.willChange='';view.scrollLeft=i*W;view.style.scrollSnapType='';live=false;setTimeout(()=>{if(!live)scrubbing=false},140)};
 const to=i=>{if(!view.firstElementChild)return;open();if(calm.matches||Math.abs(at-i)<.002)return land(i);
  const from=at,ms=260,q=from-Math.floor(from),f0=Math.sin(Math.PI*q),ease='cubic-bezier(.25,.7,.3,1)',P=k.children,out=P[Math.round(from)===i?(from>i?i+1:i-1):Math.round(from)],inn=P[i];
  clear();view.offsetWidth;k.style.transition=`transform ${ms}ms ${ease}`;at=i;k.style.transform=`translate3d(${-i*W}px,0,0)`;
  const mid=[...P].slice(Math.min(Math.floor(from),i),Math.max(Math.ceil(from),i)+1).filter(e=>e!==out&&e!==inn);lit=[out,inn,...mid].filter(Boolean);mid.forEach(e=>Object.assign(e.style,look(1)));out?.animate([look(f0),look(1)],{duration:ms,easing:ease,fill:'forwards'});inn?.animate([look(f0>.02?f0:1),look(0)],{duration:ms,easing:ease});
  t=setTimeout(()=>land(i),ms+10)};
 const drop=()=>{clearTimeout(t);clear();if(live){live=scrubbing=false;view.style.scrollSnapType='';if(k)k.style.transform=k.style.transition=k.style.willChange=''}};
 let sr=0;view.addEventListener('scroll',()=>{if(live||sr)return;sr=requestAnimationFrame(()=>{sr=0;if(!live&&view.clientWidth)focus(view.scrollLeft/view.clientWidth)})},{passive:true});
 return{open,put,to,drop}};
const feedDeck=deck(today),exDeck=deck($('#shelf'));
const scrub=(bar,dk,done)=>{let d=null,raf=0,x=0;
 const frame=()=>{raf=0;if(!d?.on)return;let again=false;
  if(x>d.right-30&&bar.scrollLeft<d.max){bar.scrollLeft+=5;again=true}else if(x<d.left+30&&bar.scrollLeft>0){bar.scrollLeft-=5;again=true}
  const X=x+bar.scrollLeft,c=d.c,n=c.length-1;let p=0;
  if(X>=c[n])p=n;else if(X>c[0]){const i=c.findIndex(v=>v>X)-1,t=(X-c[i])/(c[i+1]-c[i]),u=Math.min(1,Math.max(0,(t-.18)/.64));p=i+u*u*(3-2*u)}
  dk.put(p);const i=Math.round(p);if(i!==d.i){d.i=i;[...bar.children].forEach((e,j)=>j===i?e.setAttribute('aria-current','true'):e.removeAttribute('aria-current'))}
  if(again)ask()};
 const ask=()=>{if(!raf)raf=requestAnimationFrame(frame)};
 bar.addEventListener('pointerdown',e=>{if(e.button||bar.children.length<2)return;d={id:e.pointerId,x:e.clientX,on:false,i:-1}});
 bar.addEventListener('pointermove',e=>{if(!d||e.pointerId!==d.id)return;x=e.clientX;if(!d.on){if(Math.abs(x-d.x)<7)return;
   const q=bar.getBoundingClientRect();d.left=q.left;d.right=q.right;d.max=bar.scrollWidth-bar.clientWidth;d.c=[...bar.children].map(k=>{const r=k.getBoundingClientRect();return r.left+r.width/2+bar.scrollLeft});d.on=true;try{bar.setPointerCapture(d.id)}catch{}dk.open()}ask()});
 const end=()=>{if(!d)return;const{on,i}=d;d=null;if(on){cancelAnimationFrame(raf);raf=0;done(Math.max(0,i))}};
 bar.addEventListener('pointerup',end);bar.addEventListener('pointercancel',end)};
scrub($('#tabs'),feedDeck,i=>go(sorted()[i].id,true));

/* links open in your browser, never inside the app */
document.addEventListener('click',e=>{if(e.target.closest('[data-sync]')){e.preventDefault();return syncAll(false)}const a=e.target.closest('a[href]');if(!a)return;e.preventDefault();openLink(a.href)});

/* votes anywhere (feed, topic pages) */
const vote=b=>{const id=b.dataset.item,v=+b.dataset.vote,old=votes[id]?.v||0,topic=b.dataset.topic,t=topicOf(topic);
 if(old===v)delete votes[id];else votes[id]={v,topic,at:Date.now()};keep('neb.votes',votes);
 if(old!==v)note(v>0?'up':'down',{kind:t?.kind||BRIEF_KIND[topic.split(':')[0]],center:t?.name||topic});
 const bar=b.closest('.vote');bar.querySelectorAll('button').forEach(x=>x.setAttribute('aria-pressed',String((votes[id]?.v||0)===+x.dataset.vote)))};

/* ---------- today events ---------- */
today.addEventListener('change',e=>{if(e.target.matches('[data-look]')){const p=e.target.closest('.neb'),n=by(p.dataset.id);looking[n.id]=e.target.value;p.innerHTML=panel(n);p.scrollTop=0;p.querySelector('[data-look]')?.focus({preventScroll:true});return}
 if(!e.target.matches('.day'))return;const n=by(e.target.closest('.neb').dataset.id);n.day=+e.target.value;saveNebs();dirty=false;stopAll();const p=e.target.closest('.neb');p.innerHTML=panel(n);p.scrollTop=0;$('#d-'+CSS.escape(n.id)).focus({preventScroll:true})});
today.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const n=by(b.closest('.neb')?.dataset.id),D=b.dataset;if(!n)return;
 if('newest'in D){delete looking[n.id];const p=b.closest('.neb');p.innerHTML=panel(n);p.scrollTop=0;return}
 if(D.vote)vote(b);
 else if('sec'in D){const was=b.getAttribute('aria-expanded')==='true';b.closest('.neb').querySelectorAll('[data-sec]').forEach(x=>{x.setAttribute('aria-expanded','false');x.nextElementSibling.hidden=true});if(!was){b.setAttribute('aria-expanded','true');b.nextElementSibling.hidden=false}b.scrollIntoView({block:'nearest'})}
 else if(D.timer)toggle(D.timer,b);
 else if('q'in D){const w=b.parentNode,f=w.querySelector('.ans');if(f)f.hidden=!f.hidden;else{w.insertAdjacentHTML('beforeend','<div class="ans"><textarea aria-label="Your thoughts"></textarea><div class="row"><button class="btn" data-keep>Save</button></div></div>');w.querySelector('textarea').focus()}b.setAttribute('aria-expanded',String(!w.querySelector('.ans').hidden))}
 else if('keep'in D){const a=b.closest('.ans'),t=a.querySelector('textarea'),v=t.value.trim();if(!v)return t.focus();const q=a.parentNode.querySelector('.ask');add(v,q.dataset.q==='free'?'':q.textContent,n.days?`${n.center||n.name}, Day ${n.day}`:n.name);note('wrote',n);a.remove();q.setAttribute('aria-expanded','false')}
 else if(D.end==='more'){note('finished',n);b.closest('.end').innerHTML=`<h2>Continue for</h2><div class="row">${[7,14,30].map(k=>`<button class="btn q" data-add="${k}">${k} days</button>`).join('')}</div><label class="small" for="nextC">Next focus</label><input id="nextC" maxlength="60" value="${esc(n.center||n.name)}">`}
 else if(D.add){const c=$('#nextC').value.trim(),u=snap();n.day=n.days+1;n.days+=+D.add;if(c)n.center=c;saveNebs();show('today');toast(`Continues to Day ${n.days}`,u)}
 else if(D.end==='new'){show('explore');openMaker({time:n.time,after:n.id})}
 else if(D.end==='stop'){const u=snap();note('finished',n);n.done=n.stopped=true;saveNebs();show('today');toast('Ended. It’s in Saved',u)}});
let st;today.addEventListener('scroll',()=>{clearTimeout(st);st=setTimeout(()=>{if(!scrubbing&&!today.hidden&&today.clientWidth){cur=sorted()[Math.round(today.scrollLeft/today.clientWidth)]?.id??cur;mark()}},90)});
$('#tabs').addEventListener('click',e=>{const b=e.target.closest('button');if(b)go(b.dataset.go,true)});
today.addEventListener('dblclick',e=>{const d=e.target.closest('.dpick');if(!d)return;const p=d.closest('.neb'),n=by(p.dataset.id);if(!n||!looking[n.id])return;delete looking[n.id];p.innerHTML=panel(n);p.scrollTop=0});
today.addEventListener('keydown',e=>{if(/TEXTAREA|INPUT|SELECT/.test(e.target.tagName))return;const d={ArrowRight:1,ArrowLeft:-1}[e.key];if(!d)return;const s=sorted(),n=s[s.findIndex(x=>x.id===cur)+d];e.preventDefault();if(n)go(n.id,true)});
addEventListener('resize',()=>{if(!today.hidden)go(cur)});
$$('nav button').forEach(b=>b.onclick=()=>{if(b.dataset.v==='explore'&&!$('#explore').hidden)pickX('you');show(b.dataset.v)});
$('#gear').onclick=()=>show($('#settings').hidden?'settings':'today');

/* ---------- journal events ---------- */
const free=$('#free');free.value=load('neb.draft','');free.oninput=()=>keep('neb.draft',free.value);
$('#saveFree').onclick=()=>{const v=free.value.trim();if(!v)return free.focus();add(v);free.value='';keep('neb.draft','')};
$('#entries').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;
 if(b.dataset.g){openG=openG===b.dataset.g?null:b.dataset.g;return drawLog()}
 const w=b.closest('.entry'),x=log.find(l=>l.id==w.dataset.id);
 if('del'in b.dataset){const old=[...log];log=log.filter(l=>l!==x);saveLog();toast('Deleted',()=>{log=old;saveLog()})}
 else if('edit'in b.dataset){w.querySelector('.t').outerHTML=`<textarea class="t" aria-label="Edit entry">${esc(x.text)}</textarea>`;b.textContent='Save';delete b.dataset.edit;b.dataset.done='';w.querySelector('textarea').focus()}
 else{const v=w.querySelector('textarea').value.trim();if(v)x.text=v;saveLog()}});

/* ---------- settings events ---------- */
const list=$('#list'),of=e=>by(e.target.closest('.item')?.dataset.id);
const ids=()=>[...list.children].map(x=>x.dataset.id);
const setOrder=a=>{nebs=a.map(by).concat(saved());manual=true;keep('neb.manual',true);saveNebs()};
const full=()=>active().length>=MAX;
list.addEventListener('change',e=>{const n=of(e),k=e.target.dataset.k;if(!n||!k)return;if(k==='time'){if(!e.target.value)return;n.time=e.target.value}else n[k]=!e.target.checked;const id=e.target.id;saveNebs();document.getElementById(id)?.focus()});
$('#settings').addEventListener('click',e=>{const pb=e.target.closest('[data-pane]');if(pb){const p=$('#'+pb.dataset.pane),o=p.hidden;p.hidden=!o;pb.setAttribute('aria-expanded',String(o));return}
 const n=of(e),b=e.target.closest('button');if(!n||!b)return;const D=b.dataset;
 if(b.classList.contains('name')){openId=openId===n.id?null:n.id;drawList()}
 else if('stop'in D){const u=snap();note('stopped',n);n.stopped=true;saveNebs();toast('Moved to Saved',u)}
 else if('resume'in D){if(full())return toast('Five is the limit. Stop one first');n.stopped=false;n.hidden=false;if(n.done){n.done=false;n.day=1}nebs=nebs.filter(x=>x!==n).concat(n);saveNebs();toast('Back in your tabs')}
 else if('share'in D)openShare(n);
 else if('del1'in D)b.closest('.more').innerHTML=`<p class="small">Delete ${esc(n.name)} for good? Journal entries stay.</p><div class="row"><button class="btn q" data-no>Keep</button><button class="btn" data-yes>Delete</button></div>`;
 else if('no'in D)drawList();
 else if('yes'in D){const u=snap();nebs=nebs.filter(x=>x!==n);openId=null;saveNebs();toast('Deleted',u)}});
let d=null;
list.addEventListener('pointerdown',e=>{const g=e.target.closest('.grip');if(!g)return;d={el:g.closest('.item'),moved:false};g.setPointerCapture(e.pointerId);d.el.classList.add('drag')});
list.addEventListener('pointermove',e=>{if(!d)return;const p=d.el.previousElementSibling,n=d.el.nextElementSibling,mid=x=>{const q=x.getBoundingClientRect();return q.top+q.height/2};
 if(p&&e.clientY<mid(p)){d.el.after(p);d.moved=true}else if(n&&e.clientY>mid(n)){d.el.before(n);d.moved=true}});
const drop=()=>{if(!d)return;d.el.classList.remove('drag');const m=d.moved;d=null;if(m)setOrder(ids())};
list.addEventListener('pointerup',drop);list.addEventListener('pointercancel',drop);
list.addEventListener('keydown',e=>{if(!e.target.classList.contains('grip'))return;const k={ArrowUp:-1,ArrowDown:1}[e.key];if(!k)return;e.preventDefault();const a=ids(),i=a.indexOf(of(e).id),j=i+k;if(j<0||j>=a.length)return;[a[i],a[j]]=[a[j],a[i]];setOrder(a);list.children[j].querySelector('.grip').focus()});
$('#byTime').onclick=()=>{manual=false;keep('neb.manual',false);saveNebs()};
$('#newNeb').onclick=()=>{show('explore');openMaker()};

/* the sheet connection: handed straight to the Keychain, never kept in page storage */
$('#conSave').onclick=async()=>{const url=$('#conUrl').value.trim(),key=$('#conKey').value.trim();if(!url)return $('#conUrl').focus();if(!key)return $('#conKey').focus();if(!desk)return toast('The connection can only be saved in the Mac app');
 try{await invoke('set_connection',{url,key});$('#conUrl').value=$('#conKey').value='';toast('Connected');syncAll(false)}catch(e){toast(ERR[String(e)]||'Couldn’t save: '+String(e).slice(0,80))}};
$('#conClear').onclick=async()=>{if(!desk)return;try{await invoke('clear_connection');fstate={...fstate,ok:false,err:'not_connected'};keep('neb.feed.state',fstate);drawFeedState();toast('Disconnected. Your saved copy stays')}catch(e){toast(String(e).slice(0,80))}};
$('#syncNow').onclick=()=>syncAll(false);
/* the sync key, for setting up another Mac */
$('#keyCopy').onclick=async()=>{try{const k=desk?await invoke('sync_key_export'):sessionStorage.getItem('dev.key');await navigator.clipboard.writeText(k);toast('Sync key copied. Paste it on your other Mac, then clear your clipboard')}catch(e){toast('Couldn’t copy the key')}};
$('#keyUse').onclick=async()=>{const v=$('#keyIn').value.trim();if(!v)return $('#keyIn').focus();try{if(desk)await invoke('sync_key_import',{key:v});else sessionStorage.setItem('dev.key',v);$('#keyIn').value='';keyProblem=false;toast('Sync key saved');syncAll(false)}catch(e){toast(String(e).slice(0,80))}};
$('#fresh').onclick=()=>{for(const k of ['neb.feed.today','neb.feed.explore','neb.feed.videos','neb.feed.state'])localStorage.removeItem(k);FEED=EXPLORE=null;VIDS={at:0,byTopic:{}};fstate={at:0,ok:false,err:''};redraw();refresh(false)};

/* ---------- maker: a short form drafts a nebula, then a card to check and add ---------- */
const maker=$('#maker'),card=$('#card'),say=$('#say');let pre={},draft=null;
const drawCard=()=>{card.hidden=!draft;if(!draft)return;const full5=full()&&!pre.after,opts=[7,14,30,60,90];if(draft.days&&!opts.includes(draft.days))opts.push(draft.days);
 card.innerHTML=`<h2>${esc(draft.center||draft.name)}</h2><p class="small">Tab name</p><input id="cName" maxlength="24" value="${esc(draft.name)}">${draft.plan==='spirit'?'<p style="margin-top:12px">Meditation, prayer and a daily Scripture study.</p>':partList(draft.parts)}<div class="two"><div><label for="cDays">Length</label><select id="cDays">${opts.sort((a,b)=>a-b).map(d=>`<option value="${d}" ${d===draft.days?'selected':''}>${d} days</option>`).join('')}<option value="0" ${draft.days?'':'selected'}>Ongoing</option></select></div><div><label for="cTime">Refresh time</label><input type="time" id="cTime" value="${esc(draft.time)}"></div></div>${full5?`<label for="cRepl">Swap out</label><select id="cRepl">${active().map(n=>`<option value="${esc(n.id)}">${esc(n.name)}</option>`).join('')}</select>`:''}<div class="row" style="margin:20px 0 0"><button class="btn" id="cAdd">Add</button></div>`;
 $('#cName').oninput=e=>draft.name=e.target.value.trim().slice(0,24)||draft.name;$('#cDays').onchange=e=>draft.days=+e.target.value;$('#cTime').onchange=e=>{if(e.target.value)draft.time=e.target.value};
 $('#cAdd').onclick=addDraft;card.scrollIntoView({block:'nearest'})};
const addDraft=()=>{const out=pre.after||(full()?$('#cRepl').value:null);if(out){const o=by(out);o.stopped=true;if(pre.after)o.done=true}
 if(draft.plan)nebs=nebs.filter(n=>n.plan!==draft.plan);
 const n={...draft,id:'n'+Date.now(),day:1};if(!n.plan)delete n.plan;nebs.push(n);cur=n.id;xtab='you';note('followed',n);saveNebs();closeMaker();show('today');toast('Added')};
const simple=t=>({name:t.replace(/[.!?]+$/,'').split(/\s+/).slice(0,2).join(' ').slice(0,24),center:t.slice(0,60),days:30,time:pre.time||'06:00',parts:[{title:'Read',what:'One idea, explained clearly.',minutes:5},{title:'Think',what:'One question about it.',minutes:3},{title:'Try',what:'One small thing to do today.',minutes:5}]});
const openMaker=p=>{pre=p||{};draft=null;maker.hidden=false;$('#browse').hidden=true;$('#read').hidden=true;syncBar();
 const sh=pre.shared;$('#talk').hidden=!!sh;
 if(sh){draft={name:pre.name,center:pre.center,days:pre.days,time:'06:00',parts:pre.parts};if(pre.plan)draft.plan=pre.plan}else{say.value=pre.q||'';if(pre.q)draft=simple(pre.q);setTimeout(()=>say.focus(),0)}
 drawCard();$('#explore').scrollTop=0};
const closeMaker=()=>{draft=null;pre={};maker.hidden=true;$('#browse').hidden=false;if(xtab==='search')xtab=prevX;find.value='';drawShelf()};
$('#cancel').onclick=closeMaker;
$('#talk').onsubmit=e=>{e.preventDefault();const t=say.value.trim();if(!t)return say.focus();draft=simple(t);drawCard()};

/* ---------- explore: real topics from the briefs ---------- */
const BRIEF_KIND={ai:'Work',markets:'Money'},BRIEF_NAME={ai:'AI Brief',markets:'Markets Brief'};
let xtab='you',prevX='you',reading=null;
/* signals: what a person did on purpose. Never journal text, time on screen or anything from faith nebulas. */
const WEIGHT={followed:3,finished:5,wrote:1,read:.5,up:2,down:-2,stopped:-2,topic:-4,later:0};
const LABEL={followed:'Followed',finished:'Finished',wrote:'Wrote about',read:'Opened',up:'More like this',down:'Less like this',stopped:'Stopped early',topic:'Hidden: not my topic',later:'Hidden: not now'};
const KINDS=['Work','Money','World','Craft'];
let sigs=load('neb.sig',[]).filter(x=>KINDS.includes(x.kind)&&LABEL[x.what]),nope=load('neb.no3',[]).filter(x=>!x.until||x.until>Date.now());
const faith=n=>n.plan==='spirit'||n.type==='Spiritual';
const kindOf=n=>n.kind||(n.feed&&BRIEF_KIND[n.feed])||(n.topic&&BRIEF_KIND[n.topic.split(':')[0]]);
const note=(what,n)=>{const k=kindOf(n);if(faith(n)||!k)return;if(what==='read'&&sigs.some(x=>x.what==='read'&&x.on===(n.center||n.name)))return;sigs.push({what,kind:k,on:n.center||n.name,at:Date.now()});sigs=sigs.slice(-300);keep('neb.sig',sigs);drawSig()};
const likes=k=>sigs.filter(x=>x.kind===k).reduce((a,x)=>a+WEIGHT[x.what],0);
const topicVotes=key=>Object.values(votes).filter(v=>v.topic===key).reduce((a,v)=>a+v.v,0);
const following=key=>nebs.some(n=>n.topic===key&&!n.stopped);
const shown=t=>!nope.some(x=>x.k===t.key);
const tscore=t=>3*topicVotes(t.key)+likes(t.kind)+Math.min(t.items.length,6)*.3+(sigs.some(x=>x.what==='read'&&x.on===t.name)?-1:0);
const ranked=a=>{const o=a.map((t,i)=>[t,tscore(t)-i*.01]).sort((x,y)=>y[1]-x[1]).map(x=>x[0]);
 /* keep one other kind near the top so the page does not narrow */
 if(o.length>3&&sigs.length){const top=o.slice(0,3),j=o.findIndex(t=>!top.some(x=>x.kind===t.kind));if(j>2)o.splice(2,0,o.splice(j,1)[0])}return o};
const topicsAll=()=>(EXPLORE?.topics||[]).filter(t=>t.items?.length);
const pages=()=>['you',...KINDS.filter(k=>topicsAll().some(t=>t.kind===k))];
const why=t=>{const v=topicVotes(t.key);if(v>0)return `Here because you voted up ${v===1?'a story':v+' stories'} on this topic`;const k=sigs.filter(x=>x.kind===t.kind&&WEIGHT[x.what]>=2).length;return k?`Here because of what you followed and voted up in ${t.kind}`:'New to you'};
const syncBar=()=>{const q=xtab==='search',off=$('#explore').hidden||!$('#read').hidden||!maker.hidden;$('#xbar').hidden=off;$('#xtabs').hidden=q;$('#done').hidden=!q;$('#explore').classList.toggle('pg',!off&&!q)};
const drawX=()=>{if(xtab!=='search'&&!pages().includes(xtab))xtab='you';$('#xtabs').innerHTML=pages().map(k=>`<button data-x="${k}" ${k===xtab?'aria-current="true"':''}>${{you:'For you'}[k]||k}</button>`).join('');const c=$('#xtabs [aria-current]'),t=$('#xtabs');if(c)t.scrollLeft=c.offsetLeft-t.offsetLeft-60;syncBar()};
const slideX=smooth=>{const i=pages().indexOf(xtab);if(i<0)return;if(smooth)exDeck.to(i);else{exDeck.drop();shelf.scrollLeft=i*shelf.clientWidth}};
const pickX=(k,smooth)=>{const same=smooth&&xtab!=='search'&&$('#read').hidden&&maker.hidden;xtab=k;if(same){drawX();slideX(true);return}if(!maker.hidden)closeMaker();xtab=k;find.value='';reading=null;$('#read').hidden=true;$('#browse').hidden=false;drawShelf()};
const meta=t=>`${esc(t.name)} · ${esc(BRIEF_NAME[t.brief]||t.brief)} · ${t.items.length} ${t.items.length===1?'story':'stories'} this week${following(t.key)?' · Following':''}`;
const tile=(t,c)=>{const it=t.items[0],s=it.summary.length>180?it.summary.slice(0,177).trimEnd()+'…':it.summary;return `<button class="${c}" data-t="${esc(t.key)}"><h2>${esc(it.headline)}</h2><span class="sum">${esc(s)}</span><span class="small">${meta(t)}</span></button>`};
const none=()=>`<h2 style="padding:4px 0 10px">${EXPLORE?'Nothing new here':'Explore fills in from your briefs'}</h2>${EXPLORE?'':`<p class="small">${esc(feedLine())}</p>`}`;
const pageOf=k=>{const all=topicsAll().filter(shown);
 if(k!=='you'){const r=ranked(all.filter(t=>t.kind===k)),vs=r.flatMap(t=>videosFor(t.key).slice(0,1)).slice(0,1);return r.map(t=>tile(t,'fr')).join('')+(vs.length?`<p class="label">Worth watching</p>${vs.map(video).join('')}`:'')||none()}
 const[a,b,c,...rest]=ranked(all.filter(t=>!following(t.key)));const vs=[a,b,c,...rest].filter(Boolean).flatMap(t=>videosFor(t.key).slice(0,1));
 return a?tile(a,'lead')+(b?`<div class="cols">${tile(b,'')}${c?tile(c,''):''}</div>`:'')+(vs.length?`<p class="label" style="margin-top:8px">Worth watching</p>${vs.slice(0,1).map(video).join('')}`:'')+rest.slice(0,4).map(t=>tile(t,'fr')).join(''):none()};
const drawShelf=()=>{drawX();const q=find.value.trim(),w=q.toLowerCase().split(/\s+/).filter(x=>x.length>2);
 if(xtab!=='search'){shelf.innerHTML='<div class="track">'+pages().map(k=>`<section class="page" aria-label="${k}">${pageOf(k)}</section>`).join('')+'</div>';slideX();return}
 if(/#add-/.test(q)){shelf.innerHTML=unpack(q.slice(q.indexOf('#')))?'<button class="fr" data-link><h2>Open this link</h2></button>':'<p class="small" style="padding:14px 0">That link isn’t a nebula.</p>';return}
 if(q){const hits=topicsAll().filter(t=>shown(t)&&w.some(x=>[t.name,t.kind,...t.items.map(i=>i.headline+' '+i.summary)].join(' ').toLowerCase().includes(x)));
  shelf.innerHTML=`<button class="fr" data-make><h2>Create “${esc(q.length>60?q.slice(0,57)+'…':q)}”</h2><span class="small">A nebula of your own, from a simple plan</span></button>`+hits.map(t=>tile(t,'fr')).join('');return}
 shelf.innerHTML=`<button class="pick" data-new style="border-top:0"><h2>Create your own</h2></button>`+(nope.length?`<h3 class="label" style="margin-top:26px">Hidden</h3>`+nope.map(x=>`<button class="pick" data-unhide="${esc(x.k)}"><h2>${esc(x.name||x.k)}</h2><span>Show again</span></button>`).join(''):'')};
const IC={follow:'<path d="M12 5v14M5 12h14"/>',unfollow:'<path d="M5 12h14"/>',hide:'<path d="M6 6l12 12M18 6L6 18"/>'};
const act=(a,t)=>`<button data-a="${a}"><svg viewBox="0 0 24 24" aria-hidden="true">${IC[a]}</svg>${t}</button>`;
const bar=t=>`<div class="acts">${following(t.key)?act('unfollow','Following'):act('follow','Follow')}${act('hide','Hide')}</div>`;
const readIt=t=>{note('read',t);reading=t;$('#browse').hidden=true;$('#read').hidden=false;syncBar();$('#read').innerHTML=`<button id="back" data-a="back"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 6l-6 6 6 6"/></svg>Back</button><h1>${esc(t.name)}</h1><p class="sub">${esc(BRIEF_NAME[t.brief]||t.brief)} · ${t.items.length} ${t.items.length===1?'story':'stories'} this week</p><div id="do">${bar(t)}</div>${t.items.map(it=>story(it,t.key).replace('<div class="foot">',`<div class="foot"><span class="small">${esc(longDate(it.date))}</span>`)).join('')}${watch(t.key)}<p class="small" style="margin-top:16px">${esc(why(t))}</p>`;$('#explore').scrollTop=0};
const unread=()=>{reading=null;$('#read').hidden=true;$('#browse').hidden=false;drawShelf()};
const followTopic=t=>{if(full())return toast('Five is the limit. Stop one in Settings first');nebs.push({id:'t'+Date.now(),topic:t.key,name:t.name.slice(0,24),type:'Topic',kind:t.kind,center:'',days:0,time:'08:00'});note('followed',t);saveNebs()};
$('#read').onclick=e=>{const b=e.target.closest('button'),t=reading;if(!b||!t)return;const D=b.dataset;
 if(D.vote)return vote(b);
 if(D.a==='back')unread();
 else if(D.a==='follow'){followTopic(t);$('#do').innerHTML=bar(t);if(following(t.key))toast('Following. It’s in your feed',()=>{show('today');go(nebs.find(n=>n.topic===t.key).id)},'Open')}
 else if(D.a==='unfollow'){const u=snap();nebs=nebs.filter(n=>n.topic!==t.key);saveNebs();$('#do').innerHTML=bar(t);toast('Unfollowed',()=>{u();$('#do').innerHTML=bar(t)})}
 else if(D.a==='hide'){$('#do').innerHTML=bar(t)+`<div class="panel"><h2>Why?</h2><div class="row"><button class="btn q" data-why="topic">Not my topic</button><button class="btn q" data-why="later">Not now</button></div></div>`}
 else if(D.why){const o=[...nope],os=[...sigs];note(D.why,t);nope=[...nope,{k:t.key,name:t.name,until:D.why==='later'?Date.now()+30*864e5:0}];keep('neb.no3',nope);unread();toast(D.why==='later'?'Hidden for 30 days':'Hidden',()=>{nope=o;sigs=os;keep('neb.no3',nope);keep('neb.sig',sigs);drawSig();drawShelf()})}};
const drawSig=()=>{const c={};sigs.forEach(x=>{const k=LABEL[x.what]+'|'+x.kind;c[k]=(c[k]||0)+1});const e=Object.entries(c);
 $('#sig').innerHTML=(e.length?e.map(([k,v])=>{const[a,b]=k.split('|');return `<div class="sig"><span>${a}</span><span>${b}${v>1?' × '+v:''}</span></div>`}).join('')+'<div class="row"><button class="btn q" id="sigReset">Reset</button></div>':'<p class="small">Nothing yet. Follow, hide or vote on stories and Explore learns.</p>')+'<p class="small" style="margin-top:12px">Journal text is never used, and faith nebulas never change the order. All of this stays on this Mac.</p>'};
const find=$('#find'),shelf=$('#shelf');
$('#xtabs').onclick=e=>{const k=e.target.dataset.x;if(k)pickX(k,true)};
find.onfocus=()=>{if(xtab==='search')return;prevX=xtab;xtab='search';drawShelf()};
$('#done').onclick=()=>{find.blur();pickX(prevX)};
scrub($('#xtabs'),exDeck,i=>{xtab=pages()[i];drawX();slideX(true)});
let sx;shelf.addEventListener('scroll',()=>{clearTimeout(sx);sx=setTimeout(()=>{if(scrubbing||!$('#explore').classList.contains('pg')||!shelf.clientWidth)return;const k=pages()[Math.round(shelf.scrollLeft/shelf.clientWidth)];if(k&&k!==xtab){xtab=k;drawX()}},90)});
shelf.addEventListener('keydown',e=>{const d={ArrowRight:1,ArrowLeft:-1}[e.key];if(!d||!$('#explore').classList.contains('pg'))return;const p=pages(),k=p[p.indexOf(xtab)+d];e.preventDefault();if(k)pickX(k,true)});
addEventListener('resize',()=>{if($('#explore').classList.contains('pg'))slideX()});
$('#sigBtn').onclick=()=>{const o=$('#sig').hidden;$('#sig').hidden=!o;$('#sigBtn').setAttribute('aria-expanded',String(o))};
$('#sig').onclick=e=>{if(e.target.id!=='sigReset')return;const o=[...sigs],ov={...votes};sigs=[];votes={};keep('neb.sig',sigs);keep('neb.votes',votes);drawSig();toast('Reset',()=>{sigs=o;votes=ov;keep('neb.sig',sigs);keep('neb.votes',votes);drawSig()})};
const create=()=>{const q=find.value.trim();if(!q)return;find.value='';if(/#add-/.test(q)){const p=unpack(q.slice(q.indexOf('#')));return p?openMaker(p):toast('That link isn’t a nebula')}openMaker({q})};
find.oninput=drawShelf;find.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();create()}};
shelf.onclick=e=>{const b=e.target.closest('button');if(!b)return;const D=b.dataset;
 if(D.unhide){nope=nope.filter(x=>x.k!==D.unhide);keep('neb.no3',nope);drawShelf()}
 else if('new'in D)openMaker();else if(D.t){const t=topicOf(D.t);if(t)readIt(t)}else create()};

/* ---------- sharing: the link carries only the setup, and opens the web version ---------- */
const HOME='https://claude.ai/artifact/XCh8VHAZ7Msw5sdv5p4UWd';
const pack=n=>'add-'+[...new TextEncoder().encode(JSON.stringify([n.name,(n.parts||[]).map(p=>[p.title,p.what,p.minutes]),n.center,n.days,n.plan||'']))].map(b=>b.toString(16).padStart(2,'0')).join('');
const unpack=h=>{try{const m=h.match(/^#?add-((?:[0-9a-f]{2}){2,1800})$/);if(!m)return null;const a=JSON.parse(new TextDecoder().decode(Uint8Array.from(m[1].match(/../g),x=>parseInt(x,16))));
 const s=(x,k)=>String(x??'').slice(0,k);return {shared:1,name:s(a[0],40),parts:(Array.isArray(a[1])?a[1]:[]).slice(0,6).map(p=>({title:s(p?.[0],40),what:s(p?.[1],120),minutes:Math.max(0,parseInt(p?.[2])||0)})),center:s(a[2],60),days:Math.min(365,Math.max(0,parseInt(a[3])||0)),plan:a[4]==='spirit'?'spirit':''}}catch{return null}};
const openShare=n=>{const url=HOME+'#'+pack(n);$('#shName').textContent=n.center||n.name;$('#shSub').textContent=[n.center?n.name:'',n.days?n.days+' days':'Ongoing'].filter(Boolean).join(' · ');$('#shUrl').value=url;
 const q=$('#qr');q.innerHTML='';try{const c=qrcode(0,'L');c.addData(url);c.make();q.innerHTML=c.createSvgTag({cellSize:4,margin:0,scalable:true});q.hidden=false}catch{q.hidden=true}
 show('share')};
$('#shBack').onclick=()=>show('settings');
$('#shCopy').onclick=async()=>{try{await navigator.clipboard.writeText($('#shUrl').value);toast('Link copied')}catch{$('#shUrl').select();toast('Select and copy the link')}};

/* ---------- export and import ---------- */
/* your data: what Export saves and App Sync backs up. Per-Mac settings (theme, notifications) and caches stay out. */
const OWN=k=>k.startsWith('neb.')&&!/^neb\.(feed\.|sync\.|backup\.|device$|theme$|notify$|notified$)/.test(k);
const dump=()=>{const data={};for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(OWN(k))data[k]=load(k,null)}return {app:'nebula',v:1,at:new Date().toISOString(),data}};
$('#exp').onclick=async()=>{const text=JSON.stringify(dump(),null,1);
 if(desk){try{const d=new Date(),z=n=>String(n).padStart(2,'0'),stamp=`${d.getFullYear()}-${z(d.getMonth()+1)}-${z(d.getDate())}.${z(d.getHours())}${z(d.getMinutes())}`;const p=await invoke('save_export',{text,stamp});toast('Saved to '+p.replace(/^.*\/(Downloads|Documents|Desktop)\//,'$1/'),null,'',4000)}catch(e){toast('Couldn’t save: '+String(e).slice(0,80))}}
 else{try{await navigator.clipboard.writeText(text);toast('Copied to the clipboard')}catch{toast('Copy didn’t work here')}}};
const restore=(text,fromSync)=>{let o;try{o=JSON.parse(text)}catch{return toast('That isn’t Nebula data')}
 const data=o?.app==='nebula'&&o.data&&typeof o.data==='object'?o.data:null;const keys=data?Object.keys(data).filter(OWN):[];
 if(!keys.length)return toast('That isn’t Nebula data');
 const back=dump();quietSave=!!fromSync;keep('neb.backup.beforeImport',back);
 for(const k of Object.keys(back.data))if(k!=='neb.backup.beforeImport')localStorage.removeItem(k);
 for(const k of keys)keep(k,data[k]);keep('neb.backup.beforeImport',back);
 if(fromSync){keep('neb.sync.at',backupAt);localStorage.setItem('neb.sync.dirty','false')}else{localStorage.setItem('neb.sync.dirty','true')}
 toast(fromSync?'Updated from your other device':'Imported. Restarting…');setTimeout(()=>location.reload(),900)};
$('#impFile').onclick=()=>$('#impPick').click();
$('#impPick').onchange=async e=>{const f=e.target.files?.[0];if(f)restore(await f.text());e.target.value=''};
$('#impPaste').onclick=()=>{const v=$('#impText').value.trim();if(!v)return $('#impText').focus();restore(v)};

/* ---------- App Sync: a backup of your data in the sheet's hidden "App Sync" tab ---------- */
const DEVICE=load('neb.device',null)||(()=>{const d='mac-'+Math.random().toString(36).slice(2,10);keep('neb.device',d);return d})();
let backupAt=load('neb.sync.at',0),unsaved=load('neb.sync.dirty',false),pushT=0,pushing=false;
/* unsaved: this Mac has changes the sheet doesn't have yet. No clocks are compared between devices. */
const setDirty=v=>{unsaved=v;try{localStorage.setItem('neb.sync.dirty',JSON.stringify(v))}catch{}};
/* sealing: in the Mac app the native side does it with the key in the Keychain; in a plain browser (tests) WebCrypto stands in */
const b64=u=>{let t='';for(let i=0;i<u.length;i+=8192)t+=String.fromCharCode(...u.subarray(i,i+8192));return btoa(t)},unb64=t=>Uint8Array.from(atob(t),c=>c.charCodeAt(0));
const devKey=async()=>{let k=sessionStorage.getItem('dev.key');if(!k){k=b64(crypto.getRandomValues(new Uint8Array(32)));sessionStorage.setItem('dev.key',k)}return crypto.subtle.importKey('raw',unb64(k),'AES-GCM',false,['encrypt','decrypt'])};
const seal=async text=>{if(desk)return invoke('sync_seal',{text});const iv=crypto.getRandomValues(new Uint8Array(12));return JSON.stringify({enc:'v1',iv:b64(iv),ct:b64(new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},await devKey(),new TextEncoder().encode(text))))})};
const unseal=async data=>{if(desk)return invoke('sync_unseal',{data});let o;try{o=JSON.parse(data)}catch{throw 'not_sealed'}if(o?.enc!=='v1')throw 'not_sealed';
 try{return new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(o.iv)},await devKey(),unb64(o.ct)))}catch{throw 'wrong_key'}};
let keyProblem=false;
const markChanged=()=>{setDirty(true);clearTimeout(pushT);pushT=setTimeout(()=>backup(),8000)};
const backup=async(force)=>{if(pushing||(!unsaved&&!force))return;pushing=true;
 try{const r=(await call('sync-get')).sync;
  /* never overwrite a copy from another device that this Mac hasn't seen */
  if(r&&r.data&&r.device!==DEVICE&&r.at!==backupAt){pushing=false;return pull()}
  const at=Date.now(),o=await call('sync-put',{data:await seal(JSON.stringify(dump())),at,device:DEVICE});backupAt=o.at||at;keep('neb.sync.at',backupAt);setDirty(false);drawFeedState()}
 catch{}finally{pushing=false}};
/* pull: a copy this Mac hasn't seen, from another device. Nothing unsaved here: use it. Both changed: ask. */
let asking=false;
const pull=async()=>{let r;try{r=(await call('sync-get')).sync}catch{return}
 if(!r||!r.data){if(unsaved||log.length)backup(true);return}
 if(r.device===DEVICE||r.at===backupAt){if(unsaved)backup();return}
 /* another Mac's copy: open it first; if this Mac can't, never overwrite it */
 let text;try{text=await unseal(r.data);keyProblem=false}catch(e){
  /* not sealed: not from a Nebula app, so it is ignored and replaced by this Mac's sealed copy */
  if(String(e).includes('not_sealed')){backupAt=r.at;keep('neb.sync.at',r.at);return backup(true)}
  keyProblem=true;drawFeedState();if(!asking)toast('Your backup was locked by another Mac. Paste its sync key in Settings → Connection',null,'',8000);return}
 r={...r,data:text};
 const apply=()=>{asking=false;backupAt=r.at;keep('neb.sync.at',r.at);setDirty(false);restore(r.data,true)};
 if(!unsaved)return apply();
 if(asking)return;asking=true;
 toast(`Another device saved changes ${new Date(r.at).toLocaleDateString('en-US',{month:'short',day:'numeric'})}, ${hm(r.at)}`,apply,'Use those',15000);
 /* not taken: keep this Mac's version and make it the sheet's copy */
 setTimeout(()=>{if(!asking)return;asking=false;backupAt=r.at;keep('neb.sync.at',r.at);backup(true)},15500)};
onSave=k=>{if(OWN(k))markChanged()};
const syncAll=async(quiet=true)=>{await refresh(quiet);if(fstate.ok||!desk)await pull()};

/* ---------- notifications at refresh times ---------- */
let notify=load('neb.notify',false),sent=load('neb.notified',{});
const nbox=$('#notify');nbox.checked=notify;
nbox.onchange=async()=>{notify=nbox.checked;if(notify&&desk){try{let ok=await T.notification.isPermissionGranted();if(!ok)ok=(await T.notification.requestPermission())==='granted';if(!ok){notify=nbox.checked=false;toast('Allow Nebula in System Settings → Notifications')}}catch{}}keep('neb.notify',notify)};
const headline=n=>n.feed?FEED?.briefs?.[n.feed]?.sections?.[0]?.items?.[0]?.headline:n.topic?topicOf(n.topic)?.items?.[0]?.headline:n.plan==='spirit'?dayTitle(n,n.day):n.center;
const due=async()=>{const now=nowMins(),key=dayKey(),hit=sorted().filter(n=>mins(n.time)===now&&sent[n.id]!==key);if(!hit.length)return;
 await syncAll();for(const n of hit){sent[n.id]=key;if(notify&&desk){try{T.notification.sendNotification({title:`${n.name} is ready`,body:headline(n)||'Open Nebula to read it.'})}catch{}}}keep('neb.notified',sent)};
setInterval(due,20000);

/* ---------- updates ---------- */
const checkUpdate=async loud=>{if(!desk){if(loud)toast('Updates work in the Mac app');return}
 try{const u=await T.updater.check();if(!u){$('#updInfo').textContent='You have the newest version.';if(loud)toast('You have the newest version');return}
  $('#updInfo').textContent=`Version ${u.version} is ready to install.`;
  toast(`Nebula ${u.version} is ready`,async()=>{toast('Updating…',null,'',60000);try{await u.downloadAndInstall();await T.process.relaunch()}catch(e){toast('Update didn’t finish: '+String(e).slice(0,60))}},'Restart',15000)}
 catch(e){$('#updInfo').textContent='Couldn’t check for updates just now.';if(loud)toast('Couldn’t check for updates')}};
$('#updCheck').onclick=()=>checkUpdate(true);

/* ---------- appearance: the sun or moon icon switches; "Match my Mac" goes back to following the Mac ---------- */
const macDark=matchMedia('(prefers-color-scheme:dark)');
const isDark=()=>{const t=document.documentElement.dataset.theme;return t?t==='dark':macDark.matches};
const applyTheme=t=>{if(t==='light'||t==='dark')document.documentElement.dataset.theme=t;else delete document.documentElement.dataset.theme;
 const now=$('#themeNow');if(now)now.textContent=t==='light'||t==='dark'?`Always ${t}`:`Matches your Mac (${macDark.matches?'dark':'light'} now)`;
 $('#themeBtn').setAttribute('aria-label',isDark()?'Switch to light':'Switch to dark')};
applyTheme(load('neb.theme','system'));
macDark.addEventListener?.('change',()=>applyTheme(load('neb.theme','system')));
$('#themeBtn').onclick=()=>{const t=isDark()?'light':'dark';keep('neb.theme',t);applyTheme(t)};
$('#themeAuto').onclick=()=>{keep('neb.theme','system');applyTheme('system');toast('Matches your Mac')};

/* ---------- start ---------- */
(async()=>{
 try{PLAN=await fetch('data/romans-8.json').then(r=>r.json())}catch{PLAN=[]}
 if(desk){try{$('#ver').textContent='Version '+await T.app.getVersion()}catch{}}
 drawToday();drawLog();drawList();drawSig();drawFeedState();go(cur);
 document.fonts?.ready.then(()=>{if(!today.hidden)go(cur)});
 try{CHANNELS=(await fetch('data/channels.json').then(r=>r.json())).filter(c=>c&&c.handle&&c.topic)}catch{CHANNELS=[]}
 if(desk){try{if(!await invoke('has_connection')){fstate={...fstate,ok:false,err:'not_connected'};keep('neb.feed.state',fstate);drawFeedState();markFeedLine()}else syncAll()}catch{syncAll()}}else syncAll();
 setInterval(()=>syncAll(),30*60e3);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&Date.now()-fstate.at>5*60e3)syncAll()});
 setTimeout(()=>checkUpdate(false),4000);
 if(desk)T.event?.listen?.('nebula://refresh',()=>syncAll(false));
})();
}
