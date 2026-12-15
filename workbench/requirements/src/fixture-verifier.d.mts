import type {AnalysisPrincipal} from './analysis.mjs'
export interface FixtureVerificationInput {candidate:{sourceId:string;revision:number;locator:string;rule?:string};principal:AnalysisPrincipal;demandId:string;signal?:AbortSignal}
export declare function verifyFixtureSource(input:FixtureVerificationInput):Promise<{access:'ALLOW';sourceId:string;revision:1;independent:true;method:string;locator:string;rule?:string;outcome:'PASS'|'FAIL'}>
