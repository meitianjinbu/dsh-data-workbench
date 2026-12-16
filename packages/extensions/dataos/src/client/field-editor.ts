import { candidateDiff, inspectContract, record } from './contract-view.ts'

/** A projection of the same draft used for Host validation, never a parallel document. */
export function projectDraft(base: Record<string,unknown>, raw: string): Record<string,unknown> | undefined {
  try {
    const value: unknown=JSON.parse(raw)
    if (!record(value)) return undefined
    candidateDiff(base,value)
    return value
  } catch { return undefined }
}

/** Only a verified field pointer can be edited. Reject any intervening draft change. */
export function editFieldDescription(base: Record<string,unknown>, current: string, observed: string, pointer: string, description: string): string {
  if (current !== observed) throw Error('STALE_FIELD_EDIT')
  const value: unknown=JSON.parse(current)
  if (!record(value)) throw Error('INVALID_CANDIDATE')
  candidateDiff(base,value)
  const field=inspectContract(value).fields.find(item=>item.pointer===pointer)
  if (!field) throw Error('UNKNOWN_FIELD')
  if (field.field.description === description || (field.field.description === undefined && description === '')) return current
  field.field.description=description
  return JSON.stringify(value,null,2)
}
