import type {ResumeEvent,ResumeReceipt} from './resume-dispatch.mjs'

/** Keep native service signatures inferred from the supplied DSH services.
 * This boundary is a host adapter, not an independent agent runtime. */
export declare function createNativeResumeReceiver<
 A extends {get:Function;resume:Function},
 S extends {flush:Function}
>(options:{
 agents:A
 sessions:S
 resumeOptions:(context:unknown,event:Readonly<ResumeEvent>)=>object|Promise<object>
 retainHandle:(handle:Awaited<ReturnType<A['resume'] extends (...args:never[])=>infer R ? (...args:never[])=>R : never>>)=>void
}):(event:Readonly<ResumeEvent>,options?:{context?:unknown;signal?:AbortSignal|undefined})=>Promise<ResumeReceipt>
