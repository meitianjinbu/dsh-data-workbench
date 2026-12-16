import { candidateDiff, canonical, record } from './contract-view.ts'

const maxDocumentChars=2_000_000
export interface EditorScope {
  readonly channel:string
  readonly snapshot:string
  readonly origin:string
  readonly source:object
}
export interface EditorCandidateMessage {
  readonly kind:'dataos-editor-candidate-v1'
  readonly channel:string
  readonly snapshot:string
  readonly documentJson:string
}
export type EditorIntake =
  | {status:'rejected';reason:'source'|'scope'|'stale'|'document'|'identity'}
  | {status:'unchanged'}
  | {status:'candidate';documentJson:string}

/** Preview-only trust boundary. Origin/source checks do not confer domain authority.
 * The caller creates one scope per authorized mounted editor, not per asset globally.
 * observed and current are the exact host draft strings, never editor claims. */
export function intakeEditorCandidate(
  scope:EditorScope,event:{origin:string;source:object|null;data:unknown},
  base:Record<string,unknown>,observed:string,current:string
):EditorIntake {
  if(event.origin!==scope.origin||event.source!==scope.source)return {status:'rejected',reason:'source'}
  const data=event.data
  if(!record(data)||data.kind!=='dataos-editor-candidate-v1'||data.channel!==scope.channel||data.snapshot!==scope.snapshot)return {status:'rejected',reason:'scope'}
  if(observed!==current)return {status:'rejected',reason:'stale'}
  if(typeof data.documentJson!=='string'||data.documentJson.length>maxDocumentChars)return {status:'rejected',reason:'document'}
  try{
    const next:unknown=JSON.parse(data.documentJson),prior:unknown=JSON.parse(current)
    if(!record(next)||!record(prior))return {status:'rejected',reason:'document'}
    try {
      candidateDiff(base,next)
      candidateDiff(base,prior)
      if(canonical(next.status??null)!==canonical(prior.status??null))return {status:'rejected',reason:'identity'}
    }catch{return {status:'rejected',reason:'identity'}}
    if(canonical(next)===canonical(prior))return {status:'unchanged'}
    return {status:'candidate',documentJson:JSON.stringify(next,null,2)}
  }catch{return {status:'rejected',reason:'document'}}
}
