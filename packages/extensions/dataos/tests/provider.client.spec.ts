import { describe, expect, it } from 'vitest'
import type { RemoteStreamHandle } from '@deepseek-ai/dsh-typert-protocol'
import type { PortFrame, PortRequest } from '../src/types.ts'
import { portProvider } from '../src/client/provider.ts'

const address = 'dsh-resource://dataos-port/d1/sales/p1/v1/' + 'a'.repeat(64) + '/out/' + 'b'.repeat(64)
const available: PortFrame = { status: 'available', viewJson: '{"kind":"AUTHORIZED_PORT_VIEW"}' }
const unavailable: PortFrame = { status: 'unavailable' }
function handle(items: AsyncIterable<PortFrame>): RemoteStreamHandle<PortFrame, never> {
  return { [Symbol.asyncIterator]: () => items[Symbol.asyncIterator](), send() {}, end() {}, dispose() {} }
}
async function collect(provider: ReturnType<typeof portProvider>, target = address) {
  const result = []
  for await (const frame of provider.open(target, { signal: new AbortController().signal })) result.push(frame)
  return result
}
describe('DataOS native Client resource provider', () => {
  it('clears a frame when the trusted stream ends without retaining stale metadata', async () => {
    const provider = portProvider({ followPort: (query: PortRequest) => {
      expect(query.demandId).toBe('d1')
      expect(query.productRef.domainId).toBe('sales')
      return handle((async function* () { yield available })())
    } })
    expect(await collect(provider)).toEqual([{ ok: true, value: available }, { ok: true, value: unavailable }])
  })
  it('clears on revocation or transport loss', async () => {
    for (const mode of ['revoke', 'disconnect']) {
      const provider = portProvider({ followPort: () => handle((async function* () {
        yield available
        if (mode === 'disconnect') throw Error('carrier lost')
        yield unavailable
      })()) })
      expect(await collect(provider)).toEqual([{ ok: true, value: available }, { ok: true, value: unavailable }])
    }
  })
  it('rejects invalid addresses before opening a Remote', async () => {
    const provider = portProvider({ followPort: () => { throw Error('unexpected Remote') } })
    expect(await collect(provider, 'dsh-resource://dataos-port/d1')).toEqual([{ ok: true, value: unavailable }])
  })
})
