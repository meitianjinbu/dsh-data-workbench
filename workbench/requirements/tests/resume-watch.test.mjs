import test from 'node:test'
import assert from 'node:assert/strict'
import {createResumeWatch} from '../src/resume-watch.mjs'
test('startup discovery, delayed cross-process discovery, retry and shutdown',async()=>{
 let pending=0,calls=0,errors=0,scheduled,closed=0
 const watch=createResumeWatch({intervalMs:1000,wake:async()=>{calls++;if(calls===2)throw Error('busy');pending=0},onError:()=>errors++,schedule:fn=>{scheduled=fn;return ()=>{scheduled=undefined}}})
 await watch.start()
 assert.equal(calls,1)
 pending=1
 await scheduled()
 assert.equal(errors,1);assert.equal(pending,1)
 await scheduled()
 assert.equal(pending,0);assert.equal(calls,3)
 await watch.close();closed++
 assert.equal(scheduled,undefined);assert.equal(closed,1)
})
test('close drains running work without scheduling another pass',async()=>{
 let release,scheduled=0
 const gate=new Promise(resolve=>{release=resolve})
 const watch=createResumeWatch({intervalMs:1000,wake:()=>gate,schedule:()=>{scheduled++;return ()=>{}}})
 const start=watch.start(),closing=watch.close()
 release();await Promise.all([start,closing])
 assert.equal(scheduled,0)
})
