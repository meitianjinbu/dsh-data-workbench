import type {AnalysisPrincipal} from './analysis.mjs'
import type {FixtureVerificationInput} from './fixture-verifier.mjs'
import type {NativeRevisionRef} from './native-contracts.mjs'
import type {DomainReviewGateway} from './domain-gateway.ts'
export type * from './domain-gateway.ts'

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
/** The default embedded adapter closes synchronously. */
export interface SqliteReviewGateway extends DomainReviewGateway {listOwnedNativeRevisions:NonNullable<DomainReviewGateway['listOwnedNativeRevisions']>;readOwnedNativeRevision:NonNullable<DomainReviewGateway['readOwnedNativeRevision']>;listProfessionalWork:NonNullable<DomainReviewGateway['listProfessionalWork']>;readProfessionalWork:NonNullable<DomainReviewGateway['readProfessionalWork']>;reserveProfessionalReview:NonNullable<DomainReviewGateway['reserveProfessionalReview']>;settleProfessionalReview:NonNullable<DomainReviewGateway['settleProfessionalReview']>;readProfessionalReview:NonNullable<DomainReviewGateway['readProfessionalReview']>;commitBusinessQuestionAnswer:NonNullable<DomainReviewGateway['commitBusinessQuestionAnswer']>;close():void}
export declare function createSqliteReviewGateway(options:GatewayOptions):SqliteReviewGateway
