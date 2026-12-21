export interface AnalysisPrincipal {readonly tenantId:string;readonly actorId:string;readonly roles:readonly string[];readonly projectIds?:readonly string[];readonly domainIds?:readonly string[]}
export declare function authenticatedPrincipal(principal:unknown,tenantId?:string):AnalysisPrincipal
export interface SourceHit {
 id:string
 kind:'HISTORY'|'ASSET'|'SEMANTIC'|'LINEAGE'|'EXPERIENCE'
 revision:number
 summary:string
 locator:string
 status:string
 access:'ALLOW'|'DENY'
 score?:number
}
export interface SourceConnector{
 search(input:{kind:string;tenantId:string;principal:AnalysisPrincipal;demandId:string;query:string;
 sourceRefs:Array<{id:string;version:string;locator:string}>;limit:number;signal?:AbortSignal|undefined}):Promise<SourceHit[]>
}
export interface AnalysisSession {
 analyze(input:{principal:AnalysisPrincipal;demandId:string;intake:unknown;tenantId?:string;signal?:AbortSignal}):Promise<{
 tenantId:string;authorized:false;id:string;revision:number;subjectHash:string;
 evidence:Array<{sourceId:string;kind:string;revision:number;locator:string;summary:string}>
 }>
 respond(input:{principal:AnalysisPrincipal;requestId:string;subjectRevision:number;subjectHash:string;answer:string}):Promise<unknown>
 snapshot(id:string):unknown
}
export declare class AnalysisError extends Error {code:string}
export declare function createAnalysisSession(options:{connector:SourceConnector;maxCandidates?:number}):AnalysisSession
