import { inspectContract, record } from './contract-view.ts'

/** Ephemeral editor history. It never grants write authority or rolls back a
 * committed domain command. Durable recovery remains a Host responsibility. */
export interface EditHistory {
  readonly baseline: string
  readonly present: string
  readonly past: readonly string[]
  readonly future: readonly string[]
}
const limit = 50
export function createEditHistory(baseline: string): EditHistory {
  return { baseline, present: baseline, past: [], future: [] }
}
export function editDocument(h: EditHistory, next: string): EditHistory {
  return next === h.present ? h : { ...h, present: next, past: [...h.past,h.present].slice(-limit), future: [] }
}
export function undoDocument(h: EditHistory): EditHistory {
  const previous=h.past.at(-1)
  return previous === undefined ? h : { ...h, present:previous, past:h.past.slice(0,-1), future:[h.present,...h.future] }
}
export function redoDocument(h: EditHistory): EditHistory {
  const next=h.future[0]
  return next === undefined ? h : { ...h, present:next, past:[...h.past,h.present].slice(-limit), future:h.future.slice(1) }
}
export function resetDocument(h: EditHistory): EditHistory { return createEditHistory(h.baseline) }

export interface FieldNavigationParams { dataosField: string; baseHash: string }
/** Native navigation is an untrusted presentation hint, not access authority. */
export function resolveFieldNavigation(params: unknown, baseHash: string, document: Record<string, unknown>): string | undefined {
  if (!record(params) || params.baseHash !== baseHash || typeof params.dataosField !== 'string' ||
      params.dataosField.length > 1024) return undefined
  return inspectContract(document).fields.find(field=>field.pointer===params.dataosField)?.pointer
}
