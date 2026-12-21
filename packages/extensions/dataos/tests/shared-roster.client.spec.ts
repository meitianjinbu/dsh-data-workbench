import {it,expect,vi} from 'vitest'
import {shareAuthorizedRoster} from '../src/client/shared-session-work.ts'
import {decodeBusinessQuestions} from '../src/business-questions.ts'
import {decodeProfessionalWork} from '../src/professional-work.ts'
import {verifyAssignedWork} from '../src/client/assigned-work.ts'
import type {BusinessQuestionFrame,ProfessionalWorkFrame,WorkListFrame} from '../src/types.ts'

function carrier<F>(){
 const openings:{signal:AbortSignal;lost:()=>void;push:(value:F|undefined)=>void}[]=[]
 const open=async function*(signal:AbortSignal,lost:()=>void){
  let deliver:(value:F|undefined)=>void=()=>{}
  openings.push({signal,lost,push:value=>deliver(value)})
  // Deliberately allow a late result after abort to exercise the generation guard.
  while(true){
   const value=await new Promise<F|undefined>(resolve=>{deliver=resolve})
   if(value===undefined)return
   yield value
  }
 }
 const finish=()=>{for(const opening of openings)opening.push(undefined)}
 return {openings,open,finish}
}
const empty:BusinessQuestionFrame={status:'available',items:[],hasMore:false}
const question:BusinessQuestionFrame={status:'available',items:[{requestId:'q1',projectId:'p',demandId:'d',title:'Delivery',question:'Which scope?',subjectRevision:1,subjectHash:'h'}],hasMore:false}
const unavailable={status:'unavailable'} as const

it('one carrier serves navigation and work, explicit refresh withdraws both and rejects late old frames',async()=>{
 const source=carrier<BusinessQuestionFrame>()
 const follow=shareAuthorizedRoster(source.open,decodeBusinessQuestions,unavailable)
 const a=new AbortController(),b=new AbortController(),lostA=vi.fn(),lostB=vi.fn()
 const nav=follow(a.signal,lostA)[Symbol.asyncIterator](),home=follow(b.signal,lostB)[Symbol.asyncIterator]()
 try{
  const first=nav.next(),second=home.next()
  await vi.waitFor(()=>expect(source.openings).toHaveLength(1))
  source.openings[0]!.push(empty)
  const previous=(await first).value
  expect(previous).toEqual(empty);expect((await second).value).toEqual(empty)
  expect(follow.isCurrent(previous)).toBe(true)
  follow.refresh()
  expect(lostA).toHaveBeenCalledTimes(1);expect(lostB).toHaveBeenCalledTimes(1)
  expect(follow.isCurrent(previous)).toBe(false)
  expect(source.openings[0]!.signal.aborted).toBe(true)
  expect(source.openings).toHaveLength(2)
  const next=nav.next(),other=home.next()
  source.openings[0]!.push(question)
  source.openings[1]!.push(empty)
  expect((await next).value).toEqual(empty);expect((await other).value).toEqual(empty)
  const updated=home.next()
  source.openings[1]!.push(question)
  expect((await updated).value).toEqual(question)
  a.abort();await nav.return?.();expect(source.openings[1]!.signal.aborted).toBe(false)
 }finally{
  a.abort();b.abort();source.finish();await nav.return?.();await home.return?.()
 }
 expect(source.openings.every(x=>x.signal.aborted)).toBe(true)
})
it('denial is dormant, never auto-retries, but a shared refresh restores every resident observer after a fresh read',async()=>{
 const source=carrier<BusinessQuestionFrame>()
 const follow=shareAuthorizedRoster(source.open,decodeBusinessQuestions,unavailable)
 const a=new AbortController(),b=new AbortController(),lost=vi.fn()
 const nav=follow(a.signal,lost)[Symbol.asyncIterator](),home=follow(b.signal,()=>{})[Symbol.asyncIterator]()
 try{
  const first=nav.next(),second=home.next()
  await vi.waitFor(()=>expect(source.openings).toHaveLength(1))
  source.openings[0]!.push(unavailable)
  expect((await first).value).toEqual(unavailable);expect((await second).value).toEqual(unavailable)
  expect(lost).toHaveBeenCalledTimes(1)
  const next=nav.next(),other=home.next()
  await Promise.resolve();expect(source.openings).toHaveLength(1)
  follow.refresh()
  expect(source.openings).toHaveLength(2)
  source.openings[1]!.push(question)
  expect((await next).value).toEqual(question);expect((await other).value).toEqual(question)
 }finally{a.abort();b.abort();source.finish();await nav.return?.();await home.return?.()}
})
it('role channels are independent; carrier loss removes current projections and final release never retains an inbox',async()=>{
 const business=carrier<BusinessQuestionFrame>(),professional=carrier<ProfessionalWorkFrame>(),assigned=carrier<WorkListFrame>()
 const bf=shareAuthorizedRoster(business.open,decodeBusinessQuestions,unavailable)
 const pf=shareAuthorizedRoster(professional.open,value=>{const f=decodeProfessionalWork(value);return f?.status==='available'?f:undefined},unavailable)
 const af=shareAuthorizedRoster(assigned.open,value=>{const f=verifyAssignedWork(value);return f?.analysis===undefined?f:undefined},unavailable)
 const a=new AbortController(),b=new AbortController(),c=new AbortController(),lost=vi.fn()
 const i=bf(a.signal,()=>{})[Symbol.asyncIterator](),j=pf(b.signal,lost)[Symbol.asyncIterator](),k=af(c.signal,()=>{})[Symbol.asyncIterator]()
 try{
  const q=i.next(),p=j.next(),r=k.next()
  await vi.waitFor(()=>expect([business.openings.length,professional.openings.length,assigned.openings.length]).toEqual([1,1,1]))
  business.openings[0]!.push(question)
  professional.openings[0]!.push({status:'available',items:[],hasMore:false,eligibleRoles:['DATA_OPS']})
  assigned.openings[0]!.push({status:'available',items:[],hasMore:false})
  const qFrame=(await q).value,pFrame=(await p).value,rFrame=(await r).value
  professional.openings[0]!.lost()
  expect(lost).toHaveBeenCalledTimes(1);expect(pf.isCurrent(pFrame)).toBe(false)
  expect(bf.isCurrent(qFrame)).toBe(true);expect(af.isCurrent(rFrame)).toBe(true)
  b.abort();await j.return?.()
  const fresh=new AbortController(),l=pf(fresh.signal,()=>{})[Symbol.asyncIterator]()
  try{
   const next=l.next()
   await vi.waitFor(()=>expect(professional.openings).toHaveLength(2))
   professional.openings[1]!.push(unavailable)
   expect((await next).value).toEqual(unavailable)
  }finally{fresh.abort();await l.return?.()}
 }finally{a.abort();b.abort();c.abort();business.finish();professional.finish();assigned.finish();await i.return?.();await j.return?.();await k.return?.()}
})

it('preserves a granted professional platform descriptor without forwarding the internal roster key as a decoder option',async()=>{
 const source=carrier<ProfessionalWorkFrame>()
 // The production registration passes this exact decoder, whose optional second
 // argument controls whether platform grants are permitted in an incoming frame.
 const follow=shareAuthorizedRoster(source.open,decodeProfessionalWork,unavailable)
 const controller=new AbortController()
 const stream=follow(controller.signal,()=>{})[Symbol.asyncIterator]()
 const frame:ProfessionalWorkFrame={status:'available',items:[{projectId:'p',demandId:'d',title:'Orders',aggregateRevision:1,agreementHash:'a'.repeat(64),subjectHash:'b'.repeat(64),componentId:'orders',componentType:'DATASET',workScope:'DATA',action:'CREATE',ownerRole:'DATA_DEVELOPER',state:'HANDED_OFF',specificationJson:'{}',developmentInputJson:null,dependencyIds:[],authorized:false,platformTargets:[{id:'dw',platform:'DATAWORKS',label:'DataWorks',url:'https://dw.test/project'}]}],hasMore:false}
 try{
  const first=stream.next()
  await vi.waitFor(()=>expect(source.openings).toHaveLength(1))
  source.openings[0]!.push(frame)
  expect((await first).value).toEqual(frame)
  const rejected=stream.next()
  if(frame.status!=='available')throw new Error('Expected professional fixture')
  source.openings[0]!.push({...frame,items:frame.items.map(item=>({...item,ownerRole:'BI_OWNER'}))})
  expect((await rejected).value).toEqual(unavailable)
 }finally{controller.abort();source.finish();await stream.return?.()}
})
