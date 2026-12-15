export interface ResumeEvent {eventId:string;sessionId:string;demandId:string}
export interface ResumeReceipt {eventId:string;sessionId:string;durable:true}
export interface RecoveryResult {discovered:number;acknowledged:number;failedDemandIds:string[]}
export type ResumeDelivery<C=unknown>=(event:Readonly<ResumeEvent>,options:{context:C;signal:AbortSignal|undefined})=>Promise<ResumeReceipt>
export interface ResumeGateway<C=unknown> {
 pendingResumeEvents(context:C,request:{demandId:string;limit:number}):Promise<ResumeEvent[]>
 getDemandSession(context:C,request:{demandId:string}):Promise<{sessionId:string}|null>
 acknowledgeResume(context:C,request:{demandId:string;eventId:string;sessionId:string}):Promise<unknown>
}
export interface RecoveryGateway<C=unknown> extends ResumeGateway<C> {
 discoverPendingResumeDemands(context:C,request:{limit:number}):Promise<string[]>
}
export declare function createResumeDispatcher<C>(options:{gateway:ResumeGateway<C>;deliver:ResumeDelivery<C>}):(context:C,demandId:string,signal?:AbortSignal)=>Promise<{acknowledged:number}>
export declare function createResumeRecovery<C>(options:{gateway:RecoveryGateway<C>;deliver:ResumeDelivery<C>}):(context:C,options?:{limit?:number;signal?:AbortSignal})=>Promise<RecoveryResult>
export declare function createResumeWakeController<C>(options:{recover:(context:C,options:{limit:number;signal:AbortSignal})=>Promise<RecoveryResult>;context:C;limit?:number}):{wake:()=>Promise<RecoveryResult|undefined>;close:()=>Promise<void>}
export declare function createCollaborationResumeHost<C,R,A>(options:{gateway:RecoveryGateway<C>&{answerCollaboration(context:C,request:R):Promise<A>};deliver:ResumeDelivery<C>;bpContext:C;limit?:number}):{start:()=>Promise<RecoveryResult|undefined>;close:()=>Promise<void>;answer(context:C,request:R):Promise<{answer:A;recovery:RecoveryResult|undefined}|{answer:A;recovery:null;recoveryPending:true}>}
