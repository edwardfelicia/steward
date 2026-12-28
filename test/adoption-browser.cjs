// Browser-level acceptance using isolated local data, never a real user's account.
"use strict";
const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const {spawn}=require("node:child_process");
const base="http://127.0.0.1:8765/";
const server=spawn("python3",["-m","http.server","8765","--bind","127.0.0.1"],{stdio:"ignore"});
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function ready(){for(let i=0;i<50;i++){try{if((await fetch(base)).ok)return;}catch{}await delay(100);}throw Error("Local app server did not start");}
const visible=async(p,selector)=>p.locator(selector).waitFor({state:"visible"});
const click=async(p,selector)=>p.locator(selector).click();
const snapshot=p=>p.evaluate(()=>window.StewardBridge.snapshot());
const checked=(p,name)=>p.locator('#onboard-step1 input[name="'+name+'"]').isChecked();
async function fits(p,label){const sizes=await p.evaluate(()=>({width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth}));assert.ok(sizes.scroll<=sizes.width+2,label+" horizontal overflow: "+JSON.stringify(sizes));}
async function focusStep(p){assert.equal(await p.evaluate(()=>document.activeElement?.hasAttribute("data-setup-heading")),true,"Focus moves to new step heading");}
async function openBible(p,selector){await click(p,selector);await visible(p,"#screen-bible");await visible(p,"#bible-verse-1");assert.equal(await p.locator('.main-nav [data-tab="bible"]').getAttribute("aria-current"),"page");assert.equal(await p.locator("dialog#bible-dialog").count(),0);await visible(p,".main-nav");}
async function chapter(p,book,n){await p.locator("#bible-reader-book").selectOption(book);await p.waitForFunction(book=>document.getElementById("bible-reader-book").value===book&&document.querySelector("#bible-text .bible-verse"),book);await p.locator("#bible-reader-chapter").selectOption(String(n));await p.waitForFunction(ref=>document.getElementById("bible-reader-reference").textContent===ref,book+" "+n);}
async function fresh(browser,viewport,date,touch=true,localFixture=true){
 const context=await browser.newContext({viewport,isMobile:touch,hasTouch:touch,timezoneId:"Asia/Manila",serviceWorkers:"block"});
 await context.route("**/*",route=>route.request().url().startsWith(base)?route.continue():route.abort());
 const page=await context.newPage();
 await page.clock.setFixedTime(new Date(date));
 const errors=[];page.on("pageerror",e=>errors.push(e.message));
 await page.addInitScript(()=>Object.defineProperty(navigator,"share",{configurable:true,value:undefined}));
 await page.goto(base,{waitUntil:"domcontentloaded"});await visible(page,"#onboard-step1");
 await page.waitForFunction(()=>Boolean(window.StewardBible&&window.StewardWorship&&window.StewardPersonalStudy));
 if(localFixture)await page.evaluate(()=>StewardBridge.updateWorship(w=>{w.options.translation="BSB";}));
 return {context,page,errors};
}
async function finish(p,translation="BSB"){await click(p,'#onboard-step1 button[type="submit"]');await visible(p,"#onboard-step2");await focusStep(p);if(translation===null)assert.equal(await p.locator('#onboard-step2 select[name="translation"]').inputValue(),"ESV");else await p.locator('#onboard-step2 select[name="translation"]').selectOption(translation);await click(p,'#onboard-step2 button[type="submit"]');await visible(p,'[data-action="setup-finish"]');await focusStep(p);await click(p,'[data-action="setup-finish"]');await p.waitForFunction(()=>window.StewardBridge.snapshot().profileReady);}
async function bibleOnly(browser){
 const {context,page:p,errors}=await fresh(browser,{width:360,height:800},"2026-12-17T04:00:00Z");
 try{
  await fits(p,"Narrow onboarding");
  await click(p,'.app-footer [data-tab="privacy"]');await visible(p,"#screen-privacy");
  assert.equal(await p.locator("#privacy-consent").isChecked(),false);
  assert.equal(await p.locator("#privacy-consent").isEnabled(),false);
  assert.equal(await p.locator("#privacy-admin").isVisible(),false);
  assert.equal(await p.locator("#privacy-delete").isEnabled(),false);
  await visible(p,"#vault-title");assert.equal(await p.locator("#vault-start").isVisible(),false);assert.equal(await p.locator("#vault-unlock").isVisible(),false);
  assert.equal(await p.locator("#vault-invite").isVisible(),false);
  assert.match(await p.locator("#screen-privacy").innerText(),/authorized Firebase project administrators may access/);
  await fits(p,"Narrow privacy notice");
  await click(p,'#screen-privacy [data-tab="today"]');await visible(p,"#onboard-step1");

  await click(p,".setup-about summary");assert.match(await p.locator(".setup-about").innerText(),/not a measure of your faith/);
  await click(p,'#onboard-step1 .term-help summary >> nth=0');
  assert.ok(await checked(p,"personal"),"Help disclosure must not toggle its feature");
  // Existing mobile browsers may retain an old standalone Night preference.
  // Light mode must still open a light Bible, and readers can opt into Night.
  await p.evaluate(()=>{
    localStorage.setItem("steward.bible.readerTheme","dark");
    const setting=document.getElementById("setting-theme");
    setting.value="light";setting.dispatchEvent(new Event("change",{bubbles:true}));
  });
  await openBible(p,'#onboard-step1 [data-open-bible]');
  const readerLooks=()=>p.locator("#bible-dialog").evaluate(node=>({
    theme:node.dataset.readerTheme,bg:getComputedStyle(node).backgroundColor,
    scheme:getComputedStyle(node).colorScheme
  }));
  assert.deepEqual(await readerLooks(),{theme:"light",bg:"rgb(252, 252, 248)",scheme:"light"},
    "Mobile Bible follows Light even when obsolete reader preference was dark");
  await click(p,'[data-bible-action="reading-options"]');
  assert.equal(await p.locator("#bible-theme-mode").inputValue(),"follow");
  await p.locator("#bible-theme-mode").selectOption("dark");
  assert.equal((await readerLooks()).theme,"dark","Bible Night remains an explicit personal option");
  await p.locator("#bible-theme-mode").selectOption("follow");
  assert.equal((await readerLooks()).theme,"light","Match Steward restores light reader");
  await click(p,'#reader-bible-settings [data-reader-settings-close]');
  await p.evaluate(()=>{
    const setting=document.getElementById("setting-theme");
    setting.value="dark";setting.dispatchEvent(new Event("change",{bubbles:true}));
  });
  assert.equal((await readerLooks()).theme,"dark","Changing Steward to Dark updates open Bible");
  await p.evaluate(()=>{
    const setting=document.getElementById("setting-theme");
    setting.value="light";setting.dispatchEvent(new Event("change",{bubbles:true}));
  });
  assert.equal((await readerLooks()).theme,"light","Changing Steward back to Light updates open Bible");
  assert.equal(await p.evaluate(()=>localStorage.getItem("steward.bible.readerTheme.v2")),null,
    "App appearance changes clear explicit reader overrides");
  const box=await p.locator("#bible-dialog").boundingBox();assert.ok(box&&box.width>=335&&box.height>=500,"Mobile Bible uses available page space");assert.equal(await p.locator("#bible-return-button").isVisible(),false);await fits(p,"Dedicated mobile Bible");
  await chapter(p,"Romans",8);
  await p.evaluate(()=>{window.readerSyncEvents=0;window.addEventListener("steward:local-change",()=>window.readerSyncEvents++);});
  await p.evaluate(()=>{
    const host=document.getElementById("bible-text"),verse=document.getElementById("bible-verse-15");
    host.scrollTop+=verse.getBoundingClientRect().top-host.getBoundingClientRect().top-8;
    host.dispatchEvent(new Event("scroll"));
  });
  await p.waitForFunction(()=>JSON.parse(localStorage.getItem("steward.bible.independentVerse.v1")||"{}").verse===15);
  await click(p,'[data-bible-action="reading-options"]');
  await p.locator("#bible-font-size").selectOption("22");
  await p.locator("#bible-line-spacing").selectOption("2.1");
  assert.equal(await p.locator("#bible-verse-15").evaluate(el=>getComputedStyle(el).fontSize),"22px");
  await click(p,'#reader-bible-settings [data-reader-settings-close]');
  await click(p,"#bible-save-place");
  assert.equal(await p.locator("#bible-verse-15").evaluate(el=>el.classList.contains("saved-verse")),true);
  await click(p,'[data-bible-action="focus"]');
  assert.equal(await p.locator(".bible-reader-tools").isVisible(),false);
  await click(p,'[data-bible-action="focus"]');
  assert.equal(await p.locator(".bible-reader-tools").isVisible(),true);
  assert.equal(await p.evaluate(()=>window.readerSyncEvents),0,"Verse, bookmarks and typography are device-only");
  await click(p,'.main-nav [data-tab="today"]');await visible(p,"#onboard-step1");
  await p.evaluate(()=>window.StewardBible.open("Mark 3"));
  await p.waitForFunction(()=>document.getElementById("bible-reader-reference").textContent==="Mark 3");
  await click(p,'#bible-dialog [data-bible-action="close"]');
  await p.reload({waitUntil:"domcontentloaded"});await visible(p,"#onboard-step1");
  await p.waitForFunction(()=>Boolean(window.StewardBible));
  await openBible(p,'#onboard-step1 [data-open-bible]');
  assert.equal(await p.locator("#bible-reader-reference").textContent(),"Romans 8");
  assert.ok(await p.evaluate(()=>Math.abs(document.getElementById("bible-verse-15").getBoundingClientRect().top-document.getElementById("bible-text").getBoundingClientRect().top)<28),"Independent verse restored after contextual reading and reload");
  assert.equal(await p.locator("#bible-verse-15").evaluate(el=>getComputedStyle(el).fontSize),"22px");
  assert.equal(await p.locator("#bible-verse-15").evaluate(el=>el.classList.contains("saved-verse")),true);
  await click(p,'[data-bible-action="reading-options"]');
  await p.locator("#bible-jump-reference").fill("John 3:16");
  await click(p,'[data-bible-action="jump"]');
  await p.waitForFunction(()=>document.getElementById("bible-reader-reference").textContent==="John 3");
  await click(p,'[data-bible-action="reading-options"]');
  await click(p,'[data-bible-action="bookmarks"]');
  await click(p,'#bible-bookmarks [data-bible-action="open-bookmark"]');
  await p.waitForFunction(()=>document.getElementById("bible-reader-reference").textContent==="Romans 8");
  await click(p,'.main-nav [data-tab="today"]');
  await click(p,".setup-season summary");await p.locator("[data-life-season]").selectOption("bible");
  assert.ok(await checked(p,"personal"),"Preview does not apply the preset");
  await click(p,"[data-apply-life-season]");
  for(const n of ["personal","family","books","presence","planning"])assert.equal(await checked(p,n),false);
  await finish(p);await visible(p,".first-steps");
  const saved=await snapshot(p);assert.equal(saved.settings.responsibilitiesEnabled,false);assert.equal(saved.worship.options.familyEnabled,false);
  await click(p,'[data-action="first-steps-start"]');await visible(p,"#screen-bible");
  await visible(p,"#bible-verse-1");assert.equal(await p.locator("#bible-reader-reference").textContent(),"Romans 8");
  await p.evaluate(()=>{window.navSyncEvents=0;window.addEventListener("steward:local-change",()=>window.navSyncEvents++);});
  const beforeNav=await snapshot(p);
  await click(p,'.main-nav [data-tab="today"]');
  await visible(p,".today-start-bible");
  await click(p,'.main-nav [data-tab="more"]');await visible(p,"#screen-more");
  assert.deepEqual(await snapshot(p),beforeNav,"Viewing an empty day must not create a plan");
  assert.equal(await p.evaluate(()=>window.navSyncEvents),0);
  for(const selector of ['[data-tab="later"]','[data-tab="study"]','[data-tab="settings"]','#guided-tours-open','#detailed-feedback-open'])await visible(p,'#screen-more '+selector);
  // The menu is available only when the actual packaged reviewed catalog is nonempty.
  const publicCount=JSON.parse(require('node:fs').readFileSync('assets/public-narration/catalog.json','utf8')).entries.length;
  if(publicCount){await visible(p,'#public-narration-open');await click(p,'#public-narration-open');await visible(p,'#public-narration-dialog[open]');assert.equal(await p.locator('#public-narration-dialog a[href*="ebible.org"]').count(),0);await p.keyboard.press('Escape');}
  else {assert.equal(await p.locator('#public-narration-open').isVisible(),false);await p.evaluate(()=>document.getElementById('public-narration-open').click());assert.equal(await p.locator('#public-narration-dialog').evaluate(n=>n.open),false);}
  assert.equal(await p.locator('#screen-more .more-option:visible').count(),publicCount?6:5,"Unpublished public narration must not clutter More");
  await click(p,'#guided-tours-open');await visible(p,'#guided-tours-dialog[open]');
  assert.equal(await p.locator('#guided-tours-dialog .guide-group').count(),4);
  assert.equal(await p.locator('#guided-tours-dialog .guide-group[open]').count(),1);
  assert.equal(await p.locator('#guided-tours-dialog .guide-row').count(),15);
  for(const width of [320,360,780]){
   await p.setViewportSize({width,height:640});await fits(p,'Grouped guides at '+width);
   await p.locator('#guided-tours-dialog .guide-group').last().locator('summary').click();
   await p.locator('#guided-tours-dialog .guide-row').last().scrollIntoViewIfNeeded();
   const close=await p.locator('#guided-tours-dialog .guide-close').boundingBox();
   assert.ok(close&&close.y>=0&&close.y+close.height<=640,'Close stays reachable when guides scroll');
   await p.locator('#guided-tours-dialog .guide-group').last().locator('summary').click();
  }
  await p.setViewportSize({width:360,height:800});
  await p.locator('#guided-tours-dialog .guide-row').first().locator('button').click();
  await visible(p,'#guided-tours-dialog .guide-close');
  await click(p,'#guided-tours-dialog .guide-close');
  assert.equal(await p.locator('#guided-tours-dialog').evaluate(n=>n.open),false);
  assert.deepEqual(await snapshot(p),beforeNav,"Tour browsing does not mutate plan data");
  await click(p,'#screen-more [data-tab="settings"]');await click(p,'[data-settings-category="help"]');
  await click(p,'#screen-settings [data-tab="help"]');await visible(p,"#screen-help");
  await click(p,'#screen-help [data-return-source]');await visible(p,"#screen-settings");
  await click(p,'.main-nav [data-tab="more"]');await click(p,'#screen-more [data-tab="study"]');
  await click(p,'[data-study="open"][data-view="rhythm"]');
  await p.locator('[data-rhythm-topic]').selectOption('hearing-word');
  await visible(p,'[data-rhythm="read"][data-value="Mark 4:1-20"]');
  await click(p,'[data-rhythm="step"][data-value="2"]');
  await visible(p,'.faith-source-text');assert.match(await p.locator('.faith-source-text').innerText(),/1695 Baptist Catechism/);
  await click(p,'[data-rhythm="save-article"][data-value="study-bibles"]');
  await click(p,'[data-rhythm="pause"]');
  await click(p,'[data-study="open"][data-view="rhythm"]');
  assert.equal(await p.locator('[data-rhythm="step"][data-value="2"]').getAttribute("aria-pressed"),"true");
  assert.equal(await p.locator('[data-rhythm="save-article"][data-value="study-bibles"]').textContent(),"Remove saved resource");
  assert.deepEqual(await snapshot(p),beforeNav,"Guided study bookmarks do not change account records");
  await click(p,'[data-rhythm="pause"]');
  await openBible(p,'.main-nav [data-tab="bible"]');
  await chapter(p,'Romans',8);
  await click(p,'#bible-study-shortcut');await visible(p,'#screen-study');
  await p.waitForFunction(()=>StewardStudyRhythm.last()?.ref==='Romans 8');
  await click(p,'[data-rhythm="read"][data-value="Romans 8"]');
  await visible(p,'#bible-return-button');assert.match(await p.locator('#bible-return-button').textContent(),/Personal study/);
  await click(p,'#bible-return-button');await visible(p,'#screen-study');
  assert.deepEqual(await snapshot(p),beforeNav,'Bible-study round trip does not modify plan records');
  await click(p,'[data-rhythm="pause"]');
  await click(p,'[data-study="open"][data-view="catechism"]');await visible(p,"#personal-catechism-answer");
  await click(p,'[data-study="question"][data-number="2"]');assert.equal((await snapshot(p)).discipleship.personalCatechism.current,2);
  assert.equal((await snapshot(p)).discipleship.catechism.current,saved.discipleship.catechism.current);
  await click(p,'#screen-study [data-tab="more"]');
  await click(p,'#screen-more [data-tab="settings"]');await click(p,'[data-settings-category="help"]');
  assert.equal(await p.locator('button[data-share-steward]').count(),1,"Public app sharing has one home");
  await click(p,'#screen-settings [data-share-steward]');await visible(p,"#share-steward-dialog[open]");
  assert.equal(await p.locator("#share-steward-url").inputValue(),"https://edwardfelicia.github.io/steward/");
  await click(p,"[data-close-steward-share]");
  await click(p,'[data-settings-menu]');await click(p,'[data-settings-category="appearance"]');await click(p,'.setup-review-button');
  await visible(p,"#setup-dialog[open] #onboard-step1");await click(p,'#setup-dialog [data-action="setup-cancel"]');
  assert.equal((await snapshot(p)).discipleship.personalCatechism.current,2);
  // Display settings are not account mutations, even when the account is signed in.
  await p.evaluate(()=>{window.themeSyncEvents=0;window.addEventListener("steward:local-change",()=>window.themeSyncEvents++);});
  const beforeAppearance=await snapshot(p);
  await click(p,"#header-theme-toggle");
  const toggled=await p.evaluate(()=>document.documentElement.dataset.theme);
  assert.ok(["light","dark"].includes(toggled));
  assert.equal(await p.locator("#setting-theme").inputValue(),toggled);
  await p.locator("#setting-theme").selectOption("dark");
  await p.locator("#setting-accent").selectOption("blue");
  assert.equal(await p.evaluate(()=>document.documentElement.dataset.accent),"blue");
  assert.equal(await p.evaluate(()=>document.documentElement.dataset.theme),"dark");
  assert.equal(await p.evaluate(()=>window.themeSyncEvents),0,"Appearance changes must not request cloud sync");
  assert.deepEqual(await snapshot(p),beforeAppearance,"Appearance changes must not mutate the account plan");
  await click(p,'#settings-form button[type="submit"]');
  assert.equal(await p.evaluate(()=>window.themeSyncEvents),0,"Saving appearance alone must not sync");
  await p.evaluate(()=>{const remote=window.StewardBridge.snapshot();remote.settings.theme="light";window.StewardBridge.applyRemote(remote);});
  assert.equal(await p.evaluate(()=>document.documentElement.dataset.theme),"dark","Cloud readback cannot override this device's theme");
  await p.reload({waitUntil:"domcontentloaded"});
  await p.waitForFunction(()=>Boolean(window.StewardRelease));
  assert.equal(await p.evaluate(()=>document.documentElement.dataset.theme),"dark","Device appearance survives reload");
  assert.equal(await p.evaluate(()=>document.documentElement.dataset.accent),"blue","Accent survives refresh");
  await visible(p,"#screen-settings");await visible(p,"#setting-accent");
  assert.equal(await p.locator("#bible-preferences-panel").isVisible(),false,"Unselected categories stay hidden");
  await click(p,"[data-settings-menu]");await click(p,'[data-settings-category="bible"]');await visible(p,"#bible-preferences-panel");
  assert.equal(await p.locator("#settings-form").isVisible(),false);await fits(p,"Focused mobile settings");
  // ESV publisher help appears only for a missing local copy. Use synthetic
  // fixture text, never copyrighted publisher files or actual accounts.
  const priorBible=await p.locator("#bible-default-translation").inputValue();
  await p.locator("#bible-default-translation").selectOption("ESV");
  assert.equal(await p.locator("#bible-advanced-settings").evaluate(n=>n.open),false,"advanced copies start collapsed");
  await click(p,"#bible-advanced-settings > summary");
  await visible(p,"#bible-esv-guide");
  assert.equal(await p.locator("#bible-esv-guide").evaluate(n=>n.open),false);
  await click(p,"#bible-esv-guide summary");
  assert.equal(await p.locator('#bible-esv-guide a').first().getAttribute("href"),"https://www.crossway.org/books/esv-classic-reference-bible-ebook/");
  await p.evaluate(()=>window.StewardBible.open("Genesis 1"));
  await click(p,"#bible-reader-sources > summary");await click(p,"#bible-esv-online");
  await visible(p,"#bible-reader-esv-guide");await click(p,"#bible-reader-esv-guide summary");
  const crosswayLinks=p.locator("#bible-reader-esv-guide a");
  assert.equal(await crosswayLinks.count(),2);
  await crosswayLinks.first().waitFor({state:"visible"});
  assert.equal(await crosswayLinks.nth(1).getAttribute("href"),"https://www.crossway.org/customer/library/detail/esv-classic-reference-bible-ebook/");
  await click(p,'#bible-dialog [data-bible-action="close"]');await visible(p,"#bible-preferences-panel");
  p.once("dialog",d=>d.accept());
  await p.locator("#bible-import-input").setInputFiles({name:"synthetic-esv.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify({id:"ESV",books:[{name:"Genesis",chapters:[["Synthetic browser fixture, not Scripture."]]}]}))});
  await visible(p,"#bible-remove-import");
  assert.equal(await p.locator("#bible-esv-guide").isVisible(),false);
  await p.evaluate(()=>window.StewardBible.open("Exodus 1"));
  await click(p,"#bible-reader-sources > summary");await click(p,"#bible-esv-online");
  await p.waitForFunction(()=>document.getElementById("bible-text").textContent.includes("Partial structured JSON import"));
  assert.equal(await p.locator("#bible-reader-esv-guide").count(),0);
  await click(p,'#bible-dialog [data-bible-action="close"]');await visible(p,"#bible-preferences-panel");
  p.once("dialog",d=>d.accept());await click(p,"#bible-remove-import");await visible(p,"#bible-esv-guide");
  // A file record (including a general-reader PDF) also suppresses the guide.
  p.once("dialog",d=>d.accept());
  await p.locator("#bible-import-input").setInputFiles({name:"synthetic.pdf",mimeType:"application/pdf",buffer:Buffer.from("%PDF-1.4\n% synthetic fixture\n%%EOF")});
  await visible(p,"#bible-remove-owned");assert.equal(await p.locator("#bible-esv-guide").isVisible(),false);
  await p.evaluate(()=>window.StewardBible.open("Genesis 1"));
  await click(p,"#bible-reader-sources > summary");await click(p,"#bible-esv-online");
  await visible(p,'[data-bible-action="open-owned"]');assert.equal(await p.locator("#bible-reader-esv-guide").count(),0);
  await click(p,'#bible-dialog [data-bible-action="close"]');await visible(p,"#bible-preferences-panel");
  p.once("dialog",d=>d.accept());await click(p,"#bible-remove-owned");await visible(p,"#bible-esv-guide");
  await p.locator("#bible-default-translation").selectOption("BSB");
  assert.equal(await p.locator("#bible-esv-guide").count(),0);
  await p.locator("#bible-default-translation").selectOption(priorBible);
  await click(p,'[data-settings-menu]');await click(p,'[data-settings-category="sync"]');
  await visible(p,"#screen-storage");await visible(p,"#cloud-panel");
  await p.evaluate(()=>{
   let granted=false;window.__storageRequests=0;
   Object.defineProperty(navigator,'storage',{configurable:true,value:{estimate:async()=>({usage:120*1048576,quota:200*1048576}),persisted:async()=>granted,persist:async()=>{window.__storageRequests++;granted=window.__storageRequests===2;return granted;}}});
  });
  await click(p,"#storage-check-capacity");
  await p.waitForFunction(()=>document.getElementById("storage-capacity-status").textContent.includes("80.0 MiB"));
  assert.match(await p.locator("#storage-capacity-status").textContent(),/Large downloads may not fit/);
  assert.equal(await p.evaluate(()=>window.__storageRequests),0,"reading storage status does not request persistence");
  await click(p,"#storage-protect");
  await p.waitForFunction(()=>document.getElementById("storage-protection-status").textContent.includes("did not grant"));
  await click(p,"#storage-protect");
  await p.waitForFunction(()=>document.getElementById("storage-protection-status").textContent.includes("protection is on"));
  assert.equal(await p.evaluate(()=>window.__storageRequests),2);
  await fits(p,"Storage controls on folded phone");
  assert.equal(await p.locator('[data-settings-category="books-audio"]').count(),0);
  await click(p,'[data-settings-menu]');await click(p,'[data-settings-category="help"]');
  await click(p,'#screen-settings [data-tab="updates"]');
  await visible(p,"#screen-updates");
  const currentVersion=await p.locator("#app-version").getAttribute("data-display-version")||await p.locator("#app-version").getAttribute("data-release-version");
  await p.waitForFunction(()=>document.getElementById("release-check-status").textContent.includes("up to date"));
  assert.ok((await p.locator("#release-loaded").textContent()).includes("v"+currentVersion));
  assert.match(await p.locator("#release-history-list").innerText(),/Dedicated Bible page/);
  assert.equal(await p.locator("#release-reload").isVisible(),false);
  assert.equal(await p.locator('.main-nav [data-tab="more"]').getAttribute("aria-current"),"page");
  await p.route("**/release.json?latest=*",route=>route.abort());
  await click(p,"#release-check");
  await p.waitForFunction(()=>document.getElementById("release-check-status").textContent.includes("could not be verified"));
  assert.ok(await p.locator(".release-entry").count()>0,"Release history stays readable if the online check fails");
  await p.unroute("**/release.json?latest=*");
  await fits(p,"Narrow release notes");assert.deepEqual(errors,[],"No unhandled browser errors");
  console.log("PASS: narrow signed-out onboarding, independent full-screen Bible, help, study, sharing and setup review.");
 }finally{await context.close();}
}
async function parent(browser){
 const {context,page:p,errors}=await fresh(browser,{width:780,height:850},"2026-12-17T04:00:00Z");
 try{
  await click(p,".setup-season summary");await p.locator("[data-life-season]").selectOption("parent");await click(p,"[data-apply-life-season]");
  assert.ok(await checked(p,"presence"));assert.equal(await checked(p,"family"),false);
  await p.locator('#onboard-step1 input[name="family"]').check();
  await finish(p);await visible(p,".first-steps");assert.equal((await snapshot(p)).worship.options.familyEnabled,true);
  await click(p,'[data-action="first-steps-dismiss"]');
  await visible(p,"#worship-today-summary");
  assert.equal(await p.locator("#worship-today-summary").count(),1);
  assert.equal(await p.locator(".today-worship-shortcuts").count(),0);
  const hero=await p.locator("#screen-today .hero").boundingBox(),summary=await p.locator("#worship-today-summary").boundingBox(),stack=await p.locator(".today-stack").boundingBox();
  assert.ok(hero&&summary&&stack&&Math.abs(hero.x-summary.x)<=2&&Math.abs(hero.width-summary.width)<=2&&Math.abs(hero.width-stack.width)<=2,"Today surfaces share the same rails");
  await click(p,'#worship-today-summary [data-worship-action="go-family"]');
  const help=await p.locator(".worship-term-help").boundingBox(),content=await p.locator("#worship-content").boundingBox();
  assert.ok(help&&content&&Math.abs(help.x-content.x)<=2&&Math.abs(help.width-content.width)<=2,"Worship help and content are aligned");
  assert.equal(await p.locator('[data-family-flow="prepare"]').isVisible(),false,"Session editing stays behind the gear");
  await click(p,'#family-worship-options>summary');await visible(p,'[data-family-flow="prepare"]');await click(p,'#family-worship-options>summary');
  await visible(p,'[data-family-flow="start"]');await click(p,'[data-family-flow="start"]');
  await visible(p,'.family-flow-stage');assert.match(await p.locator('[aria-current="step"]').textContent(),/Hymn/);
  await click(p,'[data-family-flow="next"]');assert.match(await p.locator('[aria-current="step"]').textContent(),/Scripture/);
  const beforeResume=await snapshot(p);await p.reload({waitUntil:"domcontentloaded"});await visible(p,"#screen-worship");await visible(p,".family-flow-stage");
  assert.match(await p.locator('[aria-current="step"]').textContent(),/Scripture/,"Family guided step survives reload");assert.deepEqual(await snapshot(p),beforeResume,"Resuming does not complete worship");
  await click(p,'[data-family-flow="previous"]');assert.match(await p.locator('[aria-current="step"]').textContent(),/Hymn/);
  await fits(p,"Foldable-sized family worship");
  await click(p,"#worship-private-tab");await visible(p,"#private-reading-heading");
  const beforePrivate=await snapshot(p);
  assert.equal(await p.locator('.private-flow-nav').isVisible(),false,"Jump navigation is disclosed only on demand");
  assert.equal(await p.locator('#private-reading-settings').evaluate(n=>n.open),false,"Reading administration is closed");
  await click(p,'#private-flow-jump>summary');await click(p,'.private-flow-nav [data-id="prayer"]');
  assert.equal(await p.locator("#private-reading-heading").isVisible(),false,"Guided prayer hides Scripture card");
  await p.reload({waitUntil:"domcontentloaded"});await visible(p,"#private-flow-jump>summary");
  assert.equal(await p.locator('.private-flow-nav [data-id="prayer"]').getAttribute("aria-pressed"),"true");
  assert.deepEqual(await snapshot(p),beforePrivate,"Private navigation cannot record progress");
  await click(p,'#private-flow-jump>summary');await click(p,'.private-flow-nav [data-id="scripture"]');await visible(p,"#private-reading-heading");
  assert.equal(await p.locator("#worship-notes-text").isVisible(),false,"Reading is not cluttered by the notes editor");
  await click(p,'#private-flow-jump>summary');await click(p,'.private-flow-nav [data-id="observe"]');await visible(p,"#worship-notes-text");
  assert.deepEqual(await snapshot(p),beforePrivate,"Reflection navigation cannot change reading progress");
  await click(p,'.main-nav [data-tab="more"]');await click(p,'#screen-more [data-tab="later"]');await visible(p,"#screen-later");
  assert.equal(await p.locator("#screen-later .heading-icon").count(),0,"Decorative arrow removed");
  await p.goBack();await visible(p,"#screen-more");assert.deepEqual(errors,[]);
  console.log("PASS: foldable-sized parenting setup with deliberate leadership and family session navigation.");
 }finally{await context.close();}
}
async function beginner(browser){
 const {context,page:p,errors}=await fresh(browser,{width:360,height:800},"2026-12-17T04:00:00Z");
 try{
  await p.waitForFunction(()=>Boolean(window.StewardFaithGuides));
  const before=await snapshot(p);
  await p.evaluate(()=>{window.guideSyncEvents=0;window.addEventListener("steward:local-change",()=>window.guideSyncEvents++);});
  await p.locator('#onboard-step1 input[name="books"]').check();
  await click(p,'[data-action="learn-first"]');await visible(p,"#screen-study");
  assert.equal(await p.locator("#study-back").getAttribute("data-tab"),"today");
  await click(p,'[data-guide="select"][data-path="explore"]');
  assert.match(await p.locator("#faith-lesson-title").textContent(),/Who is Jesus Christ/);
  await click(p,'[data-guide="next"]');
  assert.match(await p.locator("#faith-lesson-title").textContent(),/What is the gospel/);
  await click(p,'[data-guide="scripture"][data-ref-index="0"]');
  await visible(p,"#screen-bible");
  await p.waitForFunction(()=>document.getElementById("bible-reader-reference").textContent.startsWith("1 Corinthians 15:1"));
  await click(p,"#bible-return-button");
  await visible(p,"#faith-lesson-title");
  assert.match(await p.locator("#faith-lesson-title").textContent(),/What is the gospel/);
  assert.deepEqual(await snapshot(p),before,"Reading introductory lessons never changes account records");
  assert.equal(await p.evaluate(()=>window.guideSyncEvents),0);
  await click(p,"#study-back");await visible(p,"#onboard-step1");
  assert.equal(await checked(p,"books"),true,"Trying a lesson preserves unsaved feature choices");
  await click(p,".setup-season summary");await p.locator("[data-life-season]").selectOption("reformed");
  await click(p,"[data-apply-life-season]");
  assert.ok(await checked(p,"personal"));assert.equal(await checked(p,"family"),false);
  await finish(p);await visible(p,".first-steps");
  assert.equal(await p.locator('[data-action="first-steps-start"]').getAttribute("data-value"),"guide-reformed");
  const saved=await snapshot(p);assert.equal(saved.discipleship.modules.confession,false);
  await click(p,'[data-action="first-steps-start"]');await visible(p,"#faith-lesson-title");
  assert.match(await p.locator("#faith-lesson-title").textContent(),/Scripture is the final authority/);
  await click(p,".faith-historical summary");await click(p,'[data-guide="sources"]');
  await visible(p,".faith-source-text");
  assert.match(await p.locator(".faith-source-text").innerText(),/Question 4/);
  await p.locator("[data-guide-jump]").selectOption("2");
  assert.match(await p.locator("#faith-lesson-title").textContent(),/doctrines of grace/i);
  assert.deepEqual(await snapshot(p),saved,"Learning paths never modify study or worship cursors");
  await p.reload({waitUntil:"domcontentloaded"});await p.waitForFunction(()=>Boolean(window.StewardFaithGuides&&window.StewardPersonalStudy));
  await click(p,'.main-nav [data-tab="more"]');await click(p,'#screen-more [data-tab="study"]');
  await click(p,'[data-study="open"][data-view="guides"]');await click(p,'[data-guide="select"][data-path="reformed"]');
  assert.match(await p.locator("#faith-lesson-title").textContent(),/doctrines of grace/i);
  await fits(p,"Narrow faith guide");assert.deepEqual(errors,[]);
  console.log("PASS: optional beginner learning before setup, contextual Scripture return, spiritual starting suggestions and local lesson resume.");
 }finally{await context.close();}
}
async function privacyLayout(browser){
 const {context,page:p,errors}=await fresh(browser,{width:1280,height:900},"2026-12-17T04:00:00Z",false);
 try{
  await click(p,'.app-footer [data-tab="privacy"]');await visible(p,"#screen-privacy");
  const getCards=()=>p.locator(".privacy-grid>.privacy-card:visible").evaluateAll(cards=>cards.map(c=>{const r=c.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,margin:getComputedStyle(c).marginTop}}));
  const near=(a,b)=>Math.abs(a-b)<2;
  for(const width of [1280,780,360]){
   await p.setViewportSize({width,height:900});
   const cards=await getCards();assert.equal(cards.length,4);
   assert.ok(cards.every(c=>c.margin==="0px"),"Privacy cards must not inherit stacked-panel margins");
   if(width>740){
    assert.ok(near(cards[0].y,cards[1].y)&&near(cards[2].y,cards[3].y),"Aligned row tops at "+width);
    assert.ok(near(cards[0].h,cards[1].h)&&near(cards[2].h,cards[3].h),"Equal-height cards within each row at "+width);
    assert.ok(near(cards[0].x,cards[2].x)&&near(cards[1].x,cards[3].x),"Aligned columns at "+width);
    assert.ok(near(cards[0].w,cards[1].w)&&near(cards[2].w,cards[3].w),"Equal column widths at "+width);
   }else{
    assert.ok(cards.every(c=>near(c.x,cards[0].x)&&near(c.w,cards[0].w)),"One full-width column on narrow screens");
    assert.ok(cards.every((c,i)=>i===0||c.y>=cards[i-1].y+cards[i-1].h),"No overlapping cards");
   }
   await fits(p,"Privacy layout "+width);
  }
  // Verify the actual browser can persist a nonextractable CryptoKey, recall it
  // after a reload, and remove it. All data is synthetic and local.
  const envelope=await p.evaluate(async()=>{
   const v=window.StewardVault,key=await v.importKey(v.generate());
   await v.rememberDeviceKey("test:alice",key);
   return v.seal(key,"alice","r-test",{version:1,notes:"synthetic local test"});
  });
  await p.reload();await p.waitForFunction(()=>window.StewardVault?.available());
  const check=await p.evaluate(async envelope=>{
   const v=window.StewardVault,key=await v.recallDeviceKey("test:alice");
   const other=await v.recallDeviceKey("test:bob");
   const value=await v.open(key,"alice",envelope);
   await v.forgetDeviceKey("test:alice");
   return {notes:value.notes,extractable:key.extractable,other:other===null,forgotten:await v.recallDeviceKey("test:alice")===null};
  },envelope);
  assert.deepEqual(check,{notes:"synthetic local test",extractable:false,other:true,forgotten:true});
  // Never retain a recoverable secret merely because trusted-device mode is on.
  // Pairing material requires a second, explicit opt-in and survives a reload
  // only as an encrypted record protected with a nonextractable local key.
  const pairSecret=await p.evaluate(async()=>{
   const v=window.StewardVault,scope="test:pair-alice",secret=v.generate();
   await v.rememberDeviceKey(scope,await v.importKey(secret));
   if(await v.recallPairingMaterial(scope)!==null)throw Error("Unexpected implicit pairing escrow");
   await v.rememberPairingMaterial(scope,secret);
   return secret;
  });
  await p.reload();await p.waitForFunction(()=>window.StewardVault?.available());
  const paired=await p.evaluate(async secret=>{
   const v=window.StewardVault,scope="test:pair-alice";
   const restored=await v.recallPairingMaterial(scope);
   const remembered=await v.recallDeviceKey(scope);
   const code=window.StewardPairCrypto,host=await code.ephemeral(),guest=await code.ephemeral(),id=code.sessionId();
   const h=await code.context(host.privateKey,guest.publicKey,"alice",id,host.publicKey,guest.publicKey);
   const g=await code.context(guest.privateKey,host.publicKey,"alice",id,host.publicKey,guest.publicKey);
   const wrap=await code.seal(h,"alice",id,host.publicKey,guest.publicKey,restored);
   const transferred=await code.unseal(g,"alice",id,host.publicKey,guest.publicKey,wrap);
   await v.forgetDeviceKey(scope);
   return {identical:restored===secret,extractable:remembered?.extractable,codeMatch:h.code===g.code,transfer:transferred===secret,forgotten:await v.recallPairingMaterial(scope)===null};
  },pairSecret);
  assert.deepEqual(paired,{identical:true,extractable:false,codeMatch:true,transfer:true,forgotten:true});
  // A QR link must navigate a signed-out new phone directly to the pairing
  // guidance without exposing the recovery key or requiring the More menu.
  const invite=await p.evaluate(async()=>{
   const code=window.StewardPairCrypto,host=await code.ephemeral();
   return code.link(location.origin+location.pathname,code.sessionId(),host.publicKey);
  });
  assert.doesNotMatch(invite,/steward1-/,"QR contains no recovery key");
  // A fresh browser page simulates a newly paired phone. Navigation to a
  // hash on the existing test page is same-document, not a new device launch.
  const newDevice=await context.newPage(),pairErrors=[];
  newDevice.on("pageerror",e=>pairErrors.push(e.message));
  await newDevice.goto(invite,{waitUntil:"domcontentloaded"});
  await visible(newDevice,"#screen-privacy");await visible(newDevice,"#pair-panel");
  assert.match(await newDevice.locator("#pair-status").textContent(),/same Google account/i);
  assert.deepEqual(pairErrors,[],"QR landing page must not throw");
  await newDevice.close();
  // Some installed PWAs reuse an existing app page when following a QR link.
  // Hash-only navigation should also reveal pairing without reloading data.
  await p.goto(invite,{waitUntil:"domcontentloaded"});
  await visible(p,"#screen-privacy");await visible(p,"#pair-panel");
  assert.match(await p.locator("#pair-status").textContent(),/same Google account/i);
  assert.deepEqual(errors,[]);
  console.log("PASS: responsive privacy cards and real Chromium remembered-device key storage.");
 }finally{await context.close();}
}
async function booksMobile(browser){
  const {context,page:p,errors}=await fresh(browser,{width:360,height:800},"2026-12-18T04:00:00Z");
  try{
    await p.locator('#onboard-step1 input[name="books"]').check();
    await finish(p);
    const plan=await p.evaluate(()=>{
      const sessions=[
        "Introduction / When Rest Feels Dangerous",
        "When Enough Becomes a System / When the Lie Feels Spiritual",
        "Seeking Approval / Misunderstanding Grace",
        "Turning Faith into Effort / From Transaction to Relationship",
        "The Voice You Trust / Fireproof, Not Escape",
        "Practicing Rest / Choosing a Better Rhythm",
        "Conclusion / Living More Freely"
      ].map((label,i)=>({id:"session-"+(i+1),order:i+1,label,unitStart:i+1,unitEnd:i+1,outlineId:"outline-v1-1234abcd"}));
      const saved=window.StewardBridge.updateBooks(all=>all.push({
        id:"book-mobile-reading",title:"The Long Book Title for Mobile Reading",
        author:"Test Author",type:"epub",edition:"",totalPages:null,toc:"",
        daysPerWeek:5,readingDays:[1,2,3,4,5],startDate:"2026-12-17",
        plan:{title:"Real EPUB reading plan",outlineId:"outline-v1-1234abcd",sessions},
        planVersion:1,completed:{"session-1":"2026-12-17T04:00:00Z"},
        sessionProgress:{"session-2":{percent:50,page:null,epubIndex:null,unitIndex:2,scrollFraction:.5}},
        history:[],currentPage:0,note:"Saved private test note",updatedAt:"2026-12-18T04:00:00Z"
      }));
      return saved;
    });
    assert.equal(plan,true,"Synthetic test book added without external account");
    await click(p,'[data-action="first-steps-dismiss"]');
    // Friday's second session is due because the plan started Thursday.
    assert.equal(await p.evaluate(()=>StewardBookSchedule.dueSession(StewardBridge.snapshot().books.find(b=>b.id==="book-mobile-reading"),StewardBridge.dayKey())?.session.id),"session-2");
    await visible(p,'.today-book-listen');
    const beforeListen=(await snapshot(p)).books.find(b=>b.id==="book-mobile-reading").completed;
    await p.evaluate(()=>{window.__todayListen=null;const original=window.StewardBookFiles;window.__todayBookFiles=original;window.StewardBookFiles={...original,readBook:(book,session,opts)=>{window.__todayListen={book,session,listen:opts?.listen===true};}};});
    await click(p,'.today-book-listen');
    await p.waitForFunction(()=>window.__todayListen?.listen===true);
    assert.deepEqual(await p.evaluate(()=>window.__todayListen),{book:'book-mobile-reading',session:'session-2',listen:true});
    await p.evaluate(()=>{window.StewardBookFiles=window.__todayBookFiles;delete window.__todayBookFiles;delete window.__todayListen;});
    assert.deepEqual((await snapshot(p)).books.find(b=>b.id==="book-mobile-reading").completed,beforeListen,'Listen does not complete a reading');
    await click(p,'.main-nav [data-tab="books"]');
    await visible(p,"#screen-books .books-overall-meter");
    assert.equal(await p.locator(".books-overall-meter").getAttribute("aria-valuenow"),"21",
      "Whole-book progress counts finished plus partially read sessions (1.5/7)");
    assert.match(await p.locator(".books-overall-caption").innerText(),/1 of 7 sessions read/);
    assert.equal(await p.locator("#books-ai-import").evaluate(node=>node.open),false,
      "Already configured EPUB planning tools start collapsed");
    assert.equal(await p.locator("#books-file-details").evaluate(node=>node.open),false,
      "Offline-book management starts collapsed");
    await click(p,"#books-sessions-details>summary");
    const rows=p.locator(".books-session");
    assert.equal(await rows.count(),7);
    assert.equal(await rows.nth(1).locator(".books-session-action").evaluate(el=>getComputedStyle(el).whiteSpace),"nowrap",
      "Mark read never breaks across lines on a phone");
    assert.match(await rows.nth(1).innerText(),/When Enough Becomes a System/);
    await fits(p,"Mobile book reading sessions");
    assert.equal(await p.locator("#books-admin-details").evaluate(node=>node.open),false,"Book administration hidden by default");
    assert.equal(await p.locator("#books-library-add").evaluate(node=>node.open),false,"Book additions are not advertised after setup");
    assert.equal(await p.locator("#books-switch-details").evaluate(node=>node.open),false,"Other book choices appear on demand");
    assert.equal(await p.locator('[data-book-action="audio-settings"]').isVisible(),false);
    await click(p,"#books-admin-details>summary");
    await click(p,"#books-ai-import>summary");
    assert.equal(await p.locator("#books-custom-ai-details").evaluate(node=>node.open),false,
      "Optional custom AI section remains collapsed inside EPUB setup");
    assert.equal(await p.locator("#books-import-text").isVisible(),false);
    await click(p,"#books-custom-ai-details>summary");
    await visible(p,"#books-import-text");
    assert.match(await p.locator("#books-ai-import").innerText(),/Review a new automatic plan/);
    const prompts=await p.evaluate(()=>{
      const book=window.StewardBridge.snapshot().books.find(b=>b.id==="book-mobile-reading");
      const outline=(id,label)=>({id,title:book.title,author:book.author,wordCount:3450,
        sections:[{spineIndex:1,heading:label,role:"read"}],
        units:[{index:1,spineIndex:1,words:1700,label},{index:2,spineIndex:1,words:1750,label:label+" continued"}]});
      return {
        one:window.StewardBooks.aiPrompt(book,outline("outline-v1-1234abcd","Actual EPUB Chapter One")),
        two:window.StewardBooks.aiPrompt(book,outline("outline-v1-87654321","Different EPUB Contents"))
      };
    });
    assert.match(prompts.one,/Actual EPUB Chapter One/);
    assert.match(prompts.two,/Different EPUB Contents/);
    assert.notEqual(prompts.one,prompts.two,"Custom AI prompt adapts to verified EPUB structure");
    const before=(await snapshot(p)).books.find(b=>b.id==="book-mobile-reading");
    await click(p,"#books-notes-details>summary");
    const after=(await snapshot(p)).books.find(b=>b.id==="book-mobile-reading");
    assert.deepEqual(after,before,"Expanding reading controls cannot mutate notes, sessions or progress");
    await click(p,'[data-book-action="close-settings"]');
    assert.equal(await p.locator("#books-admin-details").evaluate(node=>node.open),false,"Done closes book settings");
    await p.reload({waitUntil:"domcontentloaded"});await visible(p,"#screen-books .books-overall-meter");
    assert.equal(await p.locator("#books-admin-details").evaluate(node=>node.open),false,"Refresh returns to reading, not settings");
    await fits(p,"Mobile book advanced planning controls");
    // Recent reading and a persistent Today override are separate from browsing.
    await p.evaluate(()=>{
      const original=StewardBridge.snapshot().books.find(b=>b.id==="book-mobile-reading");
      const second={...original,id:"book-second-fixture",title:"Another reading fixture",type:"physical",completed:{},sessionProgress:{},lastReadAt:"2026-12-18T03:59:59Z",lastReadSessionId:"session-3"};
      StewardBridge.updateBooks(all=>all.push(second));
    });
    await click(p,'.main-nav [data-tab="today"]');
    assert.match(await p.locator('.today-book-list .today-book-card h3').innerText(),/Another reading fixture/);
    assert.equal(await p.locator('.today-book-list .today-book-open').getAttribute('data-session'),'session-3');
    await click(p,'.today-book-choice>summary');
    await p.locator('#today-book-choice').selectOption('book-mobile-reading');
    await click(p,'#today-book-choice-form button[type="submit"]');
    assert.match(await p.locator('.today-book-list .today-book-card h3').innerText(),/The Long Book Title/);
    assert.equal((await snapshot(p)).settings.todayBookId,'book-mobile-reading');
    assert.equal(await p.locator('.today-books-more').evaluate(n=>n.open),false);
    await p.reload();await p.waitForFunction(()=>StewardBridge.snapshot().settings.todayBookId==='book-mobile-reading');
    await visible(p,'.today-book-list .today-book-open');
    await click(p,'.today-book-choice>summary');await p.locator('#today-book-choice').selectOption('');
    await click(p,'#today-book-choice-form button[type="submit"]');
    assert.equal((await snapshot(p)).settings.todayBookId,undefined);
    assert.match(await p.locator('.today-book-list .today-book-card h3').innerText(),/Another reading fixture/);
    await fits(p,"Today featured book at folded width");
    assert.deepEqual((await snapshot(p)).books.find(b=>b.id==="book-mobile-reading"),before,"Choosing Today book does not change original reading history or notes");
    assert.deepEqual(errors,[],"No Books page errors");
    console.log("PASS: 360px Books progress, compact sessions, preserved state and EPUB-specific optional AI prompt.");
  }finally{await context.close();}
}
async function officialEsv(browser){
 const {context,page:p,errors}=await fresh(browser,{width:360,height:800},"2026-12-17T04:00:00Z",true,false);
 const gateway="https://steward-esv-api.edwardjohnfelicia.workers.dev";
 let requests=[],unavailable=false;
 try{
  await context.route(gateway+"/v1/**",async route=>{
   const u=new URL(route.request().url()),q=u.searchParams.get("q");requests.push({path:u.pathname,q});
   if(unavailable){await route.fulfill({status:503,headers:{"Access-Control-Allow-Origin":"*"},body:"Unavailable"});return;}
   const audio=u.pathname.endsWith("/audio");
   await route.fulfill({status:200,contentType:"application/json",headers:{"Access-Control-Allow-Origin":"*","Cache-Control":"no-store"},body:JSON.stringify({reference:q,canonical:"John 11:35",start:43011035,end:43011035,...(audio?{audioUrl:"https://audio.esv.org/nested/hw/43011035-43011035.mp3"}:{text:"[35] Synthetic ESV fixture. (ESV)"})})});
  });
  assert.equal((await snapshot(p)).worship.options.translation,"ESV");
  assert.equal(requests.length,0,"installation does not prefetch Scripture");
  await p.evaluate(()=>window.StewardBible.open("John 11:35"));
  await visible(p,".esv-passage-text");assert.equal(requests.length,1);
  await click(p,'#bible-dialog [data-bible-action="close"]');
  await finish(p,null);assert.equal((await snapshot(p)).worship.options.translation,"ESV");
  requests=[];
  await p.evaluate(()=>window.StewardBible.open("John 11:35"));
  await visible(p,".esv-passage-text");
  assert.equal(await p.locator('#reader-bible-audio [data-ra="play"]').isEnabled(),false);
  assert.equal(await p.locator('#reader-bible-audio [data-ra="selection"]').isEnabled(),false);
  await click(p,'.esv-official-player button');
  await p.locator(".esv-audio").waitFor({state:"attached"});
  assert.equal(await p.locator(".esv-audio").getAttribute("src"),"https://audio.esv.org/nested/hw/43011035-43011035.mp3");
  assert.deepEqual(requests,[{path:"/v1/text",q:"John 11:35"},{path:"/v1/audio",q:"John 11:35"}]);
  assert.equal(await p.evaluate(()=>Object.values(localStorage).some(s=>String(s).includes("Synthetic ESV fixture"))),false);
  await fits(p,"Online ESV at folded width");
  assert.equal(await p.locator("#bible-reader-sources").evaluate(n=>n.open),false,"secondary sources start closed");
  await click(p,'[data-bible-action="reading-options"]');await visible(p,"#reader-bible-settings");
  await p.locator("#bible-font-size").selectOption("26");
  await p.locator("#reader-bible-settings [data-reader-settings-close]").click();
  assert.equal(await p.locator(".esv-passage-text").evaluate(n=>getComputedStyle(n).fontSize),"26px","official ESV respects reader font size");
  await p.setViewportSize({width:780,height:860});await fits(p,"ESV unfolded width");
  await p.setViewportSize({width:360,height:800});await fits(p,"ESV folded width again");
  await click(p,"#bible-reader-sources > summary");await click(p,"#bible-esv-online");await visible(p,'#bible-text [data-bible-action="esv-online"]');assert.equal(await p.locator(".esv-audio").count(),0);
  unavailable=true;await click(p,"#bible-reader-sources > summary");await click(p,"#bible-esv-online");await visible(p,'#bible-text [data-bible-action="switch-bsb"]');
  await click(p,'#bible-text [data-bible-action="switch-bsb"]');await visible(p,"#bible-verse-35");
  assert.equal((await snapshot(p)).worship.options.translation,"ESV");
  unavailable=false;await click(p,"#bible-reader-sources > summary");await click(p,"#bible-esv-online");await visible(p,".esv-passage-text");
  await click(p,'[data-bible-action="reading-options"]');await visible(p,"#reader-bible-settings");
  await p.locator("#bible-reader-translation").selectOption("BSB");
  await p.locator("#reader-bible-settings").waitFor({state:"hidden"});await visible(p,"#bible-verse-35");
  await p.reload();await p.waitForFunction(()=>window.StewardBible?.preferred()==="BSB");
  assert.deepEqual(errors,[]);console.log("PASS: fresh ESV default, direct reading, matched audio, personal copy and temporary offline fallback.");
 }finally{await context.close();}
}
async function backupSafety(browser){
 const {context,page:p}=await fresh(browser,{width:360,height:900},"2026-12-17T04:00:00Z");
 try{
  await finish(p);
  await p.evaluate(()=>{StewardBridge.addLater({title:"Original private fixture",category:"other"});window.__planChanges=0;window.addEventListener("steward:local-change",()=>window.__planChanges++);});
  const before=await snapshot(p),raw=await p.evaluate(()=>localStorage.getItem("steward.daily.v1"));
  const incoming=JSON.parse(JSON.stringify(before));incoming.settings.name="Replacement fixture";incoming.later=[];
  p.on("dialog",d=>d.accept());
  await p.evaluate(()=>{const original=Storage.prototype.setItem;window.__planOriginalSet=original;Storage.prototype.setItem=function(key,value){if(key==="steward.daily.v1")throw new DOMException("Synthetic storage full","QuotaExceededError");return original.call(this,key,value);};});
  const attempt=async value=>p.locator("#import-file").setInputFiles({name:"fixture.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(value))});
  await attempt(incoming);
  await p.waitForFunction(()=>document.getElementById("toast").textContent.includes("Could not import"));
  assert.deepEqual(await snapshot(p),before,"failed import cannot replace the displayed plan");
  assert.equal(await p.evaluate(()=>localStorage.getItem("steward.daily.v1")),raw);
  assert.equal(await p.evaluate(()=>window.__planChanges),0,"failed import must not trigger sync");
  assert.equal(await p.evaluate(value=>StewardBridge.applyRemote(value),incoming),false);
  assert.deepEqual(await snapshot(p),before,"failed cloud restore cannot replace memory");
  assert.equal(await p.evaluate(()=>localStorage.getItem("steward.daily.v1")),raw);
  await p.evaluate(()=>{Storage.prototype.setItem=window.__planOriginalSet;const original=Storage.prototype.removeItem;window.__planOriginalRemove=original;Storage.prototype.removeItem=function(key){if(key==="steward.daily.v1")throw new DOMException("Synthetic storage failure","SecurityError");return original.call(this,key);};});
  assert.equal(await p.evaluate(()=>StewardBridge.resetLocal()),false,"account cleanup must fail closed");
  assert.deepEqual(await snapshot(p),before);
  assert.equal(await p.evaluate(()=>localStorage.getItem("steward.daily.v1")),raw);
  await p.evaluate(()=>{Storage.prototype.removeItem=window.__planOriginalRemove;});
  await attempt({version:1});await p.waitForFunction(()=>document.getElementById("toast").textContent.includes("not a complete Steward"));
  assert.deepEqual(await snapshot(p),before);
  await attempt(incoming);await p.waitForFunction(()=>document.getElementById("toast").textContent.includes("Backup imported"));
  assert.equal((await snapshot(p)).settings.name,"Replacement fixture");
  assert.equal(await p.evaluate(()=>window.__planChanges),1);
  assert.deepEqual(JSON.parse(await p.evaluate(()=>localStorage.getItem("steward.daily.v1"))),await snapshot(p));
  await p.reload();await p.waitForFunction(()=>window.StewardBridge?.snapshot().settings.name==="Replacement fixture");
  const history=await snapshot(p);history.days={};
  for(let i=0;i<450;i++){const date=new Date(Date.UTC(2025,0,1+i)).toISOString().slice(0,10);history.days[date]={date,reflection:"History "+i};}
  await attempt(history);
  await p.waitForFunction(()=>Object.keys(StewardBridge.snapshot().days).length===450);
  await p.reload();await p.waitForFunction(()=>Object.keys(StewardBridge.snapshot().days).length===450);
  assert.equal((await snapshot(p)).days["2025-01-01"].reflection,"History 0","oldest valid day survives import and reload");
  // A second tab's plan or owner change must not be overwritten by a stale window.
  const other=await context.newPage();await other.goto(base);
  await other.waitForFunction(()=>window.StewardBridge?.snapshot().settings.name==="Replacement fixture");
  await other.evaluate(()=>StewardBridge.addLater({title:"Newer tab fixture",category:"other"}));
  const newer=await other.evaluate(()=>localStorage.getItem("steward.daily.v1"));
  assert.equal(await p.evaluate(()=>StewardBridge.saveBeforeUpdate()),false,"stale plan write refused");
  assert.equal(await p.evaluate(()=>StewardBridge.hasUnsavedPlan()),true);
  assert.equal(await p.evaluate(()=>StewardBridge.resetLocal()),false);
  assert.equal(await p.evaluate(()=>localStorage.getItem("steward.daily.v1")),newer);
  await p.reload();await p.waitForFunction(()=>StewardBridge.snapshot().later.some(x=>x.title==="Newer tab fixture"));
  assert.equal(await other.evaluate(()=>StewardBridge.changeStoredOwner(null,"synthetic-other-owner")),true);
  assert.equal(await p.evaluate(()=>StewardBridge.saveBeforeUpdate()),false,"stale owner write refused");
  assert.equal(await p.evaluate(()=>StewardBridge.changeStoredOwner("synthetic-other-owner","synthetic-stale-owner")),false);
  assert.equal(await p.evaluate(()=>localStorage.getItem("steward.cloud.owner")),"synthetic-other-owner");
  await other.close();
  console.log("PASS: backup import validates and commits before replacing memory; failed remote/local restore preserves stored records; successful import survives reload.");
 }finally{await context.close();}
 const damaged=await browser.newContext({serviceWorkers:"block"});
 try{
  await damaged.route("**/*",route=>route.request().url().startsWith(base)?route.continue():route.abort());
  const q=await damaged.newPage();
  await q.addInitScript(()=>localStorage.setItem("steward.daily.v1","{damaged-private-fixture"));
  await q.goto(base);
  await q.locator("#plan-storage-recovery[open]").waitFor({state:"visible"});
  assert.equal(await q.evaluate(()=>StewardBridge.storageBlocked()),true);
  assert.equal(await q.evaluate(()=>StewardBridge.saveBeforeUpdate()),false);
  assert.equal(await q.evaluate(()=>StewardBridge.applyRemote(StewardBridge.snapshot())),false);
  await q.evaluate(()=>window.dispatchEvent(new Event("pagehide")));
  assert.equal(await q.evaluate(()=>localStorage.getItem("steward.daily.v1")),"{damaged-private-fixture");
  assert.equal(await q.evaluate(()=>!!window.StewardCloud),false,"cloud sync must not initialize over an unreadable record");
  console.log("PASS: unreadable local plan opens protected recovery, retains original bytes and does not initialize cloud sync.");
 }finally{await damaged.close();}
}
async function sunday(browser){
 const {context,page:p,errors}=await fresh(browser,{width:1280,height:900},"2026-12-20T04:00:00Z",false);
 try{
  await finish(p);await visible(p,"#today-content");
  assert.equal(await p.locator(".first-steps").count(),0);
  assert.equal(await p.locator("#worship-today-summary").isVisible(),false);
  assert.equal(await p.locator('[data-action="choose-energy"]').count(),0);
  assert.match(await p.locator("#today-content").innerText(),/Corporate worship/i);
  const before=await snapshot(p);
  assert.equal(Object.keys(before.days).length,0,"Opening Sunday does not save an empty day");
  await click(p,'[data-action="toggle-routine"][data-value="corporate"]');
  assert.equal(Object.values((await snapshot(p)).days)[0].routines.corporate,true);
  await openBible(p,'.main-nav [data-tab="bible"]');
  assert.deepEqual(errors,[]);console.log("PASS: Sunday remains set apart; voluntary Bible access works on desktop.");
 }finally{await context.close();}
}
(async()=>{let browser;try{await ready();browser=await chromium.launch({headless:true});await bibleOnly(browser);await parent(browser);await beginner(browser);await privacyLayout(browser);await booksMobile(browser);await officialEsv(browser);await backupSafety(browser);await sunday(browser);}finally{if(browser)await browser.close();server.kill();}})().catch(e=>{console.error(e);process.exitCode=1;});
