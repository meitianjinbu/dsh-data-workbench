import type {AgentRegistry,AgentHandle,ResumeAgentOptions} from '@deepseek-ai/dsh-agent'
import type {SessionStore} from '@deepseek-ai/dsh-session'
import type {ResumeEvent,ResumeReceipt} from './resume-dispatch.mjs'

/** Host adapter uses native DSH services, not a second runtime. */
export declare function createNativeResumeReceiver(options:{
 agents:Pick<AgentRegistry,'get'|'resume'>
 sessions:Pick<SessionStore,'flush'>
 resumeOptions:(context:unknown,event:Readonly<ResumeEvent>)=>Omit<ResumeAgentOptions,'resumeSessionId'|'signal'>|Promise<Omit<ResumeAgentOptions,'resumeSessionId'|'signal'>>
 retainHandle:(handle:AgentHandle)=>void
}):(event:Readonly<ResumeEvent>,options?:{context?:unknown;signal?:AbortSignal|undefined;expectedAgent?:object})=>Promise<ResumeReceipt>
