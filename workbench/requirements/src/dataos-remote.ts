/** DataOS Host Remote. Explicit deployment authority is required; no local-owner fallback. */
import type { Context } from '@deepseek-ai/cordis'
import { Remote, TypertRemoteService, type PeerScope, type TypertResource } from '@deepseek-ai/dsh-typert-protocol'
import { readPortFrame, type PortFrame, type PortRequest } from './dataos-port-reader.ts'
import type { SqliteReviewGateway } from './sqlite-gateway.mjs'

/** Host-only identity and invalidation integration owned by the deployment.
 * follow must subscribe before returning, including revocation/expiry/disconnect;
 * abort must wake a pending iterator. No identity comes from the wire.
 */
export interface DataOSAuthority {
  readonly gateway: Pick<SqliteReviewGateway, 'resolveDemandProductPort'>
  contextFor(peer: PeerScope, request: PortRequest, signal: AbortSignal): Promise<unknown>
  follow(peer: PeerScope, request: PortRequest, signal: AbortSignal): AsyncIterable<unknown>
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    dataosAuthority: DataOSAuthority
    dataosRemote: DataOSRemote
  }
}
declare module '@deepseek-ai/dsh-typert-protocol' {
  interface TypertResourceMap {
    dataosDemand: TypertResource<string>
    dataosProduct: TypertResource<string>
  }
}

/** Native Typert service, mounted by Cordis only with an explicit authority. */
export default class DataOSRemote extends TypertRemoteService {
  static inject = ['typert', 'dataosAuthority']
  private readonly lifetime = new AbortController()

  constructor(ctx: Context) {
    super(ctx, 'dataosRemote', { namespace: 'dataos' })
    ctx.effect(() => () => this.lifetime.abort(), 'dataos: remote lifetime')
    ctx.effect(() => ctx.typert.resources.register('dataosDemand', { field: 'demandId' }), 'dataos: demand resource')
    ctx.effect(() => ctx.typert.resources.register('dataosProduct', {
      resolve: () => undefined,
    }), 'dataos: product resource')
  }

  /** Read published metadata and follow the trusted authorization change feed. */
  @Remote({ mode: 'stream', resources: {
    dataosDemand: (request: PortRequest) => request.demandId,
    dataosProduct: (request: PortRequest) => JSON.stringify([request.productRef.domainId, request.productRef.id]),
  } })
  async *followPort(request: PortRequest, signal: AbortSignal): AsyncIterable<PortFrame> {
    const peer = this.ctx.invocation?.peer
    if (!peer) { yield { status: 'unavailable' }; return }
    const lifetime = AbortSignal.any([signal, peer.signal, this.lifetime.signal])
    const authority = this.ctx.dataosAuthority
    try {
      const notices = authority.follow(peer, request, lifetime)[Symbol.asyncIterator]()
      try {
        while (!lifetime.aborted) {
          const context = await authority.contextFor(peer, request, lifetime)
          const frame = await readPortFrame(authority.gateway, context, request, lifetime)
          lifetime.throwIfAborted()
          yield frame
          if (frame.status === 'unavailable') return
          const notice = await notices.next()
          if (lifetime.aborted) return
          // Clear before rechecking: a change is not a renewed grant.
          yield { status: 'unavailable' }
          if (notice.done) return
          // A new resource subscription is required after invalidation.
          return
        }
      } finally {
        await notices.return?.()
      }
    } catch {
      if (!lifetime.aborted) yield { status: 'unavailable' }
    }
  }
}
