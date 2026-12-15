/** DataOS Host Remote. Explicit deployment authority is required; no local-owner fallback. */
import type { Context } from '@deepseek-ai/cordis'
import { Remote, TypertRemoteService, type TypertResource } from '@deepseek-ai/dsh-typert-protocol'
import { readPortFrame, type PortFrame, type PortRequest } from './dataos-port-reader.ts'
import type { DataOSAuthority } from './dataos-authority.ts'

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

/** One native stream is bound to a single trusted authorization generation. */
export default class DataOSRemote extends TypertRemoteService {
  static inject = ['typert', 'dataosAuthority']
  private readonly lifetime = new AbortController()

  constructor(ctx: Context) {
    super(ctx, 'dataosRemote', { namespace: 'dataos' })
    ctx.effect(() => () => this.lifetime.abort(), 'dataos: remote lifetime')
    ctx.effect(() => ctx.typert.resources.register('dataosDemand', { field: 'demandId' }), 'dataos: demand resource')
    ctx.effect(() => ctx.typert.resources.register('dataosProduct', { resolve: () => undefined }), 'dataos: product resource')
  }

  /** Read published metadata and clear it on any trusted authorization invalidation. */
  @Remote({ mode: 'stream', resources: {
    dataosDemand: (request: PortRequest) => request.demandId,
    dataosProduct: (request: PortRequest) => JSON.stringify([request.productRef.domainId, request.productRef.id]),
  } })
  async *followPort(request: PortRequest, signal: AbortSignal): AsyncIterable<PortFrame> {
    const peer = this.ctx.invocation?.peer
    if (!peer) { yield { status: 'unavailable' }; return }
    const lifetime = AbortSignal.any([signal, peer.signal, this.lifetime.signal])
    const authority = this.ctx.dataosAuthority
    const lease = authority.lease(peer)
    if (!lease) { yield { status: 'unavailable' }; return }
    const generation = AbortSignal.any([lifetime, lease.signal])
    let wake: (() => void) | undefined
    const invalidated = new Promise<PortFrame>(resolve => {
      wake = () => resolve({ status: 'unavailable' })
      if (generation.aborted) wake()
      else generation.addEventListener('abort', wake, { once: true })
    })
    try {
      const frame = await Promise.race([
        invalidated,
        readPortFrame(authority.gateway, lease.context, request, generation),
      ])
      if (lifetime.aborted) return
      if (generation.aborted || frame.status === 'unavailable') {
        yield { status: 'unavailable' }
        return
      }
      yield frame
      await invalidated
      if (!lifetime.aborted) yield { status: 'unavailable' }
    } catch {
      if (!lifetime.aborted) yield { status: 'unavailable' }
    } finally {
      if (wake) generation.removeEventListener('abort', wake)
    }
  }
}
