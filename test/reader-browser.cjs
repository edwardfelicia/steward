const {chromium}=require('playwright');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=process.cwd();fs.mkdirSync('test-output',{recursive:true});
function zip(files){const chunks=[],central=[];let offset=0;for(const [name,text]of Object.entries(files)){const n=Buffer.from(name),d=Buffer.from(text);let crc=0xffffffff;for(const b of d){crc^=b;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}crc=(crc^0xffffffff)>>>0;const h=Buffer.alloc(30);h.writeUInt32LE(0x04034b50);h.writeUInt16LE(20,4);h.writeUInt32LE(crc,14);h.writeUInt32LE(d.length,18);h.writeUInt32LE(d.length,22);h.writeUInt16LE(n.length,26);const c=Buffer.alloc(46);c.writeUInt32LE(0x02014b50);c.writeUInt16LE(20,4);c.writeUInt16LE(20,6);c.writeUInt32LE(crc,16);c.writeUInt32LE(d.length,20);c.writeUInt32LE(d.length,24);c.writeUInt16LE(n.length,28);c.writeUInt32LE(offset,42);chunks.push(h,n,d);central.push(c,n);offset+=h.length+n.length+d.length;}const directory=Buffer.concat(central),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(Object.keys(files).length,8);end.writeUInt16LE(Object.keys(files).length,10);end.writeUInt32LE(directory.length,12);end.writeUInt32LE(offset,16);return Buffer.concat([...chunks,directory,end]);}
const epub=zip({'mimetype':'application/epub+zip','META-INF/container.xml':'<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>','book.opf':'<package xmlns="http://www.idpf.org/2007/opf" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Original reader test</dc:title></metadata><manifest><item id="one" href="one.xhtml" media-type="application/xhtml+xml"/><item id="two" href="two.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="one"/><itemref idref="two"/></spine></package>','one.xhtml':'<html xmlns="http://www.w3.org/1999/xhtml"><head><title>A quiet reading</title></head><body><h1>A quiet reading</h1><p>This original paragraph tests a comfortable reading experience, with clear words and room to breathe.</p><p>A second original paragraph checks separate spacing, typography and spoken navigation.</p></body></html>','two.xhtml':'<html xmlns="http://www.w3.org/1999/xhtml"><head><title>Another section</title></head><body><h1>Another section</h1><p>The next section tests safe narration cleanup.</p></body></html>'}).toString('base64');
const server=http.createServer((req,res)=>{let file=path.resolve(root,'.'+decodeURIComponent(req.url.split('?')[0]));if(file!==root&&!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}if(file===root)file=path.join(root,'index.html');const mime={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.wasm':'application/wasm'}[path.extname(file)]||'application/octet-stream';fs.readFile(file,(e,b)=>{res.writeHead(e?404:200,{'Content-Type':mime});res.end(e?'Not found':b);});});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({headless:true});
try{for(const width of [360,780,1280]){
 const context=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'}),page=await context.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',route=>route.request().url().startsWith('http://127.0.0.1:')?route.continue():route.abort());
 await page.addInitScript(()=>{const voices=[{name:'US Natural Test',voiceURI:'US Natural Test',lang:'en-US',localService:true},{name:'UK Test',voiceURI:'UK Test',lang:'en-GB',localService:true},{name:'AU Test',voiceURI:'AU Test',lang:'en-AU',localService:true},{name:'Cloud Test',voiceURI:'Cloud Test',lang:'en-US',localService:false}];window.__spoken=[];Object.defineProperty(window,'speechSynthesis',{value:{getVoices:()=>voices,addEventListener(){},cancel(){},resume(){},speak(u){window.__spoken.push({text:u.text,voice:u.voice.name,rate:u.rate});setTimeout(()=>u.onstart?.(),0);}}});window.SpeechSynthesisUtterance=function(text){this.text=text;};});
 try{
 await page.goto('http://127.0.0.1:'+server.address().port+'/');
 await page.waitForFunction(()=>window.StewardBible&&window.StewardReaderTools);
 await page.evaluate(()=>window.StewardBible.open('John 1:1-3'));
 await page.waitForSelector('.bible-verse');
 const snapshot=await page.evaluate(()=>JSON.stringify(window.StewardBridge.snapshot()));
 await page.locator('#reader-bible-audio [data-ra="play"]').click();await page.waitForFunction(()=>window.__spoken.length>0);
 assert.match(await page.locator('#reader-bible-audio [data-ra="play"]').innerText(),/Pause/);assert.equal(await page.evaluate(()=>window.__spoken[0].voice),'US Natural Test');
 await page.locator('#reader-bible-audio [data-ra="play"]').click();assert.equal(await page.evaluate(()=>window.StewardReaderAudio.snapshot().state),'paused');
 await page.locator('#reader-bible-audio summary').first().click();
 await page.locator('#reader-bible-audio [data-ra-filter]').selectOption('en-AU');
 assert.match(await page.locator('#reader-bible-audio [data-ra-pref="voice"]').innerText(),/AU Test/);assert.doesNotMatch(await page.locator('#reader-bible-audio [data-ra-pref="voice"]').innerText(),/Cloud Test/);
 await page.locator('#reader-bible-audio [data-ra-pref="voice"]').selectOption('AU Test|en-AU');await page.locator('#reader-bible-audio [data-ra-pref="skip"]').selectOption('15');
 assert.match(await page.locator('#reader-bible-audio [data-ra="forward"]').innerText(),/15/);
 await page.screenshot({path:'test-output/bible-voice-'+width+'.png',fullPage:true});
 await page.locator('#reader-bible-audio summary').first().click();
 await page.evaluate(()=>window.StewardReaderTools.setAppearance('bible',{size:30,margin:40,gap:1.2,theme:'sepia',layout:'continuous'}));
 assert.equal(await page.evaluate(()=>window.StewardReaderTools.appearance('bible').size),30);assert.notEqual(await page.evaluate(()=>window.StewardReaderTools.appearance('book').size),30);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,'no overflow '+width);
 assert.equal(await page.evaluate(()=>JSON.stringify(window.StewardBridge.snapshot())),snapshot,'listening and appearance do not mark worship complete');
 await page.screenshot({path:'test-output/bible-reading-'+width+'.png',fullPage:true});
 await page.evaluate(data=>window.StewardLocalReader.openFile(new File([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],'original-test.epub',{type:'application/epub+zip'}),{kind:'epub',title:'Original reading test',fileId:'original-test'}),epub);
 await page.waitForSelector('#local-reader-body .books-epub-chapter');
 await page.locator('#reader-book-audio [data-ra="play"]').click();assert.equal(await page.evaluate(()=>window.StewardReaderAudio.snapshot().owner),'book');
 await page.locator('#reader-book-audio [data-ra="play"]').click();
 await page.evaluate(()=>window.StewardReaderTools.setAppearance('book',{font:'sans',size:26,theme:'dark',indent:true}));
 assert.equal(await page.locator('.books-reader-dialog').getAttribute('data-reader-theme'),'dark');assert.equal(await page.evaluate(()=>window.StewardReaderTools.appearance('bible').size),30);
 await page.screenshot({path:'test-output/book-reading-'+width+'.png',fullPage:true});
 await page.locator('[data-reader-action="appearance"]').click();await page.screenshot({path:'test-output/book-appearance-'+width+'.png',fullPage:true});
 await page.locator('[data-reader-action="close"]').click();assert.equal(await page.evaluate(()=>window.StewardReaderAudio.snapshot().owner),'');
 assert.equal(errors.length,0,errors.join('\n'));
 }catch(e){await page.screenshot({path:'test-output/failure-'+width+'.png',fullPage:true});throw e;}finally{await context.close();}
}console.log('Reader browser: 360/780/1280px, US/UK/AU, real EPUB, manual completion invariants, independent appearance and cleanup passed.');}
finally{await browser.close();server.close();}})().catch(e=>{console.error(e);server.close();process.exitCode=1;});
