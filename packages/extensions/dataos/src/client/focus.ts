/** Presentation-only focus, never a capability or a mutation command.
 * A session/object/base scope is mandatory even for restored requests.
 */
import { parsePortAddress } from './address.ts'
export type WorkSection = 'structure' | 'quality' | 'sla' | 'context' | 'native' | 'review' | 'relations'
export interface WorkFocus {
  kind: 'dataos-object'
  requestId: string
  sessionId: string
  address: string
  baseHash: string
  mode: 'suggest' | 'active'
  section: WorkSection
  pointer?: string
}
export interface FocusContext {
  sessionId: string
  address: string
  baseHash: string
  dirty: boolean
  activeAuthorized?: boolean
}
const sections = new Set<string>(['structure','quality','sla','context','native','review','relations'])
export function resolveFocus(value: unknown, context: FocusContext, consumed: ReadonlySet<string>): 'reject' | 'duplicate' | 'defer' | 'suggest' | 'apply' {
  if (!value || typeof value !== 'object') return 'reject'
  if (!('kind' in value) || value.kind !== 'dataos-object' ||
      !('sessionId' in value) || value.sessionId !== context.sessionId ||
      !('address' in value) || value.address !== context.address || !parsePortAddress(context.address) ||
      !('baseHash' in value) || value.baseHash !== context.baseHash || !/^[a-f0-9]{64}$/.test(context.baseHash) ||
      !('requestId' in value) || typeof value.requestId !== 'string' || !value.requestId || value.requestId.length > 128 ||
      !('mode' in value) || (value.mode !== 'suggest' && value.mode !== 'active') ||
      !('section' in value) || typeof value.section !== 'string' || !sections.has(value.section)) return 'reject'
  if ('pointer' in value && value.pointer !== undefined && (typeof value.pointer !== 'string' ||
      value.pointer.length > 1024 || !/^(?:\/(?:[^~/]|~[01])*)*$/.test(value.pointer))) return 'reject'
  if (consumed.has(value.requestId)) return 'duplicate'
  if (context.dirty) return 'defer'
  return value.mode === 'active' && context.activeAuthorized === true ? 'apply' : 'suggest'
}
