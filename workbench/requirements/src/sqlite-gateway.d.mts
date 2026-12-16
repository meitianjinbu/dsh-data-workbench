import type {AnalysisPrincipal} from './analysis.mjs'
import type {FixtureVerificationInput} from './fixture-verifier.mjs'
import type {NativeRevisionRef} from './native-contracts.mjs'
import type {ResumeEvent} from './resume-dispatch.mjs'
import type {CandidateListResult,WorkListFrame} from '../../../packages/extensions/dataos/src/types.ts'

/** Untrusted request payloads are validated by the gateway and domain store.
 * Host identity is supplied separately; declarations do not confer authority. */
export interface DemandRecord {tenantId:string;demandId:string;projectId:string|null;bpId:string|null;revision:number;status:string}
export interface SessionBinding {demandId:string;sessionId:string;projectId:string|null}
export interface RevisionRecord {revision:number;contentHash:string}
export interface IntentDraft extends RevisionRecord {demandId:string;goal:string;authorized:false;status:'DRAFT';consumptionRequirements:Array<{scenario:string}>}
export interface ComponentRecord {id:string;type:string;action:string;workScope:string;specification:unknown}
export interface AgreementDraft extends RevisionRecord {demandId:string;intentRevision:number;intentHash:string;components:ComponentRecord[];packages:unknown[];nativeContracts?:unknown;formalAgreement?:Record<string,unknown>;productChangeSet?:unknown;authorized:false;status:'DRAFT'}
export interface AgreementBaseline extends Omit<AgreementDraft,'authorized'|'status'> {authorized:true;status:'BASELINED';subjectHash:string;authorizationId:string}
export interface IssueEvidence {evidenceId:string;sourceId:string;revision:number;method:string;locator:string;rule?:string;outcome:'PASS'|'FAIL';contentHash:string}
export interface IssueRecord {id:string;status:string;revision:number;evidence:IssueEvidence[]}
export interface CollaborationRecord {id:string;issueIds:string[];status:string;question:string;subjectRevision:number;subjectHash:string}
export interface DemandState {demand:DemandRecord;intent:IntentDraft|null;issues:IssueRecord[];collaboration:CollaborationRecord[];authorized:false}
export interface VerificationRecord {revision:number;componentStatus:'PASS'|'FAIL';consumptionStatus:'PASS'|'FAIL';agreementHash:string;authorized:false}
interface PolicySubject {principal:AnalysisPrincipal;subjectHash:string;subject:unknown;decisionId?:string;reviewHash?:string}
type Policy=(input:PolicySubject)=>unknown
export interface GatewayOptions {
 path:string
 // The runtime validates the opaque result before using it as a principal.
 authenticate:(context:unknown)=>unknown
 verifier?:(input:FixtureVerificationInput)=>unknown|Promise<unknown>
 authorizeResolution?:Policy
 authorizeBaseline?:Policy
 authorizeHandoff?:Policy
 verifyConsumption?:Policy
 assessImpact?:Policy
 authorizeRepair?:Policy
 authorizeFulfillment?:Policy
 authorizeProductMetadata?:(input:{principal:AnalysisPrincipal;projectId:string;productRef:NativeRevisionRef;portId:string})=>unknown
 authorizeProductChange?:Policy
}
type Read<T=unknown>=(context:unknown,request:unknown)=>Promise<T>
export interface SqliteReviewGateway {
 discoverDemandProducts:Read
 resolveDemandProductPort:Read
 saveContractChangeCandidate:Read
 listContractChangeCandidates:Read<Extract<CandidateListResult,{status:'available'}>>
 listAssignedWork:(context:unknown,sessionId?:string)=>Promise<Extract<WorkListFrame,{status:'available'}>>
 getContractChangeCandidate:Read
 discoverNativeProducts:Read
 resolvePublishedPort:Read
 submitDemand:Read
 advanceDemand:Read
 getDemand:Read<DemandRecord>
 bindDemandSession:Read<SessionBinding>
 getDemandSession:Read<SessionBinding|null>
 discoverPendingResumeDemands:(context:unknown,request?:{limit?:number}|unknown)=>Promise<string[]>
 pendingResumeEvents:Read<Array<ResumeEvent & {aggregateRevision:number}>>
 acknowledgeResume:Read<{eventId:string;sessionId:string;acknowledged:true}>
 getAgreementBaseline:Read<AgreementBaseline>
 getAgreementDraft:Read<AgreementDraft>
 loadDemandState:Read<DemandState>
 getInitialIntake:Read
 fulfillDemand:Read
 getFulfillment:Read
 getComponentState:Read
 rehandoffComponent:Read
 invalidateComponents:Read
 listComponentInvalidations:Read<unknown[]>
 recordConsumptionVerification:Read<VerificationRecord>
 listConsumptionVerifications:Read<VerificationRecord[]>
 handoffComponent:Read
 listComponentHandoffs:Read<unknown[]>
 saveDomainArtifact:Read
 getDomainArtifact:Read
 saveAgreementDraft:Read<AgreementDraft>
 prepareAgreementBaseline:Read<{subject:unknown;subjectHash:string;authorized:false}>
 baselineAgreement:Read<AgreementBaseline>
 saveIntentDraft:Read<IntentDraft>
 getIntentDraft:Read<IntentDraft>
 reportIssueDraft:Read
 recordIssueReview:Read
 getIssueReview:Read
 saveIssueObligations:Read
 prepareIssueDecision:Read<{subject:unknown;subjectHash:string;authorized:false}>
 inspectIssueResolution:Read
 inspectReviewedResolution:Read
 resolveReviewedIssue:Read
 advanceIssue:Read
 listIssueDrafts:Read<unknown[]>
 verifyIssueEvidence:(context:unknown,request:unknown,signal?:AbortSignal)=>Promise<unknown>
 listIssueEvidence:Read<IssueEvidence[]>
 requestIssueCollaboration:Read<CollaborationRecord>
 openAnalysisReview:Read
 getCollaboration:Read<CollaborationRecord>
 answerCollaboration:Read
 close():void
}
export declare function createSqliteReviewGateway(options:GatewayOptions):SqliteReviewGateway
