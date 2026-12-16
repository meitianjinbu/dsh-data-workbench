/** Native ODCS inspection and local candidate semantics. No publication authority. */
import type { PortRequest, DemandVerificationHistory, DemandVerificationSummary, DemandDeliverySnapshot, DeliveryComponentSummary } from '../types.ts'
type RecordValue = Record<string, unknown>
export const record = (value: unknown): value is RecordValue => value !== null && typeof value === 'object' && !Array.isArray(value)
const list = (value: unknown): unknown[] => Array.isArray(value) ? value : []
export interface PortView {
  productName: string
  port: { id: string; description: string }
  contractRef: { id: string; version: string; contentHash: string }
  contract: RecordValue
  /** Trusted deployment metadata, not part of the native contract. */
  editorUrl?: string
  verificationHistory?:DemandVerificationHistory
  deliverySnapshot?:DemandDeliverySnapshot
}
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']'
  if (record(value)) return '{' + Object.keys(value).sort().map(k => JSON.stringify(k) + ':' + canonical(value[k])).join(',') + '}'
  if (value === null || typeof value === 'string' || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value))) return JSON.stringify(value)
  throw Error('INVALID_JSON')
}
export async function hash(value: unknown): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical(value)))
  return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('')
}
/** Decode only safe, bounded historical summaries; never infer a current port PASS. */
export function decodeVerificationHistory(value:unknown,demandId:string):DemandVerificationHistory|undefined{
 if(!record(value)||value.demandId!==demandId||value.scope!=='DEMAND_HISTORY'||value.authorized!==false||typeof value.hasMore!=='boolean'||!Array.isArray(value.records)||value.records.length>20)return undefined
 const records:DemandVerificationSummary[]=[]
 let previous=Infinity
 for(const row of value.records){
  if(!record(row)||typeof row.revision!=='number'||!Number.isSafeInteger(row.revision)||row.revision<1||row.revision>=previous||
   typeof row.agreementHash!=='string'||!/^[a-f0-9]{64}$/.test(row.agreementHash)||
   !(row.componentStatus==='PASS'||row.componentStatus==='NOT_PASSED')||!(row.consumptionStatus==='PASS'||row.consumptionStatus==='FAIL'))return undefined
  previous=row.revision
  records.push({revision:row.revision,agreementHash:row.agreementHash,componentStatus:row.componentStatus,consumptionStatus:row.consumptionStatus})
 }
 return {demandId,scope:'DEMAND_HISTORY',records,hasMore:value.hasMore,authorized:false}
}
export function decodeDeliverySnapshot(value:unknown,demandId:string):DemandDeliverySnapshot|undefined{
 if(!record(value)||value.demandId!==demandId||value.scope!=='DEMAND_DELIVERY_SNAPSHOT'||value.authorized!==false||
 typeof value.aggregateRevision!=='number'||!Number.isSafeInteger(value.aggregateRevision)||value.aggregateRevision<1||
 typeof value.agreementRevision!=='number'||!Number.isSafeInteger(value.agreementRevision)||value.agreementRevision<1||
 typeof value.agreementHash!=='string'||!/^[a-f0-9]{64}$/.test(value.agreementHash)||typeof value.hasMore!=='boolean'||!Array.isArray(value.components)||value.components.length>50)return undefined
 const components:DeliveryComponentSummary[]=[],ids=new Set<string>()
 for(const row of value.components){
  if(!record(row)||typeof row.id!=='string'||!row.id.trim()||row.id.length>256||ids.has(row.id)||
     !(row.state==='NOT_HANDED_OFF'||row.state==='HANDED_OFF'||row.state==='INVALIDATED'||row.state==='REHANDED_OFF'))return undefined
  ids.add(row.id);components.push({id:row.id,state:row.state})
 }
 return {demandId,aggregateRevision:value.aggregateRevision,agreementHash:value.agreementHash,agreementRevision:value.agreementRevision,scope:'DEMAND_DELIVERY_SNAPSHOT',components,hasMore:value.hasMore,authorized:false}
}
export async function decodePortView(json: string, query: PortRequest): Promise<PortView | undefined> {
  try {
    const value: unknown = JSON.parse(json)
    if (!record(value) || value.kind !== 'AUTHORIZED_PORT_VIEW' || value.authorized !== false || value.dataAccessGranted !== false ||
        canonical(value.productRef) !== canonical(query.productRef) || value.releaseHash !== query.releaseHash ||
        !record(value.port) || value.port.id !== query.portId || typeof value.port.description !== 'string' ||
        typeof value.productName !== 'string' || !record(value.contractRef) || !record(value.contract)) return undefined
    const ref = value.contractRef
    if (ref.kind !== 'DataContract' || value.contract.kind !== ref.kind || typeof ref.id !== 'string' ||
        typeof ref.version !== 'string' || typeof ref.contentHash !== 'string' ||
        value.contract.id !== ref.id || value.contract.version !== ref.version || await hash(value.contract) !== ref.contentHash) return undefined
    const history=decodeVerificationHistory(value.verificationHistory,query.demandId)
    const delivery=decodeDeliverySnapshot(value.deliverySnapshot,query.demandId)
    return { ...(delivery===undefined?{}:{deliverySnapshot:delivery}),...(history===undefined?{}:{verificationHistory:history}),productName: value.productName, port: { id: query.portId, description: value.port.description },
      contractRef: { id: ref.id, version: ref.version, contentHash: ref.contentHash }, contract: value.contract,
      ...(typeof value.editorUrl==='string'?{editorUrl:value.editorUrl}:{}) }
  } catch { return undefined }
}
export interface FieldView { name: string; pointer: string; depth: number; object: string; field: RecordValue }
export interface RuleView { pointer: string; rule: unknown }
export function inspectContract(document: RecordValue) {
  const fields: FieldView[] = [], quality: RuleView[] = [], sla: RuleView[] = []
  function rules(node: RecordValue, path: string) {
    list(node.quality).forEach((rule, i) => quality.push({ pointer: path + '/quality/' + i, rule }))
  }
  function properties(items: unknown, path: string, depth: number, object: string) {
    list(items).forEach((field, i) => {
      if (!record(field)) return
      const pointer = path + '/' + i
      fields.push({ name: String(field.name ?? ''), pointer, depth, object, field })
      rules(field, pointer)
      properties(field.properties, pointer + '/properties', depth + 1, object)
    })
  }
  list(document.schema).forEach((object, i) => {
    if (!record(object)) return
    const path = '/schema/' + i
    rules(object, path)
    properties(object.properties, path + '/properties', 0, String(object.name ?? ''))
  })
  list(document.slaProperties).forEach((rule, i) => sla.push({ pointer: '/slaProperties/' + i, rule }))
  return { fields, quality, sla }
}
export interface Change { path: string; kind: 'add' | 'remove' | 'replace'; before?: unknown; after?: unknown }
function diff(before: unknown, after: unknown, path = ''): Change[] {
  if (Object.is(before, after)) return []
  if ((record(before) && record(after)) || (Array.isArray(before) && Array.isArray(after))) {
    const a = Object.fromEntries(Object.entries(before)) as RecordValue
    const b = Object.fromEntries(Object.entries(after)) as RecordValue
    return [...new Set([...Object.keys(a), ...Object.keys(b)])].sort().flatMap((key): Change[] => {
      const p = path + '/' + key.replaceAll('~', '~0').replaceAll('/', '~1')
      if (!Object.hasOwn(a, key)) return [{ path: p, kind: 'add', after: b[key] }]
      if (!Object.hasOwn(b, key)) return [{ path: p, kind: 'remove', before: a[key] }]
      return diff(a[key], b[key], p)
    })
  }
  return [{ path, kind: 'replace', before, after }]
}
export function candidateDiff(base: RecordValue, next: unknown): Change[] {
  if (!record(next) || ['kind', 'id', 'version', 'apiVersion', 'tenant', 'domain'].some(k => base[k] !== next[k])) throw Error('IDENTITY_CHANGE')
  return diff(base, next)
}
