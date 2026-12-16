/** Host composition entry. The deployment owns enterprise identity and policy inputs. */
import type { Context } from '@deepseek-ai/cordis'
import { createSqliteReviewGateway, type GatewayOptions, type SqliteReviewGateway } from './sqlite-gateway.mjs'
import { createDataOSAuthority, type DataOSAuthority } from './dataos-authority.ts'
import { validatePortCandidate } from './dataos-candidate.ts'
import { readPortFrame } from './dataos-port-reader.ts'
import DataOSRemote from './dataos-remote.ts'

declare module '@deepseek-ai/cordis' {
  interface Context { dataosHostAuthority: DataOSAuthority }
}

export const name = 'dataos-host'
export const inject = ['typert']

/** Programmatic configuration only; policy callbacks are trusted Host code. */
export type HostOptions = Omit<GatewayOptions, 'authenticate'> & {
  readonly authorizeProductMetadata: NonNullable<GatewayOptions['authorizeProductMetadata']>
}
export function apply(ctx: Context, options: HostOptions): void {
  if (!options || typeof options.authorizeProductMetadata !== 'function' || !options.path) {
    throw Error('DATAOS_HOST_POLICY_REQUIRED')
  }
  let sqlite: SqliteReviewGateway | undefined
  const authority = createDataOSAuthority(authenticate => {
    sqlite = createSqliteReviewGateway({ ...options, authenticate })
    return sqlite
  })
  ctx.effect(() => () => { authority.close(); sqlite?.close() }, 'dataos: host authority lifetime')
  ctx.provide('dataosHostAuthority', authority)
  ctx.provide('dataosAuthority', {
    lease: peer => authority.lease(peer),
    candidateRevision: async (context, request, signal) => {
      try {
        const gateway = sqlite
        if (!gateway) return { status: 'unavailable' }
        const frame = await readPortFrame(gateway, context, request, signal)
        if (frame.status !== 'available') return { status: 'unavailable' }
        const demand = await gateway.getDemand(context, { demandId: request.demandId })
        return signal.aborted ? { status: 'unavailable' } : { status: 'available', revision: demand.revision }
      } catch { return { status: 'unavailable' } }
    },
    saveCandidate: async (context, request, signal) => {
      try {
        signal.throwIfAborted()
        if (!sqlite) return { status: 'unavailable', authorized: false }
        const value = await sqlite.saveContractChangeCandidate(context, request)
        signal.throwIfAborted()
        if (!value || typeof value !== 'object' || !('id' in value) || !('contentHash' in value) ||
            !('candidateHash' in value) || !('aggregateRevision' in value) || !('status' in value) ||
            !('authorized' in value) || value.status !== 'CANDIDATE' || value.authorized !== false ||
            typeof value.id !== 'string' || typeof value.contentHash !== 'string' ||
            value.candidateHash !== request.candidateHash || typeof value.aggregateRevision !== 'number') return { status: 'unavailable', authorized: false }
        return { status: 'CANDIDATE', id: value.id, contentHash: value.contentHash, candidateHash: request.candidateHash, aggregateRevision: value.aggregateRevision, authorized: false }
      } catch { return { status: 'unavailable', authorized: false } }
    },
    validateCandidate: (context, request, signal) => validatePortCandidate(authority.gateway, context, request, signal),
    readPort: (context, request, signal) => readPortFrame(authority.gateway, context, request, signal),
  })
  ctx.plugin(DataOSRemote)
}
