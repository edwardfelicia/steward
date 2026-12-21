/* Optional device-local feature discovery. No analytics, spiritual records or network calls. */
(function(root){
'use strict';
const KEY='steward.guides.v1';
const guides=[
 ['today','Today','today',['Today gathers the next useful step without requiring you to finish everything.','Try opening Today. Read a suggestion without marking anything complete. On Sundays, the dashboard keeps corporate worship and rest in view.']],
 ['bible','Bible reader','bible',['Choose a translation and navigate a book, chapter or verse. The included BSB can work offline.','Try opening the Bible. Explore its reading settings, appearance, verse references and notes. Nothing is marked read for you.']],
 ['audio','Listening and offline narration','bible',['Open the reader audio controls to choose a voice and Listen. Preparing a reading is optional and does not complete it.','Prepared natural narration can be saved for offline listening. Try opening the Bible, then explore the audio gear. Download or prepare only if you choose.']],
 ['private','Private worship','worship',['Private worship brings Scripture, reflection and prayer together.','Open Private Worship and explore the passage, observation and prayer views. Mark a reading or prayer complete only deliberately.']],
 ['family','Family worship','worship',['Prepare a hymn, passage, discussion, catechism and prayer for your household.','Explore Family Worship. The public share preview shows only approved content; never share private notes by default.']],
 ['prayer','Prayer','worship',['Private and family prayer lists have separate visibility choices.','Explore a prayer view. For example, a sample request could be “Pray for wisdom.” Do not enter a real request just to finish a guide.']],
 ['books','Books and EPUBs','books',['Keep a physical book or an authorized EPUB/PDF in your library. Plan reading or read freely.','Open Books to explore reading plans, import and audiobook preparation. Use your own lawful copy; this guide does not import a file.']],
 ['study','Personal study','study',['Explore introductory faith guides, the catechism, confession and Scripture memory at your pace.','Open Personal study and choose a topic. There are no required daily quotas or guide completion goals.']],
 ['presence','Family presence','today',['Optional household suggestions help you make unhurried time for spouse and children.','Explore Today when the household presence option is enabled. Suggestions rotate only when you intentionally complete one.']],
 ['later','Responsibilities and Later','later',['Save a thought or responsibility for later rather than filling Today.','Explore Saved for Later. You decide what to move into a plan. Nothing is scheduled by this guide.']],
 ['sync','Private sync and trusted devices','privacy',['Google sign-in and optional encrypted private sync let you use the same plan on your devices.','Explore Privacy & data and its recovery-key and trusted-device settings. Do not share a recovery key or enable sync on an untrusted device.']],
 ['drive','Google Drive backups','settings',['Private Drive can restore matching books, imported Bibles and saved audio. It is separate from cloud plan sync.','Open Account & sync to review Storage. Connecting, restoring, deleting and automatic transfers require your own choices.']],
 ['settings','Settings and optional features','settings',['Choose your appearance, reading preferences and optional worship or planning tools.','Open Settings. Review my setup changes only the options you select and keeps earlier progress.']],
 ['updates','Updates and release notes','updates',['The version footer opens Updates. Read what changed and apply an available update when convenient.','Explore release notes. Your loaded version stays distinct from a newly published version.']],
 ['feedback','Send feedback','more',['Use More → Send feedback to describe what worked or what needs improvement.','Review what you share. Do not include personal spiritual records, credentials or private file contents.']]
].map(([id,title,tab,steps])=>Object.freeze({id,title,tab,steps:Object.freeze(steps)}));
const ids=new Set(guides.map(g=>g.id));
const groups=Object.freeze([
 Object.freeze({title:'Start here',ids:Object.freeze(['today','bible','private','prayer'])}),
 Object.freeze({title:'Read, listen and study',ids:Object.freeze(['audio','books','study'])}),
 Object.freeze({title:'Home and responsibilities',ids:Object.freeze(['family','presence','later'])}),
 Object.freeze({title:'Settings, devices and help',ids:Object.freeze(['sync','drive','settings','updates','feedback'])})
]);
function clean(raw,fresh=false){
 const value=raw&&typeof raw==='object'?raw:{};
 const seen={};for(const id of ids)if(['explored','skipped'].includes(value.seen?.[id]))seen[id]=value.seen[id];
 return {v:1,auto:typeof value.auto==='boolean'?value.auto:!!fresh,seen};
}
function eligible(id,state){
 const s=state?.settings||{},w=state?.worship?.options||{},m=state?.discipleship?.modules||{};
 if(id==='private')return w.privateEnabled===true;
 if(id==='family')return w.familyEnabled===true;
 if(id==='prayer')return m.prayer===true&&(w.privateEnabled===true||w.familyEnabled===true);
 if(id==='books')return s.booksEnabled===true;
 if(id==='presence')return s.presenceRhythm===true;
 if(id==='later')return s.responsibilitiesEnabled===true;
 return true;
}
function offer(p,id,{ready=true,sunday=false,publicView=false,busy=false,allowed=true}={}){
 return !!(p.auto&&!p.seen[id]&&ids.has(id)&&ready&&!sunday&&!publicView&&!busy&&allowed);
}
const api={guides,groups,clean,eligible,offer};
if(typeof module==='object'&&module.exports){module.exports=api;return;}
const doc=root.document,bridge=root.StewardBridge,entry=doc?.getElementById('guided-tours-open');
if(!entry||!bridge)return;
let raw;try{raw=JSON.parse(localStorage.getItem(KEY)||'null');}catch{}
let prefs=clean(raw,!bridge.isSetupReady()),banner=null,current=null,step=0,selectedGroup=0;
const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(prefs));}catch{}};
save();
const $=id=>doc.getElementById(id);
const make=(tag,text,cls)=>{const n=doc.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
const btn=(text,fn,cls='btn secondary')=>{const n=make('button',text,cls);n.type='button';n.addEventListener('click',fn);return n;};
const modal=make('dialog');modal.id='guided-tours-dialog';modal.className='steward-extension-dialog';modal.setAttribute('aria-labelledby','guided-tours-title');doc.body.append(modal);
const publicView=()=>!$('public-family-view')?.hidden||/^#steward-(?:family|pair)/.test(location.hash)||!!location.hash&&!['#app-main'].includes(location.hash);
const busy=()=>!!doc.querySelector('dialog[open]')||['playing','buffering','preparing'].includes(root.StewardReaderAudio?.snapshot?.().state);
function clearBanner(){banner?.remove();banner=null;}
function mark(id,value){prefs.seen[id]=value;save();clearBanner();}
function off(){prefs.auto=false;save();clearBanner();}
function openModal(){if(publicView()||!bridge.isSetupReady()||doc.querySelector('dialog[open]:not(#guided-tours-dialog)'))return false;if(!modal.open)modal.showModal();clearBanner();return true;}
function can(g){return eligible(g.id,bridge.snapshot());}
function showGuideView(titleText,body){
 const header=make('header',undefined,'guide-dialog-header'),title=make('h2',titleText);
 title.id='guided-tours-title';title.tabIndex=-1;
 const close=btn('Close',()=>modal.close(),'btn secondary guide-close');
 close.setAttribute('aria-label','Close guided tours');
 header.append(title,close);modal.replaceChildren(header,body);
 modal.scrollTop=0;title.focus({preventScroll:true});
}
function catalog(){
 if(!openModal())return;current=null;
 const body=make('div',undefined,'guide-dialog-body');
 const label=make('label',undefined,'guide-preference'),toggle=make('input');toggle.type='checkbox';toggle.checked=prefs.auto;
 toggle.addEventListener('change',()=>{prefs.auto=toggle.checked;save();if(!prefs.auto)clearBanner();});
 label.append(toggle,doc.createTextNode(' Offer a short guide when I first visit a feature'));
 const list=make('div',undefined,'guide-groups');
 groups.forEach((group,index)=>{
  const section=make('details',undefined,'guide-group');section.open=index===selectedGroup;
  const summary=make('summary',group.title);summary.append(make('small',group.ids.length+' guides'));
  const rows=make('div',undefined,'guide-rows');
  for(const id of group.ids){const g=guides.find(x=>x.id===id),row=make('div',undefined,'guide-row'),copy=make('div');
   copy.append(make('strong',g.title));
   const status=!can(g)?'Optional · preview':prefs.seen[g.id]==='explored'?'Explored':prefs.seen[g.id]==='skipped'?'Skipped':'';
   if(status)copy.append(make('small',status,'field-hint'));
   const action=btn(!can(g)?'Preview':prefs.seen[g.id]==='explored'?'Replay':'Start',()=>{selectedGroup=index;start(g.id);});
   action.setAttribute('aria-label',(action.textContent)+' '+g.title);
   row.append(copy,action);rows.append(row);
  }
  section.append(summary,rows);list.append(section);
 });
 const actions=make('div',undefined,'data-actions');
 actions.append(btn('Reset guides',()=>{if(root.confirm('Reset guide choices on this device? Your plans, records and feature preferences will not change.')){prefs=clean({auto:prefs.auto});save();catalog();}}));
 body.append(make('p','Choose a guide only when you need it. Your reading and worship progress will not change.'),label,list,actions);
 showGuideView('Guided tours',body);
}
function navigate(g){
 if(!can(g)){root.StewardBridge.notice('This optional feature is off. Review your setup if you want to enable it.');return;}
 if(g.id==='drive'){bridge.openSettingsCategory('sync');return;}
 if(g.id==='settings'){bridge.openSettingsCategory('appearance');return;}
 if(g.id==='private'||g.id==='family'||g.id==='prayer'){
  const options=bridge.snapshot().worship?.options||{};
  if(g.id==='family'||g.id==='prayer'&&!options.privateEnabled)root.StewardWorship?.openFamily?.();else root.StewardWorship?.openPrivate?.();return;
 }
 if(g.id==='feedback'){doc.getElementById('detailed-feedback-open')?.click();return;}
 bridge.openGuideTab?.(g.tab);
}
function start(id){
 const g=guides.find(x=>x.id===id);if(!g||!openModal())return;
 current=g;step=0;render();
}
function render(){
 const g=current;if(!g)return catalog();
 const body=make('div',undefined,'guide-dialog-body');
 const actions=make('div',undefined,'data-actions');
 if(step>0)actions.append(btn('Back',()=>{step--;render();}));
 if(step<g.steps.length-1)actions.append(btn('Next',()=>{step++;render();},'btn primary'));
 else {
  if(can(g))actions.append(btn('Try it',()=>{mark(g.id,'explored');modal.close();navigate(g);},'btn primary'));
  actions.append(btn('Finish guide',()=>{mark(g.id,'explored');catalog();}));
 }
 actions.append(btn('Skip this guide',()=>{mark(g.id,'skipped');catalog();}),btn('Skip all guides',()=>{off();modal.close();}),btn('All guides',catalog));
 body.append(make('p','Step '+(step+1)+' of '+g.steps.length,'field-hint'),make('p',g.steps[step]),...(!can(g)?[make('p','This feature is optional and currently off. The preview will not enable it.','field-hint')]:[]),actions);
 showGuideView(g.title,body);
}
function visit(tab,explicit){
 clearBanner();
 if(!explicit||publicView()||!bridge.isSetupReady())return;
 const selected=tab==='worship'?($('worship-family-tab')?.getAttribute('aria-selected')==='true'?'family':'private'):tab==='privacy'?'sync':tab==='settings'&&$('settings-category-grid')?.dataset.category==='sync'?'drive':tab;
 const g=guides.find(x=>x.id===selected);if(!g)return;
 const sunday=new Date(bridge.dayKey()+'T12:00:00').getDay()===0;
 if(!offer(prefs,g.id,{sunday,publicView:publicView(),busy:busy(),allowed:can(g)}))return;
 const screen=$('screen-'+tab);if(!screen||screen.hidden)return;
 banner=make('aside',undefined,'panel steward-guide-invite');banner.setAttribute('aria-label','Optional feature guide');
 const controls=make('div',undefined,'data-actions');
 controls.append(btn('Show me',()=>start(g.id),'btn primary'),btn('Not now',()=>mark(g.id,'skipped')),btn('Skip all',off));
 banner.append(make('strong','Discover '+g.title),make('p','A short optional guide. You can replay it from More.'),controls);
 screen.prepend(banner);
}
 entry.addEventListener('click',catalog);
 doc.querySelectorAll('[data-guide-open]').forEach(n=>n.addEventListener('click',()=>start(n.dataset.guideOpen)));
 doc.addEventListener('click',e=>{if(e.target.closest?.('#worship-private-tab,#worship-family-tab'))queueMicrotask(()=>visit('worship',true));});
 root.StewardGuides=Object.freeze({visit,catalog,start});
})(typeof window!=='undefined'?window:globalThis);
