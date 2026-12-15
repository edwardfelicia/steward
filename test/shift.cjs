'use strict';
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const sandbox={window:{}};
new vm.Script(fs.readFileSync('shift-utils.js','utf8')).runInNewContext(sandbox);
const {context,dateKey,formatTime} = sandbox.window.StewardShift;
const day=(d,h,m=0)=>new Date(2026,11,d,h,m,0);
const schedule={workStart:'21:00',workEnd:'02:00',workDays:[1,2,3,4,5],workProtection:true};
const check=(date,active,key,carried,options=schedule)=>{
  const result=context(options,date);
  assert.equal(result.inShift,active,'active at '+date.toString());
  assert.equal(result.planningDay,key,'day at '+date.toString());
  assert.equal(result.carriedFromPreviousDay,carried,'carry at '+date.toString());
};
check(day(14,20,59),false,'2026-12-14',false);
check(day(14,21),true,'2026-12-14',false);
check(day(14,23,59),true,'2026-12-14',false);
check(day(15,0),true,'2026-12-14',true);
check(day(15,1,59),true,'2026-12-14',true);
check(day(15,2),false,'2026-12-15',false);
check(day(15,12),false,'2026-12-15',false);
check(day(18,23),true,'2026-12-18',false);
check(day(19,1,30),true,'2026-12-18',true);
check(day(19,22),false,'2026-12-19',false);
check(day(20,1,30),false,'2026-12-20',false);
// An explicitly scheduled Saturday night shift still belongs to Saturday until it ends.
const inclSaturday={...schedule,workDays:[1,2,3,4,5,6]};
check(day(20,1,30),true,'2026-12-19',true,inclSaturday);
check(day(20,2),false,'2026-12-20',false,inclSaturday);
// Work-protection toggle affects guidance, but not correct shift attribution.
const noHighlight={...schedule,workProtection:false};
assert.equal(context(noHighlight,day(15,1)).protectedNow,false);
assert.equal(context(noHighlight,day(15,1)).planningDay,'2026-12-14');
// Same-day and short overnight shifts.
const dayWork={workStart:'09:00',workEnd:'17:00',workDays:[1,2,3,4,5]};
check(day(15,10),true,'2026-12-15',false,dayWork);
check(day(15,1),false,'2026-12-15',false,dayWork);
check(day(15,18),false,'2026-12-15',false,dayWork);
const oneAM={workStart:'18:30',workEnd:'01:00',workDays:[1,2,3,4,5]};
check(day(15,0,59),true,'2026-12-14',true,oneAM);
check(day(15,1),false,'2026-12-15',false,oneAM);
const invalid={workStart:'23:00',workEnd:'23:00',workDays:[1,2,3]};
check(day(15,0),false,'2026-12-15',false,invalid);
assert.equal(formatTime('21:00'),'9:00 PM');
assert.equal(formatTime('02:00'),'2:00 AM');
assert.equal(formatTime('01:30'),'1:30 AM');
assert.equal(dateKey(day(15,1)),'2026-12-15');
console.log('Overnight shift tests passed: workday starts, cross-midnight hours, Sunday, and rollover.');
