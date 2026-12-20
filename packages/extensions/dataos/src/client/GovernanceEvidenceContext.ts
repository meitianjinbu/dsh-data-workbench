import {createContext} from 'react'
import type {GovernanceReference} from '../governance-reference.ts'
import type {AssignedWork} from '../types.ts'
export type GovernanceFocus={reference:GovernanceReference;sequence:number}
export function matchesGovernanceWork(work:AssignedWork,reference:GovernanceReference):boolean{
 return work.projectId===reference.projectId&&work.demandId===reference.demandId&&work.sessionId===reference.sessionId
}
/** Only an exact, currently authorized outer collaboration frame can request
 * fresh evidence. Tool views elsewhere own no work navigation authority. */
export const GovernanceEvidenceContext=createContext<{work:AssignedWork;locate:(reference:GovernanceReference)=>void}|undefined>(undefined)
