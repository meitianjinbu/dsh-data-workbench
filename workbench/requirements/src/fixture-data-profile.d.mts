import type {AnalysisPrincipal} from './analysis.mjs'
interface ProfileInput {principal:AnalysisPrincipal;sourceId:string;sourceRevision:number;signal?:AbortSignal}
interface TrialInput extends ProfileInput {rule:string}
export declare function profileFixtureContracts(input:ProfileInput):unknown
export declare function profileFixtureIdentity(input:ProfileInput):unknown
export declare function profileFixtureSource(input:ProfileInput):unknown
export declare function trialFixtureContracts(input:TrialInput):unknown
