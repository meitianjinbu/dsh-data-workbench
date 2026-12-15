import type { ClientRemote } from '@deepseek-ai/dsh-api-gateway/client'
import type {} from '@deepseek-ai/dsh-dataos/remote'
import type { ResourceProvider } from '@deepseek-ai/dsh-client-resources/client'
import type { PortFrame } from '../types.ts'
import { parsePortAddress } from './address.ts'
declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface ResourceProtocolMap { 'dataos-port': PortFrame }
}
const unavailable: PortFrame = { status: 'unavailable' }
export function portProvider(remote: ClientRemote['dataos']): ResourceProvider<'dataos-port'> {
  return {
    protocol: 'dataos-port',
    async *open(address, { signal }) {
      const request = parsePortAddress(address)
      if (!request) { yield { ok: true, value: unavailable }; return }
      if (signal.aborted) return
      try {
        const stream = remote.followPort(request, signal)
        for await (const frame of stream) {
          if (signal.aborted) return
          if (frame.status !== 'available') { yield { ok: true, value: unavailable }; return }
          yield { ok: true, value: frame }
        }
      } catch {
        // Transport loss is a loss of authority, not permission to cache content.
      }
      if (!signal.aborted) yield { ok: true, value: unavailable }
    },
  }
}
