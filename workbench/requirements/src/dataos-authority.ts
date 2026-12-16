/** Trusted Host-only credential registry. No wire caller can register a peer. */
import type { PeerScope } from '@deepseek-ai/dsh-typert-protocol'
import { authenticatedPrincipal, type AnalysisPrincipal } from './analysis.mjs'
import type { PortGateway } from './domain-gateway.ts'

type Peer = Pick<PeerScope, 'signal'>
interface Binding {
  readonly peer: Peer
  readonly principal: AnalysisPrincipal
  readonly expiresAt: number
  readonly revoked: AbortController
  readonly timer: ReturnType<typeof setTimeout>
  readonly disconnect: () => void
}
export interface AuthorityLease {
  readonly context: object
  readonly signal: AbortSignal
}
export interface DataOSAuthority<G extends PortGateway=PortGateway> {
  readonly gateway: G
  lease(peer: Peer, executionSignal?:AbortSignal): AuthorityLease | undefined
  /** Trusted Host inspection only; never a Remote result. */
  principalForContext(context:unknown):AnalysisPrincipal|null
  /** Called only by authenticated deployment code, never a Remote method. */
  bind(peer: Peer, principal: AnalysisPrincipal, expiresAt: number): () => void
  /** Policy writers call this synchronously when authorization changes. */
  invalidate(): void
  close(): void
}

export function createDataOSAuthority<G extends PortGateway>(createGateway: (authenticate: (context: unknown) => AnalysisPrincipal | null) => G): DataOSAuthority<G> {
  const peers = new Map<Peer, Binding>()
  const credentials = new WeakMap<object, { binding: Binding; signal: AbortSignal }>()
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
    if (peers.get(binding.peer) === binding) peers.delete(binding.peer)
  }
  const authenticate=(context:unknown):AnalysisPrincipal|null=>{
    if (typeof context !== 'object' || context === null) return null
    const lease = credentials.get(context)
    return lease && !lease.signal.aborted && active(lease.binding) ? lease.binding.principal : null
  }
  const gateway=createGateway(authenticate)
  return {
    gateway,
    principalForContext:authenticate,
    bind(peer, input, expiresAt) {
      if (closed || peer.signal.aborted || !Number.isSafeInteger(expiresAt) ||
          expiresAt <= Date.now() || expiresAt - Date.now() > 2_147_000_000) throw Error('INVALID_PEER_LEASE')
      const principal = authenticatedPrincipal(input)
      const previous = peers.get(peer)
      if (previous) revoke(previous)
      const revoked = new AbortController()
      const disconnect = () => revoke(binding)
      const timer = setTimeout(disconnect, Math.max(0, expiresAt - Date.now()))
      const binding: Binding = { peer, principal, revoked, expiresAt, timer, disconnect }
      peers.set(peer, binding)
      peer.signal.addEventListener('abort', disconnect, { once: true })
      if (peer.signal.aborted) disconnect()
      return disconnect
    },
    lease(peer,executionSignal) {
      const binding = peers.get(peer)
      if (!binding || !active(binding) || executionSignal?.aborted) return undefined
      const signal = AbortSignal.any([binding.revoked.signal, generation.signal, peer.signal,...(executionSignal?[executionSignal]:[])])
      const context = Object.freeze({})
      credentials.set(context, { binding, signal })
      return { context, signal }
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
