'use strict';
const assert=require('node:assert/strict'),p=require('../reader-prep.js');
(async()=>{
 assert.equal(p.lanes('gpu','dual',{hardwareConcurrency:16,deviceMemory:16},true),1);
 assert.equal(p.lanes('cpu','auto',{hardwareConcurrency:8,deviceMemory:8},true),2);
 assert.equal(p.lanes('cpu','auto',{hardwareConcurrency:16,deviceMemory:16},false),1);
 assert.equal(p.lanes('cpu','dual',{hardwareConcurrency:2,deviceMemory:8},true),1);
 let active=0,peak=0,made=0,disposed=0;
 const waiting=new Map(),pool=p.createPool(()=>{made++;return {render(text){active++;peak=Math.max(peak,active);return new Promise(resolve=>waiting.set(text,()=>{active--;resolve(text);}));},dispose(){disposed++;}};},2);
 pool.prime(0,{text:'one'},'am_michael','cpu');pool.prime(1,{text:'two'},'am_michael','cpu');
 await Promise.resolve();assert.equal(peak,2);waiting.get('two')();waiting.get('one')();
 assert.equal(await pool.take(0),'one');assert.equal(await pool.take(1),'two');
 pool.prime(2,{text:'three'},'am_michael','cpu');await Promise.resolve();waiting.get('three')();assert.equal(await pool.take(2),'three');
 pool.dispose();assert.equal(made,2);assert.equal(disposed,2);
 const fail=p.createPool(()=>({render:()=>Promise.reject(Error('worker failed')),dispose(){}}),1);
 fail.prime(0,{text:'x'},'am_michael','cpu');await assert.rejects(()=>fail.take(0),/worker failed/);fail.dispose();
 console.log('Preparation pool PASS: bounded workers, ordered results, reuse, disposal and errors.');
})().catch(e=>{console.error(e);process.exitCode=1;});
