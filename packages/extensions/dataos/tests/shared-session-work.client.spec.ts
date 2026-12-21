import {it,expect,vi} from 'vitest'
import {shareSessionWork} from '../src/client/shared-session-work.ts'
import type {WorkListFrame} from '../src/types.ts'
import type {FollowSessionWork} from '../src/client/WorkScope.tsx'
const frame=(sessionId:string,revision=1):WorkListFrame=>({status:'available',hasMore:false,items:[{demandId:'d-'+sessionId,projectId:'p-'+sessionId,sessionId,title:'Work',status:'ANALYZING',revision}]})
function fixture(){
 const openings:{id:string;signal:AbortSignal;lost:()=>void;push:(value:WorkListFrame)=>void}[]=[]
 const underlying:FollowSessionWork=async function*(id,signal,lost){
  let deliver:(value:WorkListFrame|undefined)=>void=()=>{}
  openings.push({id,signal,lost,push:value=>deliver(value)})
  signal.addEventListener('abort',()=>deliver(undefined),{once:true})
  while(!signal.aborted){
   const value=await new Promise<WorkListFrame|undefined>(resolve=>{deliver=resolve})
   if(value&&!signal.aborted)yield value
  }
 }
 return {openings,follow:shareSessionWork(underlying)}
}
it('shares only an exact passive Session read; last holder releases it and no stale snapshot survives',async()=>{
 const {openings,follow}=fixture()
 const a=new AbortController(),b=new AbortController(),c=new AbortController()
 const i=follow('s1',a.signal,()=>{})[Symbol.asyncIterator]()
 const j=follow('s1',b.signal,()=>{})[Symbol.asyncIterator]()
 const k=follow('s2',c.signal,()=>{})[Symbol.asyncIterator]()
 const one=i.next(),two=j.next(),three=k.next()
 await vi.waitFor(()=>expect(openings.map(x=>x.id)).toEqual(['s1','s2']))
 openings[0]!.push(frame('s1'));openings[1]!.push(frame('s2'))
 expect((await one).value).toEqual(frame('s1'))
 expect((await two).value).toEqual(frame('s1'))
 expect((await three).value).toEqual(frame('s2'))
 a.abort();await i.return?.();expect(openings[0]!.signal.aborted).toBe(false)
 b.abort();await j.return?.();expect(openings[0]!.signal.aborted).toBe(true)
 const d=new AbortController(),fresh=follow('s1',d.signal,()=>{})[Symbol.asyncIterator]()
 const next=fresh.next()
 await vi.waitFor(()=>expect(openings).toHaveLength(3))
 openings[2]!.push(frame('s1',2));expect((await next).value).toEqual(frame('s1',2))
 c.abort();d.abort();await k.return?.();await fresh.return?.()
})
it('withdraws every observer on carrier loss, rejects cross-session data and never replays pre-loss content',async()=>{
 const {openings,follow}=fixture()
 const a=new AbortController(),b=new AbortController(),c=new AbortController()
 const lostA=vi.fn(),lostB=vi.fn()
 const i=follow('s1',a.signal,lostA)[Symbol.asyncIterator](),j=follow('s1',b.signal,lostB)[Symbol.asyncIterator]()
 const one=i.next(),two=j.next()
 await vi.waitFor(()=>expect(openings).toHaveLength(1))
 openings[0]!.push(frame('s1'));await one;await two
 openings[0]!.lost()
 expect(lostA).toHaveBeenCalledTimes(1);expect(lostB).toHaveBeenCalledTimes(1)
 const k=follow('s1',c.signal,()=>{})[Symbol.asyncIterator]()
 const next=k.next(),update=i.next()
 // No old snapshot may be replayed to a new subscriber while the carrier recovers.
 await Promise.resolve()
 openings[0]!.push(frame('s2'))
 expect((await next).value).toEqual({status:'unavailable'})
 expect((await update).value).toEqual({status:'unavailable'})
 a.abort();b.abort();c.abort();await i.return?.();await j.return?.();await k.return?.()
})
it('replays only the currently live snapshot, then recovers all remaining readers on the same carrier',async()=>{
 const {openings,follow}=fixture()
 const a=new AbortController(),b=new AbortController()
 const lostA=vi.fn(),lostB=vi.fn()
 const i=follow('s1',a.signal,lostA)[Symbol.asyncIterator]()
 const initial=i.next()
 await vi.waitFor(()=>expect(openings).toHaveLength(1))
 openings[0]!.push(frame('s1'));expect((await initial).value).toEqual(frame('s1'))
 const j=follow('s1',b.signal,lostB)[Symbol.asyncIterator]()
 expect((await j.next()).value).toEqual(frame('s1'))
 expect(openings).toHaveLength(1)
 openings[0]!.lost()
 expect(lostA).toHaveBeenCalledTimes(1);expect(lostB).toHaveBeenCalledTimes(1)
 const one=i.next(),two=j.next()
 openings[0]!.push(frame('s1',2))
 expect((await one).value).toEqual(frame('s1',2))
 expect((await two).value).toEqual(frame('s1',2))
 a.abort();b.abort();await i.return?.();await j.return?.()
 expect(openings[0]!.signal.aborted).toBe(true)
})
