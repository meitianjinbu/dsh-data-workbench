/** Trusted Host-only credential registry. No wire caller can register a peer. */
import type { PeerScope } from '@deepseek-ai/dsh-typert-protocol'
import { authenticatedPrincipal, type AnalysisPrincipal } from './analysis.mjs'
import type { SqliteReviewGateway } from './sqlite-gateway.mjs'

type Peer = Pick<PeerScope, 'signal'>
type Gateway = Pick<SqliteReviewGateway, 'resolveDemandProductPort'>
interface Binding {
  readonly peer: Peer
  readonly principal: AnalysisPrincipal
  readonly expiresAt: number
  readonly credential: object
  readonly revoked: AbortController
  readonly timer: ReturnType<typeof setTimeout>
  readonly disconnect: () => void
}
export interface AuthorityLease {
  readonly context: object
  readonly signal: AbortSignal
}
export interface DataOSAuthority {
  readonly gateway: Gateway
  lease(peer: Peer): AuthorityLease | undefined
  /** Called only by authenticated deployment code, never a Remote method. */
  bind(peer: Peer, principal: AnalysisPrincipal, expiresAt: number): () => void
  /** Policy writers call this synchronously when authorization changes. */
  invalidate(): void
  close(): void
}

export function createDataOSAuthority(createGateway: (authenticate: (context: unknown) => AnalysisPrincipal | null) => Gateway): DataOSAuthority {
  const peers = new Map<Peer, Binding>()
  const credentials = new WeakMap<object, Binding>()
  let generation = new AbortController()
  let closed = false
  function active(binding: Binding): boolean {
    return !closed && !binding.revoked.signal.aborted && !binding.peer.signal.aborted &&
      Date.now() < binding.expiresAt && peers.get(binding.peer) === binding
  }
  function revoke(binding: Binding): void {
    binding.revoked.abort()
    clearTimeout(binding.timer)
    binding.peer.signal.removeEventListener('abort', binding.disconnect)
    credentials.delete(binding.credential)
    if (peers.get(binding.peer) === binding) peers.delete(binding.peer)
  }
  const gateway = createGateway(context => {
    if (typeof context !== 'object' || context === null) return null
    const binding = credentials.get(context)
    return binding && active(binding) ? binding.principal : null
  })
  return {
    gateway,
    bind(peer, input, expiresAt) {
      if (closed || peer.signal.aborted || !Number.isSafeInteger(expiresAt) ||
          expiresAt <= Date.now() || expiresAt - Date.now() > 2_147_000_000) throw Error('INVALID_PEER_LEASE')
      const principal = authenticatedPrincipal(input)
      const previous = peers.get(peer)
      if (previous) revoke(previous)
      const credential = Object.freeze({})
      const revoked = new AbortController()
      const disconnect = () => revoke(binding)
      const timer = setTimeout(disconnect, Math.max(0, expiresAt - Date.now()))
      const binding: Binding = { peer, principal, credential, revoked, expiresAt, timer, disconnect }
      peers.set(peer, binding)
      credentials.set(credential, binding)
      peer.signal.addEventListener('abort', disconnect, { once: true })
      if (peer.signal.aborted) disconnect()
      return disconnect
    },
    lease(peer) {
      const binding = peers.get(peer)
      if (!binding || !active(binding)) return undefined
      return { context: binding.credential, signal: AbortSignal.any([binding.revoked.signal, generation.signal, peer.signal]) }
    },
    invalidate() {
      if (closed) return
      const previous = generation
      generation = new AbortController()
      previous.abort()
    },
    close() {
      if (closed) return
      closed = true
      generation.abort()
      for (const binding of peers.values()) revoke(binding)
    },
  }
}
