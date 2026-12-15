// Run with: node tests/reading-plan.test.cjs
// Zero external dependencies. No network or Firebase account required.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname,'..');
const context = {window:{}};
vm.runInNewContext(fs.readFileSync(path.join(root,'reading-data.js'),'utf8'),context);
vm.runInNewContext(fs.readFileSync(path.join(root,'reading-plan.js'),'utf8'),context);
const {STEWARD_CANON,StewardReadingPlan,STEWARD_PASSAGES} = context.window;
assert.equal(STEWARD_CANON.length,66);
assert.equal(STEWARD_CANON.reduce((total,b)=>total+b.chapters,0),1189);
const entire=StewardReadingPlan.build({mode:'whole',startBook:'Genesis',startChapter:1});
assert.equal(entire.length,1189);
assert.equal(entire[0].ref,'Genesis 1');
assert.equal(entire.at(-1).ref,'Revelation 22');
assert.equal(new Set(entire.map(p=>p.id)).size,1189);
const rotated=StewardReadingPlan.build({mode:'whole',startBook:'Mark',startChapter:2});
assert.equal(rotated[0].ref,'Mark 2');
assert.equal(rotated.at(-1).ref,'Mark 1');
assert.equal(rotated.length,1189);
assert.deepEqual(Array.from(StewardReadingPlan.build({mode:'book',books:['Jude'],startBook:'Jude',startChapter:1}),p=>p.ref),['Jude 1']);
const custom=StewardReadingPlan.build({mode:'custom',books:['Psalms','Romans'],startBook:'Romans',startChapter:3});
assert.equal(custom.length,166);
assert.equal(custom[0].ref,'Romans 3');
assert.equal(custom.at(-1).ref,'Romans 2');
assert.equal(StewardReadingPlan.build({mode:'mark'}).length,STEWARD_PASSAGES.length);
// Verify that the read-only v1 Mark progress survives schema normalization
// and that new chapter progress remains independently stored.
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const first=html.indexOf('  function cleanReadingPlan(');
const last=html.indexOf('  function cleanTask(',first);
assert.ok(first>0 && last>first);
const clean=vm.runInNewContext('(function(safeText){'+html.slice(first,last)+' return cleanWorship;})',
  {})( (value,max=180)=>String(value??'').slice(0,max) );
const original=clean({read:{'mark-1-1-8':'2026-12-01T10:00:00.000Z'},notes:{'mark-1-1-8':{text:'My old notes'}}});
assert.equal(original.schema,2);
assert.equal(original.activePlanId,'mark');
assert.ok(original.read['mark-1-1-8']);
assert.equal(original.notes['mark-1-1-8'].text,'My old notes');
const plan={id:'plan-test123',title:'A custom plan',mode:'custom',books:['Genesis','Mark'],startBook:'Genesis',startChapter:1,daysPerWeek:6};
const imported=clean({...original,plans:[plan],activePlanId:plan.id,
  planProgress:{[plan.id]:{read:{'chapter-1-1':'2026-12-03T10:00:00.000Z'},taught:{},prepared:{},notes:{'chapter-1-1':{text:'chapter notes'}}}}});
assert.equal(imported.activePlanId,plan.id);
assert.equal(imported.planProgress[plan.id].notes['chapter-1-1'].text,'chapter notes');
assert.ok(imported.read['mark-1-1-8']);
assert.equal(clean({plans:[{...plan,id:'__proto__'}],activePlanId:'__proto__'}).activePlanId,'mark');
console.log('PASS: 66-book navigation, 1,189 chapters, plan order, Mark migration and independent progress');
