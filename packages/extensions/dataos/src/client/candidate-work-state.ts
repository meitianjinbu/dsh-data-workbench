import type {EditHistory} from './edit-history.ts'

/** In-memory checkpoint from an exact verified Host recovery or acknowledged save.
 * It is not a durable draft store and does not confer any authority.
 */
export interface SavedCandidateCheckpoint {
 readonly id:string
 readonly contentHash:string
 readonly documentJson:string
}
export type CandidateWorkspaceState =
 | {kind:'baseline'}
 | {kind:'editing'}
 | {kind:'saved';candidate:SavedCandidateCheckpoint}

/** Compare the current working copy with its published and acknowledged versions. */
export function candidateWorkspaceState(history:Pick<EditHistory,'baseline'|'present'>,checkpoint?:SavedCandidateCheckpoint):CandidateWorkspaceState{
 if(checkpoint&&history.present===checkpoint.documentJson)return {kind:'saved',candidate:checkpoint}
 if(history.present===history.baseline)return {kind:'baseline'}
 return {kind:'editing'}
}
